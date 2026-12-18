// SKYWARN Console: core.js
// Shared plumbing: current region and HQ, timed fetch, HTML escaping, the diagnostics drawer.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.

let currentRegionId = localStorage.getItem('tx_skywarn_region_v13') || 'DFW';
// Optional personal HQ per region, saved only in this browser (never in source).
// Defaults above are city-center points; click the header coordinates to set your own.
(function applyHqOverrides() {
  for (const id of Object.keys(REGIONS)) {
    try {
      const o = JSON.parse(localStorage.getItem(`skywarn_hq_${id}`) || 'null');
      if (o && Number.isFinite(o.lat) && Number.isFinite(o.lon)) {
        const r = REGIONS[id];
        r.hqCoords = [o.lat, o.lon];
        r.hqLabel = o.label || 'My HQ';
        r.coordsText = `${r.hqLabel} • ${Math.abs(o.lat).toFixed(4)}°${o.lat >= 0 ? 'N' : 'S'} ${Math.abs(o.lon).toFixed(4)}°${o.lon >= 0 ? 'E' : 'W'}`;
      }
    } catch (e) {}
  }
})();
function setMyHq() {
  const id = currentRegionId;
  const input = prompt(`Set HQ for ${id} as "lat, lon, label" (e.g. 32.95, -96.73, Home).\nLeave blank to reset to the default. Saved in this browser only.`);
  if (input === null) return;
  if (!input.trim()) { localStorage.removeItem(`skywarn_hq_${id}`); location.reload(); return; }
  const [lat, lon, ...rest] = input.split(',').map(x => x.trim());
  const o = { lat: parseFloat(lat), lon: parseFloat(lon), label: rest.join(', ') || 'My HQ' };
  if (!Number.isFinite(o.lat) || !Number.isFinite(o.lon) || Math.abs(o.lat) > 90 || Math.abs(o.lon) > 180) { alert('Could not read that. Use: lat, lon, label'); return; }
  localStorage.setItem(`skywarn_hq_${id}`, JSON.stringify(o));
  location.reload();
}
function getRegion() { return REGIONS[currentRegionId] || REGIONS.DFW; }
const isFileProtocol = window.location.protocol === 'file:';
let useNetlifyProxyForRadar = false;
let syncElapsedSec = 0;
let diagErrCount = 0, diagLogs = [], diagOpen = false;
// fetch with a timeout, so a hung source shows "unavailable" instead of loading forever
// Event hooks. Feature files react to these instead of editing each other's code.
//   bus.on('map:tap', ({ lat, lng, dist, compass, popup }) => ...) user tapped the radar map; popup = the tap's Leaflet popup, to add actions to
//   bus.on('alerts:polygons', ({ features, drill }) => ...)    NWS warning polygons (GeoJSON) were drawn; drill=true for the simulator
//   bus.on('alerts:point', ({ level, features, drill }) => ...) alert status at HQ: CLEAR | WATCH | DANGER | UNKNOWN
//   bus.on('drill:changed', ({ active }) => ...)              DRILL mode switched on or off
//   bus.on('region:changed', ({ region }) => ...)              DFW <-> ATX switch finished
//   bus.on('sync', () => ...)                                  5-minute refresh cycle ran
//   bus.on('app:ready', () => ...)                             page finished starting up
const bus = {
  handlers: {},
  on(evt, fn) { (this.handlers[evt] = this.handlers[evt] || []).push(fn); },
  emit(evt, data) { (this.handlers[evt] || []).forEach(fn => { try { fn(data); } catch (e) { logDiag('ERR', 'HOOK', `${evt}: ${e.message}`); } }); }
};

// Any uncaught script error or failed promise goes to the diagnostics drawer, from every file.
window.addEventListener('error', e => { try { logDiag('ERR', 'JS', `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`); } catch (x) {} });
window.addEventListener('unhandledrejection', e => { try { logDiag('ERR', 'JS', `Unhandled: ${e.reason?.message || e.reason}`); } catch (x) {} });

function fetchT(url, opts = {}, ms = 15000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { ...opts, signal: ctl.signal }).finally(() => clearTimeout(t));
}
function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function openCompanionWindow(url, name) {
  const w = 560, h = 760;
  const left = Math.max(0, window.screen.availWidth - w - 20);
  window.open(url, name, `width=${w},height=${h},left=${left},top=60,resizable=yes,scrollbars=yes`);
}
function logDiag(level, source, message) {
  const ts = new Date().toTimeString().split(' ')[0];
  diagLogs.unshift({ ts, level, source, message });
  if (diagLogs.length > 200) diagLogs.pop();
  if (level === 'ERR') diagErrCount++;

  const container = document.getElementById('logContainer');
  const colorMap = { OK: 'text-emerald-400', INFO: 'text-cyan-400', WARN: 'text-amber-400', ERR: 'text-red-400' };
  const row = document.createElement('div');
  row.className = 'flex items-start gap-2 border-b border-slate-900/80 pb-0.5';
  row.innerHTML = `<span class="text-slate-500 shrink-0">[${ts}]</span><span class="${colorMap[level] || 'text-slate-300'} font-bold shrink-0 w-10">${level}</span><span class="text-slate-400 shrink-0">[${source}]</span><span class="text-slate-200 break-all">${escapeHtml(message)}</span>`;
  container.prepend(row);
  updateDiagHeader();
}
function updateDiagHeader() {
  const pill = document.getElementById('diagStatusPill');
  document.getElementById('diagCountLabel').textContent = `${diagLogs.length} LOGS`;
  document.getElementById('diagOriginLabel').textContent = `ORIGIN: ${isFileProtocol ? 'LOCAL FILE' : window.location.hostname}`;
  if (diagErrCount > 0) { pill.textContent = `SYS: ${diagErrCount} ERR`; pill.className = 'px-2 py-0.5 rounded font-bold bg-red-500/20 text-red-300 border border-red-500/50'; }
  else { pill.textContent = 'SYS: OK'; pill.className = 'px-2 py-0.5 rounded font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'; }
}
function toggleDiagDrawer() { diagOpen = !diagOpen; document.getElementById('diagBody').classList.toggle('hidden', !diagOpen); document.getElementById('diagChevron').textContent = diagOpen ? '▼' : '▲'; }
function clearLogs(e) { e.stopPropagation(); diagLogs = []; diagErrCount = 0; document.getElementById('logContainer').innerHTML = ''; updateDiagHeader(); }
function copyLogs(e) { e.stopPropagation(); navigator.clipboard?.writeText(diagLogs.map(l => `[${l.ts}] ${l.level} [${l.source}] ${l.message}`).join('\n')); }
