// SKYWARN Console: cams.js
// Pane 2, live cameras: Road511, City of Austin cams, camera pins on the map, quad/single view, skycam dock.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.

// Live Camera State (Austin Open Data + Road511 TX)
let liveCamsList = [];
     // [{ id, name, imgUrl, lat, lng, source }]
let activeCamViewMode = 'QUAD';
 // 'QUAD' | 'SINGLE'
let selectedCamObj = null;
let camAutoRefresh = false;
// Default OFF to save Road511/bandwidth credits; user can toggle 60s ON
let camRefreshTimer = null;
let dynamicCamLayer = null;
function saveAndLoadRoad511() {
  const val = document.getElementById('road511KeyInput').value.trim();
  localStorage.setItem('tx_road511_key_v13', val);
  if (!val) {
    logDiag('INFO', 'ROAD511', 'Cleared Road511 API key.');
    loadRegionLiveCams();
    return;
  }
  logDiag('INFO', 'ROAD511', 'Saved Road511 key locally. Fetching live Texas cameras...');
  loadRegionLiveCams();
}
async function loadRegionLiveCams() {
  const reg = getRegion();
  const road511Key = localStorage.getItem('tx_road511_key_v13') || '';
  liveCamsList = [];
  selectedCamObj = null;
  if (dynamicCamLayer) { map.removeLayer(dynamicCamLayer); dynamicCamLayer = null; }

  // 1) If Road511 key is present, fetch live Texas highway cams around current region HQ (works for BOTH DFW & ATX/San Marcos!)
  if (road511Key) {
    try {
      const [lat, lng] = reg.hqCoords;
      const base = isFileProtocol ? 'https://api.road511.com' : '/proxy/road511';
      const url = `${base}/api/v1/features?type=cameras&jurisdiction=TX&lat=${lat}&lng=${lng}&radius_km=65&limit=100`;
      const res = await fetchT(url, { headers: { 'X-API-Key': road511Key } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const items = json.data || json.features || [];

      items.forEach(item => {
        const p = item.properties || item;
        const imgUrl = p.image_url || p.imageUrl || p.snapshot_url || p.url || p.details?.image_url || '';
        const cLat = Number(p.latitude ?? item.geometry?.coordinates?.[1]);
        const cLng = Number(p.longitude ?? item.geometry?.coordinates?.[0]);
        const name = p.title || p.name || p.description || p.road || 'TX Highway Cam';
        if (imgUrl && !isNaN(cLat) && !isNaN(cLng)) {
          liveCamsList.push({ id: String(p.id || Math.random()), name, imgUrl, lat: cLat, lng: cLng, source: 'ROAD511' });
        }
      });
      logDiag('OK', 'ROAD511', `Loaded ${liveCamsList.length} live TX highway cameras near ${reg.id}.`);
    } catch (err) {
      logDiag('WARN', 'ROAD511', `Road511 fetch failed: ${err.message}`);
    }
  }

  // 2) In ATX mode, ALWAYS also pull City of Austin's free public-domain active cameras (zero API key!)
  if (reg.id === 'ATX') {
    try {
      let res;
      try {
        res = await fetchT('https://data.austintexas.gov/resource/b4k4-adkb.json?camera_status=TURNED_ON&$limit=160');
      } catch (e) {
        if (!isFileProtocol) res = await fetchT('/proxy/atxcams/resource/b4k4-adkb.json?camera_status=TURNED_ON&$limit=160');
      }
      if (res && res.ok) {
        const rows = await res.json();
        let added = 0;
        rows.forEach(r => {
          const imgUrl = r.screenshot_address || (r.camera_id ? `https://cctv.austinmobility.io/image/${r.camera_id}.jpg` : '');
          const coords = r.location?.coordinates; // [lng, lat]
          if (imgUrl && Array.isArray(coords) && coords.length === 2) {
            liveCamsList.push({
              id: `atx_${r.camera_id}`,
              name: r.location_name || `Austin Cam #${r.camera_id}`,
              imgUrl,
              lat: Number(coords[1]),
              lng: Number(coords[0]),
              source: 'ATX OPEN'
            });
            added++;
          }
        });
        logDiag('OK', 'ATX-CAMS', `Loaded ${added} active City of Austin traffic cameras (with verified live JPEGs).`);
      }
    } catch (err) {
      logDiag('WARN', 'ATX-CAMS', `Austin Open Data fetch failed: ${err.message}`);
    }
  }

  mountDynamicLiveCamPins();
  if (liveCamsList.length > 0) selectedCamObj = liveCamsList[0];
  renderLiveCamPane();
}
function mountDynamicLiveCamPins() {
  if (dynamicCamLayer) map.removeLayer(dynamicCamLayer);
  if (liveCamsList.length === 0) return;

  dynamicCamLayer = L.layerGroup().addTo(map);
  liveCamsList.forEach(cam => {
    const isR511 = cam.source === 'ROAD511';
    const bg = isR511 ? '#047857' : '#0e7490';
    const border = isR511 ? '#34d399' : '#22d3ee';
    const icon = L.divIcon({
      className: '',
      html: `<div style="background:${bg};border:1.5px solid ${border};color:#fff;font-size:9px;width:20px;height:20px;border-radius:9999px;display:flex;align-items:center;justify-content:center;box-shadow:0 0 6px ${border};cursor:pointer;">📷</div>`,
      iconSize: [20, 20], iconAnchor: [10, 10]
    });

    const marker = L.marker([cam.lat, cam.lng], { icon })
      .bindTooltip(`${cam.name} (click to view in Pane 2)`, { direction: 'top', offset: [0, -8] });

    // SINGLE CLICK IMMEDIATELY DISPLAYS THE LIVE PHOTO IN PANE 2!
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      selectLiveCam(cam);
    });

    marker.addTo(dynamicCamLayer);
  });
}
function selectLiveCam(cam) {
  selectedCamObj = cam;
  activeCamViewMode = 'SINGLE';
  renderLiveCamPane();
  logDiag('OK', 'CAM-VIEW', `Loaded live snapshot in Pane 2: ${cam.name}`);
}
function cacheBustUrl(url) {
  return `${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`;
}
function renderLiveCamPane() {
  const reg = getRegion();
  const ctrl = document.getElementById('camPaneControls');
  const stage = document.getElementById('liveCamStage');
  const badge = document.getElementById('camSourceBadge');
  clearInterval(camRefreshTimer);

  if (liveCamsList.length > 0) {
    badge.textContent = `${liveCamsList.length} LIVE CAMS`;
    badge.className = 'text-[9px] font-mono-tech px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';

    ctrl.innerHTML = `
      <button onclick="setCamViewMode('QUAD')" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border ${activeCamViewMode === 'QUAD' ? 'border-cyan-500 bg-cyan-950/50 text-cyan-200' : 'border-slate-700 text-slate-400'}">2×2 QUAD</button>
      <button onclick="setCamViewMode('SINGLE')" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border ${activeCamViewMode === 'SINGLE' ? 'border-cyan-500 bg-cyan-950/50 text-cyan-200' : 'border-slate-700 text-slate-400'}">SINGLE</button>
      <button onclick="toggleCamAutoRefresh()" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border ${camAutoRefresh ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-200' : 'border-slate-700 text-slate-400'}">${camAutoRefresh ? '60s: ON' : '60s: OFF'}</button>
      <button onclick="refreshLiveCamImages()" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border border-slate-700 text-cyan-300 hover:border-cyan-500" title="Refresh snapshots">↻</button>
    `;

    if (activeCamViewMode === 'QUAD') {
      const quadCams = liveCamsList.slice(0, 4);
      stage.innerHTML = `
        <div class="grid grid-cols-2 gap-1.5">
          ${quadCams.map((c, i) => `
            <div onclick="selectLiveCam(liveCamsList[${i}])" class="cursor-pointer rounded border border-slate-800 bg-[#090e1a] overflow-hidden hover:border-cyan-500/60 transition">
              <img data-live-cam-src="${escapeHtml(c.imgUrl)}" src="${escapeHtml(cacheBustUrl(c.imgUrl))}" alt="${escapeHtml(c.name)}"
                class="w-full h-28 object-cover bg-black"
                onerror="this.alt='Snapshot unavailable'; this.classList.add('opacity-40')" />
              <div class="px-1.5 py-0.5 text-[9px] font-mono-tech text-cyan-200 truncate">${escapeHtml(c.name)}</div>
            </div>
          `).join('')}
        </div>
        <div class="text-[9px] font-mono-tech text-slate-400 flex items-center justify-between gap-2">
          <span>Click any 📷 pin on the map (or tile above) to inspect live</span>
          <button onclick="openCompanionWindow('https://its.txdot.gov/its/District/${reg.txdotDistrict}/cameras', 'TxDOT_${reg.txdotDistrict}')" class="text-amber-300 hover:underline shrink-0">TXDOT ${reg.txdotDistrict} ↗</button>
        </div>
      `;
    } else {
      const cam = selectedCamObj || liveCamsList[0];
      stage.innerHTML = `
        <div class="rounded border border-cyan-500/40 bg-[#090e1a] overflow-hidden">
          <img data-live-cam-src="${escapeHtml(cam.imgUrl)}" src="${escapeHtml(cacheBustUrl(cam.imgUrl))}" alt="${escapeHtml(cam.name)}"
            class="w-full h-56 object-cover bg-black" />
          <div class="px-2.5 py-1.5 text-[10px] font-mono-tech text-cyan-200 flex items-center justify-between gap-2">
            <span class="truncate font-bold">${escapeHtml(cam.name)}</span>
            <span class="text-emerald-400 shrink-0">${cam.source} • LIVE</span>
          </div>
        </div>
        <div class="text-[9px] font-mono-tech text-slate-400 flex items-center justify-between">
          <span>Tap any other 📷 pin on the radar to switch cameras instantly</span>
          <button onclick="setCamViewMode('QUAD')" class="text-cyan-300 hover:underline">BACK TO 2×2 QUAD</button>
        </div>
      `;
    }

    if (camAutoRefresh) camRefreshTimer = setInterval(refreshLiveCamImages, 60000);
  } else {
    // Fallback when no Road511 key is entered yet in DFW mode
    badge.textContent = 'NO KEY YET';
    badge.className = 'text-[9px] font-mono-tech px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40';
    const savedSkycam = localStorage.getItem('dfw_skycam_yt_v13') || '';
    ctrl.innerHTML = `
      <button onclick="openCompanionWindow('https://unifi.ui.com/', 'RWK_UniFi')" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border border-amber-500/50 bg-amber-950/35 text-amber-200 hover:bg-amber-900/50">RWK UNIFI ↗</button>
      <button onclick="openCompanionWindow('https://its.txdot.gov/its/District/${reg.txdotDistrict}/cameras', 'TxDOT_${reg.txdotDistrict}')" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border border-cyan-500/50 bg-cyan-950/35 text-cyan-200 hover:bg-cyan-900/50">TXDOT ${reg.txdotDistrict} ↗</button>
    `;

    stage.innerHTML = `
      <div class="relative w-full aspect-video bg-[#070b14] rounded border border-slate-800 overflow-hidden flex items-center justify-center">
        <iframe id="dfwCamIframe" class="w-full h-full ${savedSkycam ? '' : 'hidden'}"
          src="${savedSkycam ? `https://www.youtube.com/embed/${extractYouTubeId(savedSkycam)}?autoplay=1&mute=1` : ''}"
          referrerpolicy="strict-origin-when-cross-origin" frameborder="0" allowfullscreen></iframe>
        <div id="dfwCamPlaceholder" class="p-4 text-center space-y-2 ${savedSkycam ? 'hidden' : ''}">
          <div id="dfwCamPromptTitle" class="text-xs font-mono-tech text-cyan-300 uppercase">DFW Live Highway Cams</div>
          <p class="text-[11px] text-slate-400 max-w-xs leading-relaxed">
            Paste a free <a href="https://road511.com/" target="_blank" rel="noopener" class="text-amber-300 underline">road511.com</a> API key in the bar above to unlock click-to-view US-75, I-635, I-35E &amp; I-30 photos right here—or dock a muted YouTube skycam below.
          </p>
        </div>
      </div>
      <div class="flex items-center gap-1.5">
        <input id="dfwSkycamInput" type="text" value="${escapeHtml(savedSkycam)}" placeholder="Or paste a DFW YouTube Skycam URL / ID (always muted)..."
          class="flex-1 px-2 py-1 text-[10px] font-mono-tech rounded bg-[#0c1322] border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500" />
        <button onclick="loadDfwSkycam()" class="px-2.5 py-1 text-[10px] font-mono-tech font-bold rounded border border-cyan-500/50 bg-cyan-950/50 text-cyan-200 hover:bg-cyan-900/60 shrink-0">DOCK CAM</button>
      </div>
    `;
  }
}
function setCamViewMode(m) { activeCamViewMode = m; renderLiveCamPane(); }
function toggleCamAutoRefresh() { camAutoRefresh = !camAutoRefresh; renderLiveCamPane(); }
function refreshLiveCamImages() {
  document.querySelectorAll('img[data-live-cam-src]').forEach(img => {
    img.src = cacheBustUrl(img.getAttribute('data-live-cam-src'));
  });
}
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
