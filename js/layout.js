// SKYWARN Console: layout.js
// Phase 3 (mix and match): which panels and sources show, presets (built-in and saved), and the phone layout.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.
//
// How it fits together
//   - Panels are the <section data-panel="..."> blocks in index.html; LAYOUT_PANELS in config.js lists them.
//   - Sources are the lines in SOURCES (config.js). Hiding one rebuilds the region lists with applySourceLists().
//   - Everything is saved in this browser only (localStorage). With nothing saved, the page looks as it always has.
//   - Below 768px wide, the page switches to the phone layout: radar first, a tab bar for the rest, cams load on tap.
//   - Hidden panels don't load heavy media: TV is stopped, audio is stopped, and cam images/iframes are held back.

const LAYOUT_STORE_KEY = 'skywarn_layout_v1';
const LAYOUT_PRESETS_STORE_KEY = 'skywarn_layout_presets_v1';
const PHONE_QUERY = window.matchMedia('(max-width: 767.98px)');

let layoutState = loadLayoutState();
let phoneTab = 'radar';
let camsLoadedOnPhone = false;
let layoutPanelWasOn = {};

// Build the region source lists without the hidden ones before anything renders (app.js renders on DOMContentLoaded).
applySourceLists(layoutState.hidden);

// ---------- saved state ----------
function readStoredJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
}
function writeStoredJson(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
}
function defaultLayoutState() {
  const panels = {};
  LAYOUT_PANELS.forEach(p => { panels[p.id] = true; });
  return { panels, hidden: [], preset: 'default' };
}
function cleanLayoutState(raw) {
  const st = defaultLayoutState();
  if (!raw || typeof raw !== 'object') return st;
  if (raw.panels && typeof raw.panels === 'object') LAYOUT_PANELS.forEach(p => { if (raw.panels[p.id] === false) st.panels[p.id] = false; });
  if (Array.isArray(raw.hidden)) st.hidden = raw.hidden.filter(id => SOURCES.some(s => s.id === id));
  if (typeof raw.preset === 'string') st.preset = raw.preset;
  return st;
}
function loadLayoutState() { return cleanLayoutState(readStoredJson(LAYOUT_STORE_KEY)); }
function saveLayoutState() { writeStoredJson(LAYOUT_STORE_KEY, layoutState); }
function loadCustomPresets() {
  const raw = readStoredJson(LAYOUT_PRESETS_STORE_KEY);
  return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
}
function isPanelOn(id) { return layoutState.panels[id] !== false; }
function isSourceShown(id) { return !layoutState.hidden.includes(id); }

// ---------- applying a new state ----------
// Swap in a new state: refresh any sources that changed, then show/hide panels.
function setLayoutState(next) {
  const before = new Set(layoutState.hidden), after = new Set(next.hidden);
  const changedKinds = new Set(SOURCES.filter(s => before.has(s.id) !== after.has(s.id)).map(s => s.kind));
  // Stop audio before the audio list is rebuilt, or a playing stream would be orphaned.
  if (changedKinds.has('radio') || changedKinds.has('repeater')) stopEveryAudioStream();
  layoutState = next;
  saveLayoutState();
  refreshSources(changedKinds);
  applyLayout();
  renderLayoutDrawer();
}
function refreshSources(kinds) {
  if (!kinds.size) return;
  applySourceLists(layoutState.hidden);
  if (kinds.has('tv') || kinds.has('wx247') || kinds.has('chaser')) { renderLocalTvButtons(); renderPaneOneRows(); }
  if (kinds.has('radio') || kinds.has('repeater')) buildAudioMatrix();
  if (kinds.has('news')) fetchLocalNews();
}
function stopEveryAudioStream() {
  try { stopAllAudio(); } catch (e) {}
  Object.keys(audioElements).forEach(id => { const a = audioElements[id]; if (a && a.src) { a.pause(); a.removeAttribute('src'); a.load(); } });
}

// ---------- Pane 1 rows from SOURCES ----------
function renderSourceRow(containerId, kind) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const meta = SOURCE_KINDS[kind];
  const items = SOURCES.filter(s => s.kind === kind && sourceInRegion(s, currentRegionId) && isSourceShown(s.id));
  el.innerHTML = `<span class="text-[9px] font-mono-tech ${meta.rowLabelClass} font-bold mr-0.5">${meta.rowLabel}</span>` +
    items.map(s => `<button onclick="dockChannelLatest('${escapeHtml(s.id)}')" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border ${s.style || meta.btnStyle}">▶ ${escapeHtml(s.label)}</button>`).join('');
  el.hidden = items.length === 0;
  paintLiveDots();
}
function renderPaneOneRows() {
  renderSourceRow('wxNetBtnBar', 'wx247');
  renderSourceRow('chaserBtnBar', 'chaser');
  // The LIVE TV row is drawn by media.js; just hide it when every station in it is hidden.
  const tvBar = document.getElementById('localTvBtnBar');
  if (tvBar) tvBar.hidden = getRegion().tvButtons.length === 0;
}

// ---------- show/hide panels, phone tabs ----------
function panelTab(id) { const p = LAYOUT_PANELS.find(x => x.id === id); return p ? p.tab : 'radar'; }
function tabHasPanels(tab) { return LAYOUT_PANELS.some(p => p.tab === tab && isPanelOn(p.id)); }
function applyLayout() {
  const phone = PHONE_QUERY.matches;
  document.body.classList.toggle('is-phone', phone);
  if (phone && !tabHasPanels(phoneTab)) phoneTab = (PHONE_TABS.find(t => tabHasPanels(t.id)) || PHONE_TABS[0]).id;

  document.querySelectorAll('[data-panel]').forEach(el => {
    const id = el.dataset.panel, on = isPanelOn(id);
    el.hidden = !(on && (!phone || panelTab(id) === phoneTab));
  });

  // Desktop columns: when one side has nothing switched on, the other side takes the full width.
  const leftOn = ['radar', 'metars', 'telemetry', 'solar'].some(isPanelOn), rightOn = ['tv', 'cams'].some(isPanelOn);
  const colL = document.getElementById('colLeft'), colR = document.getElementById('colRight');
  colL.hidden = !leftOn || (phone && !Array.from(colL.querySelectorAll('[data-panel]')).some(e => !e.hidden));
  colR.hidden = !rightOn || (phone && !Array.from(colR.querySelectorAll('[data-panel]')).some(e => !e.hidden));
  colL.classList.toggle('lay-span-full', !rightOn);
  colR.classList.toggle('lay-span-full', !leftOn);

  // Heavy media in panels that were just switched off
  if (layoutPanelWasOn.tv !== false && !isPanelOn('tv') && typeof unloadVideo === 'function') unloadVideo();
  if (layoutPanelWasOn.audio !== false && !isPanelOn('audio')) stopEveryAudioStream();
  LAYOUT_PANELS.forEach(p => { layoutPanelWasOn[p.id] = isPanelOn(p.id); });

  applyCamsGate(phone);
  renderPhoneTabBar(phone);
  sizePhoneMap();
}
// Phone: the map fills the screen between the top of the page and the tab bar, and never drops below 60% of it.
function sizePhoneMap() {
  const m = document.getElementById('radarMap');
  if (!m) return;
  if (!PHONE_QUERY.matches) { m.style.height = ''; }
  else if (!m.closest('[data-panel]').hidden) {
    const top = m.getBoundingClientRect().top + window.scrollY;
    const bar = document.getElementById('phoneTabBar').getBoundingClientRect().height || 60;
    const fit = window.innerHeight - top - bar;
    m.style.height = `${Math.round(Math.max(window.innerHeight * 0.6, fit))}px`;
  }
  // Leaflet needs to re-measure after its box was hidden or resized
  setTimeout(() => { if (typeof map !== 'undefined' && map) map.invalidateSize(); }, 60);
}
function renderPhoneTabBar(phone) {
  const bar = document.getElementById('phoneTabBar');
  if (!phone) { bar.innerHTML = ''; return; }
  const tabs = PHONE_TABS.filter(t => tabHasPanels(t.id));
  bar.style.gridTemplateColumns = `repeat(${Math.max(1, tabs.length)}, minmax(0, 1fr))`;
  bar.innerHTML = tabs.map(t => {
    const on = t.id === phoneTab;
    const alert = t.id === 'cams' && warningCamsActive && !on;
    return `<button onclick="showPhoneTab('${t.id}')" aria-pressed="${on}" class="relative flex flex-col items-center justify-center gap-0.5 font-mono-tech text-[10px] font-bold ${on ? 'text-cyan-200 bg-cyan-950/50 border-t-2 border-cyan-400' : 'text-slate-400 border-t-2 border-transparent'}"><span class="text-base leading-none">${t.icon}</span>${t.label}${alert ? '<span class="absolute top-1 right-[22%] w-2 h-2 rounded-full bg-red-500 animate-pulse" title="Cameras are showing a warning area"></span>' : ''}</button>`;
  }).join('');
}
// Phone: when a warning polygon makes the camera wall follow a storm (js/cams.js), flag the CAMS tab.
let warningCamsActive = false;
bus.on('alerts:polygons', ({ features }) => {
  const now = (features || []).some(f => /warning/i.test(f?.properties?.event || ''));
  if (now === warningCamsActive) return;
  warningCamsActive = now;
  const bar = document.getElementById('phoneTabBar');
  if (bar && bar.innerHTML) renderPhoneTabBar(true);
});
function showPhoneTab(tab) {
  phoneTab = tab;
  applyLayout();
  window.scrollTo(0, 0);
}

// ---------- cams: hold back images and iframes while the pane is hidden or not yet loaded on a phone ----------
let camsGateOn = false, camsGateObserver = null;
function holdMedia(el) {
  if (!/^(IMG|IFRAME|VIDEO|SOURCE)$/.test(el.tagName)) return;
  const src = el.getAttribute('src');
  if (!src || src.startsWith('blob:')) return;
  el.setAttribute('data-lay-src', src);
  el.removeAttribute('src');
  if (el.tagName === 'VIDEO') { try { el.pause(); el.load(); } catch (e) {} }
}
function holdAllMedia(root) { root.querySelectorAll('img[src], iframe[src], video[src], source[src]').forEach(holdMedia); }
function releaseAllMedia(root) {
  root.querySelectorAll('[data-lay-src]').forEach(el => {
    const src = el.getAttribute('data-lay-src');
    el.removeAttribute('data-lay-src');
    if (!el.getAttribute('src')) {
      // Cam snapshots get a fresh cache-buster so they don't show an old frame
      el.setAttribute('src', el.hasAttribute('data-live-cam-src') && typeof cacheBustUrl === 'function' ? cacheBustUrl(el.getAttribute('data-live-cam-src')) : src);
    }
  });
}
function applyCamsGate(phone) {
  const pane = document.getElementById('panelCams'), gate = document.getElementById('camsPhoneGate');
  if (!pane) return;
  const section = pane.querySelector('section');
  const phoneHold = phone && !camsLoadedOnPhone && isPanelOn('cams');
  const hold = !isPanelOn('cams') || phoneHold;
  gate.hidden = !phoneHold;
  if (phoneHold && !gate.innerHTML) {
    gate.innerHTML = `<div class="rounded-xl border border-cyan-500/35 bg-[#0c1322] p-4 text-center space-y-2">
      <div class="text-xs font-mono-tech font-bold uppercase tracking-wider text-cyan-300">📷 Live cams are off on the phone</div>
      <p class="text-[11px] text-slate-400">They use a lot of data. Nothing loads until you ask.</p>
      <button onclick="loadCamsOnPhone()" class="px-4 py-2 text-xs font-mono-tech font-bold rounded border border-cyan-500/50 bg-cyan-950/50 text-cyan-200">LOAD CAMS</button></div>`;
  }
  if (section) section.hidden = phoneHold;
  if (hold === camsGateOn) return;
  camsGateOn = hold;
  if (!camsGateObserver) {
    camsGateObserver = new MutationObserver(muts => {
      if (!camsGateOn) return;
      muts.forEach(m => {
        if (m.type === 'attributes') holdMedia(m.target);
        else m.addedNodes.forEach(n => { if (n.nodeType === 1) { holdMedia(n); holdAllMedia(n); } });
      });
    });
    camsGateObserver.observe(pane, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
  }
  if (hold) holdAllMedia(pane); else releaseAllMedia(pane);
}
function loadCamsOnPhone() {
  camsLoadedOnPhone = true;
  applyLayout();
}

// ---------- the LAYOUT drawer ----------
function escAttr(str) { return escapeHtml(str).replace(/"/g, '&quot;'); }
function openLayoutDrawer() {
  renderLayoutDrawer();
  document.getElementById('layoutDrawer').hidden = false;
}
function closeLayoutDrawer() { document.getElementById('layoutDrawer').hidden = true; }
function layoutCheckbox(checked, onchange, label, extra = '') {
  return `<label class="lay-drawer-row text-[12px] text-slate-200"><input type="checkbox" ${checked ? 'checked' : ''} onchange="${onchange}" class="accent-cyan-400 shrink-0" /><span class="flex-1">${label}</span>${extra}</label>`;
}
function renderLayoutDrawer() {
  const el = document.getElementById('layoutDrawer');
  if (!el) return;
  const custom = loadCustomPresets();
  const btn = 'px-2.5 py-2 text-[11px] font-mono-tech font-bold rounded border transition';
  const presetBtn = (id, label, title, isCustom) => {
    const on = layoutState.preset === id;
    return `<button data-preset="${escAttr(id)}" onclick="applyLayoutPreset(this.dataset.preset)" title="${escAttr(title || '')}" class="${btn} ${on ? 'border-cyan-400 bg-cyan-950/60 text-cyan-100' : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/60'} ${isCustom ? 'flex-1 text-left' : ''}">${escapeHtml(label)}</button>`;
  };
  const regionChip = s => s.region === 'ALL' ? '' : `<span class="text-[9px] font-mono-tech px-1 rounded ${s.region === currentRegionId ? 'bg-cyan-500/15 text-cyan-300' : 'bg-slate-800 text-slate-500'}">${s.region}</span>`;
  const kindBlocks = Object.keys(SOURCE_KINDS).map(kind => {
    const list = SOURCES.filter(s => s.kind === kind);
    if (!list.length) return '';
    return `<div class="space-y-0.5"><div class="text-[10px] font-mono-tech font-bold uppercase text-slate-400 pt-1">${escapeHtml(SOURCE_KINDS[kind].title)}</div>` +
      list.map(s => layoutCheckbox(isSourceShown(s.id), `toggleLayoutSource('${s.id}', this.checked)`, escapeHtml(s.label) + (s.note ? ` <span class="text-slate-500">${escapeHtml(s.note)}</span>` : ''), regionChip(s))).join('') + '</div>';
  }).join('');
  const customNames = Object.keys(custom);
  el.innerHTML = `
    <div onclick="closeLayoutDrawer()" class="absolute inset-0 bg-black/60"></div>
    <aside class="absolute top-0 right-0 h-full w-full sm:w-[380px] bg-[#0a101c] border-l border-slate-700 overflow-y-auto custom-scroll p-3 space-y-4 text-slate-200">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-mono-tech font-bold uppercase tracking-wider text-cyan-300">⚙ Layout</h2>
        <button onclick="closeLayoutDrawer()" class="${btn} border-slate-700 text-slate-300 hover:text-red-300">✕ CLOSE</button>
      </div>
      <p class="text-[11px] text-slate-400">Pick what shows. Saved in this browser only.</p>

      <section class="space-y-1.5">
        <div class="text-[11px] font-mono-tech font-bold uppercase text-amber-300">Presets</div>
        <div class="grid grid-cols-2 gap-1.5">${LAYOUT_PRESETS.map(p => presetBtn(p.id, p.label, p.note, false)).join('')}</div>
        <p class="text-[10px] text-slate-500">${escapeHtml((LAYOUT_PRESETS.find(p => p.id === layoutState.preset) || {}).note || (layoutState.preset.startsWith('custom:') ? 'Your saved layout.' : 'Your own mix (not saved as a preset yet).'))}</p>
        ${customNames.length ? `<div class="space-y-1">${customNames.map(n => `<div class="flex items-center gap-1.5">${presetBtn('custom:' + n, n, 'Your saved layout', true)}<button data-preset="${escAttr(n)}" onclick="deleteLayoutPreset(this.dataset.preset)" title="Delete this saved layout" class="${btn} border-slate-700 text-slate-400 hover:text-red-300">✕</button></div>`).join('')}</div>` : ''}
        <button onclick="saveLayoutPreset()" class="${btn} w-full border-emerald-500/50 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50">＋ SAVE CURRENT AS A PRESET</button>
      </section>

      <section class="space-y-0.5">
        <div class="text-[11px] font-mono-tech font-bold uppercase text-amber-300">Panels</div>
        ${LAYOUT_PANELS.map(p => layoutCheckbox(isPanelOn(p.id), `toggleLayoutPanel('${p.id}', this.checked)`, escapeHtml(p.label))).join('')}
      </section>

      <section class="space-y-1">
        <div class="text-[11px] font-mono-tech font-bold uppercase text-amber-300">Sources</div>
        <p class="text-[10px] text-slate-500">Unchecked sources drop off their row. Tags show the region a source belongs to.</p>
        ${kindBlocks}
      </section>

      <section class="lay-phone-only space-y-1.5">
        <div class="text-[11px] font-mono-tech font-bold uppercase text-amber-300 block">More controls</div>
        <div class="flex flex-wrap gap-1.5">
          <button onclick="toggleDrillMode(); renderLayoutDrawer()" class="${btn} border-amber-500/50 bg-amber-950/40 text-amber-300">${escapeHtml(document.getElementById('drillToggle').textContent.trim())}</button>
          <button onclick="toggleProxyMode(); renderLayoutDrawer()" class="${btn} border-slate-700 bg-slate-900 text-slate-300">${escapeHtml(document.getElementById('proxyToggle').textContent.trim())}</button>
        </div>
      </section>

      <button onclick="resetLayout()" class="${btn} w-full border-red-500/40 bg-red-950/30 text-red-300 hover:bg-red-900/40">↺ RESET TO DEFAULT</button>
      <p class="text-[10px] text-slate-500 pb-4">Reset shows every panel and source again. Your saved presets stay until you delete them.</p>
    </aside>`;
}
function toggleLayoutPanel(id, on) {
  const next = cleanLayoutState(layoutState);
  next.panels[id] = !!on;
  next.preset = 'custom';
  setLayoutState(next);
}
function toggleLayoutSource(id, on) {
  const next = cleanLayoutState(layoutState);
  next.hidden = on ? next.hidden.filter(x => x !== id) : Array.from(new Set([...next.hidden, id]));
  next.preset = 'custom';
  setLayoutState(next);
}
function applyLayoutPreset(id) {
  let next;
  if (id.startsWith('custom:')) {
    const saved = loadCustomPresets()[id.slice(7)];
    if (!saved) return;
    next = cleanLayoutState({ ...saved, preset: id });
  } else {
    const p = LAYOUT_PRESETS.find(x => x.id === id);
    if (!p) return;
    next = defaultLayoutState();
    p.hidePanels.forEach(pid => { next.panels[pid] = false; });
    next.hidden = p.hideSources.filter(sid => SOURCES.some(s => s.id === sid));
    next.preset = id;
  }
  setLayoutState(next);
}
function saveLayoutPreset() {
  const name = (prompt('Name this layout (for example "Chase day"):') || '').trim().slice(0, 40);
  if (!name) return;
  const custom = loadCustomPresets();
  custom[name] = { panels: { ...layoutState.panels }, hidden: [...layoutState.hidden] };
  if (!writeStoredJson(LAYOUT_PRESETS_STORE_KEY, custom)) { alert('Could not save: this browser is blocking local storage.'); return; }
  const next = cleanLayoutState(layoutState);
  next.preset = 'custom:' + name;
  setLayoutState(next);
}
function deleteLayoutPreset(name) {
  const custom = loadCustomPresets();
  if (!(name in custom) || !confirm(`Delete the saved layout "${name}"?`)) return;
  delete custom[name];
  writeStoredJson(LAYOUT_PRESETS_STORE_KEY, custom);
  if (layoutState.preset === 'custom:' + name) { layoutState.preset = 'custom'; saveLayoutState(); }
  renderLayoutDrawer();
}
function resetLayout() {
  setLayoutState(defaultLayoutState());
  // Back to "nothing saved", the same as a first visit
  try { localStorage.removeItem(LAYOUT_STORE_KEY); } catch (e) {}
}

// ---------- AUDIO: SOLO means one stream at a time (PRD AC-4) ----------
// media.js's SOLO mode stops radio when TV starts, but two radio streams could still play together.
// This wraps toggleChannelAudio so that, in SOLO, starting a stream first stops the other streams and the test tone.
// (Kept here so media.js stays untouched while Phases 2 and 4 are in flight; it could move into media.js later.)
const layoutOriginalToggleChannelAudio = toggleChannelAudio;
toggleChannelAudio = function (id) {
  const a = audioElements[id];
  const starting = a && (a.paused || !a.src);
  if (audioSoloMode && starting) {
    Object.keys(audioElements).forEach(other => {
      const o = audioElements[other];
      if (other !== id && o && !o.paused) layoutOriginalToggleChannelAudio(other);
    });
    if (toneActive) toggleTestTone();
  }
  return layoutOriginalToggleChannelAudio(id);
};

// ---------- startup ----------
// Runs before app.js starts up (layout.js loads first), so hidden panels never start loading media.
window.addEventListener('DOMContentLoaded', () => {
  renderPaneOneRows();
  applyLayout();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.getElementById('layoutDrawer').hidden) closeLayoutDrawer(); });
PHONE_QUERY.addEventListener('change', () => applyLayout());
let layoutResizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(layoutResizeTimer); layoutResizeTimer = setTimeout(sizePhoneMap, 150); });
// The alert banner grows when a warning comes in; keep the map fitted on a phone.
if (window.ResizeObserver) new ResizeObserver(() => { if (PHONE_QUERY.matches) sizePhoneMap(); }).observe(document.getElementById('alertBanner'));
bus.on('region:changed', () => { renderPaneOneRows(); applyLayout(); if (!document.getElementById('layoutDrawer').hidden) renderLayoutDrawer(); });
bus.on('app:ready', () => {
  applyLayout();
  if (PHONE_QUERY.matches) {
    const m = document.getElementById('radarMap');
    const pct = Math.round(100 * m.getBoundingClientRect().height / window.innerHeight);
    logDiag('INFO', 'LAYOUT', `Phone layout: radar map is ${pct}% of the screen height.`);
  }
});
