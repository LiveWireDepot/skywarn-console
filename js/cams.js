// SKYWARN Console: cams.js
// Pane 2, live cameras: TxDOT ITS cameras (no key), City of Austin cams, optional Road511,
// camera pins on the map grouped by roadway, quad/single view, storm-following camera wall,
// "cams near tap", and the YouTube skycam dock.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.
//
// How images are loaded: TxDOT snapshots come back as base64 JPEGs inside JSON, one request per camera.
// Only cameras actually on screen (max 4 in quad, 1 in single) are ever fetched, and each snapshot is
// cached for ~50 s, so redraws never re-download. The camera list is fetched once per district per session.

// ---- State ----
let liveCamsList = [];          // [{ id, name, lat, lng, source, road, imgUrl?, icdId?, district?, dir? }]
let activeCamViewMode = 'QUAD'; // 'QUAD' | 'SINGLE'
let selectedCamObj = null;
let camAutoRefresh = true;      // 60 s refresh, on by default; pauses while the tab or the cams panel is hidden
let camRefreshTimer = null;
let dynamicCamLayer = null;     // parent layer of all live camera pins (map.js toggleAllCorridors knows this name)
let camLoadState = 'IDLE';      // 'IDLE' | 'LOADING' | 'READY' | 'FAILED'
let camLoadToken = 0;
let camRoadGroups = {}, camRoadVisible = {}, camRoadOrder = [], camRoadStyle = {};
let camCanvasRenderer = null;
let camTxdotStatus = '';        // short text for the badge / failure message
// Quad selection. mode: 'HQ' (nearest HQ) | 'TAP' (nearest a map tap) | 'WARNING' (storm wall)
let camQuad = { mode: 'HQ', cams: [], label: 'NEAREST HQ' };
let camUserQuad = { mode: 'HQ', cams: [], label: 'NEAREST HQ' }; // the user's own pick, restored when warnings clear
let camWarningSet = null;       // { cams, label, key, drill }
let camLastPolygons = null;     // last alerts:polygons payload, so the wall can be built once the list arrives
let camTapHoldUntil = 0;        // after a map tap, the warning wall waits this long before taking the quad back
const camSnapCache = new Map(); // camId -> { src, t }
const camSnapInflight = new Map();
const CAM_SNAP_TTL_MS = 50000;
const CAM_TAP_HOLD_MS = 120000;
const CAM_ROAD_MAX_BUTTONS = 8;
const CAM_ROAD_PALETTE = [
  { color: '#0891b2', border: '#22d3ee', btn: 'border-cyan-500/60 bg-cyan-950/45 text-cyan-200 font-bold' },
  { color: '#1d4ed8', border: '#60a5fa', btn: 'border-blue-500/60 bg-blue-950/45 text-blue-200 font-bold' },
  { color: '#b45309', border: '#fbbf24', btn: 'border-amber-500/60 bg-amber-950/45 text-amber-200 font-bold' },
  { color: '#a21caf', border: '#e879f9', btn: 'border-fuchsia-500/60 bg-fuchsia-950/45 text-fuchsia-200 font-bold' },
  { color: '#047857', border: '#34d399', btn: 'border-emerald-500/60 bg-emerald-950/45 text-emerald-200 font-bold' },
  { color: '#be123c', border: '#fb7185', btn: 'border-rose-500/60 bg-rose-950/45 text-rose-200 font-bold' },
  { color: '#6d28d9', border: '#a78bfa', btn: 'border-violet-500/60 bg-violet-950/45 text-violet-200 font-bold' },
  { color: '#4d7c0f', border: '#a3e635', btn: 'border-lime-500/60 bg-lime-950/45 text-lime-200 font-bold' }
];
const CAM_RIVER_STYLE = { color: '#e0f2fe', border: '#0284c7', btn: 'border-sky-300/80 bg-sky-900/50 text-sky-100 font-bold', radius: 7 };
const CAM_RIVER_ROAD = 'RIVERS';
const CAM_ROAD_OTHER_STYLE = { color: '#475569', border: '#94a3b8', btn: 'border-slate-500/60 bg-slate-900 text-slate-200 font-bold' };

function camSourcesForRegion(reg) {
  const cs = (typeof CAM_SOURCES !== 'undefined' && CAM_SOURCES[reg.id]) || {};
  return {
    districts: cs.txdotDistricts || (reg.txdotDistrict ? [reg.txdotDistrict] : []),
    austin: cs.austinOpenData ?? reg.id === 'ATX',
    usgs: !!cs.usgsRivers
  };
}
function camTxdotCfg() {
  return (typeof CAM_SOURCES !== 'undefined' && CAM_SOURCES.TXDOT) ||
    { proxy: '/proxy/txdot', direct: 'https://its.txdot.gov/its/DistrictIts', wallSize: 4, nearWarningMiles: 25, refreshSec: 60 };
}
function camTxdotBase() { const c = camTxdotCfg(); return isFileProtocol ? c.direct : c.proxy; }

// "IH0035E" -> "I-35E", "US0075" -> "US-75", "SH0121" -> "SH-121". Unknown formats pass through.
function camRoadLabel(raw) {
  const s = String(raw || '').trim().toUpperCase();
  const m = s.match(/^(IH|I|US|SH|SL|LP|LOOP|FM|SPUR|SP|BU|BS|PA|RM|TL)[\s-]*0*(\d+)\s*([A-Z]?)(?![A-Z0-9])/);
  if (m) {
    const pre = { IH: 'I', I: 'I', US: 'US', SH: 'SH', SL: 'LOOP', LP: 'LOOP', LOOP: 'LOOP', FM: 'FM', SPUR: 'SPUR', SP: 'SPUR', BU: 'BUS', BS: 'BUS', PA: 'PARK', RM: 'RM', TL: 'TOLL' }[m[1]];
    return `${pre}-${m[2]}${m[3]}`;
  }
  return s || 'OTHER';
}
function camMiles(lat1, lon1, lat2, lon2) {
  const toRad = d => d * Math.PI / 180;
  const a = Math.sin(toRad(lat2 - lat1) / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
// Cameras TxDOT lists as online but whose picture is a 'Video Stream Not Available' screen or a solid
// colour (e.g. all green). Found as pictures load; skipped by every automatic pick for the rest of the visit.
const camDead = new Map(); // cam id -> reason
function camIsDead(c) { return camDead.has(c.id); }
function camNearest(lat, lng, n, list = liveCamsList) {
  list = list.filter(c => !camIsDead(c));
  return list.map(c => ({ c, d: camMiles(lat, lng, c.lat, c.lng) })).sort((a, b) => a.d - b.d).slice(0, n).map(x => x.c);
}

// ---- TxDOT camera list (cached for the session) ----
const camTxdotListCache = {};
async function fetchTxdotDistrictCams(code) {
  if (camTxdotListCache[code]) return camTxdotListCache[code];
  const ssKey = `skywarn_txdot_cams_${code}`;
  try {
    const cached = JSON.parse(sessionStorage.getItem(ssKey) || 'null');
    if (Array.isArray(cached) && cached.length) { camTxdotListCache[code] = cached; return cached; }
  } catch (e) {}
  const res = await fetchT(`${camTxdotBase()}/GetCctvStatusListByDistrict?districtCode=${encodeURIComponent(code)}`, {}, 20000);
  if (!res.ok) throw new Error(`${code} HTTP ${res.status}`);
  let json;
  try { json = await res.json(); } catch (e) { throw new Error(`${code} returned something other than JSON`); }
  const groups = json && json.roadwayCctvStatuses;
  if (!groups || typeof groups !== 'object') throw new Error(`${code} response had no camera list`);
  const out = [];
  Object.keys(groups).forEach(roadway => {
    (groups[roadway] || []).forEach(c => {
      const online = /online/i.test(String(c.statusDescription || ''));
      const snap = String(c.hasSnapshot).toLowerCase() === 'true';
      const lat = Number(c.latitude), lng = Number(c.longitude);
      if (!online || !snap || !c.icd_Id || !Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return;
      out.push({
        id: `txdot_${code}_${c.icd_Id}`, icdId: String(c.icd_Id), district: code,
        name: String(c.name || c.icd_Id), dir: String(c.dirDescription || ''),
        lat, lng, road: camRoadLabel(roadway), source: 'TXDOT'
      });
    });
  });
  if (!out.length) throw new Error(`${code} listed no online cameras`);
  camTxdotListCache[code] = out;
  try { sessionStorage.setItem(ssKey, JSON.stringify(out)); } catch (e) {}
  return out;
}

// ---- Snapshots: only for cameras on screen, cached ~50 s, one request per camera at a time ----
async function fetchTxdotSnapshot(cam) {
  const res = await fetchT(`${camTxdotBase()}/GetCctvSnapshotByIcdId?icdId=${encodeURIComponent(cam.icdId)}&districtCode=${encodeURIComponent(cam.district)}`, {}, 15000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const snip = json && json.snippet;
  if (!snip || typeof snip !== 'string') throw new Error('no image in response');
  return snip.startsWith('data:') ? snip : `data:image/jpeg;base64,${snip}`;
}
function getCamSnapshot(cam, force = false) {
  const hit = camSnapCache.get(cam.id);
  if (!force && hit && Date.now() - hit.t < CAM_SNAP_TTL_MS) return Promise.resolve(hit);
  if (camSnapInflight.has(cam.id)) return camSnapInflight.get(cam.id);
  let p;
  if (cam.source === 'TXDOT') p = fetchTxdotSnapshot(cam);
  else p = Promise.resolve(cacheBustUrl(cam.imgUrl)); // direct JPEG URLs (Austin, Road511): the browser fetches them
  p = p.then(src => { const v = { src, t: Date.now() }; camSnapCache.set(cam.id, v); return v; })
       .finally(() => camSnapInflight.delete(cam.id));
  camSnapInflight.set(cam.id, p);
  return p;
}
function camFindById(id) { return liveCamsList.find(c => c.id === id) || camQuad.cams.find(c => c.id === id) || null; }
// Fill every camera <img> in Pane 2. force=true re-downloads (refresh button / 60 s timer).
function hydrateCamImages(force = false) {
  document.querySelectorAll('#liveCamStage img[data-cam-id]').forEach(img => {
    const cam = camFindById(img.getAttribute('data-cam-id'));
    const status = img.parentElement.querySelector('[data-cam-status]');
    if (!cam) return;
    if (!img.getAttribute('src') && status) status.textContent = 'LOADING…';
    getCamSnapshot(cam, force).then(v => {
      if (!img.isConnected) return;
      img.onerror = () => { if (status) { status.textContent = 'SNAPSHOT UNAVAILABLE'; status.style.display = ''; } img.classList.add('opacity-30'); };
      img.onload = () => {
        if (status) status.style.display = 'none'; img.classList.remove('opacity-30');
        const dead = cam.source === 'TXDOT' ? camPictureLooksDead(img) : null;
        if (dead) { camMarkDead(cam, dead); if (status && img.isConnected) { status.textContent = 'CAMERA DOWN: ' + dead; status.style.display = ''; } }
      };
      img.src = v.src;
      const ts = img.parentElement.querySelector('[data-cam-time]');
      // River cams are periodic stills: show the photo's age, not when we fetched it
      if (ts) ts.textContent = cam.source === 'USGS' && cam.takenAt ? camAgeText(cam.takenAt) : new Date(v.t).toTimeString().slice(0, 5);
    }).catch(err => {
      if (!img.isConnected) return;
      if (status) { status.textContent = 'SNAPSHOT UNAVAILABLE'; status.style.display = ''; }
      img.classList.add('opacity-30');
      logDiag('WARN', 'TXDOT', `Snapshot failed for ${cam.name}: ${err.message}`);
    });
  });
}

// Look at a small copy of the picture: mostly black = "Video Stream Not Available"; very high colour
// saturation everywhere = a broken camera showing a solid colour. Normal day or night scenes pass.
function camPictureLooksDead(img) {
  try {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 48;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 64, 48);
    const d = ctx.getImageData(0, 0, 64, 48).data;
    let dark = 0, bright = 0, sat = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const v = (d[i] + d[i + 1] + d[i + 2]) / 3, mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (v < 18) dark++; if (v > 200) bright++; sat += mx - mn;
    }
    // Not-available screen: black with a little white text. A night scene has street lights and road glow.
    if (dark / n > 0.8 && bright / n < 0.08 && sat / n < 4) return 'no video (Video Stream Not Available)';
    if (sat / n > 90) return 'broken picture (solid colour)';
  } catch (e) { /* unreadable picture: leave it alone */ }
  return null;
}
// Mark a camera dead, then swap it out of any automatic selection for the next-nearest working camera.
function camMarkDead(cam, reason) {
  if (camDead.has(cam.id)) return;
  camDead.set(cam.id, reason);
  logDiag('WARN', 'TXDOT', `Skipping ${cam.name}: ${reason}`);
  const swap = q => {
    if (!q || !q.cams || !q.cams.some(c => c.id === cam.id)) return false;
    const keep = q.cams.filter(c => c.id !== cam.id);
    const alt = camNearest(cam.lat, cam.lng, 10).find(c => !keep.some(k => k.id === c.id));
    q.cams = q.cams.map(c => c.id === cam.id ? alt : c).filter(Boolean);
    return true;
  };
  const changed = [swap(camQuad), swap(camUserQuad), swap(camWarningSet)].some(Boolean);
  if (changed && !(activeCamViewMode === 'SINGLE' && selectedCamObj && selectedCamObj.id === cam.id)) renderLiveCamPane();
}

// ---- Loading the region's cameras ----
function saveAndLoadRoad511() {
  const val = document.getElementById('road511KeyInput').value.trim();
  localStorage.setItem('tx_road511_key_v13', val);
  logDiag('INFO', 'ROAD511', val ? 'Saved Road511 key locally. Fetching extra Texas cameras...' : 'Cleared Road511 API key.');
  loadRegionLiveCams();
}
async function loadRoad511Cams(reg, key) {
  const out = [];
  try {
    const [lat, lng] = reg.hqCoords;
    const base = isFileProtocol ? 'https://api.road511.com' : '/proxy/road511';
    const res = await fetchT(`${base}/api/v1/features?type=cameras&jurisdiction=TX&lat=${lat}&lng=${lng}&radius_km=65&limit=100`, { headers: { 'X-API-Key': key } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    (json.data || json.features || []).forEach(item => {
      const p = item.properties || item;
      const imgUrl = p.image_url || p.imageUrl || p.snapshot_url || p.url || p.details?.image_url || '';
      const cLat = Number(p.latitude ?? item.geometry?.coordinates?.[1]);
      const cLng = Number(p.longitude ?? item.geometry?.coordinates?.[0]);
      const name = p.title || p.name || p.description || p.road || 'TX Highway Cam';
      if (imgUrl && Number.isFinite(cLat) && Number.isFinite(cLng)) out.push({ id: `r511_${p.id || out.length}`, name, imgUrl, lat: cLat, lng: cLng, source: 'ROAD511', road: 'ROAD511' });
    });
    logDiag('OK', 'ROAD511', `Loaded ${out.length} extra TX highway cameras near ${reg.id}.`);
  } catch (err) { logDiag('WARN', 'ROAD511', `Road511 fetch failed: ${err.message}`); }
  return out;
}
async function loadAustinCams() {
  const out = [];
  try {
    let res;
    try { res = await fetchT('https://data.austintexas.gov/resource/b4k4-adkb.json?camera_status=TURNED_ON&$limit=160'); }
    catch (e) { if (!isFileProtocol) res = await fetchT('/proxy/atxcams/resource/b4k4-adkb.json?camera_status=TURNED_ON&$limit=160'); }
    if (!res || !res.ok) throw new Error(res ? `HTTP ${res.status}` : 'unreachable');
    const rows = await res.json();
    rows.forEach(r => {
      const imgUrl = r.screenshot_address || (r.camera_id ? `https://cctv.austinmobility.io/image/${r.camera_id}.jpg` : '');
      const coords = r.location?.coordinates; // [lng, lat]
      if (imgUrl && Array.isArray(coords) && coords.length === 2) {
        out.push({ id: `atx_${r.camera_id}`, name: r.location_name || `Austin Cam #${r.camera_id}`, imgUrl, lat: Number(coords[1]), lng: Number(coords[0]), source: 'ATX CITY', road: 'AUSTIN CITY' });
      }
    });
    logDiag('OK', 'ATX-CAMS', `Loaded ${out.length} active City of Austin traffic cameras.`);
  } catch (err) { logDiag('WARN', 'ATX-CAMS', `City of Austin cameras unavailable: ${err.message}`); }
  return out;
}
// ---- USGS river and creek cameras ----
let usgsListCache = null, usgsListAt = 0;
function camAgeText(iso) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(min)) return '';
  return min < 60 ? `photo ${min} min ago` : `photo ${Math.round(min / 60)} hr ago`;
}
async function fetchUsgsList(force = false) {
  const cfg = CAM_SOURCES.USGS;
  if (!force && usgsListCache && Date.now() - usgsListAt < cfg.listRefreshMin * 60000) return usgsListCache;
  const res = await fetchT(cfg.api, {}, 20000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const all = await res.json();
  if (!Array.isArray(all)) throw new Error('unexpected response');
  usgsListCache = all.filter(c => !c.hideCam && c.camId && c.smallDir); usgsListAt = Date.now();
  return usgsListCache;
}
async function loadUsgsCams(reg) {
  const cfg = CAM_SOURCES.USGS, out = [];
  try {
    const all = await fetchUsgsList();
    all.forEach(c => {
      const lat = Number(c.lat), lng = Number(c.lng), ageH = (Date.now() - Date.parse(c.newestImageDT)) / 3600000;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !(ageH <= cfg.maxAgeHours)) return;
      if (camMiles(reg.hqCoords[0], reg.hqCoords[1], lat, lng) > cfg.radiusMi) return;
      out.push({ id: `usgs_${c.camId}`, name: c.camName || c.camId, lat, lng, source: 'USGS', road: CAM_RIVER_ROAD,
        imgUrl: `${c.smallDir}${c.camId}_newest.jpg`, takenAt: c.newestImageDT, usgsCamId: c.camId,
        dir: `river cam, every ${c.ingest?.intr || '?'} min${/daylight/i.test(c.ingest?.period || '') ? ', daylight only' : ''}` });
    });
    logDiag('OK', 'USGS', `Loaded ${out.length} USGS river cameras within ${cfg.radiusMi} mi.`);
  } catch (err) { logDiag('WARN', 'USGS', `USGS river cameras unavailable: ${err.message}`); }
  return out;
}
// Keep each river camera's "photo N min ago" current (its picture itself always loads the newest).
bus.on('sync', async () => {
  if (!liveCamsList.some(c => c.source === 'USGS')) return;
  try {
    const byId = new Map((await fetchUsgsList()).map(c => [c.camId, c]));
    liveCamsList.forEach(c => { if (c.source === 'USGS' && byId.has(c.usgsCamId)) c.takenAt = byId.get(c.usgsCamId).newestImageDT; });
  } catch (e) { /* keep the old times; the next sync tries again */ }
});

async function loadRegionLiveCams() {
  const reg = getRegion(), token = ++camLoadToken, src = camSourcesForRegion(reg);
  const road511Key = localStorage.getItem('tx_road511_key_v13') || '';
  liveCamsList = []; selectedCamObj = null; camLoadState = 'LOADING';
  camWarningSet = null; camQuad = { mode: 'HQ', cams: [], label: 'NEAREST HQ' }; camUserQuad = { ...camQuad };
  clearCamPins();
  renderLiveCamPane();

  const results = await Promise.allSettled([
    ...src.districts.map(d => fetchTxdotDistrictCams(d)),
    src.austin ? loadAustinCams() : Promise.resolve([]),
    road511Key ? loadRoad511Cams(reg, road511Key) : Promise.resolve([]),
    src.usgs ? loadUsgsCams(reg) : Promise.resolve([])
  ]);
  if (token !== camLoadToken) return; // region changed while loading

  const counts = [], failed = [];
  results.slice(0, src.districts.length).forEach((r, i) => {
    if (r.status === 'fulfilled') { liveCamsList.push(...r.value); counts.push(`${src.districts[i]} ${r.value.length}`); }
    else failed.push(r.reason?.message || src.districts[i]);
  });
  results.slice(src.districts.length).forEach(r => { if (r.status === 'fulfilled') liveCamsList.push(...r.value); });

  const txdotCount = liveCamsList.filter(c => c.source === 'TXDOT').length;
  if (txdotCount) logDiag('OK', 'TXDOT', `Loaded ${txdotCount} online TxDOT cameras (${counts.join(', ')}).`);
  if (failed.length) logDiag('ERR', 'TXDOT', `TxDOT cameras unavailable: ${failed.join('; ')}`);
  camTxdotStatus = txdotCount ? '' : (src.districts.length ? 'TxDOT cameras unavailable' : '');

  camLoadState = liveCamsList.length ? 'READY' : 'FAILED';
  if (liveCamsList.length) {
    const near = camNearest(reg.hqCoords[0], reg.hqCoords[1], camWallSize());
    camUserQuad = { mode: 'HQ', cams: near, label: `NEAREST ${reg.hqLabel.toUpperCase()}` };
    camQuad = { ...camUserQuad };
    selectedCamObj = near[0];
    mountDynamicLiveCamPins();
    if (camLastPolygons) applyWarningWall(camLastPolygons);
  } else restoreHandPlacedPins();
  renderLiveCamPane();
}
function camWallSize() { return camTxdotCfg().wallSize || 4; }

// ---- Map pins, grouped by roadway (replaces the hand-placed corridor pins while live cams are loaded) ----
let camBarReplaced = false;      // true while the roadway bar has replaced map.js's hand-placed corridor bar
function clearCamPins() {
  if (dynamicCamLayer && typeof map !== 'undefined' && map) map.removeLayer(dynamicCamLayer);
  dynamicCamLayer = null; camRoadGroups = {}; camRoadVisible = {}; camRoadOrder = []; camRoadStyle = {};
}
// Put the hand-placed corridor pins and their buttons back (fallback when no live cameras load).
function restoreHandPlacedPins() {
  if (!camBarReplaced) return;
  camBarReplaced = false;
  const allBtn = document.getElementById('cpin_ALL');
  if (allBtn) allBtn.onclick = () => toggleAllCorridors();
  if (typeof mountAllCorridorPins === 'function' && typeof map !== 'undefined' && map) mountAllCorridorPins();
}
function mountDynamicLiveCamPins() {
  clearCamPins();
  if (!liveCamsList.length || typeof map === 'undefined' || !map) return;
  if (!camCanvasRenderer) camCanvasRenderer = L.canvas({ padding: 0.3 });

  // Hide the hand-placed pins (their data stays in config.js as a fallback for when no live cams load).
  if (typeof corridorGroups !== 'undefined') Object.values(corridorGroups).forEach(g => map.removeLayer(g));

  // Biggest roadways get their own button; the rest share OTHER.
  const byRoad = {};
  liveCamsList.forEach(c => { (byRoad[c.road] = byRoad[c.road] || []).push(c); });
  const roads = Object.keys(byRoad).sort((a, b) => byRoad[b].length - byRoad[a].length);
  // River cameras always get their own button, first, however few there are.
  const pinned = roads.filter(r => r === CAM_RIVER_ROAD);
  const top = [...pinned, ...roads.filter(r => r !== CAM_RIVER_ROAD).slice(0, CAM_ROAD_MAX_BUTTONS - pinned.length)];
  const groupOf = road => (top.includes(road) ? road : 'OTHER');
  camRoadOrder = roads.length > CAM_ROAD_MAX_BUTTONS ? [...top, 'OTHER'] : top;
  let pi = 0;
  camRoadOrder.forEach(r => { camRoadStyle[r] = r === 'OTHER' ? CAM_ROAD_OTHER_STYLE : r === CAM_RIVER_ROAD ? CAM_RIVER_STYLE : CAM_ROAD_PALETTE[pi++ % CAM_ROAD_PALETTE.length]; });

  dynamicCamLayer = L.layerGroup().addTo(map);
  camRoadOrder.forEach(r => { camRoadGroups[r] = L.layerGroup().addTo(dynamicCamLayer); camRoadVisible[r] = true; });
  liveCamsList.forEach(cam => {
    const g = groupOf(cam.road), st = camRoadStyle[g];
    const m = L.circleMarker([cam.lat, cam.lng], { renderer: camCanvasRenderer, radius: st.radius || 5, color: st.border, weight: st.radius ? 2.5 : 1.5, fillColor: st.color, fillOpacity: 0.9, bubblingMouseEvents: false })
      .bindTooltip(`${cam.source === 'USGS' ? '🌊' : '📷'} ${escapeHtml(cam.name)}${cam.dir ? ` (${escapeHtml(cam.dir)})` : ''}`, { direction: 'top', offset: [0, -4] });
    m.on('click', e => { L.DomEvent.stopPropagation(e); selectLiveCam(cam); });
    m.addTo(camRoadGroups[g]);
  });
  renderCamRoadBar(byRoad, groupOf);
}
function renderCamRoadBar(byRoad, groupOf) {
  const bar = document.getElementById('corridorToggleBar');
  if (!bar) return;
  const counts = {};
  liveCamsList.forEach(c => { const g = groupOf ? groupOf(c.road) : c.road; counts[g] = (counts[g] || 0) + 1; });
  bar.innerHTML = '';
  camRoadOrder.forEach(r => {
    const btn = document.createElement('button');
    btn.id = `camroad_${r.replace(/[^A-Za-z0-9]/g, '_')}`;
    btn.onclick = () => toggleCamRoad(r);
    btn.className = `px-2 py-0.5 rounded border ${camRoadVisible[r] ? camRoadStyle[r].btn : 'border-slate-800 bg-slate-950 text-slate-500'}`;
    btn.textContent = `${r} ${counts[r] || 0}`;
    btn.title = r === 'OTHER' ? 'All other roads' : `${counts[r] || 0} cameras on ${r}`;
    bar.appendChild(btn);
  });
  const allBtn = document.getElementById('cpin_ALL');
  if (allBtn) { allBtn.onclick = toggleAllCamRoads; updateCamAllBtn(); }
  camBarReplaced = true;
}
function toggleCamRoad(r) {
  if (!camRoadGroups[r]) return;
  camRoadVisible[r] = !camRoadVisible[r];
  if (camRoadVisible[r]) camRoadGroups[r].addTo(dynamicCamLayer); else dynamicCamLayer.removeLayer(camRoadGroups[r]);
  const btn = document.getElementById(`camroad_${r.replace(/[^A-Za-z0-9]/g, '_')}`);
  if (btn) btn.className = `px-2 py-0.5 rounded border ${camRoadVisible[r] ? camRoadStyle[r].btn : 'border-slate-800 bg-slate-950 text-slate-500'}`;
  updateCamAllBtn();
}
function toggleAllCamRoads() {
  const target = !Object.values(camRoadVisible).some(Boolean);
  Object.keys(camRoadVisible).forEach(r => { if (camRoadVisible[r] !== target) toggleCamRoad(r); });
  updateCamAllBtn();
}
function updateCamAllBtn() {
  const b = document.getElementById('cpin_ALL');
  if (b) b.textContent = Object.values(camRoadVisible).some(Boolean) ? 'HIDE ALL' : 'SHOW ALL';
}

// ---- Pane 2 ----
function selectLiveCam(cam) {
  if (!cam) return;
  selectedCamObj = cam;
  activeCamViewMode = 'SINGLE';
  renderLiveCamPane();
  logDiag('OK', 'CAM-VIEW', `Showing ${cam.name} in Pane 2`);
}
function camOpenQuadTile(i) { const c = camQuad.cams[i]; if (c) selectLiveCam(c); }
function cacheBustUrl(url) { return `${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`; }
function camSourceTag(c) { return c.source === 'TXDOT' ? `TxDOT ${c.district}` : c.source; }
function camRefreshOn() { return camAutoRefresh || camQuad.mode === 'WARNING'; }
function camBtn(label, onclick, on, title = '') {
  return `<button onclick="${onclick}" title="${escapeHtml(title)}" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border ${on ? 'border-cyan-500 bg-cyan-950/50 text-cyan-200' : 'border-slate-700 text-slate-400 hover:border-cyan-500'}">${label}</button>`;
}
function camTile(c, i) {
  return `
    <div onclick="camOpenQuadTile(${i})" class="relative cursor-pointer rounded border border-slate-800 bg-[#090e1a] overflow-hidden hover:border-cyan-500/60 transition min-w-0">
      <img data-cam-id="${escapeHtml(c.id)}" alt="" title="${escapeHtml(c.name)}" class="w-full h-28 object-cover bg-black" />
      <div data-cam-status class="absolute inset-x-0 top-0 h-28 flex items-center justify-center text-[9px] font-mono-tech text-slate-400 pointer-events-none">LOADING…</div>
      <div class="px-1.5 py-0.5 text-[9px] font-mono-tech text-cyan-200 flex justify-between gap-1"><span class="truncate">${escapeHtml(c.name)}</span><span data-cam-time class="text-slate-500 shrink-0"></span></div>
    </div>`;
}
function renderLiveCamPane() {
  const reg = getRegion();
  const ctrl = document.getElementById('camPaneControls');
  const stage = document.getElementById('liveCamStage');
  const badge = document.getElementById('camSourceBadge');
  const r511 = document.getElementById('road511KeyInput');
  if (r511) r511.placeholder = 'Optional: Road511 key for extra highway cams (TxDOT works without one)';
  if (!ctrl || !stage || !badge) return;
  clearInterval(camRefreshTimer);
  const txdotLink = `<button onclick="openCompanionWindow('https://its.txdot.gov/its/District/${reg.txdotDistrict}/cameras', 'TxDOT_${reg.txdotDistrict}')" class="text-amber-300 hover:underline shrink-0">TXDOT ${reg.txdotDistrict} SITE ↗</button>`;

  if (camLoadState === 'LOADING') {
    badge.textContent = 'LOADING';
    badge.className = 'text-[9px] font-mono-tech px-1.5 py-0.2 rounded bg-slate-800 text-slate-300';
    ctrl.innerHTML = '';
    stage.innerHTML = `<div class="flex-1 flex items-center justify-center text-[11px] font-mono-tech text-slate-400">Loading TxDOT cameras for ${escapeHtml(reg.id)}…</div>`;
    return;
  }

  if (liveCamsList.length > 0) {
    badge.textContent = `${liveCamsList.length} LIVE CAMS${camTxdotStatus ? ' • TXDOT DOWN' : ''}`;
    badge.className = camTxdotStatus
      ? 'text-[9px] font-mono-tech px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40'
      : 'text-[9px] font-mono-tech px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
    const wallBtn = camWarningSet && camQuad.mode !== 'WARNING' ? camBtn('⚠ WARNING CAMS', 'camShowWarningWall()', false, camWarningSet.label) : '';
    ctrl.innerHTML = [
      camBtn('2×2 QUAD', "setCamViewMode('QUAD')", activeCamViewMode === 'QUAD'),
      camBtn('SINGLE', "setCamViewMode('SINGLE')", activeCamViewMode === 'SINGLE'),
      camBtn('NEAR HQ', 'camShowNearHq()', camQuad.mode === 'HQ', 'Cameras nearest your HQ'),
      wallBtn,
      camBtn(camRefreshOn() ? '60s: ON' : '60s: OFF', 'toggleCamAutoRefresh()', camRefreshOn(), camQuad.mode === 'WARNING' ? 'On automatically while the warning wall is showing' : 'Refresh on-screen cameras every 60 seconds'),
      camBtn('↻', 'refreshLiveCamImages()', false, 'Refresh snapshots now')
    ].join('');

    const failNote = camTxdotStatus ? `<div class="text-[10px] font-mono-tech text-amber-300">${escapeHtml(camTxdotStatus)}: showing other sources only.</div>` : '';
    if (activeCamViewMode === 'QUAD') {
      const warn = camQuad.mode === 'WARNING';
      const labelCls = warn ? 'border-red-500/60 bg-red-950/50 text-red-200' : camQuad.mode === 'TAP' ? 'border-yellow-500/50 bg-yellow-950/30 text-yellow-200' : 'border-slate-700 bg-slate-900/60 text-slate-300';
      stage.innerHTML = `
        ${failNote}
        <div id="camQuadLabel" class="px-2 py-0.5 rounded border text-[10px] font-mono-tech font-bold truncate ${labelCls}">${warn ? '⚠ ' : camQuad.mode === 'TAP' ? '🎯 ' : '📍 '}${escapeHtml(camQuad.label)}</div>
        <div class="grid grid-cols-2 gap-1.5">${camQuad.cams.map(camTile).join('')}</div>
        <div class="text-[9px] font-mono-tech text-slate-400 flex items-center justify-between gap-2">
          <span class="min-w-0">Tap a camera dot for one camera, or tap the map for the 4 nearest that spot</span>
          ${txdotLink}
        </div>`;
    } else {
      const cam = selectedCamObj || camQuad.cams[0] || liveCamsList[0];
      stage.innerHTML = `
        ${failNote}
        <div class="relative rounded border border-cyan-500/40 bg-[#090e1a] overflow-hidden">
          <img data-cam-id="${escapeHtml(cam.id)}" alt="" title="${escapeHtml(cam.name)}" class="w-full h-56 object-contain bg-black" />
          <div data-cam-status class="absolute inset-x-0 top-0 h-56 flex items-center justify-center text-[10px] font-mono-tech text-slate-400 pointer-events-none">LOADING…</div>
          <div class="px-2.5 py-1.5 text-[10px] font-mono-tech text-cyan-200 flex items-center justify-between gap-2">
            <span class="truncate font-bold">${escapeHtml(cam.name)}${cam.dir ? ` <span class="text-slate-400 font-normal">${escapeHtml(cam.dir)}</span>` : ''}</span>
            <span class="text-emerald-400 shrink-0">${escapeHtml(camSourceTag(cam))} • <span data-cam-time></span></span>
          </div>
        </div>
        <div class="text-[9px] font-mono-tech text-slate-400 flex items-center justify-between gap-2">
          <span class="min-w-0">Tap any other camera dot on the radar to switch</span>
          <button onclick="setCamViewMode('QUAD')" class="text-cyan-300 hover:underline shrink-0">BACK TO 2×2 QUAD</button>
        </div>`;
    }
    hydrateCamImages(false);
    // Refresh only what's on screen: skip while the browser tab is in the background or the cams panel is hidden
    if (camRefreshOn()) camRefreshTimer = setInterval(() => { const stage = document.getElementById('liveCamStage'); if (!document.hidden && stage && stage.offsetParent) refreshLiveCamImages(); }, (camTxdotCfg().refreshSec || 60) * 1000);
    return;
  }

  // Nothing loaded: say so honestly, keep the YouTube skycam dock as a fallback.
  badge.textContent = 'UNAVAILABLE';
  badge.className = 'text-[9px] font-mono-tech px-1.5 py-0.2 rounded bg-red-500/20 text-red-300 border border-red-500/40';
  const savedSkycam = localStorage.getItem('dfw_skycam_yt_v13') || '';
  ctrl.innerHTML = `
    <button onclick="loadRegionLiveCams()" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border border-cyan-500/50 bg-cyan-950/35 text-cyan-200 hover:bg-cyan-900/50">RETRY</button>
    <button onclick="openCompanionWindow('https://its.txdot.gov/its/District/${reg.txdotDistrict}/cameras', 'TxDOT_${reg.txdotDistrict}')" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border border-amber-500/50 bg-amber-950/35 text-amber-200 hover:bg-amber-900/50">TXDOT ${reg.txdotDistrict} ↗</button>`;
  stage.innerHTML = `
    <div class="relative w-full aspect-video bg-[#070b14] rounded border border-slate-800 overflow-hidden flex items-center justify-center">
      <iframe id="dfwCamIframe" class="w-full h-full ${savedSkycam ? '' : 'hidden'}"
        src="${savedSkycam ? `https://www.youtube.com/embed/${extractYouTubeId(savedSkycam)}?autoplay=1&mute=1` : ''}"
        referrerpolicy="strict-origin-when-cross-origin" frameborder="0" allowfullscreen></iframe>
      <div id="dfwCamPlaceholder" class="p-4 text-center space-y-2 ${savedSkycam ? 'hidden' : ''}">
        <div id="dfwCamPromptTitle" class="text-xs font-mono-tech text-red-300 uppercase">TxDOT cameras unavailable</div>
        <p class="text-[11px] text-slate-400 max-w-xs leading-relaxed">The camera feed could not be reached. Details are in the diagnostics drawer (▲ at the bottom). Try RETRY, open the TxDOT site, or dock a muted YouTube skycam below.</p>
      </div>
    </div>
    <div class="flex items-center gap-1.5">
      <input id="dfwSkycamInput" type="text" value="${escapeHtml(savedSkycam)}" placeholder="Paste a YouTube skycam URL / ID (always muted)..."
        class="flex-1 min-w-0 px-2 py-1 text-[10px] font-mono-tech rounded bg-[#0c1322] border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500" />
      <button onclick="loadDfwSkycam()" class="px-2.5 py-1 text-[10px] font-mono-tech font-bold rounded border border-cyan-500/50 bg-cyan-950/50 text-cyan-200 hover:bg-cyan-900/60 shrink-0">DOCK CAM</button>
    </div>`;
}
function setCamViewMode(m) { activeCamViewMode = m; renderLiveCamPane(); }
function toggleCamAutoRefresh() { camAutoRefresh = !camRefreshOn(); if (!camAutoRefresh && camQuad.mode === 'WARNING') logDiag('INFO', 'CAM-VIEW', 'The warning wall keeps 60 s refresh on while it is showing.'); renderLiveCamPane(); }
function refreshLiveCamImages() { hydrateCamImages(true); }
function loadDfwSkycam() {
  const raw = document.getElementById('dfwSkycamInput')?.value || '';
  const vid = extractYouTubeId(raw);
  if (!vid) return;
  localStorage.setItem('dfw_skycam_yt_v13', raw.trim());
  const f = document.getElementById('dfwCamIframe');
  f.src = `https://www.youtube.com/embed/${vid}?autoplay=1&mute=1`;
  f.classList.remove('hidden');
  document.getElementById('dfwCamPlaceholder').classList.add('hidden');
}
function camSetQuad(q, view = 'QUAD') {
  camQuad = q;
  if (view) activeCamViewMode = view;
  renderLiveCamPane();
}
function camShowNearHq() {
  const reg = getRegion();
  camTapHoldUntil = Date.now() + CAM_TAP_HOLD_MS;
  camUserQuad = { mode: 'HQ', cams: camNearest(reg.hqCoords[0], reg.hqCoords[1], camWallSize()), label: `NEAREST ${reg.hqLabel.toUpperCase()}` };
  camSetQuad({ ...camUserQuad });
}
function camShowWarningWall() {
  if (!camWarningSet) return;
  camTapHoldUntil = 0;
  camSetQuad({ mode: 'WARNING', cams: camWarningSet.cams, label: camWarningSet.label });
}

// ---- Storm-following wall ----
function camPtInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function camPtInPolygon(x, y, rings) {
  if (!rings || !rings.length || !camPtInRing(x, y, rings[0])) return false;
  for (let k = 1; k < rings.length; k++) if (camPtInRing(x, y, rings[k])) return false; // holes
  return true;
}
function camPtInGeometry(lng, lat, g) {
  if (!g) return false;
  if (g.type === 'Polygon') return camPtInPolygon(lng, lat, g.coordinates);
  if (g.type === 'MultiPolygon') return (g.coordinates || []).some(p => camPtInPolygon(lng, lat, p));
  return false;
}
// Miles from a point to the nearest edge of a polygon (flat-earth approximation, fine at county scale).
function camMilesToGeometry(lng, lat, g) {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const kx = 69.17 * Math.cos(lat * Math.PI / 180), ky = 69.0;
  let best = Infinity;
  polys.forEach(rings => (rings || []).forEach(ring => {
    for (let i = 0; i + 1 < ring.length; i++) {
      const ax = (ring[i][0] - lng) * kx, ay = (ring[i][1] - lat) * ky, bx = (ring[i + 1][0] - lng) * kx, by = (ring[i + 1][1] - lat) * ky;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }));
  return best;
}
function camWarningRank(ev) {
  const e = String(ev || '').toLowerCase();
  return e.includes('tornado') ? 0 : e.includes('severe thunderstorm') ? 1 : e.includes('flash flood') ? 2 : 3;
}
// Pick the wall: cameras inside any warning polygon (worst warning first, then nearest HQ);
// if none are inside, the nearest few within nearWarningMiles of a polygon. Returns null if nothing fits.
function pickWarningCams(features) {
  const warnings = (features || []).filter(f => f && f.geometry && /warning/i.test(f.properties?.event || ''));
  if (!warnings.length || !liveCamsList.length) return null;
  const reg = getRegion(), n = camWallSize(), maxMi = camTxdotCfg().nearWarningMiles || 25;
  const inside = [], near = [];
  liveCamsList.forEach(c => {
    if (camIsDead(c)) return;
    let hit = null, best = null;
    warnings.forEach(f => {
      const ev = f.properties.event;
      if (camPtInGeometry(c.lng, c.lat, f.geometry)) { if (!hit || camWarningRank(ev) < camWarningRank(hit)) hit = ev; }
      else { const d = camMilesToGeometry(c.lng, c.lat, f.geometry); if (!best || d < best.d) best = { d, ev }; }
    });
    if (hit) inside.push({ c, ev: hit, rank: camWarningRank(hit), d: camMiles(reg.hqCoords[0], reg.hqCoords[1], c.lat, c.lng) });
    else if (best && best.d <= maxMi) near.push({ c, ...best });
  });
  // In a flood warning, river cameras (which show the water) come before highway cameras
  const floodFirst = x => (/flood/i.test(x.ev) && x.c.source === 'USGS' ? 0 : 1);
  inside.sort((a, b) => a.rank - b.rank || floodFirst(a) - floodFirst(b) || a.d - b.d);
  near.sort((a, b) => floodFirst(a) - floodFirst(b) || a.d - b.d);
  if (inside.length) {
    const pick = inside.slice(0, n), extra = near.slice(0, n - pick.length); // top up with the closest cams just outside
    const evs = [...new Set(pick.map(x => x.ev))].join(' / ');
    const count = inside.length > n ? ` (${inside.length} cams inside)` : extra.length ? ` (${pick.length} inside, ${extra.length} nearby)` : '';
    return { cams: [...pick, ...extra].map(x => x.c), label: `IN WARNING: ${evs}${count}` };
  }
  if (!near.length) return null;
  const pick = near.slice(0, n);
  return { cams: pick.map(x => x.c), label: `NEAR WARNING: ${pick[0].ev} (closest ${pick[0].d.toFixed(1)} mi outside)` };
}
function applyWarningWall({ features, drill }) {
  if (camLoadState !== 'READY') return;
  const picked = pickWarningCams(features);
  if (!picked) {
    if (camWarningSet) {
      camWarningSet = null;
      if (camQuad.mode === 'WARNING') { camSetQuad({ ...camUserQuad }); logDiag('INFO', 'CAM-WALL', 'Warnings cleared: back to your own camera selection.'); }
      else renderLiveCamPane();
    }
    return;
  }
  const label = `${drill ? 'DRILL • ' : ''}${picked.label}`;
  const key = picked.cams.map(c => c.id).join('|') + (drill ? '#drill' : '');
  if (camWarningSet && camWarningSet.key === key) {
    // Same cameras: never rebuild the tiles (the drill fires every 1.5 s). Only refresh the label text if it changed.
    if (camWarningSet.label !== label) {
      camWarningSet.label = label;
      if (camQuad.mode === 'WARNING') { camQuad.label = label; const el = document.getElementById('camQuadLabel'); if (el) el.textContent = `⚠ ${label}`; }
    }
    return;
  }
  const isNew = !camWarningSet;
  camWarningSet = { cams: picked.cams, label, key, drill: !!drill };
  if (Date.now() < camTapHoldUntil) { renderLiveCamPane(); return; } // user is looking at their own pick; offer the button
  camSetQuad({ mode: 'WARNING', cams: picked.cams, label });
  if (isNew) logDiag('WARN', 'CAM-WALL', `Camera wall: ${label} (${picked.cams.map(c => c.name).join('; ')})`);
}
bus.on('alerts:polygons', payload => {
  camLastPolygons = payload || { features: [] };
  applyWarningWall(camLastPolygons);
});
bus.on('map:tap', ({ lat, lng, dist, compass }) => {
  if (camLoadState !== 'READY' || !liveCamsList.length) return;
  camTapHoldUntil = Date.now() + CAM_TAP_HOLD_MS;
  const cams = camNearest(lat, lng, camWallSize());
  camUserQuad = { mode: 'TAP', cams, label: `CAMS NEAR TAP • ${dist.toFixed(1)} mi ${compass} of HQ` };
  camSetQuad({ ...camUserQuad });
});
// When the drill ends, the next real alert check normally clears the wall. If NWS can't be reached,
// make sure a drill wall doesn't linger.
bus.on('sync', () => {
  if (camWarningSet && camWarningSet.drill && typeof drillActive !== 'undefined' && !drillActive) {
    camLastPolygons = null;
    applyWarningWall({ features: [], drill: false });
  }
});
bus.on('region:changed', () => { camLastPolygons = null; });
