// SKYWARN Console: map.js
// The radar map: Leaflet setup, NEXRAD loop, NWS polygons, SPC outlook, range rings, tap-for-ETA,
// corridor pins and drill mode.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.

let map, baseTileLayer = null, irCloudLayer = null, hqMarker = null;
let rangeRingsGroup = null, rangeRingsVisible = true;
let spcOutlookLayer = null, spcOutlookVisible = false;
let etaMarker = null;
let basemapMode = 'DARK', irCloudsEnabled = false;
let tileOkCount = 0, tileErrCount = 0;
let radarFrameLayers = [], currentFrameIdx = RADAR_FRAMES.length - 1;
let loopPlaying = false, loopTimeout = null;
let nwsPolygonGroup = null, polygonsVisible = true, activePolygonCount = 0;
let corridorGroups = {}, corridorVisible = {};
let drillActive = false, drillLayerGroup = null, drillTimer = null;
let stormLat = 32.915, stormLng = -96.785;
async function toggleSpcOutlook() {
  const btn = document.getElementById('spcToggleBtn');
  spcOutlookVisible = !spcOutlookVisible;
  if (spcOutlookVisible) {
    btn.textContent = 'SPC: ...';
    try {
      const url = isFileProtocol ? 'https://www.spc.noaa.gov/products/outlook/day1otlk_cat.nolyr.geojson' : '/proxy/spc/products/outlook/day1otlk_cat.nolyr.geojson';
      const res = await fetchT(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const geo = await res.json();
      if (spcOutlookLayer) map.removeLayer(spcOutlookLayer);
      spcOutlookLayer = L.geoJSON(geo, {
        style: f => { const s = SPC_COLORS[f.properties?.LABEL || 'TSTM'] || { color: '#f59e0b', fillOpacity: 0.15 }; return { color: s.color, weight: 1.5, fillColor: s.color, fillOpacity: s.fillOpacity }; },
        onEachFeature: (f, l) => l.bindPopup(`<strong>SPC Day 1 Outlook</strong><br>Risk: ${escapeHtml(f.properties?.LABEL2 || f.properties?.LABEL || 'Convective')}`)
      }).addTo(map);
      btn.textContent = 'SPC: ON'; btn.className = 'px-2 py-0.5 rounded border border-amber-500/60 bg-amber-950/40 text-amber-200';
    } catch (err) { spcOutlookVisible = false; btn.textContent = 'SPC: OFF'; }
  } else {
    if (spcOutlookLayer) map.removeLayer(spcOutlookLayer); spcOutlookLayer = null;
    btn.textContent = 'SPC: OFF'; btn.className = 'px-2 py-0.5 rounded border border-slate-700 hover:border-amber-400 text-slate-300';
  }
}
function mountHqAndRangeRings() {
  const reg = getRegion();
  if (hqMarker) map.removeLayer(hqMarker);
  if (rangeRingsGroup) map.removeLayer(rangeRingsGroup);
  hqMarker = L.circleMarker(reg.hqCoords, { radius: 7, color: '#22d3ee', weight: 2.5, fillColor: '#0891b2', fillOpacity: 0.95 }).addTo(map).bindPopup(`<strong>${escapeHtml(reg.hqLabel)}</strong>`);
  rangeRingsGroup = L.layerGroup();
  [{ mi: 10, color: '#22d3ee', dash: '4, 4' }, { mi: 25, color: '#38bdf8', dash: '6, 5' }, { mi: 50, color: '#818cf8', dash: '8, 6' }].forEach(r => {
    L.circle(reg.hqCoords, { radius: r.mi * 1609.344, color: r.color, weight: 1.3, opacity: 0.65, dashArray: r.dash, fill: false, interactive: false }).addTo(rangeRingsGroup);
    L.marker([reg.hqCoords[0] + (r.mi / 69.0), reg.hqCoords[1]], { interactive: false, icon: L.divIcon({ className: '', html: `<div style="font-family:monospace;font-size:9px;color:${r.color};background:rgba(7,11,18,0.8);padding:1px 4px;border-radius:3px;border:1px solid rgba(51,65,85,0.7);white-space:nowrap;">${r.mi} mi</div>`, iconSize: [34, 14], iconAnchor: [17, 7] }) }).addTo(rangeRingsGroup);
  });
  if (rangeRingsVisible) rangeRingsGroup.addTo(map);
}
function toggleRangeRings() {
  rangeRingsVisible = !rangeRingsVisible;
  const btn = document.getElementById('ringsToggleBtn');
  if (rangeRingsVisible) { rangeRingsGroup.addTo(map); btn.textContent = 'RINGS: ON'; btn.className = 'px-2 py-0.5 rounded border border-emerald-500/50 bg-emerald-950/35 text-emerald-200 hover:border-emerald-400'; }
  else { map.removeLayer(rangeRingsGroup); btn.textContent = 'RINGS: OFF'; btn.className = 'px-2 py-0.5 rounded border border-slate-700 text-slate-400 hover:border-emerald-400'; }
}
function haversineMilesAndBearing(lat1, lon1, lat2, lon2) {
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const dist = 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const brng = (Math.atan2(Math.sin(dLon) * Math.cos(toRad(lat2)), Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon)) * 180 / Math.PI + 360) % 360;
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return { dist, compass: dirs[Math.round(brng / 22.5) % 16] };
}
function handleMapTapForEta(e) {
  const reg = getRegion();
  const { dist, compass } = haversineMilesAndBearing(reg.hqCoords[0], reg.hqCoords[1], e.latlng.lat, e.latlng.lng);
  const etaMin = Math.round((dist / 45) * 60);
  document.getElementById('etaReadout').textContent = `🎯 ${dist.toFixed(1)} mi ${compass} of HQ — ~${etaMin} min ETA at 45 mph`;
  if (etaMarker) map.removeLayer(etaMarker);
  etaMarker = L.circleMarker(e.latlng, { radius: 5, color: '#facc15', weight: 2, fillColor: '#eab308', fillOpacity: 0.7 }).addTo(map).bindPopup(`<strong>${dist.toFixed(1)} mi ${compass}</strong><br>~${etaMin} min out at 45 mph`).openPopup();
  bus.emit('map:tap', { lat: e.latlng.lat, lng: e.latlng.lng, dist, compass, popup: etaMarker.getPopup() });
}
function getIemBase() { return useNetlifyProxyForRadar ? '/proxy/iem' : 'https://mesonet.agron.iastate.edu'; }
function applyBasemap(mode) {
  basemapMode = mode;
  if (baseTileLayer) map.removeLayer(baseTileLayer);
  baseTileLayer = mode === 'TOPO'
    ? L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenTopoMap', maxZoom: 17 })
    : mode === 'STREET'
      ? L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap', maxZoom: 18 })
      : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap', maxZoom: 18, className: 'osm-dark-tiles' });
  baseTileLayer.addTo(map);
  baseTileLayer.bringToBack();
  document.getElementById('basemapBtn').textContent = `MAP: ${mode}`;
}
function cycleBasemap() { const order = ['DARK', 'TOPO', 'STREET']; applyBasemap(order[(order.indexOf(basemapMode) + 1) % order.length]); }
function initMap() {
  const reg = getRegion();
  map = L.map('radarMap', { center: reg.mapCenter, zoom: reg.mapZoom, zoomControl: true });
  applyBasemap('DARK');
  map.on('click', handleMapTapForEta);
  nwsPolygonGroup = L.layerGroup().addTo(map);
  drillLayerGroup = L.layerGroup();
  mountHqAndRangeRings();
  mountAllCorridorPins();
  mountRadarFrames(false);
}
function mountAllCorridorPins() {
  Object.values(corridorGroups).forEach(g => map.removeLayer(g));
  corridorGroups = {}; corridorVisible = {};
  const reg = getRegion(), bar = document.getElementById('corridorToggleBar');
  bar.innerHTML = '';

  Object.keys(reg.camPins).forEach(corridor => {
    const meta = reg.corridorMeta[corridor];
    const grp = L.layerGroup().addTo(map);
    corridorGroups[corridor] = grp;
    corridorVisible[corridor] = true;

    const btn = document.createElement('button');
    btn.id = `cpin_${corridor}`;
    btn.onclick = () => toggleCorridor(corridor);
    btn.className = `px-2 py-0.5 rounded border ${meta.activeBtn}`;
    btn.textContent = meta.label;
    bar.appendChild(btn);

    reg.camPins[corridor].forEach(cam => {
      const icon = L.divIcon({ className: '', html: `<div style="background:${meta.color};border:1.5px solid ${meta.border};color:#fff;font-size:9px;width:18px;height:18px;border-radius:9999px;display:flex;align-items:center;justify-content:center;opacity:0.85;">📍</div>`, iconSize: [18, 18], iconAnchor: [9, 9] });
      const m = L.marker(cam.coords, { icon }).bindTooltip(cam.name, { direction: 'top' });
      m.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        // If Road511 / Austin live cams are loaded, find the closest live cam to this intersection and show it immediately!
        if (liveCamsList.length > 0) {
          let best = liveCamsList[0], bestDist = 99999;
          liveCamsList.forEach(lc => {
            const d = Math.hypot(lc.lat - cam.coords[0], lc.lng - cam.coords[1]);
            if (d < bestDist) { bestDist = d; best = lc; }
          });
          selectLiveCam(best);
        } else {
          const titleEl = document.getElementById('dfwCamPromptTitle');
          if (titleEl) titleEl.textContent = `${cam.name} — Connect Road511 Key Above`;
        }
      });
      m.addTo(grp);
    });
  });
  updateAllCorridorsBtn();
}
function toggleCorridor(c) {
  const reg = getRegion();
  corridorVisible[c] = !corridorVisible[c];
  const btn = document.getElementById(`cpin_${c}`);
  if (corridorVisible[c]) { corridorGroups[c].addTo(map); btn.className = `px-2 py-0.5 rounded border ${reg.corridorMeta[c].activeBtn}`; }
  else { map.removeLayer(corridorGroups[c]); btn.className = 'px-2 py-0.5 rounded border border-slate-800 bg-slate-950 text-slate-500'; }
  updateAllCorridorsBtn();
}
function toggleAllCorridors() {
  const target = !Object.values(corridorVisible).some(Boolean);
  Object.keys(corridorVisible).forEach(c => { if (corridorVisible[c] !== target) toggleCorridor(c); });
  if (dynamicCamLayer) { if (target) dynamicCamLayer.addTo(map); else map.removeLayer(dynamicCamLayer); }
  updateAllCorridorsBtn();
}
function updateAllCorridorsBtn() { document.getElementById('cpin_ALL').textContent = Object.values(corridorVisible).some(Boolean) ? 'HIDE ALL' : 'SHOW ALL'; }
function getSliderOpacity() { return Number(document.getElementById('opacitySlider').value) / 100; }
function clearRadarFrames() { radarFrameLayers.forEach(l => { if (l) map.removeLayer(l); }); radarFrameLayers = new Array(RADAR_FRAMES.length).fill(null); tileOkCount = 0; tileErrCount = 0; updateTileStats(); }
function ensureRadarFrame(idx) {
  if (radarFrameLayers[idx]) return radarFrameLayers[idx];
  const frame = RADAR_FRAMES[idx], url = `${getIemBase()}/cache/tile.py/1.0.0/${frame.id}/{z}/{x}/{y}.png?_t=${Math.floor(Date.now() / 300000)}`;
  const layer = L.tileLayer(url, { attribution: 'IEM NEXRAD', opacity: idx === currentFrameIdx ? getSliderOpacity() : 0, maxZoom: 18 });
  layer.on('tileload', () => { tileOkCount++; updateTileStats(); });
  layer.on('tileerror', () => { tileErrCount++; updateTileStats(); });
  layer.addTo(map); radarFrameLayers[idx] = layer; return layer;
}
function mountRadarFrames(preloadAll = false) { clearRadarFrames(); if (preloadAll) RADAR_FRAMES.forEach((_, i) => ensureRadarFrame(i)); else ensureRadarFrame(currentFrameIdx); showRadarFrame(currentFrameIdx); }
function showRadarFrame(idx) {
  currentFrameIdx = idx; ensureRadarFrame(idx); const op = getSliderOpacity();
  radarFrameLayers.forEach((l, i) => { if (l) l.setOpacity(i === idx ? op : 0); });
  document.getElementById('loopScrubber').value = idx;
  const lbl = document.getElementById('loopFrameLabel'), frame = RADAR_FRAMES[idx];
  lbl.textContent = frame.label;
  lbl.className = frame.label === 'LIVE' ? 'text-[11px] font-mono-tech font-bold text-emerald-300 w-12 text-right shrink-0' : 'text-[11px] font-mono-tech font-bold text-cyan-300 w-12 text-right shrink-0';
}
function scrubRadarFrame(idx) { if (loopPlaying) stopRadarLoop(); showRadarFrame(idx); }
function stepRadarLoop() { if (!loopPlaying) return; const n = (currentFrameIdx + 1) % RADAR_FRAMES.length; showRadarFrame(n); loopTimeout = setTimeout(stepRadarLoop, n === RADAR_FRAMES.length - 1 ? 1400 : 650); }
function toggleRadarLoop() {
  const btn = document.getElementById('loopPlayBtn');
  if (loopPlaying) stopRadarLoop();
  else { loopPlaying = true; btn.textContent = '⏸ PAUSE'; btn.className = 'px-2.5 py-1 text-[11px] font-mono-tech font-bold rounded border border-emerald-500 bg-emerald-950/60 text-emerald-200 transition shrink-0'; RADAR_FRAMES.forEach((_, i) => ensureRadarFrame(i)); showRadarFrame(0); loopTimeout = setTimeout(stepRadarLoop, 700); }
}
function stopRadarLoop() { loopPlaying = false; clearTimeout(loopTimeout); const btn = document.getElementById('loopPlayBtn'); btn.textContent = '▶ LOOP 60M'; btn.className = 'px-2.5 py-1 text-[11px] font-mono-tech font-bold rounded border border-cyan-500/50 bg-cyan-950/50 text-cyan-200 hover:bg-cyan-900/60 transition shrink-0'; }
function updateRadarOpacity() { if (radarFrameLayers[currentFrameIdx]) radarFrameLayers[currentFrameIdx].setOpacity(getSliderOpacity()); }
function toggleIrClouds() {
  const btn = document.getElementById('irToggleBtn');
  irCloudsEnabled = !irCloudsEnabled;
  if (irCloudsEnabled) { irCloudLayer = L.tileLayer.wms(`${getIemBase()}/cgi-bin/wms/goes_east.cgi`, { layers: 'conus_ch13', format: 'image/png', transparent: true, opacity: 0.50, attribution: 'IEM GOES-East IR' }).addTo(map); btn.textContent = 'CLOUDS: ON'; btn.className = 'px-2 py-0.5 rounded border border-cyan-500 bg-cyan-950/50 text-cyan-200'; }
  else { if (irCloudLayer) map.removeLayer(irCloudLayer); irCloudLayer = null; btn.textContent = 'CLOUDS: OFF'; btn.className = 'px-2 py-0.5 rounded border border-slate-700 hover:border-cyan-500 text-slate-300'; }
}
function getPolygonStyle(ev) {
  const e = (ev || '').toLowerCase();
  if (e.includes('tornado'))     return { color: '#ff1744', weight: 2.5, fillColor: '#ff1744', fillOpacity: 0.22 };
  if (e.includes('severe'))      return { color: '#facc15', weight: 2.2, fillColor: '#facc15', fillOpacity: 0.18 };
  if (e.includes('flash flood')) return { color: '#22c55e', weight: 2.2, fillColor: '#22c55e', fillOpacity: 0.18 };
  return { color: '#f97316', weight: 1.6, dashArray: '4, 4', fillColor: '#f97316', fillOpacity: 0.12 };
}
function renderNwsPolygonsOnMap(features) {
  nwsPolygonGroup.clearLayers();
  const geoFeatures = (features || []).filter(f => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'));
  activePolygonCount = geoFeatures.length;
  if (geoFeatures.length > 0) {
    L.geoJSON({ type: 'FeatureCollection', features: geoFeatures }, {
      style: f => getPolygonStyle(f.properties?.event),
      onEachFeature: (f, l) => { const p = f.properties || {}; l.bindPopup(`<div style="max-width:230px;"><div style="font-weight:bold;color:#f87171;">${escapeHtml(p.event || 'NWS Alert')}</div><div style="font-size:11px;color:#cbd5e1;">${escapeHtml(p.headline || '')}</div></div>`); }
    }).addTo(nwsPolygonGroup);
  }
  updatePolygonButton();
  bus.emit('alerts:polygons', { features: geoFeatures, drill: false });
}
function updatePolygonButton() { const btn = document.getElementById('polyToggleBtn'); btn.textContent = `POLYGONS: ${polygonsVisible ? 'ON' : 'OFF'} (${activePolygonCount})`; btn.className = polygonsVisible ? 'px-2 py-0.5 rounded border border-red-500/50 bg-red-950/30 text-red-200 hover:border-red-400' : 'px-2 py-0.5 rounded border border-slate-700 text-slate-400 hover:border-red-400'; }
function togglePolygons() { polygonsVisible = !polygonsVisible; if (polygonsVisible) nwsPolygonGroup.addTo(map); else map.removeLayer(nwsPolygonGroup); updatePolygonButton(); }
function updateTileStats() { document.getElementById('radarTileStats').textContent = `TILES: ${tileOkCount} OK / ${tileErrCount} ERR`; }
function recenterMap() { const r = getRegion(); map.setView(r.mapCenter, r.mapZoom); }
function zoomConus() { map.setView([37.5, -96.0], 4); }
function updateProxyButton() { document.getElementById('proxyToggle').textContent = useNetlifyProxyForRadar ? 'RADAR: PROXY' : 'RADAR: DIRECT'; }
function toggleProxyMode() { useNetlifyProxyForRadar = !useNetlifyProxyForRadar; updateProxyButton(); mountRadarFrames(loopPlaying); if (irCloudsEnabled) { toggleIrClouds(); toggleIrClouds(); } fetchNwsAlerts(); }
function renderSyntheticCell(lat, lng) {
  drillLayerGroup.clearLayers();
  [{ r: 9500, c: '#22c55e', o: 0.24 }, { r: 5500, c: '#eab308', o: 0.38 }, { r: 2800, c: '#ef4444', o: 0.52 }, { r: 1100, c: '#d946ef', o: 0.74 }]
    .forEach(x => L.circle([lat, lng], { radius: x.r, color: 'transparent', fillColor: x.c, fillOpacity: x.o }).addTo(drillLayerGroup));
  const ring = [[lat - 0.02, lng - 0.02], [lat + 0.08, lng + 0.01], [lat + 0.11, lng + 0.13], [lat - 0.01, lng + 0.09]];
  L.polygon(ring, { color: '#ff2a2a', weight: 2, dashArray: '6, 4', fillColor: '#ff2a2a', fillOpacity: 0.14 }).addTo(drillLayerGroup);
  // Simulated warning polygon (GeoJSON is lng,lat). Fires every drill step (1.5s), so listeners should skip work when nothing changed.
  const coords = [...ring, ring[0]].map(([a, b]) => [b, a]);
  bus.emit('alerts:polygons', { drill: true, features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: { event: 'Tornado Warning', headline: 'DRILL: simulated tornado warning', drill: true } }] });
}
function toggleDrillMode() {
  const btn = document.getElementById('drillToggle'), radarBadge = document.getElementById('radarStatusBadge'), reg = getRegion();
  drillActive = !drillActive;
  if (drillActive) {
    bus.emit('drill:changed', { active: true });
    if (loopPlaying) stopRadarLoop(); recenterMap();
    btn.textContent = 'DRILL: ACTIVE'; btn.className = 'px-2.5 py-1.5 text-xs font-mono-tech font-bold rounded border border-red-500 bg-red-950/60 text-red-200 transition';
    radarBadge.textContent = 'SIMULATED'; radarBadge.className = 'text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-red-500/25 text-red-300 border border-red-500/40';
    stormLat = reg.hqCoords[0] - 0.04; stormLng = reg.hqCoords[1] - 0.07;
    drillLayerGroup.addTo(map); renderSyntheticCell(stormLat, stormLng);
    applyTelemetryUI({ cape: 3450, li: -7.2, cin: -15, temp: 84, dew: 71, rh: 68, wind: 28, gusts: 58, windDir: 215, pressure: 998.4, wind80m: 49, source: 'SIMULATOR' });
    setAlertBanner('DANGER', `DRILL: TORNADO WARNING — ${reg.hqLabel.toUpperCase()} (SIMULATED SUPERCELL NE AT 35 MPH)`);
    bus.emit('alerts:point', { level: 'DANGER', features: [{ properties: { id: 'DRILL', event: 'Tornado Warning', headline: 'DRILL: simulated tornado warning' } }], drill: true });
    drillTimer = setInterval(() => { stormLat += 0.004; stormLng += 0.006; if (stormLat > reg.hqCoords[0] + 0.10) { stormLat = reg.hqCoords[0] - 0.04; stormLng = reg.hqCoords[1] - 0.07; } renderSyntheticCell(stormLat, stormLng); }, 1500);
  } else {
    btn.textContent = 'DRILL: OFF'; btn.className = 'px-2.5 py-1.5 text-xs font-mono-tech font-bold rounded border border-amber-500/50 bg-amber-950/40 text-amber-300 transition';
    radarBadge.textContent = 'LIVE'; radarBadge.className = 'text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-slate-800 text-slate-300';
    clearInterval(drillTimer); drillLayerGroup.clearLayers(); map.removeLayer(drillLayerGroup);
    bus.emit('drill:changed', { active: false });
    refreshAllData();
  }
}
