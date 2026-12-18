// SKYWARN Console: spotter.js
// Phase 4 (spotter tools):
//   1. NWS Local Storm Reports (LSRs) on the map, from Iowa Environmental Mesonet
//   2. HQ alarm: sound + optional notification when a warning covers HQ (once per new warning)
//   3. Spotter report helper: tap the map, get a ready-to-copy report (never sends anything)
//   4. Installable app (PWA): registers sw.js, which caches only the app shell
// Builds its own UI from JS and listens to the event hooks in core.js; it does not edit other files' elements.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.

// ---------- Settings and fixed data ----------
const SPOT_KEYS = {
  open: 'spotter_panel_open_v1', lsrOn: 'spotter_lsr_on_v1', lsrHours: 'spotter_lsr_hours_v1',
  armed: 'spotter_alarm_armed_v1', stormOnly: 'spotter_alarm_storm_only_v1',
  log: 'spotter_report_log_v1', who: 'spotter_name_call_v1', ref: 'spotter_ref_place_v1_'
};
const LSR_WINDOWS = [3, 6, 12, 24, 72, 168, 336]; // hours
const LSR_STYLE = {
  TOR:   { letter: 'T',  color: '#ef4444', label: 'Tornado' },
  FUNNEL:{ letter: 'FC', color: '#f97316', label: 'Funnel cloud' },
  HAIL:  { letter: 'H',  color: '#22c55e', label: 'Hail' },
  WIND:  { letter: 'W',  color: '#3b82f6', label: 'Wind' },
  FLOOD: { letter: 'FL', color: '#06b6d4', label: 'Flood' },
  OTHER: { letter: '•',  color: '#94a3b8', label: 'Other' }
};
// Official reporting channels, checked against the NWS office pages on Dec 18, 2026. Re-check each spring.
const SPOT_CHANNELS = {
  FWD: {
    src: 'https://www.weather.gov/fwd/skywarn-report',
    html: 'Send it yourself: <b>ham radio</b> on your county SKYWARN net (WX5FWD radio desk, <a href="https://wx5fwd.org/cwamap" target="_blank" rel="noopener">repeater map</a>) · <b>phone</b> 817-429-2631 · <b>X</b> @NWSFortWorth · <b>Facebook</b> NWSDallasFortWorth · <b>mPing</b> app · <b>email/photos</b> sr-fwd.webmaster@noaa.gov'
  },
  EWX: {
    src: 'https://www.weather.gov/ewx/about',
    html: 'Send it yourself: social media with <b>#eWXspotter</b> (X @NWSSanAntonio, Facebook NWSSanAntonio) · <b>phone</b> (830) 629-0130 · <b>email</b> sr-ewx.webmaster@noaa.gov · <b>ham radio</b>: follow your local net\'s protocol'
  }
};
const HAIL_SIZES = [
  ['0.25', 'pea'], ['0.50', 'marble'], ['0.75', 'penny'], ['0.88', 'nickel'], ['1.00', 'quarter'], ['1.25', 'half dollar'],
  ['1.50', 'ping pong ball'], ['1.75', 'golf ball'], ['2.00', 'hen egg'], ['2.50', 'tennis ball'], ['2.75', 'baseball'],
  ['3.00', 'tea cup'], ['4.00', 'grapefruit'], ['4.50', 'softball']
];
const REPORT_TYPES = [
  ['tornado', 'Tornado'], ['funnel', 'Funnel cloud'], ['wallcloud', 'Wall cloud'], ['hail', 'Hail'],
  ['wind', 'Wind damage / gust'], ['flood', 'Flooding'], ['other', 'Other']
];

// ---------- State ----------
const sp = {
  ready: false, panel: null, body: null, chips: null,
  lsrLayer: null, lsrOn: localStorage.getItem(SPOT_KEYS.lsrOn) !== '0',
  lsrHours: Number(localStorage.getItem(SPOT_KEYS.lsrHours)) || 6,
  lsrStatus: 'idle', lsrCount: 0, lsrBreakdown: {}, lsrUpdated: null, lsrSeq: 0, lsrLastKey: '', lsrLastAt: 0,
  armed: localStorage.getItem(SPOT_KEYS.armed) !== '0', stormOnly: localStorage.getItem(SPOT_KEYS.stormOnly) === '1',
  audioCtx: null, audioUnlocked: false, sirenTimer: null, sirenStopAt: 0,
  hqLevel: null, realPoint: [], realPoly: [], drillPoint: [], drillPoly: [], covering: new Set(), alarmedKeys: new Set(), alarmSig: '',
  alarm: null, // { title, drill, acked, startedAt }
  lastTap: null, swReg: null
};

// ---------- Small helpers ----------
function spEl(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function spRegionOffice() { return getRegion().nwsOffice; }
function spFmtLocal(d) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'numeric', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(d);
}
function spFmtUtc(d) {
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}${p(d.getUTCMinutes())} UTC ${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}
function spHoursLabel(h) { return h >= 24 ? `${h / 24}D` : `${h}H`; }
async function spCopy(text, btn) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
    try { const ta = spEl('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (e2) {}
  }
  if (btn) { const t = btn.textContent; btn.textContent = ok ? 'COPIED ✓' : 'COPY FAILED: select the text'; setTimeout(() => { btn.textContent = t; }, 1800); }
  return ok;
}
// Point-in-polygon for GeoJSON (lng/lat), with holes
function spRingHas(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function spGeomHas(geom, lat, lng) {
  if (!geom) return false;
  const polyHas = rings => rings.length && spRingHas(rings[0], lng, lat) && !rings.slice(1).some(h => spRingHas(h, lng, lat));
  if (geom.type === 'Polygon') return polyHas(geom.coordinates || []);
  if (geom.type === 'MultiPolygon') return (geom.coordinates || []).some(polyHas);
  return false;
}

// ---------- Styles (own classes so nothing depends on Tailwind picking up JS-built markup) ----------
function spInjectStyles() {
  const css = `
  .sp-panel{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10px;color:#e2e8f0;background:rgba(7,11,18,.92);border:1px solid #334155;border-radius:8px;max-width:min(260px,calc(100vw - 40px));box-shadow:0 4px 14px rgba(0,0,0,.5)}
  .sp-head{display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding:4px 6px;cursor:pointer;user-select:none}
  .sp-title{font-weight:700;color:#facc15;letter-spacing:.05em}
  .sp-chip{padding:1px 5px;border-radius:4px;border:1px solid #334155;background:#0f172a;color:#cbd5e1;white-space:nowrap}
  .sp-chip.red{border-color:#ef4444;background:rgba(127,29,29,.6);color:#fecaca}
  .sp-chip.amber{border-color:#f59e0b;background:rgba(120,53,15,.45);color:#fde68a}
  .sp-chip.green{border-color:#10b981;background:rgba(6,78,59,.45);color:#a7f3d0}
  .sp-body{border-top:1px solid #1e293b;padding:6px;display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto}
  .sp-row{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
  .sp-btn{padding:2px 6px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;font:inherit;cursor:pointer}
  .sp-btn:hover{border-color:#22d3ee}
  .sp-btn.on{border-color:#10b981;background:rgba(6,78,59,.5);color:#a7f3d0}
  .sp-btn.warn{border-color:#ef4444;background:rgba(127,29,29,.55);color:#fecaca}
  .sp-muted{color:#94a3b8}
  .sp-err{color:#fca5a5}
  .sp-lsr-icon{display:flex;align-items:center;justify-content:center;border-radius:9999px;border:1.5px solid #fff;color:#fff;font:700 9px ui-monospace,monospace;box-shadow:0 0 3px rgba(0,0,0,.8)}
  .sp-alarm{position:fixed;top:8px;left:8px;right:8px;margin:0 auto;max-width:560px;z-index:10050;background:#7f1d1d;border:2px solid #f87171;border-radius:10px;padding:10px 12px;color:#fff;font-family:ui-monospace,monospace;box-shadow:0 8px 30px rgba(0,0,0,.6);animation:spPulse 1s infinite}
  .sp-alarm.drill{background:#713f12;border-color:#facc15}
  .sp-alarm.acked{animation:none;opacity:.92}
  .sp-alarm h3{margin:0 0 4px;font-size:14px;font-weight:800;letter-spacing:.03em}
  .sp-alarm .sp-ack{margin-top:8px;width:100%;padding:10px;font:800 14px ui-monospace,monospace;border-radius:8px;border:2px solid #fff;background:#fff;color:#7f1d1d;cursor:pointer}
  @keyframes spPulse{0%,100%{box-shadow:0 0 0 0 rgba(248,113,113,.7)}50%{box-shadow:0 0 0 8px rgba(248,113,113,0)}}
  .sp-modal-bg{position:fixed;inset:0;z-index:10040;background:rgba(2,6,12,.72);display:flex;align-items:flex-start;justify-content:center;padding:16px 8px;overflow-y:auto}
  .sp-modal{width:100%;max-width:440px;background:#0c1322;border:1px solid #334155;border-radius:10px;padding:12px;color:#e2e8f0;font-family:ui-monospace,monospace;font-size:12px;box-sizing:border-box}
  .sp-modal h3{margin:0 0 8px;font-size:13px;font-weight:800;color:#facc15}
  .sp-modal label{display:block;color:#94a3b8;font-size:10px;margin:6px 0 2px;text-transform:uppercase;letter-spacing:.05em}
  .sp-modal input,.sp-modal select,.sp-modal textarea{width:100%;box-sizing:border-box;background:#070b12;border:1px solid #334155;border-radius:6px;color:#e2e8f0;padding:6px;font:12px ui-monospace,monospace}
  .sp-modal textarea{resize:vertical}
  .sp-modal .sp-out{min-height:130px;color:#a7f3d0}
  .sp-grid2{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  .sp-note{font-size:10px;color:#94a3b8;line-height:1.45;margin-top:8px}
  .sp-note a{color:#67e8f9}
  .sp-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
  .sp-actions .sp-btn{padding:6px 10px;font-size:11px}
  @media (max-width:640px){.sp-panel{max-width:min(225px,calc(100vw - 40px))}.sp-body{max-height:170px}}
  .sp-popbtn{margin-top:6px;padding:3px 8px;border-radius:4px;border:1px solid #ca8a04;background:#facc15;color:#1c1917;font:700 11px ui-monospace,monospace;cursor:pointer}
  `;
  const s = spEl('style'); s.id = 'spotterStyles'; s.textContent = css; document.head.appendChild(s);
}

// ---------- Panel (Leaflet control, bottom-right of the radar map) ----------
function spInit() {
  if (sp.ready || typeof map === 'undefined' || !map) return sp.ready;
  sp.ready = true;
  spInjectStyles();
  sp.lsrLayer = L.layerGroup();
  if (sp.lsrOn) sp.lsrLayer.addTo(map);

  const Ctl = L.Control.extend({
    options: { position: 'bottomright' },
    onAdd() {
      const box = spEl('div', 'sp-panel leaflet-control'); box.id = 'spotterPanel';
      const head = spEl('div', 'sp-head'); head.id = 'spotterHead'; head.title = 'Spotter tools: storm reports, HQ alarm, report helper';
      head.innerHTML = '<span class="sp-title">SPOTTER</span><span id="spChips" class="sp-row"></span><span id="spCaret" class="sp-muted">▴</span>';
      head.onclick = e => { L.DomEvent.stop(e); spSetOpen(sp.body.style.display === 'none'); };
      const body = spEl('div', 'sp-body'); body.id = 'spotterBody';
      box.append(head, body);
      L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box);
      sp.panel = box; sp.body = body; sp.chips = head.querySelector('#spChips');
      return box;
    }
  });
  new Ctl().addTo(map);
  spRenderBody();
  spSetOpen(localStorage.getItem(SPOT_KEYS.open) === '1');
  spRenderChips();
  spUnlockAudioOnGesture();
  spRegisterServiceWorker();
  return true;
}
function spSetOpen(open) {
  sp.body.style.display = open ? '' : 'none';
  document.getElementById('spCaret').textContent = open ? '▾' : '▴';
  localStorage.setItem(SPOT_KEYS.open, open ? '1' : '0');
}
function spRenderChips() {
  if (!sp.chips) return;
  const lsr = sp.lsrStatus === 'error' ? '<span class="sp-chip amber" title="Storm reports could not be loaded">LSR ?</span>'
    : `<span class="sp-chip${sp.lsrCount ? ' green' : ''}" title="Local Storm Reports, last ${spHoursLabel(sp.lsrHours)}">LSR ${sp.lsrStatus === 'ok' ? sp.lsrCount : '…'}</span>`;
  let alarm;
  if (!sp.armed) alarm = '<span class="sp-chip" title="HQ alarm is off">🔕 OFF</span>';
  else if (!sp.audioUnlocked) alarm = '<span class="sp-chip amber" title="Browsers block sound until you interact with the page">🔇 CLICK TO ARM SOUND</span>';
  else alarm = '<span class="sp-chip green" title="HQ alarm armed">🔔 ARMED</span>';
  let hq = '';
  if (sp.alarm && !sp.alarm.acked) hq = `<span class="sp-chip red">${sp.alarm.drill ? 'DRILL' : 'WARNING @ HQ'}</span>`;
  else if (sp.covering.size) hq = '<span class="sp-chip red" title="Acknowledged">WARN @ HQ ✓</span>';
  else if (sp.hqLevel === 'UNKNOWN') hq = '<span class="sp-chip amber" title="Could not reach NWS; alarm cannot see warnings right now">ALERT STATUS UNKNOWN</span>';
  sp.chips.innerHTML = lsr + alarm + hq;
}
function spRenderBody() {
  if (!sp.body) return;
  const office = spRegionOffice();
  const notif = !('Notification' in window) ? 'N/A' : Notification.permission === 'granted' ? 'ON' : Notification.permission === 'denied' ? 'BLOCKED' : 'OFF';
  const bd = sp.lsrBreakdown, bdText = Object.keys(LSR_STYLE).filter(k => bd[k]).map(k => `${LSR_STYLE[k].letter}:${bd[k]}`).join(' · ') || 'none';
  let lsrLine;
  if (sp.lsrStatus === 'error') lsrLine = `<span class="sp-err">LSRs unavailable: couldn't reach Iowa Environmental Mesonet. Not the same as "no reports".</span>`;
  else if (sp.lsrStatus === 'ok') lsrLine = `<span class="sp-muted">${sp.lsrCount} report${sp.lsrCount === 1 ? '' : 's'} from NWS ${office}, last ${spHoursLabel(sp.lsrHours)} (${bdText}). Updated ${sp.lsrUpdated ? sp.lsrUpdated.toTimeString().slice(0, 5) : ''}.</span>`;
  else lsrLine = '<span class="sp-muted">Loading storm reports…</span>';
  let hqLine;
  if (sp.hqLevel === 'UNKNOWN') hqLine = '<span style="color:#fcd34d">Alert status at HQ unknown (NWS unreachable). The alarm can\'t see warnings until NWS answers.</span>';
  else if (sp.covering.size) hqLine = `<span class="sp-err">Warning covers HQ: ${escapeHtml([...sp.covering.values()].map(k => k.split('|')[1]).join(', '))}</span>`;
  else hqLine = `<span class="sp-muted">HQ status: ${escapeHtml(sp.hqLevel || 'waiting for NWS')}</span>`;
  sp.body.innerHTML = `
    <div class="sp-row"><b style="color:#67e8f9">STORM REPORTS</b>
      <button class="sp-btn ${sp.lsrOn ? 'on' : ''}" data-sp="lsr">${sp.lsrOn ? 'SHOW: ON' : 'SHOW: OFF'}</button>
      <button class="sp-btn" data-sp="hours" title="Time window (tap to change)">${spHoursLabel(sp.lsrHours)}</button>
      <button class="sp-btn" data-sp="lsrnow" title="Reload now">↻</button></div>
    <div>${lsrLine}</div>
    <div class="sp-row"><b style="color:#fca5a5">HQ ALARM</b>
      <button class="sp-btn ${sp.armed ? 'on' : ''}" data-sp="arm">${sp.armed ? 'ARMED' : 'DISARMED'}</button>
      <button class="sp-btn" data-sp="test" title="Play the alarm for 2 seconds">TEST</button>
      <button class="sp-btn ${notif === 'ON' ? 'on' : ''}" data-sp="notif" title="Pop-up notification when the alarm goes off">NOTIFY: ${notif}</button></div>
    <label class="sp-row sp-muted" style="cursor:pointer"><input type="checkbox" data-sp="stormonly" ${sp.stormOnly ? 'checked' : ''}> Only tornado / severe t-storm / flash flood / extreme wind warnings</label>
    <div>${hqLine}</div>
    <div class="sp-row"><b style="color:#facc15">REPORT</b>
      <button class="sp-btn" data-sp="report">NEW REPORT</button>
      <button class="sp-btn" data-sp="log">LOG (${spGetLog().length})</button></div>
    <div class="sp-muted">Tap the map, then "Make report here", or use GPS in the form.</div>`;
  sp.body.querySelectorAll('[data-sp]').forEach(el => {
    const act = el.getAttribute('data-sp');
    if (act === 'stormonly') { el.onclick = e => L.DomEvent.stopPropagation(e); el.parentElement.onclick = e => L.DomEvent.stopPropagation(e); }
    if (act === 'stormonly') el.onchange = () => { sp.stormOnly = el.checked; localStorage.setItem(SPOT_KEYS.stormOnly, el.checked ? '1' : '0'); spEvaluateAlarm(); };
    // Stop the click here: the panel re-renders, and Leaflet 1.9 decides "was this a map click?" by walking up
    // from the (now detached) button, so an unstopped click would also count as a map tap.
    else el.onclick = e => { L.DomEvent.stop(e); spAction(act); };
  });
}
function spAction(act) {
  if (act === 'lsr') {
    sp.lsrOn = !sp.lsrOn; localStorage.setItem(SPOT_KEYS.lsrOn, sp.lsrOn ? '1' : '0');
    if (sp.lsrOn) { sp.lsrLayer.addTo(map); spFetchLsrs(true); } else map.removeLayer(sp.lsrLayer);
  } else if (act === 'hours') {
    sp.lsrHours = LSR_WINDOWS[(LSR_WINDOWS.indexOf(sp.lsrHours) + 1) % LSR_WINDOWS.length] || 6;
    localStorage.setItem(SPOT_KEYS.lsrHours, String(sp.lsrHours)); spFetchLsrs(true);
  } else if (act === 'lsrnow') spFetchLsrs(true);
  else if (act === 'arm') {
    sp.armed = !sp.armed; localStorage.setItem(SPOT_KEYS.armed, sp.armed ? '1' : '0');
    if (!sp.armed) spStopSiren();
  } else if (act === 'test') {
    const ctx = spEnsureAudio();
    if (ctx) ctx.resume().then(() => { sp.audioUnlocked = ctx.state === 'running'; spStartSiren(2000); spRenderChips(); }).catch(() => {});
  }
  else if (act === 'notif') spAskNotifications();
  else if (act === 'report') spOpenReport(sp.lastTap || spHqPoint('HQ'));
  else if (act === 'log') spOpenLog();
  spRenderBody(); spRenderChips();
}

// ---------- 1. Local Storm Reports ----------
function spLsrKind(t) {
  t = String(t || '').toUpperCase();
  if (t.includes('FUNNEL')) return 'FUNNEL';
  if (t.includes('TORNADO') || t.includes('WATERSPOUT')) return 'TOR';
  if (t.includes('HAIL')) return 'HAIL';
  if (t.includes('WND') || t.includes('WIND') || t.includes('DOWNBURST')) return 'WIND';
  if (t.includes('FLOOD')) return 'FLOOD';
  return 'OTHER';
}
async function spFetchLsrs(force) {
  if (!spInit()) return;
  const office = spRegionOffice(), hours = sp.lsrHours, key = `${office}|${hours}`;
  if (!force && key === sp.lsrLastKey && Date.now() - sp.lsrLastAt < 20000) return; // startup fires sync + region:changed together
  sp.lsrLastKey = key; sp.lsrLastAt = Date.now();
  const seq = ++sp.lsrSeq, q = `geojson/lsr.geojson?wfos=${encodeURIComponent(office)}&hours=${hours}`;
  const urls = [`https://mesonet.agron.iastate.edu/${q}`]; // IEM allows cross-origin requests
  if (!isFileProtocol) urls.push(`/proxy/iem/${q}`);     // fallback through the Netlify proxy
  let data = null, lastErr = '';
  for (const u of urls) {
    try {
      const res = await fetchT(u, { cache: 'no-store' }, 12000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (!j || !Array.isArray(j.features)) throw new Error('unexpected response');
      data = j; break;
    } catch (e) { lastErr = e.name === 'AbortError' ? 'timed out' : e.message; }
  }
  if (seq !== sp.lsrSeq) return; // a newer request (region or window change) superseded this one
  sp.lsrLayer.clearLayers();
  if (!data) {
    sp.lsrStatus = 'error'; sp.lsrCount = 0; sp.lsrBreakdown = {};
    logDiag('ERR', 'LSR', `Storm reports unavailable for ${office}: ${lastErr}`);
  } else {
    const bd = {};
    // IEM has been seen ignoring the office filter and returning every US report (Dec 18, 2026, hours=12),
    // so keep only this office's reports here as well.
    const mine = data.features.filter(f => String(f.properties?.wfo || '').toUpperCase() === office);
    if (mine.length !== data.features.length) logDiag('WARN', 'LSR', `IEM returned ${data.features.length - mine.length} reports from other NWS offices; hidden`);
    mine.forEach(f => {
      const p = f.properties || {}, c = f.geometry?.coordinates;
      const lat = Number(p.lat ?? c?.[1]), lon = Number(p.lon ?? c?.[0]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      const kind = spLsrKind(p.typetext), st = LSR_STYLE[kind]; bd[kind] = (bd[kind] || 0) + 1;
      const size = st.letter.length > 1 ? 22 : 18;
      const icon = L.divIcon({ className: '', html: `<div class="sp-lsr-icon" style="width:${size}px;height:${size}px;background:${st.color}">${st.letter}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
      const t = p.valid ? new Date(p.valid) : null;
      const mag = p.magnitude !== undefined && p.magnitude !== null && p.magnitude !== '' && Number(p.magf) > 0.001 ? `${p.magnitude} ${p.unit || ''}` : '';
      const qual = { M: 'measured', E: 'estimated', U: 'unknown' }[p.qualifier] || '';
      const html = `<div style="max-width:250px;font-size:11px;line-height:1.4">
        <div style="font-weight:bold;color:${st.color}">${escapeHtml(p.typetext || 'Storm report')}${mag ? ` · ${escapeHtml(mag)}` : ''}${qual ? ` <span style="color:#94a3b8">(${qual})</span>` : ''}</div>
        <div>${t ? `${escapeHtml(spFmtLocal(t))} · ${escapeHtml(spFmtUtc(t))}` : 'time unknown'}</div>
        <div>${escapeHtml(p.city || '')}${p.county ? `, ${escapeHtml(p.county)} Co.` : ''} ${escapeHtml(p.st || p.state || '')}</div>
        <div style="color:#94a3b8">Source: ${escapeHtml(p.source || 'n/a')} · NWS ${escapeHtml(p.wfo || office)}</div>
        ${p.remark ? `<div style="margin-top:3px">${escapeHtml(p.remark)}</div>` : ''}</div>`;
      L.marker([lat, lon], { icon, zIndexOffset: kind === 'TOR' ? 600 : 400 }).bindPopup(html).bindTooltip(`${escapeHtml(st.label)}${mag ? ' ' + escapeHtml(mag) : ''}`, { direction: 'top' }).addTo(sp.lsrLayer);
    });
    sp.lsrStatus = 'ok'; sp.lsrBreakdown = bd; sp.lsrCount = Object.values(bd).reduce((a, b) => a + b, 0); sp.lsrUpdated = new Date();
    logDiag('OK', 'LSR', `${sp.lsrCount} storm reports from ${office}, last ${spHoursLabel(hours)}`);
  }
  spRenderBody(); spRenderChips();
}

// ---------- 2. HQ alarm ----------
const SP_STORM_EVENTS = /tornado|severe thunderstorm|flash flood|extreme wind|snow squall/i;
function spWarnKey(f) {
  const p = f?.properties || {};
  return `${p.id || p['@id'] || p.headline || 'x'}|${p.event || 'Warning'}`;
}
function spIsWarning(f) { const ev = f?.properties?.event || ''; return /warning/i.test(ev) && (!sp.stormOnly || SP_STORM_EVENTS.test(ev)); }
function spHqPolyHits(features) {
  const [lat, lng] = getRegion().hqCoords;
  return (features || []).filter(f => /warning/i.test(f?.properties?.event || '') && spGeomHas(f.geometry, lat, lng));
}
function spOnPoint({ level, features, drill }) {
  if (!spInit()) return;
  if (drill) { sp.drillPoint = level === 'DANGER' ? [{ properties: { id: 'DRILL', event: 'Tornado Warning' } }] : []; }
  else {
    sp.hqLevel = level;
    if (level !== 'UNKNOWN') sp.realPoint = (features || []).filter(f => /warning/i.test(f?.properties?.event || '')); // UNKNOWN: keep the last known state, never alarm on it
  }
  spEvaluateAlarm();
}
function spOnPolygons({ features, drill }) {
  if (!spInit()) return;
  if (drill) sp.drillPoly = spHqPolyHits(features).length ? [{ properties: { id: 'DRILL', event: 'Tornado Warning' } }] : [];
  else sp.realPoly = spHqPolyHits(features);
  spEvaluateAlarm();
}
function spEvaluateAlarm() {
  if (typeof drillActive !== 'undefined' && !drillActive) { sp.drillPoint = []; sp.drillPoly = []; }
  const now = new Map();
  [...sp.realPoint, ...sp.realPoly, ...sp.drillPoint, ...sp.drillPoly].filter(spIsWarning).forEach(f => {
    const k = spWarnKey(f), ev = k.split('|')[1];
    // The point check and the polygon check can describe the same warning; key by id, and collapse DRILL into one
    now.set(k.startsWith('DRILL') ? 'DRILL|Tornado Warning' : k, ev);
  });
  // Alarm once per warning: a key that already alarmed this session (even if acknowledged) never alarms again.
  // The drill key is forgotten when the drill ends, so the next drill alarms again.
  if (!now.has('DRILL|Tornado Warning')) sp.alarmedKeys.delete('DRILL|Tornado Warning');
  const fresh = [...now.keys()].filter(k => !sp.alarmedKeys.has(k));
  fresh.forEach(k => sp.alarmedKeys.add(k));
  sp.covering = new Set(now.keys());
  if (fresh.length) {
    const drill = fresh.every(k => k.startsWith('DRILL'));
    spRaiseAlarm(fresh.map(k => k.split('|')[1]), drill);
  } else if (!now.size && sp.alarm) spClearAlarm(); // warning expired or drill ended
  // Drill polygons arrive every 1.5s: only redraw the panel when something actually changed
  const sig = `${[...now.keys()].join(',')}|${sp.hqLevel}|${sp.alarm ? sp.alarm.acked : '-'}`;
  if (sig !== sp.alarmSig || fresh.length) { sp.alarmSig = sig; spRenderBody(); spRenderChips(); }
}
function spRaiseAlarm(events, drill) {
  if (!sp.armed) { logDiag('WARN', 'ALARM', `Warning covers HQ (${events.join(', ')}) but the alarm is disarmed`); return; }
  const reg = getRegion();
  sp.alarm = { title: `${drill ? 'DRILL: ' : ''}${[...new Set(events)].join(' + ')}`, drill, acked: false, startedAt: new Date() };
  logDiag('WARN', 'ALARM', `${drill ? 'DRILL ' : ''}HQ alarm: ${events.join(', ')} covers ${reg.hqLabel}`);
  spShowAlarmBanner();
  spStartSiren(180000); // sounds until acknowledged, max 3 minutes
  spNotify(`${drill ? 'DRILL: ' : ''}Warning at HQ`, `${sp.alarm.title} covers ${reg.hqLabel}`);
}
function spShowAlarmBanner() {
  let el = document.getElementById('spAlarm');
  if (!el) { el = spEl('div'); el.id = 'spAlarm'; el.setAttribute('role', 'alertdialog'); document.body.appendChild(el); }
  const a = sp.alarm, reg = getRegion();
  el.className = `sp-alarm${a.drill ? ' drill' : ''}${a.acked ? ' acked' : ''}`;
  const sound = !sp.armed ? 'Alarm sound is off.' : a.acked ? 'Silenced.' : sp.audioUnlocked ? 'Sounding.' : 'Sound blocked by the browser: tap anywhere on the page to hear it.';
  el.innerHTML = `<h3>⚠ ${escapeHtml(a.title.toUpperCase())}</h3>
    <div style="font-size:12px">${a.drill ? 'SIMULATED warning for drill practice. ' : ''}Covers HQ: ${escapeHtml(reg.hqLabel)} · ${escapeHtml(spFmtLocal(a.startedAt))}</div>
    <div id="spAlarmSound" style="font-size:11px;opacity:.85;margin-top:2px">${sound}</div>
    <button class="sp-ack" id="spAckBtn">${a.acked ? 'CLOSE' : 'ACKNOWLEDGE / SILENCE'}</button>`;
  el.querySelector('#spAckBtn').onclick = () => { if (sp.alarm.acked) { el.remove(); } else spAcknowledge(); };
}
function spAcknowledge() {
  if (!sp.alarm) return;
  sp.alarm.acked = true; spStopSiren();
  logDiag('INFO', 'ALARM', `Acknowledged: ${sp.alarm.title}`);
  spShowAlarmBanner(); spRenderChips();
}
function spClearAlarm() {
  spStopSiren(); sp.alarm = null;
  const el = document.getElementById('spAlarm'); if (el) el.remove();
}
// Web Audio siren: rising two-step warble, clearly different from the steady 1 kHz test tone in the audio deck
function spEnsureAudio() {
  try {
    sp.audioCtx = sp.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (sp.audioCtx.state === 'suspended') sp.audioCtx.resume();
    if (sp.audioCtx.state === 'running') sp.audioUnlocked = true;
  } catch (e) {}
  return sp.audioCtx;
}
function spUnlockAudioOnGesture() {
  const unlock = () => {
    const ctx = spEnsureAudio();
    const done = () => {
      sp.audioUnlocked = ctx && ctx.state === 'running';
      if (!sp.audioUnlocked) return;
      ['pointerdown', 'keydown', 'touchend'].forEach(ev => document.removeEventListener(ev, unlock, true));
      if (sp.alarm && !sp.alarm.acked && sp.armed) { spStartSiren(Math.max(5000, sp.sirenStopAt - Date.now())); spShowAlarmBanner(); }
      spRenderChips();
    };
    if (ctx && ctx.state !== 'running') ctx.resume().then(done).catch(() => {}); else done();
  };
  ['pointerdown', 'keydown', 'touchend'].forEach(ev => document.addEventListener(ev, unlock, true));
}
function spBurst(ctx, t0) {
  // three 0.22s sweeps 650->1300 Hz, sawtooth through a lowpass, then a gap
  for (let i = 0; i < 3; i++) {
    const t = t0 + i * 0.3, osc = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    osc.type = 'sawtooth'; lp.type = 'lowpass'; lp.frequency.value = 2400;
    osc.frequency.setValueAtTime(650, t); osc.frequency.exponentialRampToValueAtTime(1300, t + 0.22);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(lp); lp.connect(g); g.connect(ctx.destination); osc.start(t); osc.stop(t + 0.26);
  }
}
function spStartSiren(ms) {
  spStopSiren();
  sp.sirenStopAt = Date.now() + ms;
  const ctx = sp.audioCtx;
  if (!ctx || ctx.state !== 'running') return; // locked until a user gesture; spUnlockAudioOnGesture restarts it
  const tick = () => {
    if (Date.now() > sp.sirenStopAt) { spStopSiren(); return; }
    spBurst(ctx, ctx.currentTime + 0.02);
  };
  tick(); sp.sirenTimer = setInterval(tick, 1400);
}
function spStopSiren() { clearInterval(sp.sirenTimer); sp.sirenTimer = null; }
async function spAskNotifications() {
  if (!('Notification' in window)) { alert('This browser does not support notifications.'); return; }
  if (Notification.permission === 'denied') { alert('Notifications are blocked for this site. Allow them in the browser\'s site settings, then try again.'); return; }
  try { await Notification.requestPermission(); } catch (e) {}
  spRenderBody();
}
async function spNotify(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body, tag: 'skywarn-hq-alarm', renotify: true, requireInteraction: true, icon: 'icons/icon-192.png' };
  try {
    const reg = sp.swReg || (navigator.serviceWorker && await navigator.serviceWorker.getRegistration());
    if (reg && reg.showNotification) { await reg.showNotification(title, opts); return; }
  } catch (e) {}
  try { new Notification(title, opts); } catch (e) { logDiag('WARN', 'ALARM', `Notification failed: ${e.message}`); }
}

// ---------- 3. Spotter report helper ----------
function spRefPlace() {
  const reg = getRegion(), saved = localStorage.getItem(SPOT_KEYS.ref + reg.id);
  if (saved) return saved;
  if (reg.id === 'ATX' && /San Marcos \/ Austin/.test(reg.hqLabel)) return 'San Marcos'; // default ATX HQ point is San Marcos
  return reg.hqLabel.replace(/,\s*TX$/i, '');
}
function spHqPoint(src) { const [lat, lng] = getRegion().hqCoords; return { lat, lng, dist: 0, compass: '', src }; }
function spPlaceText(pt) {
  const ref = spRefPlace();
  return pt.dist < 0.1 ? `In ${ref}` : `${pt.dist.toFixed(1)} mi ${pt.compass} of ${ref}`;
}
function spOnTap({ lat, lng, dist, compass }) {
  if (!spInit()) return;
  sp.lastTap = { lat, lng, dist, compass, src: 'map' };
  if (map.getSize().x < 600 && sp.body && sp.body.style.display !== 'none') spSetOpen(false); // phone: get the panel out of the way
  // Add a "Make report here" button to the tap popup that map.js just opened
  try {
    if (typeof etaMarker !== 'undefined' && etaMarker && etaMarker.getPopup()) {
      const pop = etaMarker.getPopup(), orig = pop.getContent();
      const div = spEl('div', '', typeof orig === 'string' ? orig : '');
      const b = spEl('button', 'sp-popbtn', '📝 Make report here');
      b.onclick = ev => { ev.stopPropagation(); spOpenReport({ lat, lng, dist, compass, src: 'map' }); };
      div.appendChild(spEl('br')); div.appendChild(b);
      pop.setContent(div);
    }
  } catch (e) { logDiag('WARN', 'SPOTTER', `Could not add report button to tap popup: ${e.message}`); }
}
function spGetLog() { try { return JSON.parse(localStorage.getItem(SPOT_KEYS.log) || '[]'); } catch (e) { return []; } }
function spSaveLog(list) { localStorage.setItem(SPOT_KEYS.log, JSON.stringify(list.slice(0, 50))); }
function spCloseModal() { const m = document.getElementById('spModal'); if (m) m.remove(); }
function spModal(innerHtml) {
  spCloseModal();
  const bg = spEl('div', 'sp-modal-bg'); bg.id = 'spModal';
  const box = spEl('div', 'sp-modal', innerHtml);
  bg.appendChild(box);
  bg.addEventListener('click', e => { if (e.target === bg) spCloseModal(); });
  document.body.appendChild(bg);
  return box;
}
function spOpenReport(pt) {
  const office = spRegionOffice(), ch = SPOT_CHANNELS[office];
  const box = spModal(`
    <h3>📝 SPOTTER REPORT · NWS ${escapeHtml(office)}</h3>
    <div class="sp-grid2">
      <div><label>Report type</label><select id="spType">${REPORT_TYPES.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>
      <div><label>Observed</label><select id="spAgo"><option value="0">Now</option><option value="5">5 min ago</option><option value="10">10 min ago</option><option value="15">15 min ago</option><option value="30">30 min ago</option><option value="60">1 hour ago</option></select></div>
    </div>
    <div id="spExtra"></div>
    <label>Location</label><input id="spPlace">
    <div class="sp-row" style="margin-top:4px"><span id="spLatLon" class="sp-muted"></span><button class="sp-btn" id="spGps" type="button">📍 USE MY GPS</button></div>
    <label>Remarks</label><textarea id="spRemarks" rows="2" placeholder="What you see, direction of motion, damage, injuries"></textarea>
    <label>Your name / call sign (saved on this device)</label><input id="spWho" placeholder="optional">
    <label>Ready to copy (nothing is sent)</label><textarea id="spOut" class="sp-out" rows="7" readonly></textarea>
    <div class="sp-actions"><button class="sp-btn on" id="spCopy">COPY REPORT</button><button class="sp-btn" id="spSave">SAVE TO LOG</button><button class="sp-btn" id="spClose">CLOSE</button></div>
    <div class="sp-note">${ch ? `${ch.html}. <a href="${ch.src}" target="_blank" rel="noopener">Source</a> (checked Dec 2026).` : 'Send it through your NWS office\'s reporting channels.'} This console never sends reports by itself.</div>`);
  const $ = id => box.querySelector('#' + id);
  let point = { ...pt };
  const setPoint = p => { point = p; $('spPlace').value = spPlaceText(p); $('spLatLon').textContent = `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}${p.src === 'gps' ? ' (GPS)' : p.src === 'HQ' ? ' (HQ)' : ''}`; build(); };
  const extra = () => {
    const t = $('spType').value, ex = $('spExtra');
    if (t === 'hail') ex.innerHTML = `<div class="sp-grid2"><div><label>Hail size</label><select id="spHail">${HAIL_SIZES.map(([v, n]) => `<option value="${v}" ${v === '1.00' ? 'selected' : ''}>${v} in (${n})</option>`).join('')}</select></div><div><label>How</label><select id="spHow"><option>Estimated</option><option>Measured</option></select></div></div>`;
    else if (t === 'wind') ex.innerHTML = `<div class="sp-grid2"><div><label>Gust mph (blank if unknown)</label><input id="spGust" type="number" min="0" max="250" inputmode="numeric"></div><div><label>How</label><select id="spHow"><option>Estimated</option><option>Measured</option></select></div></div><label>Damage</label><input id="spDamage" placeholder="e.g. 6-inch limbs down, power lines down">`;
    else if (t === 'wallcloud') ex.innerHTML = `<label class="sp-row" style="text-transform:none"><input type="checkbox" id="spRot" style="width:auto"> Persistent rotation</label>`;
    else if (t === 'flood') ex.innerHTML = `<label>What's flooding</label><input id="spFlood" placeholder="e.g. water over road 1 ft deep, road closed">`;
    else ex.innerHTML = '';
    ex.querySelectorAll('input,select').forEach(i => { i.oninput = build; i.onchange = build; });
  };
  const build = () => {
    const t = $('spType').value, v = id => ($('' + id)?.value || '').trim();
    const when = new Date(Date.now() - Number($('spAgo').value) * 60000);
    let ev = REPORT_TYPES.find(r => r[0] === t)[1].toUpperCase();
    if (t === 'hail') { const h = HAIL_SIZES.find(x => x[0] === v('spHail')); ev = `HAIL ${h[0]} IN (${h[1].toUpperCase()}), ${v('spHow').toUpperCase()}`; }
    if (t === 'wind') ev = `${v('spGust') ? `WIND GUST ${v('spGust')} MPH, ${v('spHow').toUpperCase()}` : 'WIND DAMAGE'}${v('spDamage') ? `: ${v('spDamage')}` : ''}`;
    if (t === 'wallcloud') ev = $('spRot')?.checked ? 'WALL CLOUD WITH PERSISTENT ROTATION' : 'WALL CLOUD (NO ROTATION OBSERVED)';
    if (t === 'flood') ev = `FLOODING${v('spFlood') ? `: ${v('spFlood')}` : ''}`;
    if (t === 'tornado') ev = 'TORNADO';
    const lines = [
      `SPOTTER REPORT: ${ev}`,
      `TIME: ${spFmtLocal(when)} (${spFmtUtc(when)})${Number($('spAgo').value) ? ' [observed earlier]' : ''}`,
      `LOCATION: ${v('spPlace')}`,
      `LAT/LON: ${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`
    ];
    if (v('spRemarks')) lines.push(`REMARKS: ${v('spRemarks')}`);
    if (v('spWho')) lines.push(`SPOTTER: ${v('spWho')}`);
    $('spOut').value = lines.join('\n');
  };
  $('spType').onchange = () => { extra(); build(); };
  ['spAgo', 'spPlace', 'spRemarks', 'spWho'].forEach(id => { $(id).oninput = build; $(id).onchange = build; });
  $('spWho').value = localStorage.getItem(SPOT_KEYS.who) || '';
  $('spWho').addEventListener('change', () => localStorage.setItem(SPOT_KEYS.who, $('spWho').value.trim()));
  $('spGps').onclick = () => {
    const b = $('spGps');
    if (!navigator.geolocation) { b.textContent = 'GPS N/A'; return; }
    b.textContent = 'LOCATING…';
    navigator.geolocation.getCurrentPosition(pos => {
      const [hl, hn] = getRegion().hqCoords, { latitude: la, longitude: lo } = pos.coords;
      const { dist, compass } = haversineMilesAndBearing(hl, hn, la, lo);
      setPoint({ lat: la, lng: lo, dist, compass, src: 'gps' }); b.textContent = '📍 USE MY GPS';
    }, err => { b.textContent = 'GPS FAILED'; logDiag('WARN', 'SPOTTER', `GPS: ${err.message}`); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  };
  $('spCopy').onclick = () => { build(); spCopy($('spOut').value, $('spCopy')); };
  $('spSave').onclick = () => {
    build(); const list = spGetLog(); list.unshift({ at: new Date().toISOString(), text: $('spOut').value }); spSaveLog(list);
    $('spSave').textContent = 'SAVED ✓'; spRenderBody();
  };
  $('spClose').onclick = spCloseModal;
  extra(); setPoint(point);
}
function spOpenLog() {
  const list = spGetLog();
  const box = spModal(`
    <h3>🗒 MY SPOTTER REPORTS (${list.length})</h3>
    <div class="sp-muted" style="font-size:10px">Saved in this browser only. Newest first, up to 50.</div>
    <textarea id="spLogText" rows="12" readonly style="margin-top:6px">${escapeHtml(list.map(r => r.text).join('\n\n----\n\n') || 'No saved reports yet.')}</textarea>
    <div class="sp-actions"><button class="sp-btn on" id="spLogCopy">COPY ALL</button><button class="sp-btn warn" id="spLogClear">CLEAR LOG</button><button class="sp-btn" id="spLogClose">CLOSE</button></div>
    <h3 style="margin-top:12px">📱 INSTALLED APP (PWA)</h3>
    <div id="spPwa" class="sp-muted" style="font-size:10px;line-height:1.5">Checking…</div>`);
  box.querySelector('#spLogCopy').onclick = e => spCopy(box.querySelector('#spLogText').value, e.target);
  box.querySelector('#spLogClear').onclick = () => {
    if (!list.length || !confirm(`Delete all ${list.length} saved reports from this browser? This can't be undone.`)) return;
    spSaveLog([]); spRenderBody(); spOpenLog();
  };
  box.querySelector('#spLogClose').onclick = spCloseModal;
  spPwaStatus(box.querySelector('#spPwa'));
}

// ---------- 4. PWA: service worker registration and a readout of exactly what it cached ----------
function spRegisterServiceWorker() {
  if (!('serviceWorker' in navigator) || isFileProtocol || !window.isSecureContext) return;
  navigator.serviceWorker.register('sw.js').then(reg => { sp.swReg = reg; logDiag('OK', 'PWA', `Service worker registered (scope ${reg.scope})`); })
    .catch(e => logDiag('WARN', 'PWA', `Service worker not registered: ${e.message}`));
}
async function spPwaStatus(el) {
  if (!el) return;
  if (!('serviceWorker' in navigator)) { el.textContent = 'This browser does not support installable apps.'; return; }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const state = reg ? (reg.active ? 'active' : reg.installing ? 'installing' : 'waiting') : 'not registered';
    let lines = [`Service worker: ${state}${navigator.serviceWorker.controller ? ', controlling this page' : ''}`];
    if (window.caches) {
      for (const name of await caches.keys()) {
        const keys = await (await caches.open(name)).keys();
        lines.push(`Cache "${name}" holds ${keys.length} app-shell file${keys.length === 1 ? '' : 's'}:`);
        keys.forEach(r => lines.push('· ' + new URL(r.url).pathname));
      }
    }
    lines.push('Weather data, alerts, radar, proxied feeds and media are never cached.');
    el.innerHTML = lines.map(escapeHtml).join('<br>');
  } catch (e) { el.textContent = `Could not read app status: ${e.message}`; }
}

// ---------- Wiring ----------
// Surface uncaught script errors in the diagnostics drawer, so they're visible without dev tools.
window.addEventListener('error', e => { try { logDiag('ERR', 'JS', `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`); } catch (x) {} });
bus.on('sync', () => spFetchLsrs(false));
bus.on('region:changed', () => {
  if (!spInit()) return;
  sp.lastTap = null; sp.realPoint = []; sp.realPoly = []; sp.covering = new Set(); sp.hqLevel = null;
  if (sp.alarm) spClearAlarm(); // a new HQ means old coverage no longer applies; the next NWS check re-evaluates
  spFetchLsrs(false); // the sync that switchRegion just ran has usually fetched the new office already
  spRenderBody(); spRenderChips();
});
bus.on('map:tap', spOnTap);
bus.on('alerts:point', spOnPoint);
bus.on('alerts:polygons', spOnPolygons);
bus.on('app:ready', () => { spInit(); spRenderBody(); spRenderChips(); });
