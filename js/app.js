// SKYWARN Console: app.js
// Startup and the refresh cycle: region switching, sync timer, clock, and page init. Loads last.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.

function switchRegion(regionId) {
  if (!REGIONS[regionId]) return;
  stopAllAudio();
  currentRegionId = regionId;
  localStorage.setItem('tx_skywarn_region_v13', regionId);
  const reg = getRegion();

  ['DFW', 'ATX'].forEach(id => {
    const b = document.getElementById(`regBtn_${id}`);
    b.className = id === regionId
      ? (id === 'DFW' ? 'px-2.5 py-1 rounded font-bold bg-cyan-500/25 text-cyan-200 border border-cyan-500/60 transition' : 'px-2.5 py-1 rounded font-bold bg-amber-500/25 text-amber-200 border border-amber-500/60 transition')
      : 'px-2.5 py-1 rounded font-bold text-slate-400 hover:text-slate-200 transition';
  });

  document.getElementById('headerTitle').innerHTML = reg.titleHtml;
  document.getElementById('headerCoords').textContent = reg.coordsText;
  document.getElementById('wtab_afd').textContent = `NWS ${reg.nwsOffice}`;
  document.getElementById('metarRegionLabel').textContent = reg.metars.join(' • ');
  document.getElementById('audioDeckTitle').textContent = reg.audioTitle;
  document.getElementById('audioDeckSub').textContent = reg.audioSub;
  document.getElementById('clubCamBtn').textContent = reg.clubCamLabel;
  document.getElementById('etaReadout').textContent = `🎯 Tap anywhere on map for distance, bearing & ETA to ${reg.hqLabel}`;

  renderLocalTvButtons();
  buildAudioMatrix();
  mountHqAndRangeRings();
  mountAllCorridorPins();
  map.setView(reg.mapCenter, reg.mapZoom);
  if (etaMarker) { map.removeLayer(etaMarker); etaMarker = null; }

  loadRegionLiveCams();
  refreshAllData();
  bus.emit('region:changed', { region: reg });
}
function resetSyncProgress() { syncElapsedSec = 0; updateSyncBarUI(); }
function updateSyncBarUI() {
  document.getElementById('syncProgressBar').style.width = `${Math.min(100, (syncElapsedSec / SYNC_INTERVAL_SEC) * 100).toFixed(1)}%`;
  const rem = Math.max(0, SYNC_INTERVAL_SEC - syncElapsedSec);
  document.getElementById('syncCountdownLabel').textContent = `NEXT SYNC: ${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}`;
}
function updateClock() { const now = new Date(); document.getElementById('clockDisplay').textContent = `${now.toLocaleTimeString('en-US', { hour12: false, timeZoneName: 'short' })} • ${now.toISOString().substring(11, 19)}Z`; }
function refreshAllData() {
  resetSyncProgress();
  if (!drillActive) { fetchOpenMeteo(); fetchNwsAlerts(); fetchAirportMetars(); mountRadarFrames(loopPlaying); }
  fetchSevereWire(); fetchNwsAfd(); prefetchCoreYouTubeFeeds(); fetchLocalNews(); fetchSolarPropagation();
  bus.emit('sync');
}
window.addEventListener('DOMContentLoaded', () => {
  updateClock();
  setInterval(() => { updateClock(); syncElapsedSec++; if (syncElapsedSec >= SYNC_INTERVAL_SEC) refreshAllData(); else updateSyncBarUI(); }, 1000);
  const savedYt = localStorage.getItem('dfw_custom_yt_v13');
  if (savedYt) document.getElementById('customYtInput').value = savedYt;
  const savedR511 = localStorage.getItem('tx_road511_key_v13');
  if (savedR511) document.getElementById('road511KeyInput').value = savedR511;

  updateProxyButton();
  initMap();
  switchRegion(currentRegionId);
  bus.emit('app:ready');
});
