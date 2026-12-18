// SKYWARN Console: feeds.js
// Data feeds: NWS alert banner, airport METARs, GFS telemetry and trend charts, solar/HF propagation,
// the storm wire (NWS, SPC, AFD, local news) and the in-app reader.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.

let hourlyForecastData = null, activeMetricChart = null;
let solarDrawerOpen = false;
let activeWireTab = 'severe', severeItems = [], allNewsItems = [], severeFailed = [], newsFailed = [];
let afdData = { issued: '', text: 'Loading latest Area Forecast Discussion...' };
async function openInAppReader(item) {
  document.getElementById('readerBadge').textContent = item.source || 'BULLETIN';
  document.getElementById('readerTitle').textContent = item.title || 'Bulletin';
  const bodyEl = document.getElementById('readerBody'), extLink = document.getElementById('readerExtLink');

  if (item.link && item.link !== '#') { extLink.href = item.link; extLink.classList.remove('hidden'); }
  else extLink.classList.add('hidden');

  if (item.fullText) bodyEl.innerHTML = `<pre class="whitespace-pre-wrap font-mono-tech text-[11px] leading-relaxed text-slate-200">${escapeHtml(item.fullText)}</pre>`;
  else if (item.descriptionHtml) bodyEl.innerHTML = `<div class="space-y-2 text-xs text-slate-200 leading-relaxed">${item.descriptionHtml}</div>`;
  else bodyEl.innerHTML = `<div class="text-slate-400">Loading full bulletin text...</div>`;

  if (!isFileProtocol && item.source === 'SPC' && item.link && item.link.includes('spc.noaa.gov/')) {
    try {
      const spcPath = item.link.split('spc.noaa.gov/')[1];
      const res = await fetchT(`/proxy/spc/${spcPath}`);
      if (res.ok) {
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        const pre = doc.querySelector('pre');
        if (pre && pre.textContent.trim().length > 40) {
          bodyEl.innerHTML = `<pre class="whitespace-pre-wrap font-mono-tech text-[11px] leading-relaxed text-slate-200">${escapeHtml(pre.textContent.trim())}</pre>`;
        }
      }
    } catch (err) {}
  }
}
async function fetchAirportMetars() {
  const reg = getRegion(), container = document.getElementById('metarStrip');
  const results = await Promise.all(reg.metars.map(async (icao) => {
    try {
      const res = await fetchT(`https://api.weather.gov/stations/${icao}/observations/latest`, { headers: { 'Accept': 'application/geo+json' } });
      if (!res.ok) throw new Error();
      const p = (await res.json()).properties || {};
      return {
        icao, ok: true,
        tempF: p.temperature?.value != null ? Math.round(p.temperature.value * 9 / 5 + 32) : '--',
        dewF:  p.dewpoint?.value != null ? Math.round(p.dewpoint.value * 9 / 5 + 32) : '--',
        windKt: p.windSpeed?.value != null ? Math.round(p.windSpeed.value * 0.539957) : 0,
        gustKt: p.windGust?.value != null ? Math.round(p.windGust.value * 0.539957) : null,
        windDir: p.windDirection?.value != null ? `${Math.round(p.windDirection.value)}°` : 'VRB',
        baroIn: p.barometricPressure?.value != null ? (p.barometricPressure.value * 0.0002953).toFixed(2) : '--',
        visMi: p.visibility?.value != null ? (p.visibility.value / 1609.34).toFixed(1) : '--',
        desc: p.textDescription || 'Observed'
      };
    } catch (err) { return { icao, ok: false }; }
  }));

  container.innerHTML = results.map(m => !m.ok
    ? `<div class="rounded border border-slate-800 bg-[#090e1a] px-2.5 py-1.5 text-slate-500"><strong>${m.icao}</strong>: unavailable</div>`
    : `<div class="rounded border border-slate-800 bg-[#090e1a] px-2.5 py-1.5 flex items-center justify-between gap-2">
         <div><span class="font-bold text-emerald-300">${m.icao}</span><span class="text-slate-200 ml-1">${m.tempF}°/${m.dewF}°F</span><div class="text-[9px] text-slate-400 truncate max-w-[155px]">${escapeHtml(m.desc)} • Vis ${m.visMi}mi</div></div>
         <div class="text-right shrink-0"><div class="text-cyan-200 font-bold">${m.gustKt ? `${m.windDir} ${m.windKt}G${m.gustKt}kt` : `${m.windDir} ${m.windKt}kt`}</div><div class="text-[9px] text-slate-500">${m.baroIn}" Hg</div></div>
       </div>`
  ).join('');
}
function openMetricChart(k) { if (activeMetricChart === k) { closeMetricChart(); return; } activeMetricChart = k; document.getElementById('metricChartDrawer').classList.remove('hidden'); renderMetricChart(k); }
function closeMetricChart() { activeMetricChart = null; document.getElementById('metricChartDrawer').classList.add('hidden'); }
function renderMetricChart(metricKey) {
  const cfg = METRIC_CHART_CONFIG[metricKey], wrap = document.getElementById('chartSvgWrap');
  if (!cfg || !hourlyForecastData?.time) return;
  const startIdx = Math.min(new Date().getHours(), Math.max(0, hourlyForecastData.time.length - 36));
  const endIdx = Math.min(hourlyForecastData.time.length, startIdx + 36);
  const times = hourlyForecastData.time.slice(startIdx, endIdx);
  const vals = (hourlyForecastData[cfg.key] || []).slice(startIdx, endIdx).map(v => v ?? 0);
  const secVals = cfg.secondaryKey ? (hourlyForecastData[cfg.secondaryKey] || []).slice(startIdx, endIdx).map(v => v ?? 0) : null;
  if (vals.length < 2) return;
  const allVals = secVals ? [...vals, ...secVals] : vals;
  let minVal = Math.min(...allVals), maxVal = Math.max(...allVals);
  if (maxVal === minVal) { maxVal += 1; minVal -= 1; }
  const pad = (maxVal - minVal) * 0.12, yMin = minVal - pad, yMax = maxVal + pad;
  const W = 600, H = 135, padL = 42, padR = 12, padT = 12, padB = 22, plotW = W - padL - padR, plotH = H - padT - padB;
  const xFor = i => padL + (i / (vals.length - 1)) * plotW, yFor = v => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
  const pts = vals.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ');
  const areaPts = `${padL},${padT + plotH} ${pts} ${xFor(vals.length - 1).toFixed(1)},${padT + plotH}`;
  const secPts = secVals ? secVals.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ') : '';
  const xLabels = [];
  for (let i = 0; i < times.length; i += 6) {
    const dt = new Date(times[i]), hr = dt.getHours();
    const label = hr === 0 ? dt.toLocaleDateString('en-US', { weekday: 'short' }) : `${hr > 12 ? hr - 12 : (hr || 12)}${hr >= 12 ? 'p' : 'a'}`;
    xLabels.push(`<text x="${xFor(i).toFixed(1)}" y="${H - 5}" fill="#64748b" font-size="9" text-anchor="middle" font-family="monospace">${label}</text>`);
  }
  const midVal = (minVal + maxVal) / 2, fmt = v => Number(v).toFixed(cfg.decimals);
  document.getElementById('chartTitle').textContent = cfg.title;
  document.getElementById('chartStats').textContent = `NOW ${fmt(vals[0])}${cfg.unit} • MIN ${fmt(minVal)}${cfg.unit} • PEAK ${fmt(maxVal)}${cfg.unit}`;
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="w-full h-full overflow-visible"><defs><linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${cfg.color}" stop-opacity="0.32" /><stop offset="100%" stop-color="${cfg.color}" stop-opacity="0.02" /></linearGradient></defs><line x1="${padL}" y1="${yFor(maxVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(maxVal).toFixed(1)}" stroke="#1e293b" stroke-dasharray="3,3" /><line x1="${padL}" y1="${yFor(midVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(midVal).toFixed(1)}" stroke="#1e293b" stroke-dasharray="3,3" /><line x1="${padL}" y1="${yFor(minVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(minVal).toFixed(1)}" stroke="#1e293b" stroke-dasharray="3,3" /><text x="${padL - 5}" y="${(yFor(maxVal) + 3).toFixed(1)}" fill="#94a3b8" font-size="9" text-anchor="end" font-family="monospace">${fmt(maxVal)}</text><text x="${padL - 5}" y="${(yFor(midVal) + 3).toFixed(1)}" fill="#64748b" font-size="9" text-anchor="end" font-family="monospace">${fmt(midVal)}</text><text x="${padL - 5}" y="${(yFor(minVal) + 3).toFixed(1)}" fill="#94a3b8" font-size="9" text-anchor="end" font-family="monospace">${fmt(minVal)}</text><polygon points="${areaPts}" fill="url(#areaGrad)" /><polyline points="${pts}" fill="none" stroke="${cfg.color}" stroke-width="2" stroke-linejoin="round" />${secPts ? `<polyline points="${secPts}" fill="none" stroke="${cfg.secondaryColor}" stroke-width="1.5" stroke-dasharray="4,3" />` : ''}<circle cx="${xFor(0).toFixed(1)}" cy="${yFor(vals[0]).toFixed(1)}" r="3.5" fill="${cfg.color}" stroke="#070b12" stroke-width="1.5" />${xLabels.join('')}</svg>`;
}
function toggleSolarForecast() { solarDrawerOpen = !solarDrawerOpen; document.getElementById('solarForecastBody').classList.toggle('hidden', !solarDrawerOpen); document.getElementById('solarChevron').textContent = solarDrawerOpen ? '▲ HIDE' : '▼ 3-DAY'; }
function styleScaleBadge(el, prefix, scaleVal) {
  const n = Number(scaleVal) || 0; el.textContent = `${prefix}${n}`;
  el.className = n >= 3 ? 'px-1.5 py-0.2 rounded text-[10px] font-bold bg-red-500/30 text-red-200 border border-red-500/60' : n >= 1 ? 'px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-500/25 text-amber-200 border border-amber-500/50' : 'px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
}
async function fetchSwpcJson(path) {
  try { const r = await fetchT(`https://services.swpc.noaa.gov${path}`); if (r.ok) return await r.json(); } catch (e) {}
  if (!isFileProtocol) { const r2 = await fetchT(`/proxy/swpc${path}`); if (r2.ok) return await r2.json(); }
  throw new Error('SWPC unavailable');
}
async function fetchSolarPropagation() {
  let sfi = null, kp = null, rScale = 0, sScale = 0, gScale = 0;
  try { const f = await fetchSwpcJson('/products/summary/10cm-flux.json'); const fRow = Array.isArray(f) ? f[f.length - 1] : f; sfi = Number(fRow?.flux ?? fRow?.Flux); if (!isNaN(sfi)) document.getElementById('valSfi').textContent = Math.round(sfi); } catch (e) {}
  try {
    const kpData = await fetchSwpcJson('/products/noaa-planetary-k-index.json');
    if (Array.isArray(kpData) && kpData.length > 1) {
      const isArr = Array.isArray(kpData[1]), recent = (isArr ? kpData.slice(1) : kpData).slice(-8), latest = recent[recent.length - 1];
      kp = Number(isArr ? latest[1] : (latest.Kp ?? latest.kp));
      const aIdx = Number(isArr ? latest[2] : (latest.a_running ?? latest.a));
      if (!isNaN(kp)) document.getElementById('valKp').textContent = kp.toFixed(1);
      if (!isNaN(aIdx)) document.getElementById('valAIdx').textContent = Math.round(aIdx);
      document.getElementById('kpBarChart').innerHTML = recent.map(r => {
        const val = Number(isArr ? r[1] : (r.Kp ?? r.kp)) || 0, timeStr = String(isArr ? r[0] : (r.time_tag || '')).slice(11, 16) + 'Z';
        return `<div class="flex-1 flex flex-col items-center justify-end h-full gap-0.5"><span class="text-[8px] font-mono-tech text-slate-300">${val.toFixed(1)}</span><div class="w-full ${val >= 5 ? 'bg-red-500' : val >= 4 ? 'bg-amber-400' : 'bg-emerald-400'} rounded-t-sm opacity-85" style="height:${Math.max(10, Math.min(100, (val / 9) * 100))}%"></div><span class="text-[8px] font-mono-tech text-slate-500">${timeStr}</span></div>`;
      }).join('');
    }
  } catch (e) {}
  try {
    const scales = await fetchSwpcJson('/products/noaa-scales.json'), cur = scales?.['0'];
    if (cur) { rScale = Number(cur.R?.Scale) || 0; sScale = Number(cur.S?.Scale) || 0; gScale = Number(cur.G?.Scale) || 0; styleScaleBadge(document.getElementById('badgeRScale'), 'R', rScale); styleScaleBadge(document.getElementById('badgeSScale'), 'S', sScale); styleScaleBadge(document.getElementById('badgeGScale'), 'G', gScale); }
    const days = ['1', '2', '3'].map(k => scales?.[k]).filter(Boolean);
    if (days.length > 0) {
      document.getElementById('solar3DayGrid').innerHTML = days.map((d, idx) => `<div class="rounded-lg border border-slate-800 bg-[#070b14] p-2 space-y-1"><div class="flex items-center justify-between border-b border-slate-800/80 pb-1"><span class="font-bold text-amber-300">${idx === 0 ? 'TODAY' : `DAY ${idx + 1}`}</span><span class="text-slate-500">${escapeHtml(d.DateStamp || '')}</span></div><div class="flex justify-between"><span class="text-slate-400">Geomagnetic:</span><span class="${Number(d.G?.Scale) >= 1 ? 'text-amber-300 font-bold' : 'text-emerald-300'}">G${escapeHtml(d.G?.Scale ?? '0')} (${escapeHtml(d.G?.Text || 'none')})</span></div><div class="flex justify-between"><span class="text-slate-400">Radio Blackout:</span><span class="text-slate-200">${escapeHtml(d.R?.MinorProb ?? '--')}% R1-2 / ${escapeHtml(d.R?.MajorProb ?? '--')}% R3+</span></div><div class="flex justify-between"><span class="text-slate-400">Solar Radiation:</span><span class="text-slate-200">${escapeHtml(d.S?.Prob ?? '--')}% S1+</span></div></div>`).join('');
    }
  } catch (e) { document.getElementById('solar3DayGrid').innerHTML = `<div class="text-amber-300">NOAA SWPC forecast unavailable right now. Retrying at next sync.</div>`; logDiag('WARN', 'SWPC', 'Scales/forecast unavailable'); }
  const badge = document.getElementById('hfCondBadge');
  if (rScale >= 1) { badge.textContent = `HF: R${rScale} RADIO BLACKOUT`; badge.className = 'text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded bg-red-500/25 text-red-200 border border-red-500/50'; }
  else if (kp !== null && kp >= 5) { badge.textContent = `HF: G${Math.max(1, gScale)} GEOMAG STORM`; badge.className = 'text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded bg-amber-500/25 text-amber-200 border border-amber-500/50'; }
  else if (sfi !== null && sfi >= 140) { badge.textContent = 'HF: 10m–20m GOOD / QUIET'; badge.className = 'text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'; }
  else if (sfi !== null && sfi >= 100) { badge.textContent = 'HF: 15m–40m FAIR–GOOD'; badge.className = 'text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'; }
  else { badge.textContent = 'HF: NOMINAL / LOW FLUX'; badge.className = 'text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700'; }
}
function switchWireTab(tab) {
  activeWireTab = tab;
  document.querySelectorAll('.wire-tab').forEach(b => b.className = 'wire-tab px-2.5 py-1 text-[10px] font-mono-tech font-bold rounded border border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500');
  const activeBtn = document.getElementById(`wtab_${tab}`);
  if (activeBtn) activeBtn.className = tab === 'severe' ? 'wire-tab px-2.5 py-1 text-[10px] font-mono-tech font-bold rounded border border-red-500/60 bg-red-950/40 text-red-200' : 'wire-tab px-2.5 py-1 text-[10px] font-mono-tech font-bold rounded border border-cyan-500/60 bg-cyan-950/40 text-cyan-200';
  document.getElementById('wxFilterWrap').classList.toggle('hidden', tab !== 'news');
  renderActiveWire();
}
function renderActiveWire() { if (activeWireTab === 'severe') renderSevereWire(); else if (activeWireTab === 'afd') renderAfdWire(); else renderNewsFeed(); }
async function fetchSevereWire() {
  const collected = [], failed = [];
  try {
    const res = await fetchT('https://api.weather.gov/alerts/active?area=TX', { headers: { 'Accept': 'application/geo+json' } });
    if (res.ok) {
      const allFeatures = (await res.json()).features || [];
      renderNwsPolygonsOnMap(allFeatures);
      allFeatures.slice(0, 15).forEach(f => {
        const p = f.properties || {}, isWarn = /warning/i.test(p.event || '');
        const fullText = [`EVENT: ${p.event || ''}`, `AREAS: ${p.areaDesc || ''}`, `EXPIRES: ${p.expires ? new Date(p.expires).toLocaleString() : 'N/A'}`, '', p.description || p.headline || '', p.instruction ? `\nPRECAUTIONARY ACTIONS:\n${p.instruction}` : ''].join('\n');
        collected.push({ source: 'TX NWS', badge: isWarn ? 'bg-red-500/25 text-red-200 border-red-500/50' : 'bg-amber-500/20 text-amber-200 border-amber-500/40', title: `${p.event}: ${p.areaDesc || ''}`.slice(0, 120), link: p['@id'] || '#', fullText, ts: Date.parse(p.sent || '') || Date.now(), priority: isWarn ? 2 : 1 });
      });
    } else failed.push('NWS');
  } catch (err) { failed.push('NWS'); }

  if (!isFileProtocol) {
    try {
      const res = await fetchT('/proxy/rss/spc');
      if (res.ok) {
        const xmlText = await res.text();
        // An empty body counts as a failure (SPC served empty files on Dec 17, 2026)
        if (xmlText.trim() && !xmlText.trim().startsWith('<!DOCTYPE html')) {
          const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
          Array.from(doc.querySelectorAll('item')).slice(0, 12).forEach(it => {
            const title = it.querySelector('title')?.textContent?.trim() || '', link = it.querySelector('link')?.textContent?.trim() || '#', desc = it.querySelector('description')?.textContent?.trim() || '', pubDate = it.querySelector('pubDate')?.textContent?.trim() || '';
            const isWatchOrMd = /(watch|mesoscale|pds|tornado)/i.test(title);
            if (title) collected.push({ source: 'SPC', badge: isWatchOrMd ? 'bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-500/50' : 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40', title, link, descriptionHtml: desc, ts: Date.parse(pubDate) || Date.now(), priority: isWatchOrMd ? 2 : 0 });
          });
        } else failed.push('SPC');
      } else failed.push('SPC');
    } catch (err) { failed.push('SPC'); }
  }
  severeFailed = failed;
  if (failed.length) logDiag('WARN', 'WIRE', `Unavailable: ${failed.join(', ')}`);

  collected.sort((a, b) => (b.priority - a.priority) || (b.ts - a.ts));
  severeItems = collected;
  if (activeWireTab === 'severe') renderSevereWire();
}
function feedFailNote(names) {
  return names.length ? `<div class="p-2 rounded border border-amber-400/70 bg-amber-950/30 text-amber-200 font-mono-tech text-[11px]">⚠ Feed unavailable: ${escapeHtml(names.join(', '))}. Retrying at next sync.</div>` : '';
}
function renderSevereWire() {
  const container = document.getElementById('wireContent');
  document.getElementById('wireCountBadge').textContent = `${severeItems.length} ITEMS`;
  if (severeItems.length === 0) { container.innerHTML = feedFailNote(severeFailed) || `<div class="text-slate-400 font-mono-tech text-[11px] p-2">No active Texas NWS alerts or SPC items.</div>`; return; }
  container.innerHTML = feedFailNote(severeFailed) + severeItems.map((item, idx) => `
    <button onclick="openInAppReader(severeItems[${idx}])" class="w-full text-left block p-2 rounded border border-slate-800/90 bg-[#060a13] hover:border-cyan-500/60 hover:bg-[#0b1324] transition">
      <div class="flex items-center justify-between gap-2 mb-1"><span class="px-1.5 py-0.5 text-[9px] font-mono-tech font-bold rounded border ${item.badge}">${item.source}</span><span class="text-[10px] font-mono-tech text-slate-500">${new Date(item.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} • READ IN-APP</span></div>
      <div class="text-xs font-medium text-slate-100 leading-snug">${escapeHtml(item.title)}</div>
    </button>`).join('');
}
async function fetchNwsAfd() {
  const reg = getRegion();
  try {
    const listRes = await fetchT(`https://api.weather.gov/products/types/AFD/locations/${reg.nwsOffice}`, { headers: { 'Accept': 'application/ld+json' } });
    const latest = (await listRes.json())['@graph']?.[0];
    if (!latest?.['@id']) throw new Error('No AFD');
    const prod = await (await fetchT(latest['@id'], { headers: { 'Accept': 'application/ld+json' } })).json();
    afdData = { issued: prod.issuanceTime ? new Date(prod.issuanceTime).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '', text: prod.productText || '' };
    if (activeWireTab === 'afd') renderAfdWire();
  } catch (err) { afdData = { issued: '', text: `Could not load ${reg.nwsOfficeName} AFD.` }; }
}
function renderAfdWire() {
  const reg = getRegion();
  document.getElementById('wireCountBadge').textContent = afdData.issued || `${reg.nwsOffice} AFD`;
  document.getElementById('wireContent').innerHTML = `<div class="p-2.5 rounded border border-cyan-500/40 bg-cyan-950/15 space-y-2"><div class="text-xs font-mono-tech font-bold text-cyan-200">${escapeHtml(reg.nwsOfficeName)}</div><p class="text-[11px] text-slate-300">Latest Area Forecast Discussion is loaded in the right-hand In-App Reader.</p><button onclick="openCompanionWindow('${reg.plaincastUrl}', 'Plaincast_${reg.nwsOffice}')" class="px-2.5 py-1 text-[10px] font-mono-tech font-bold rounded border border-amber-500/50 bg-amber-950/40 text-amber-200">OPEN PLAINCAST ${reg.nwsOffice} ↗</button></div>`;
  openInAppReader({ source: `NWS ${reg.nwsOffice}`, title: `${reg.nwsOfficeName} Area Forecast Discussion (${afdData.issued})`, fullText: afdData.text, link: reg.plaincastUrl });
}
async function fetchLocalNews() {
  if (isFileProtocol) return;
  const reg = getRegion(), collected = [], failed = [];
  await Promise.all(reg.newsFeeds.map(async (f) => {
    try {
      const res = await fetchT(f.proxy);
      if (!res.ok) { failed.push(f.name); return; }
      const xmlText = await res.text();
      if (!xmlText.trim() || xmlText.trim().startsWith('<!DOCTYPE html')) { failed.push(f.name); return; }
      const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
      Array.from(doc.querySelectorAll('item')).slice(0, 10).forEach(it => {
        const title = it.querySelector('title')?.textContent?.trim() || '', link = it.querySelector('link')?.textContent?.trim() || '#', desc = it.querySelector('description')?.textContent?.trim() || '', pubDateStr = it.querySelector('pubDate')?.textContent?.trim() || '';
        const ts = pubDateStr ? Date.parse(pubDateStr) : Date.now();
        if (title) collected.push({ source: f.name, badge: f.badge, title, link, descriptionHtml: desc, ts: isNaN(ts) ? Date.now() : ts, isWeather: WEATHER_REGEX.test(title) });
      });
    } catch (err) { failed.push(f.name); }
  }));
  newsFailed = failed;
  if (failed.length) logDiag('WARN', 'NEWS', `Unavailable: ${failed.join(', ')}`);
  collected.sort((a, b) => b.ts - a.ts);
  allNewsItems = collected;
  if (activeWireTab === 'news') renderNewsFeed();
}
function renderNewsFeed() {
  const container = document.getElementById('wireContent'), weatherOnly = document.getElementById('weatherOnlyToggle').checked;
  const list = weatherOnly ? allNewsItems.filter(i => i.isWeather) : allNewsItems;
  document.getElementById('wireCountBadge').textContent = `${list.length} ITEMS`;
  if (list.length === 0) { container.innerHTML = feedFailNote(newsFailed) + `<div class="text-slate-500 font-mono-tech text-[11px] p-2">${weatherOnly && allNewsItems.length ? 'No weather headlines right now. Uncheck WX ONLY to see all local news.' : 'No local news headlines loaded.'}</div>`; return; }
  container.innerHTML = feedFailNote(newsFailed) + list.slice(0, 25).map(item => {
    const origIdx = allNewsItems.indexOf(item);
    const wxTag = item.isWeather ? `<span class="px-1 text-[9px] font-mono-tech font-bold rounded bg-red-500/20 text-red-300 border border-red-500/40">WX</span>` : '';
    return `<button onclick="openInAppReader(allNewsItems[${origIdx}])" class="w-full text-left block p-2 rounded border border-slate-800/90 bg-[#060a13] hover:border-cyan-500/60 hover:bg-[#0b1324] transition"><div class="flex items-center justify-between gap-2 mb-1"><div class="flex items-center gap-1.5"><span class="px-1.5 py-0.5 text-[9px] font-mono-tech font-bold rounded border ${item.badge}">${item.source}</span>${wxTag}</div><span class="text-[10px] font-mono-tech text-slate-500">${new Date(item.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span></div><div class="text-xs text-slate-200 leading-snug">${escapeHtml(item.title)}</div></button>`;
  }).join('');
}
function applyTelemetryUI(d) {
  document.getElementById('valCape').textContent = d.cape != null ? Math.round(d.cape) : '--';
  document.getElementById('valLi').textContent = d.li != null ? Number(d.li).toFixed(1) : '--';
  document.getElementById('valTempDew').textContent = `${Math.round(d.temp)}°/${Math.round(d.dew)}°`;
  document.getElementById('subRh').textContent = `RH ${Math.round(d.rh)}%`;
  document.getElementById('valWind').textContent = `${Math.round(d.wind)}/G${Math.round(d.gusts)}`;
  document.getElementById('subWindDir').textContent = `${Math.round(d.windDir)}° kt`;
  document.getElementById('valPressure').textContent = Number(d.pressure).toFixed(0);
  document.getElementById('valShear').textContent = `${Math.round(d.wind80m)} kt`;
  document.getElementById('cinDisplay').textContent = `CIN: ${d.cin != null ? Math.round(d.cin) : '--'} J/kg`;
  document.getElementById('meteoSourceBadge').textContent = d.source || 'GFS';
  document.getElementById('lastMeteoSync').textContent = new Date().toTimeString().split(' ')[0];
}
async function fetchOpenMeteo() {
  if (drillActive) return;
  const [lat, lon] = getRegion().hqCoords;
  const url = `https://api.open-meteo.com/v1/gfs?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,dew_point_2m,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,dew_point_2m,pressure_msl,wind_speed_10m,wind_gusts_10m,cape,lifted_index,convective_inhibition,wind_speed_80m&temperature_unit=fahrenheit&wind_speed_unit=kn&timezone=America%2FChicago&forecast_days=2`;
  const t0 = performance.now();
  try {
    const res = await fetchT(url);
    document.getElementById('diagLatencyLabel').textContent = `API: ${Math.round(performance.now() - t0)} ms`;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    hourlyForecastData = data.hourly;
    const idx = Math.min(new Date().getHours(), (data.hourly?.cape?.length || 1) - 1), c = data.current, h = data.hourly;
    applyTelemetryUI({ cape: h?.cape?.[idx] ?? 0, li: h?.lifted_index?.[idx] ?? 0, cin: h?.convective_inhibition?.[idx] ?? 0, temp: c.temperature_2m, dew: c.dew_point_2m, rh: c.relative_humidity_2m, wind: c.wind_speed_10m, gusts: c.wind_gusts_10m, windDir: c.wind_direction_10m, pressure: c.pressure_msl, wind80m: h?.wind_speed_80m?.[idx] ?? c.wind_speed_10m, source: 'GFS' });
    if (activeMetricChart) renderMetricChart(activeMetricChart);
  } catch (err) { logDiag('ERR', 'METEO', err.message); document.getElementById('meteoSourceBadge').textContent = 'NO DATA'; }
}
function setAlertBanner(level, text) {
  const banner = document.getElementById('alertBanner'), badge = document.getElementById('alertBadge');
  document.getElementById('alertText').textContent = text;
  document.getElementById('alertUpdated').textContent = `NWS SYNC: ${new Date().toTimeString().split(' ')[0]}`;
  if (level === 'DANGER') { banner.className = 'rounded-lg border border-red-500 bg-red-950/40 px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 alert-pulse'; badge.className = 'px-2 py-0.5 text-[10px] font-mono-tech font-bold uppercase rounded bg-red-500 text-white'; badge.textContent = 'WARNING'; }
  else if (level === 'WATCH') { banner.className = 'rounded-lg border border-amber-500/70 bg-amber-950/30 px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2'; badge.className = 'px-2 py-0.5 text-[10px] font-mono-tech font-bold uppercase rounded bg-amber-500/30 text-amber-200 border border-amber-500/50'; badge.textContent = 'ADVISORY'; }
  else if (level === 'UNKNOWN') { banner.className = 'rounded-lg border border-amber-400 bg-slate-900/70 px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2'; badge.className = 'px-2 py-0.5 text-[10px] font-mono-tech font-bold uppercase rounded bg-amber-400 text-slate-950'; badge.textContent = 'NO DATA'; document.getElementById('alertUpdated').textContent = `NWS SYNC FAILED: ${new Date().toTimeString().split(' ')[0]}`; }
  else { banner.className = 'rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2'; badge.className = 'px-2 py-0.5 text-[10px] font-mono-tech font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'; badge.textContent = 'ALL CLEAR'; }
}
let nwsRetryTimer = null;
async function fetchNwsAlerts() {
  if (drillActive) return;
  const reg = getRegion(), base = useNetlifyProxyForRadar ? '/proxy/nws' : 'https://api.weather.gov';
  try {
    const res = await fetchT(`${base}/alerts/active?point=${reg.hqCoords[0]},${reg.hqCoords[1]}`, { headers: { 'Accept': 'application/geo+json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const features = (await res.json()).features || [];
    let level = 'CLEAR';
    if (features.length === 0) setAlertBanner('CLEAR', reg.clearText);
    else { const top = features[0].properties; level = /warning/i.test(top.event || '') ? 'DANGER' : 'WATCH'; setAlertBanner(level, `${top.event}: ${top.headline || top.event}`); }
    bus.emit('alerts:point', { level, features, drill: false });
  } catch (err) {
    // Never leave a stale ALL CLEAR on screen when we couldn't reach NWS.
    setAlertBanner('UNKNOWN', `Couldn't reach NWS. Alert status for ${reg.hqLabel} is UNKNOWN. Retrying every 30 seconds; use NOAA Weather Radio meanwhile.`);
    logDiag('ERR', 'NWS-ALERTS', `Alert check failed: ${err.message}`);
    bus.emit('alerts:point', { level: 'UNKNOWN', features: null, drill: false });
    // Don't wait for the 5-minute cycle to find out whether there's a warning: try again in 30 seconds.
    if (!nwsRetryTimer) nwsRetryTimer = setTimeout(() => { nwsRetryTimer = null; fetchNwsAlerts(); }, 30000);
  }
}
