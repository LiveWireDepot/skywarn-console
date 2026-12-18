// SKYWARN Console: media.js
// Pane 1 and the audio deck: live TV (HLS), YouTube channels, radio streams, repeaters, test tone, SOLO/MIX.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.

let audioSoloMode = true;
let hlsInstance = null;
let channelLatestVideo = {};
// Live status per source id, from /api/ytlive (netlify/edge-functions/ytlive.js): { state, vid, title }
let channelLive = {}, channelLiveCheckedAt = 0;
let audioElements = {};
let toneCtx = null, toneOsc = null, toneActive = false;
function toggleAudioFocusMode() {
  audioSoloMode = !audioSoloMode;
  const btn = document.getElementById('audioModeBtn');
  btn.textContent = audioSoloMode ? 'AUDIO: SOLO' : 'AUDIO: MIX';
  btn.className = audioSoloMode
    ? 'px-2 py-1.5 text-[11px] font-mono-tech font-semibold rounded border border-emerald-500/40 bg-emerald-950/30 text-emerald-200 hover:border-emerald-400 transition'
    : 'px-2 py-1.5 text-[11px] font-mono-tech font-semibold rounded border border-amber-500/40 bg-amber-950/30 text-amber-200 hover:border-amber-400 transition';
}
function renderLocalTvButtons() {
  const reg = getRegion();
  document.getElementById('localTvBtnBar').innerHTML = `<span class="text-[9px] font-mono-tech text-emerald-300/90 font-bold mr-0.5">LIVE TV:</span>` +
    reg.tvButtons.map(b => {
      const fn = b.type === 'hls' ? `dockHlsStream('${b.key}')` : `dockChannelLatest('${b.key}')`;
      return `<button onclick="${fn}" class="px-2 py-0.5 text-[10px] font-mono-tech font-bold rounded border ${b.style} hover:brightness-125 transition">${b.label}</button>`;
    }).join('');
  paintLiveDots();
}
function stopHls() {
  if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
  const v = document.getElementById('hlsVideoPlayer');
  v.pause(); v.removeAttribute('src'); v.load(); v.classList.add('hidden');
}
function unloadVideo() {
  stopHls();
  const iframe = document.getElementById('ytPlayer');
  iframe.src = ''; iframe.classList.add('hidden');
  document.getElementById('ytPlaceholder').classList.remove('hidden');
  document.getElementById('dockedVideoTitle').textContent = 'Player stopped.';
}
function dockHlsStream(key) {
  const stream = DIRECT_HLS_STREAMS[key];
  if (!stream) return;
  if (audioSoloMode) stopAllAudio();
  const iframe = document.getElementById('ytPlayer');
  iframe.src = ''; iframe.classList.add('hidden');
  document.getElementById('ytPlaceholder').classList.add('hidden');
  stopHls();

  const video = document.getElementById('hlsVideoPlayer');
  video.classList.remove('hidden');
  document.getElementById('dockedVideoTitle').textContent = `CONNECTING: ${stream.label} (Direct HLS)...`;

  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = stream.url;
    video.play().then(() => document.getElementById('dockedVideoTitle').textContent = `LIVE TV: ${stream.label}`).catch(() => {});
  } else if (window.Hls && Hls.isSupported()) {
    hlsInstance = new Hls();
    hlsInstance.loadSource(stream.url);
    hlsInstance.attachMedia(video);
    hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => { video.play().catch(() => {}); document.getElementById('dockedVideoTitle').textContent = `LIVE TV: ${stream.label}`; });
    hlsInstance.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) { document.getElementById('dockedVideoTitle').textContent = `${stream.label} off-air right now.`; stopHls(); document.getElementById('ytPlaceholder').classList.remove('hidden'); } });
  }
}
function dockYouTubeVideo(vid, title = '') {
  if (!vid) return;
  if (audioSoloMode) stopAllAudio();
  stopHls();
  const iframe = document.getElementById('ytPlayer');
  iframe.src = `https://www.youtube.com/embed/${vid}?autoplay=1&mute=1`;
  iframe.classList.remove('hidden');
  document.getElementById('ytPlaceholder').classList.add('hidden');
  document.getElementById('dockedVideoTitle').textContent = title ? `PLAYING: ${title}` : `PLAYING: ${vid}`;
}
async function resolveYouTubeChannel(ch) {
  if (isFileProtocol) return null;
  // 1) If direct Atom proxy exists, fetch immediately
  if (ch.proxy) {
    return await fetchYtAtomFeed(ch.proxy, ch.name);
  }
  // 2) Fixed channel ID: no lookup needed
  if (ch.channelId) return await fetchYtAtomFeed(`/proxy/ytid/${ch.channelId}`, ch.name);
  // 3) Fallback: resolve @handle -> UC... channel_id via /proxy/ythandle/* (cached in localStorage)
  let ucId = localStorage.getItem(`yt_ucid_v13_${ch.id}`);
  if (!ucId && ch.handle) {
    try {
      const res = await fetchT(`/proxy/ythandle/${ch.handle}`);
      if (res.ok) {
        const html = await res.text();
        const m = html.match(/"externalId":"(UC[a-zA-Z0-9_-]{22})"/) || html.match(/"browseId":"(UC[a-zA-Z0-9_-]{22})"/);
        if (m) {
          ucId = m[1];
          localStorage.setItem(`yt_ucid_v13_${ch.id}`, ucId);
          logDiag('OK', 'YT-RESOLVE', `Resolved @${ch.handle} -> ${ucId}`);
        }
      }
    } catch (err) {
      logDiag('WARN', 'YT-RESOLVE', `Could not resolve @${ch.handle}: ${err.message}`);
    }
  }
  if (ucId) {
    return await fetchYtAtomFeed(`/proxy/ytid/${ucId}`, ch.name);
  }
  return null;
}
async function fetchYtAtomFeed(url, sourceName) {
  try {
    const res = await fetchT(url);
    if (!res.ok) return null;
    const xmlText = await res.text();
    if (xmlText.trim().startsWith('<!DOCTYPE html')) return null;
    const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    const entries = Array.from(doc.querySelectorAll('entry'));
    if (entries.length === 0) return null;
    // Newest upload. Whether anything is live right now comes from refreshLiveStatus(), not from titles:
    // an old clip titled "LIVE: ..." is not live.
    const latest = entries[0];
    const title = latest.querySelector('title')?.textContent?.trim() || '';
    const vidNode = latest.getElementsByTagNameNS('*', 'videoId')[0] || latest.querySelector('id');
    const vid = (vidNode?.textContent?.trim() || '').replace('yt:video:', '');
    const published = Date.parse(latest.querySelector('published')?.textContent || '') || null;
    return (title && vid) ? { source: sourceName, title, vid, published } : null;
  } catch (err) { return null; }
}
function timeAgo(ts) {
  if (!ts) return '';
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} hr ago`;
  return `${Math.round(min / 1440)} days ago`;
}
// Ask the edge function which channels are live now. Cheap: one small JSON for all channels, cached ~2 min.
async function refreshLiveStatus() {
  if (isFileProtocol) return;
  const withIds = YT_CHANNELS.filter(c => c.channelId);
  if (!withIds.length) return;
  try {
    const res = await fetchT(`/api/ytlive?ids=${withIds.map(c => c.channelId).join(',')}`, {}, 20000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    channelLive = {};
    withIds.forEach(c => { channelLive[c.id] = data.channels?.[c.channelId] || { state: 'unknown' }; });
    channelLiveCheckedAt = Date.now();
    const onAir = withIds.filter(c => channelLive[c.id].state === 'live').map(c => c.name);
    logDiag('OK', 'YT-LIVE', onAir.length ? `Live now: ${onAir.join(', ')}` : 'No YouTube channels live right now');
  } catch (err) {
    channelLive = {};
    logDiag('WARN', 'YT-LIVE', `Live check unavailable: ${err.message}`);
  }
  paintLiveDots();
}
// Red dot on every button whose channel is live now; also the "On air now" line in Pane 1.
function paintLiveDots() {
  document.querySelectorAll('button[onclick^="dockChannelLatest("]').forEach(btn => {
    const id = (btn.getAttribute('onclick').match(/dockChannelLatest\('([^']+)'\)/) || [])[1];
    const st = channelLive[id]?.state;
    btn.classList.toggle('yt-live', st === 'live');
    btn.title = st === 'live' ? `LIVE NOW: ${channelLive[id].title}` : st === 'upcoming' ? `Scheduled: ${channelLive[id].title}` : '';
  });
  const line = document.getElementById('liveNowLine');
  if (!line) return;
  const reg = getRegion();
  // Only this region's channels, and only sources not hidden in the LAYOUT drawer
  const shownHere = c => { const src = SOURCES.find(x => x.id === c.id); return (!src || sourceInRegion(src, currentRegionId)) && (typeof isSourceShown !== 'function' || isSourceShown(c.id)); };
  const live = YT_CHANNELS.filter(c => channelLive[c.id]?.state === 'live' && shownHere(c));
  if (!channelLiveCheckedAt) { line.textContent = 'Tap any button to play it here. Live check unavailable right now.'; return; }
  line.innerHTML = live.length
    ? `<span class="text-red-300 font-bold">● ON AIR NOW:</span> ${live.map(c => escapeHtml(c.name)).join(' · ')}`
    : `No YouTube channels live right now. Buttons play each channel's latest video, labeled NOT LIVE. ${reg.id === 'DFW' ? 'WFAA' : 'KVUE'} (HLS) is the station's own stream.`;
}
async function dockChannelLatest(channelId) {
  const ch = YT_CHANNELS.find(c => c.id === channelId);
  if (!ch) return;
  const titleEl = document.getElementById('dockedVideoTitle');
  titleEl.textContent = `CHECKING ${ch.name} FOR A LIVE STREAM...`;
  if (Date.now() - channelLiveCheckedAt > 120000) await refreshLiveStatus();
  const live = channelLive[channelId];
  if (live?.state === 'live' && live.vid) {
    dockYouTubeVideo(live.vid);
    titleEl.innerHTML = `<span class="text-red-400 font-bold">● LIVE</span> ${escapeHtml(ch.name)}: ${escapeHtml(live.title)}`;
    return;
  }
  let item = channelLatestVideo[channelId];
  if (!item) {
    item = await resolveYouTubeChannel(ch);
    if (item) channelLatestVideo[channelId] = item;
  }
  if (item) {
    dockYouTubeVideo(item.vid);
    const why = live?.state === 'upcoming' ? `Live stream scheduled, not started ("${live.title}").` : live?.state === 'none' ? 'Not live right now.' : 'Could not check live status.';
    titleEl.innerHTML = `<span class="text-amber-300 font-bold">NOT LIVE</span> ${escapeHtml(why)} Latest video${item.published ? ` (${timeAgo(item.published)})` : ''}: ${escapeHtml(item.title)}`;
  } else {
    titleEl.textContent = `${ch.name} unavailable right now.`;
  }
}
function extractYouTubeId(input) {
  const s = (input || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:v=|\/live\/|youtu\.be\/|\/embed\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}
function loadCustomYouTube() {
  const raw = document.getElementById('customYtInput').value;
  const vid = extractYouTubeId(raw);
  if (!vid) return;
  localStorage.setItem('dfw_custom_yt_v13', raw.trim());
  dockYouTubeVideo(vid, 'Custom Stream');
}
async function prefetchCoreYouTubeFeeds() {
  if (isFileProtocol) return;
  refreshLiveStatus();
  await Promise.all(YT_CHANNELS.map(async ch => {
    const item = await resolveYouTubeChannel(ch);
    if (item) channelLatestVideo[ch.id] = item;
  }));
}
function buildAudioMatrix() {
  const reg = getRegion(), container = document.getElementById('unifiedAudioRow'), gridWrap = document.getElementById('audioGridWrap');
  container.innerHTML = ''; audioElements = {};
  gridWrap.className = reg.audioChannels.length <= 6 ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2' : 'grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2';

  reg.audioChannels.forEach(ch => {
    const savedUrl = localStorage.getItem(`skywarn_url_v13_${ch.id}`) || ch.defaultUrl;
    const borderClass = ch.isBroadcast ? (ch.accent === 'cyan' ? 'border-cyan-500/45 bg-[#0b111d]' : ch.accent === 'amber' ? 'border-amber-500/40 bg-[#0b101b]' : 'border-emerald-500/40 bg-[#0b101b]') : 'border-slate-800 bg-[#090e1a]';
    const card = document.createElement('div');
    card.className = `rounded-lg border ${borderClass} p-2 flex flex-col justify-between space-y-1.5`;
    card.innerHTML = `
      <div><div class="flex items-center justify-between gap-1"><span class="text-xs font-mono-tech font-bold text-slate-100">${ch.call}</span><span id="status_${ch.id}" class="text-[9px] font-mono-tech px-1 py-0.2 rounded bg-slate-800 text-slate-400">IDLE</span></div><div class="text-[10px] ${ch.isBroadcast ? 'text-emerald-300' : 'text-cyan-400/90'} truncate">${ch.county}</div><div class="text-[9px] font-mono-tech text-slate-500 truncate">${ch.freq}</div></div>
      <div class="space-y-1"><input id="url_${ch.id}" type="url" value="${escapeHtml(savedUrl)}" placeholder="https://... stream" onchange="localStorage.setItem('skywarn_url_v13_${ch.id}', this.value.trim())" class="w-full px-1.5 py-0.5 text-[9px] font-mono-tech rounded bg-[#050810] border border-slate-800 text-slate-300 placeholder-slate-600 focus:outline-none focus:border-cyan-500" /><div class="flex items-center gap-1">${ch.isBroadcast ? `<button id="btn_${ch.id}" onclick="toggleChannelAudio('${ch.id}')" class="flex-1 py-1 text-[10px] font-mono-tech font-bold rounded border border-emerald-500/50 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50 transition">▶ PLAY</button>` : `<button onclick="openCompanionWindow('${ch.webUrl}', 'Bfy_${ch.id}')" class="flex-1 text-center py-1 text-[10px] font-mono-tech font-bold rounded border border-cyan-500/40 bg-cyan-950/35 text-cyan-200 hover:bg-cyan-900/50 transition">WEB ↗</button><button id="btn_${ch.id}" onclick="toggleChannelAudio('${ch.id}')" class="px-2 py-1 text-[10px] font-mono-tech font-bold rounded border border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500 transition">▶</button>`}</div></div>`;
    container.appendChild(card);

    const audio = new Audio(); audio.preload = 'none';
    audio.addEventListener('waiting', () => setChannelStatus(ch.id, 'BUF', 'bg-amber-500/20 text-amber-300'));
    audio.addEventListener('playing', () => setChannelStatus(ch.id, 'LIVE', 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'));
    audio.addEventListener('error', () => { setChannelStatus(ch.id, 'ERR', 'bg-red-500/25 text-red-300'); const b = document.getElementById(`btn_${ch.id}`); if (b) b.textContent = ch.isBroadcast ? '▶ PLAY' : '▶'; });
    audioElements[ch.id] = audio;
  });
}
function setChannelStatus(id, label, classes) { const el = document.getElementById(`status_${id}`); if (el) { el.textContent = label; el.className = `text-[9px] font-mono-tech px-1 py-0.2 rounded ${classes}`; } }
function toggleChannelAudio(id) {
  const audio = audioElements[id], btn = document.getElementById(`btn_${id}`), url = document.getElementById(`url_${id}`).value.trim(), ch = getRegion().audioChannels.find(c => c.id === id);
  if (!audio || !ch) return;
  if (!audio.paused && audio.src) { audio.pause(); audio.removeAttribute('src'); audio.load(); btn.textContent = ch.isBroadcast ? '▶ PLAY' : '▶'; setChannelStatus(id, 'IDLE', 'bg-slate-800 text-slate-400'); return; }
  if (!url) { setChannelStatus(id, 'NO URL', 'bg-amber-500/20 text-amber-300'); return; }
  if (audioSoloMode) { const v = document.getElementById('hlsVideoPlayer'); if (v) v.muted = true; }
  audio.src = url; setChannelStatus(id, 'CONN', 'bg-cyan-500/20 text-cyan-300'); btn.textContent = ch.isBroadcast ? '■ STOP' : '■';
  audio.play().catch(() => { setChannelStatus(id, 'ERR', 'bg-red-500/25 text-red-300'); btn.textContent = ch.isBroadcast ? '▶ PLAY' : '▶'; });
}
function stopAllAudio() { Object.keys(audioElements).forEach(id => { const a = audioElements[id]; if (a && !a.paused) toggleChannelAudio(id); }); if (toneActive) toggleTestTone(); }
function toggleTestTone() {
  const btn = document.getElementById('toneBtn');
  if (toneActive) { toneOsc?.stop(); toneOsc?.disconnect(); toneActive = false; btn.textContent = '🔊 1kHz TONE'; }
  else { try { toneCtx = toneCtx || new (window.AudioContext || window.webkitAudioContext)(); toneOsc = toneCtx.createOscillator(); const g = toneCtx.createGain(); toneOsc.type = 'sine'; toneOsc.frequency.setValueAtTime(1000, toneCtx.currentTime); g.gain.setValueAtTime(0.08, toneCtx.currentTime); toneOsc.connect(g); g.connect(toneCtx.destination); toneOsc.start(); toneActive = true; btn.textContent = '■ STOP TONE'; } catch (err) {} }
}
