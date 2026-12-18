// SKYWARN Console: config.js
// Sources and fixed settings: regions (NWS office, METARs, TV, radio, repeaters, cams, news), radar frames,
// YouTube channels and chart setup. To add or change a source, edit this file.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.

const REGIONS = {
  DFW: {
    id: 'DFW',
    titleHtml: 'DFW SKYWARN <span class="text-cyan-400">//</span> RICHARDSON <span class="text-[10px] text-cyan-400/80">v13</span>',
    hqLabel: 'Richardson, TX',
    coordsText: 'Richardson, TX • 32.9483°N 96.7299°W',
    hqCoords: [32.9483, -96.7299],
    mapCenter: [32.89, -96.78],
    mapZoom: 10,
    nwsOffice: 'FWD',
    nwsOfficeName: 'NWS Fort Worth (FWD)',
    plaincastUrl: 'https://plaincast.live/o/FWD/',
    clearText: 'No active NWS warnings or advisories for Richardson (Dallas / Collin County).',
    metars: ['KADS', 'KDAL', 'KDFW'],
    txdotDistrict: 'DAL',
    corridorMeta: {
      US75:  { label: 'US-75',      color: '#0891b2', border: '#22d3ee', activeBtn: 'border-cyan-500/60 bg-cyan-950/45 text-cyan-200 font-bold' },
      IH635: { label: 'I-635',      color: '#1d4ed8', border: '#60a5fa', activeBtn: 'border-blue-500/60 bg-blue-950/45 text-blue-200 font-bold' },
      DNT:   { label: 'DNT / PGBT', color: '#b45309', border: '#fbbf24', activeBtn: 'border-amber-500/60 bg-amber-950/45 text-amber-200 font-bold' },
      IH35E: { label: 'I-35E',      color: '#a21caf', border: '#e879f9', activeBtn: 'border-fuchsia-500/60 bg-fuchsia-950/45 text-fuchsia-200 font-bold' },
      IH30:  { label: 'I-30',       color: '#047857', border: '#34d399', activeBtn: 'border-emerald-500/60 bg-emerald-950/45 text-emerald-200 font-bold' },
      IH20:  { label: 'I-20 (S)',   color: '#be123c', border: '#fb7185', activeBtn: 'border-rose-500/60 bg-rose-950/45 text-rose-200 font-bold' }
    },
    camPins: {
      US75: [
        { name: 'US-75 @ Legacy Dr (Plano)',      coords: [33.0784, -96.6889] },
        { name: 'US-75 @ PGBT (190)',             coords: [32.9998, -96.7104] },
        { name: 'US-75 @ Campbell Rd',            coords: [32.9781, -96.7166] },
        { name: 'US-75 @ Arapaho Rd',             coords: [32.9631, -96.7263] },
        { name: 'US-75 @ Belt Line Rd',           coords: [32.9482, -96.7370] },
        { name: 'US-75 @ Spring Valley Rd',       coords: [32.9371, -96.7453] },
        { name: 'US-75 @ Walnut Hill Ln',         coords: [32.8803, -96.7676] },
        { name: 'US-75 @ Loop 12 (NW Hwy)',       coords: [32.8648, -96.7704] },
        { name: 'US-75 @ Mockingbird / SMU',      coords: [32.8371, -96.7779] },
        { name: 'US-75 @ Woodall Rodgers (DT)',   coords: [32.7905, -96.7918] }
      ],
      IH635: [
        { name: 'High Five (I-635 @ US-75)',      coords: [32.9234, -96.7629] },
        { name: 'I-635 @ TI Blvd',                coords: [32.9250, -96.7478] },
        { name: 'I-635 @ Preston Rd',             coords: [32.9249, -96.8041] },
        { name: 'I-635 @ DNT Interchange',        coords: [32.9251, -96.8211] },
        { name: 'I-635 @ I-35E (West)',           coords: [32.9056, -96.8952] }
      ],
      DNT: [
        { name: 'DNT @ Legacy Dr (Plano)',        coords: [33.0778, -96.8240] },
        { name: 'DNT @ PGBT (Leading Edge)',      coords: [33.0014, -96.8290] },
        { name: 'DNT @ Belt Line (Addison)',      coords: [32.9537, -96.8266] },
        { name: 'DNT @ Mockingbird Ln',           coords: [32.8365, -96.8195] },
        { name: 'DNT @ Oak Lawn (Uptown)',        coords: [32.8045, -96.8152] },
        { name: 'PGBT @ Josey Ln (Carrollton)',   coords: [33.0015, -96.8855] }
      ],
      IH35E: [
        { name: 'I-35E @ US-380 (Denton NW)',     coords: [33.2312, -97.1636] },
        { name: 'I-35E @ Lake Lewisville',        coords: [33.0789, -97.0241] },
        { name: 'I-35E @ PGBT (Carrollton)',      coords: [32.9845, -96.9324] },
        { name: 'I-35E @ Valley View',            coords: [32.9242, -96.9001] },
        { name: 'I-35E @ Mockingbird (Stemmons)', coords: [32.8155, -96.8548] },
        { name: 'Downtown Mixmaster (I-35E/I-30)',coords: [32.7720, -96.8091] },
        { name: 'I-35E @ Illinois Ave (S Dallas)',coords: [32.7219, -96.8228] }
      ],
      IH30: [
        { name: 'I-30 @ Belt Line (Grand Prairie)',coords: [32.7582, -96.9935] },
        { name: 'I-30 @ Loop 12 (West Dallas)',   coords: [32.7640, -96.9125] },
        { name: 'I-30 @ Downtown Canyon / I-45',  coords: [32.7755, -96.7875] },
        { name: 'I-30 @ Lake Ray Hubbard',        coords: [32.8780, -96.5190] }
      ],
      IH20: [
        { name: 'I-20 @ PGBT / SH-161 (SW)',      coords: [32.6775, -97.0432] },
        { name: 'I-20 @ I-35E (South Dallas)',    coords: [32.6619, -96.8240] },
        { name: 'I-20 @ I-45 (Hutchins)',         coords: [32.6621, -96.7124] }
      ]
    },
    // FIXED: CBS 11 & NBC 5 now auto-dock via YouTube (always works!), WFAA 8 stays on direct HLS!
    tvButtons: [
      { type: 'hls', key: 'wfaa',  label: '▶ WFAA 8 (HLS)', style: 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200' },
      { type: 'yt',  key: 'cbs11', label: '▶ CBS 11 TX',    style: 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200' },
      { type: 'yt',  key: 'nbc5',  label: '▶ NBC 5 DFW',    style: 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200' },
      { type: 'yt',  key: 'fox4',  label: '▶ FOX 4 DFW',    style: 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200' }
    ],
    newsFeeds: [
      { name: 'FOX 4',  proxy: '/proxy/rss/fox4',   badge: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
      { name: 'NBC 5',  proxy: '/proxy/rss/nbc5',   badge: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
      { name: 'KERA',   proxy: '/proxy/rss/kera',   badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
      { name: 'DALLAS', proxy: '/proxy/rss/dallas', badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' }
    ],
    audioTitle: 'DFW In-Console Live Audio Deck',
    audioSub: 'WBAP 820, KERA 90.1 & NOAA KEC56 play free in-app • 5-County SKYWARN repeaters',
    clubCamLabel: 'RWK UNIFI WINDOW ↗',
    clubCamUrl: 'https://unifi.ui.com/',
    audioChannels: [
      { id: 'wbap820', isBroadcast: true, accent: 'cyan',    call: 'WBAP 820',   county: 'DFW Storm Talk',   freq: '820 AM / 93.3 FM', defaultUrl: 'https://playerservices.streamtheworld.com/api/livestream-redirect/WBAPAM.mp3', webUrl: 'https://www.wbap.com/' },
      { id: 'kera901', isBroadcast: true, accent: 'amber',   call: 'KERA 90.1',  county: 'DFW Public Radio', freq: '90.1 FM • In-App', defaultUrl: 'https://kera-ice.streamguys1.com/keralive', webUrl: 'https://www.kera.org/listen/' },
      { id: 'kec56',   isBroadcast: true, accent: 'emerald', call: 'NOAA KEC56', county: 'NWS Dallas Radio', freq: '162.400 MHz',      defaultUrl: 'https://wxradio.org/TX-Dallas-KEC56',        webUrl: 'https://wxradio.org/' },
      { id: 'k5rwk',   isBroadcast: false, call: 'K5RWK', county: 'Richardson',     freq: '147.120 MHz', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/feed/46594' },
      { id: 'w5fc',    isBroadcast: false, call: 'W5FC',  county: 'Dallas Co.',     freq: '146.880 MHz', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/feed/29333' },
      { id: 'k5prk',   isBroadcast: false, call: 'K5PRK', county: 'Collin / Plano', freq: '147.180 MHz', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/feed/31880' },
      { id: 'w5ngu',   isBroadcast: false, call: 'W5NGU', county: 'Denton Co.',     freq: '146.920 MHz', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/feed/21004' },
      { id: 'k5ftw',   isBroadcast: false, call: 'K5FTW', county: 'Tarrant / FW',   freq: '146.940 MHz', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/ctid/2742' }
    ]
  },

  ATX: {
    id: 'ATX',
    titleHtml: 'ATX SKYWARN <span class="text-amber-400">//</span> AUSTIN &amp; SAN MARCOS <span class="text-[10px] text-amber-400/80">v13</span>',
    hqLabel: 'San Marcos / Austin I-35 Corridor',
    coordsText: 'San Marcos / Austin • 29.8833°N 97.9414°W',
    hqCoords: [29.8833, -97.9414],
    mapCenter: [30.22, -97.76],
    mapZoom: 10,
    nwsOffice: 'EWX',
    nwsOfficeName: 'NWS Austin/San Antonio (EWX)',
    plaincastUrl: 'https://plaincast.live/o/EWX/',
    clearText: 'No active NWS warnings or advisories for San Marcos / Austin (Hays & Travis County).',
    metars: ['KAUS', 'KHYI', 'KGTU'],
    txdotDistrict: 'AUS',
    corridorMeta: {
      ATX_LIVE: { label: 'ATX LIVE CAMS', color: '#0891b2', border: '#22d3ee', activeBtn: 'border-cyan-500/60 bg-cyan-950/45 text-cyan-200 font-bold' },
      SM_I35:   { label: 'SAN MARCOS I-35', color: '#d97706', border: '#fbbf24', activeBtn: 'border-amber-500/60 bg-amber-950/45 text-amber-200 font-bold' }
    },
    camPins: {
      SM_I35: [
        { name: 'I-35 @ Kyle / FM-150',           coords: [29.9891, -97.8772] },
        { name: 'I-35 @ SH-80 (San Marcos)',      coords: [29.8828, -97.9212] },
        { name: 'I-35 @ Wonder World Dr (SM)',    coords: [29.8622, -97.9408] }
      ]
    },
    tvButtons: [
      { type: 'hls', key: 'kvue', label: '▶ KVUE (HLS)', style: 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200' },
      { type: 'yt',  key: 'kvue', label: '▶ KVUE YT',    style: 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200' },
      { type: 'yt',  key: 'kxan', label: '▶ KXAN (NBC)', style: 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200' },
      { type: 'yt',  key: 'fox7', label: '▶ FOX 7 ATX',  style: 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200' }
    ],
    newsFeeds: [
      { name: 'KUT 90.5', proxy: '/proxy/rss/kut',  badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
      { name: 'KXAN',     proxy: '/proxy/rss/kxan', badge: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
      { name: 'FOX 7',    proxy: '/proxy/rss/fox7', badge: 'bg-blue-500/20 text-blue-300 border-blue-500/40' }
    ],
    audioTitle: 'Austin / San Marcos In-Console Live Audio Deck',
    audioSub: 'KUT 90.5 FM & NOAA WXK27 (162.400 MHz) play free in-app • Travis & Hays SKYWARN repeaters',
    clubCamLabel: 'ATX FLOODS WINDOW ↗',
    clubCamUrl: 'https://atxfloods.com/',
    audioChannels: [
      { id: 'kut905',  isBroadcast: true, accent: 'amber',   call: 'KUT 90.5',   county: 'Austin Public Radio', freq: '90.5 FM • In-App',     defaultUrl: 'https://streams.kut.org/4426_128.mp3', webUrl: 'https://www.kut.org/' },
      { id: 'wxk27',   isBroadcast: true, accent: 'emerald', call: 'NOAA WXK27', county: 'NWS Austin / SM',     freq: '162.400 MHz • In-App', defaultUrl: 'https://wxradio.org/TX-Austin-WXK27',  webUrl: 'https://www.weather.gov/nwr/sites?site=WXK27' },
      { id: 'w5ka',    isBroadcast: false, call: 'W5KA',   county: 'Travis SKYWARN', freq: '146.940 (PL 107.2)', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/ctid/2749' },
      { id: 'wa5vtv',  isBroadcast: false, call: 'WA5VTV', county: 'Travis ARES',    freq: '147.360 (PL 131.8)', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/ctid/2749' },
      { id: 'wb5fnz',  isBroadcast: false, call: 'WB5FNZ', county: 'STX Link ARES',  freq: '442.500 (PL 162.2)', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/ctid/2749' },
      { id: 'k5hays',  isBroadcast: false, call: 'HAYS CO',county: 'San Marcos / Hays', freq: '147.080 / 146.640', defaultUrl: '', webUrl: 'https://www.broadcastify.com/listen/ctid/2627' }
    ]
  }
};
const SYNC_INTERVAL_SEC = 300;
const RADAR_FRAMES = [
  { id: 'nexrad-n0q-900913-m50m', label: '-50m' },
  { id: 'nexrad-n0q-900913-m45m', label: '-45m' },
  { id: 'nexrad-n0q-900913-m40m', label: '-40m' },
  { id: 'nexrad-n0q-900913-m35m', label: '-35m' },
  { id: 'nexrad-n0q-900913-m30m', label: '-30m' },
  { id: 'nexrad-n0q-900913-m25m', label: '-25m' },
  { id: 'nexrad-n0q-900913-m20m', label: '-20m' },
  { id: 'nexrad-n0q-900913-m15m', label: '-15m' },
  { id: 'nexrad-n0q-900913-m10m', label: '-10m' },
  { id: 'nexrad-n0q-900913-m05m', label: '-05m' },
  { id: 'nexrad-n0q-900913',      label: 'LIVE' }
];
const DIRECT_HLS_STREAMS = {
  wfaa: { label: 'WFAA 8 Dallas (ABC)', url: 'https://livevideo01.wfaa.com/hls/live/2014541/newscasts/live.m3u8' },
  kvue: { label: 'KVUE Austin (ABC)',   url: 'https://livevideo01.kvue.com/hls/live/2014543/newscasts/live.m3u8' }
};
// YouTube channels. Use a fixed channelId (UC...) wherever possible: @handle lookups break and can point at the wrong channel.
const YT_CHANNELS = [
  { id: 'fox4',          name: 'FOX 4 DFW',     proxy: '/proxy/yt/fox4' },
  { id: 'cbs11',         name: 'CBS 11 TX',     channelId: 'UCxMXl9L79X1Mq_4iwCOyPFg' },
  { id: 'nbc5',          name: 'NBC 5 DFW',     channelId: 'UC_0RDXvWZPaveq0fcYZhE6A' },
  { id: 'foxweather',    name: 'FOX WEATHER',   proxy: '/proxy/yt/foxweather' },
  { id: 'weathernation', name: 'WEATHERNATION', channelId: 'UCiOmTCan1HRYtZ_wWu15KJQ' },
  { id: 'accuweather',   name: 'ACCUWEATHER',   channelId: 'UCuYqi3hOfz6-3Hdp6tEJjAg' },
  { id: 'kvue',          name: 'KVUE ATX',      channelId: 'UCxXTyFekH99JnS3qaXIQW7A' },
  { id: 'kxan',          name: 'KXAN ATX',      channelId: 'UCgBVz3EzHYKpPS0BITvLRsg' },
  { id: 'fox7',          name: 'FOX 7 ATX',     channelId: 'UC5maSolHQX9er0BOxrzjMwA' },
  { id: 'txchasers',     name: 'TX CHASERS',    proxy: '/proxy/yt/txchasers' },
  { id: 'powponder',     name: 'POW PONDER',    proxy: '/proxy/yt/powponder' },
  { id: 'maxvel',        name: 'MAX VELOCITY',  proxy: '/proxy/yt/maxvel' },
  { id: 'ryanhall',      name: 'RYAN HALL',     proxy: '/proxy/yt/ryanhall' }
];
const WEATHER_REGEX = /\b(weather|storm|tornado|hail|flood|wind|rain|lightning|severe|nws|warning|watch|advisory|freeze|heat|forecast|radar|siren|outage)\b/i;
const SPC_COLORS = {
  TSTM: { color: '#55bb55', fillOpacity: 0.12 }, MRGL: { color: '#008000', fillOpacity: 0.18 },
  SLGT: { color: '#f6f600', fillOpacity: 0.22 }, ENH:  { color: '#e67e22', fillOpacity: 0.26 },
  MDT:  { color: '#e74c3c', fillOpacity: 0.30 }, HIGH: { color: '#ff00ff', fillOpacity: 0.35 }
};
const METRIC_CHART_CONFIG = {
  cape:     { title: 'SBCAPE (J/kg) — Next 36 Hours',          key: 'cape',             color: '#f59e0b', unit: 'J/kg', decimals: 0 },
  li:       { title: 'Lifted Index (Stability) — Next 36h',    key: 'lifted_index',     color: '#a855f7', unit: '',     decimals: 1 },
  temp:     { title: 'Temperature (°F) — Next 36 Hours',       key: 'temperature_2m',   color: '#22d3ee', unit: '°F',   decimals: 0, secondaryKey: 'dew_point_2m', secondaryColor: '#34d399' },
  wind:     { title: 'Wind Gusts (kt) — Next 36 Hours',        key: 'wind_gusts_10m',   color: '#f87171', unit: 'kt',   decimals: 0, secondaryKey: 'wind_speed_10m', secondaryColor: '#38bdf8' },
  pressure: { title: 'Sea-Level Pressure (hPa) — Next 36h',   key: 'pressure_msl', color: '#34d399', unit: 'hPa',  decimals: 1 },
  shear:    { title: '80m Low-Level Wind Flow (kt) — Next 36h',key: 'wind_speed_80m',   color: '#fb923c', unit: 'kt',   decimals: 0 }
};

// Camera sources (Phase 2). TxDOT's public ITS camera feed needs no key; Road511 is an optional extra.
// txdotDistricts: TxDOT district codes whose cameras show for the region. austinOpenData: also load City of Austin cams.
const CAM_SOURCES = {
  TXDOT: { proxy: '/proxy/txdot', direct: 'https://its.txdot.gov/its/DistrictIts', wallSize: 4, nearWarningMiles: 25, refreshSec: 60 },
  DFW: { txdotDistricts: ['DAL', 'FTW'], austinOpenData: false },
  ATX: { txdotDistricts: ['AUS'], austinOpenData: true }
};
