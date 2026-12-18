// SKYWARN Console: config.js
// Sources and fixed settings: regions (NWS office, METARs, cams), every TV/radio/news source, radar frames
// and chart setup. To add or change a source, edit this file.
// Plain script (no modules, no build step). Shares globals with the other files; load order is set in index.html.
//
// ---------------------------------------------------------------------------------------------------------
// HOW TO ADD A SOURCE (one line)
//   Every button and stream a person can pick lives in SOURCES (further down). Copy a line of the same kind,
//   give it a new unique id, and change the details. It shows up in its row and in the LAYOUT drawer,
//   where it can be hidden or shown.
//
//   kind      where it shows up                                  what the line needs
//   tv        Pane 1, LIVE TV row (region's own stations)        channelId (YouTube UC... id) or proxy (/proxy/yt/...), or hls (stream URL)
//   wx247     Pane 1, 24/7 WX row                                 channelId or proxy
//   chaser    Pane 1, SPOTTERS row                                channelId or proxy
//   radio     Audio deck, plays in the page                      url (stream), web (station page), freq, note, accent
//   repeater  Audio deck, opens Broadcastify (url optional)      web, freq, note
//   news      Storm wire, LOCAL NEWS tab                          rss (a /proxy/rss/... path in _redirects), color
//
//   region    'DFW', 'ATX' or 'ALL' (shows in both regions)
//   label     the text on the button or card; name (optional) is the longer title shown while it plays
//   key       only when two buttons share one station (KVUE has an HLS and a YouTube button)
//   style     optional Tailwind classes to override the row's button colors
//
// Example, a new DFW TV station on YouTube:
//   { id: 'kdfw2', kind: 'tv', region: 'DFW', label: 'NEW STATION', channelId: 'UCxxxxxxxxxxxxxxxxxxxxxx' },
//
// The older lists other code reads (REGIONS.*.tvButtons, .newsFeeds, .audioChannels, YT_CHANNELS and
// DIRECT_HLS_STREAMS) are built from SOURCES at the bottom of this file, so edit SOURCES, not those.
// ---------------------------------------------------------------------------------------------------------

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
    // tvButtons and newsFeeds are built from SOURCES (below).
    audioTitle: 'DFW In-Console Live Audio Deck',
    audioSub: 'WBAP 820, KERA 90.1 & NOAA KEC56 play free in-app • 5-County SKYWARN repeaters',
    clubCamLabel: 'RWK UNIFI WINDOW ↗',
    clubCamUrl: 'https://unifi.ui.com/',
    // audioChannels is built from SOURCES (below).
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
    // tvButtons and newsFeeds are built from SOURCES (below).
    audioTitle: 'Austin / San Marcos In-Console Live Audio Deck',
    audioSub: 'KUT 90.5 FM & NOAA WXK27 (162.400 MHz) play free in-app • Travis & Hays SKYWARN repeaters',
    clubCamLabel: 'ATX FLOODS WINDOW ↗',
    clubCamUrl: 'https://atxfloods.com/',
    // audioChannels is built from SOURCES (below).
  }
};
// Every user-facing source, one per line. See "HOW TO ADD A SOURCE" at the top of this file.
const SOURCES = [
  // Local TV (Pane 1, LIVE TV row)
  { id: 'wfaa',      kind: 'tv', region: 'DFW', label: 'WFAA 8 (HLS)', name: 'WFAA 8 Dallas (ABC)', hls: 'https://livevideo01.wfaa.com/hls/live/2014541/newscasts/live.m3u8' },
  { id: 'cbs11',     kind: 'tv', region: 'DFW', label: 'CBS 11 TX',   channelId: 'UCxMXl9L79X1Mq_4iwCOyPFg' },
  { id: 'nbc5',      kind: 'tv', region: 'DFW', label: 'NBC 5 DFW',   channelId: 'UC_0RDXvWZPaveq0fcYZhE6A' },
  { id: 'fox4',      kind: 'tv', region: 'DFW', label: 'FOX 4 DFW',   channelId: 'UCruQg25yVBppUWjza8AlyZA' },
  { id: 'kvue_hls',  kind: 'tv', region: 'ATX', label: 'KVUE (HLS)',  name: 'KVUE Austin (ABC)', key: 'kvue', hls: 'https://livevideo01.kvue.com/hls/live/2014543/newscasts/live.m3u8' },
  { id: 'kvue',      kind: 'tv', region: 'ATX', label: 'KVUE YT',     name: 'KVUE ATX',  channelId: 'UCxXTyFekH99JnS3qaXIQW7A' },
  { id: 'kxan',      kind: 'tv', region: 'ATX', label: 'KXAN (NBC)',  name: 'KXAN ATX',  channelId: 'UCgBVz3EzHYKpPS0BITvLRsg' },
  { id: 'fox7',      kind: 'tv', region: 'ATX', label: 'FOX 7 ATX',   channelId: 'UC5maSolHQX9er0BOxrzjMwA' },

  // 24/7 weather networks (Pane 1, 24/7 WX row)
  { id: 'foxweather',    kind: 'wx247', region: 'ALL', label: 'FOX WEATHER',   channelId: 'UC1FbPiXx59_ltnFVx7IxWow' },
  { id: 'weathernation', kind: 'wx247', region: 'ALL', label: 'WEATHERNATION', channelId: 'UCiOmTCan1HRYtZ_wWu15KJQ' },
  { id: 'accuweather',   kind: 'wx247', region: 'ALL', label: 'ACCUWEATHER',   channelId: 'UCuYqi3hOfz6-3Hdp6tEJjAg' },

  // Storm chasers and spotter streams (Pane 1, SPOTTERS row)
  { id: 'txchasers', kind: 'chaser', region: 'ALL', label: 'TX CHASERS', channelId: 'UCNPvoDpoOWevcdTHr8GyTyA' },
  { id: 'powponder', kind: 'chaser', region: 'ALL', label: 'POW PONDER', channelId: 'UChgTRqKToiD3DKTcJIoV0nw' },
  { id: 'maxvel',    kind: 'chaser', region: 'ALL', label: 'MAX VEL',    name: 'MAX VELOCITY', channelId: 'UCvBVK2ymNzPLRJrgip2GeQQ', style: 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400' },
  { id: 'ryanhall',  kind: 'chaser', region: 'ALL', label: 'RYAN HALL',  channelId: 'UCJHAT3Uvv-g3I8H3GhHWV7w', style: 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400' },

  // Radio that plays in the page, then SKYWARN repeaters (audio deck)
  { id: 'wbap820', kind: 'radio',    region: 'DFW', label: 'WBAP 820',   note: 'DFW Storm Talk',   freq: '820 AM / 93.3 FM', accent: 'cyan',    url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/WBAPAM.mp3', web: 'https://www.wbap.com/' },
  { id: 'kera901', kind: 'radio',    region: 'DFW', label: 'KERA 90.1',  note: 'DFW Public Radio', freq: '90.1 FM • In-App', accent: 'amber',   url: 'https://kera-ice.streamguys1.com/keralive', web: 'https://www.kera.org/listen/' },
  { id: 'kec56',   kind: 'radio',    region: 'DFW', label: 'NOAA KEC56', note: 'NWS Dallas Radio', freq: '162.400 MHz',      accent: 'emerald', url: 'https://wxradio.org/TX-Dallas-KEC56', web: 'https://wxradio.org/' },
  { id: 'k5rwk',   kind: 'repeater', region: 'DFW', label: 'K5RWK', note: 'Richardson',     freq: '147.120 MHz', web: 'https://www.broadcastify.com/listen/feed/46594' },
  { id: 'w5fc',    kind: 'repeater', region: 'DFW', label: 'W5FC',  note: 'Dallas Co.',     freq: '146.880 MHz', web: 'https://www.broadcastify.com/listen/feed/29333' },
  { id: 'k5prk',   kind: 'repeater', region: 'DFW', label: 'K5PRK', note: 'Collin / Plano', freq: '147.180 MHz', web: 'https://www.broadcastify.com/listen/feed/31880' },
  { id: 'w5ngu',   kind: 'repeater', region: 'DFW', label: 'W5NGU', note: 'Denton Co.',     freq: '146.920 MHz', web: 'https://www.broadcastify.com/listen/feed/21004' },
  { id: 'k5ftw',   kind: 'repeater', region: 'DFW', label: 'K5FTW', note: 'Tarrant / FW',   freq: '146.940 MHz', web: 'https://www.broadcastify.com/listen/ctid/2742' },
  { id: 'kut905',  kind: 'radio',    region: 'ATX', label: 'KUT 90.5',   note: 'Austin Public Radio', freq: '90.5 FM • In-App',     accent: 'amber',   url: 'https://streams.kut.org/4426_128.mp3', web: 'https://www.kut.org/' },
  { id: 'wxk27',   kind: 'radio',    region: 'ATX', label: 'NOAA WXK27', note: 'NWS Austin / SM',     freq: '162.400 MHz • In-App', accent: 'emerald', url: 'https://wxradio.org/TX-Austin-WXK27', web: 'https://www.weather.gov/nwr/sites?site=WXK27' },
  { id: 'w5ka',    kind: 'repeater', region: 'ATX', label: 'W5KA',    note: 'Travis SKYWARN',    freq: '146.940 (PL 107.2)', web: 'https://www.broadcastify.com/listen/ctid/2749' },
  { id: 'wa5vtv',  kind: 'repeater', region: 'ATX', label: 'WA5VTV',  note: 'Travis ARES',       freq: '147.360 (PL 131.8)', web: 'https://www.broadcastify.com/listen/ctid/2749' },
  { id: 'wb5fnz',  kind: 'repeater', region: 'ATX', label: 'WB5FNZ',  note: 'STX Link ARES',     freq: '442.500 (PL 162.2)', web: 'https://www.broadcastify.com/listen/ctid/2749' },
  { id: 'k5hays',  kind: 'repeater', region: 'ATX', label: 'HAYS CO', note: 'San Marcos / Hays', freq: '147.080 / 146.640', web: 'https://www.broadcastify.com/listen/ctid/2627' },

  // Local news (storm wire, LOCAL NEWS tab)
  { id: 'rss_fox4',   kind: 'news', region: 'DFW', label: 'FOX 4',    rss: '/proxy/rss/fox4',   color: 'blue' },
  { id: 'rss_nbc5',   kind: 'news', region: 'DFW', label: 'NBC 5',    rss: '/proxy/rss/nbc5',   color: 'purple' },
  { id: 'rss_kera',   kind: 'news', region: 'DFW', label: 'KERA',     rss: '/proxy/rss/kera',   color: 'amber' },
  { id: 'rss_dallas', kind: 'news', region: 'DFW', label: 'DALLAS',   rss: '/proxy/rss/dallas', color: 'emerald' },
  { id: 'rss_kut',    kind: 'news', region: 'ATX', label: 'KUT 90.5', rss: '/proxy/rss/kut',    color: 'amber' },
  { id: 'rss_kxan',   kind: 'news', region: 'ATX', label: 'KXAN',     rss: '/proxy/rss/kxan',   color: 'purple' },
  { id: 'rss_fox7',   kind: 'news', region: 'ATX', label: 'FOX 7',    rss: '/proxy/rss/fox7',   color: 'blue' }
];
// What each kind is called in the LAYOUT drawer, and the default button colors for its row.
const SOURCE_KINDS = {
  tv:       { title: 'Local TV',              rowLabel: 'LIVE TV:',  rowLabelClass: 'text-emerald-300/90' },
  wx247:    { title: '24/7 weather networks', rowLabel: '24/7 WX:',  rowLabelClass: 'text-sky-300/90',   btnStyle: 'border-sky-500/50 bg-sky-950/40 text-sky-200 hover:bg-sky-900/60' },
  chaser:   { title: 'Chasers and spotters',  rowLabel: 'SPOTTERS:', rowLabelClass: 'text-amber-300/90', btnStyle: 'border-amber-500/50 bg-amber-950/35 text-amber-200 hover:bg-amber-900/60' },
  radio:    { title: 'Radio (plays in page)' },
  repeater: { title: 'SKYWARN repeaters' },
  news:     { title: 'Local news feeds' }
};
function sourceInRegion(src, regionId) { return src.region === 'ALL' || src.region === regionId; }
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

// ---- Mix and match (js/layout.js) ----
// Panels that can be shown or hidden in the LAYOUT drawer. id must match data-panel="..." in index.html.
// tab = which phone tab the panel sits under (below 768px wide).
const LAYOUT_PANELS = [
  { id: 'radar',     label: 'Radar map',                tab: 'radar' },
  { id: 'tv',        label: 'Live TV pane',             tab: 'tv' },
  { id: 'cams',      label: 'Live cams pane',           tab: 'cams' },
  { id: 'wire',      label: 'Storm wire and reader',    tab: 'wire' },
  { id: 'metars',    label: 'Airport METARs',           tab: 'data' },
  { id: 'telemetry', label: 'Convective telemetry',     tab: 'data' },
  { id: 'solar',     label: 'Solar and HF propagation', tab: 'data' },
  { id: 'audio',     label: 'Audio deck',               tab: 'audio' }
];
// Phone tab bar, in order.
const PHONE_TABS = [
  { id: 'radar', icon: '📡', label: 'RADAR' },
  { id: 'tv',    icon: '📺', label: 'TV' },
  { id: 'wire',  icon: '⚡', label: 'WIRE' },
  { id: 'audio', icon: '📻', label: 'AUDIO' },
  { id: 'data',  icon: '📈', label: 'DATA' },
  { id: 'cams',  icon: '📷', label: 'CAMS' }
];
// Built-in presets. hidePanels and hideSources list ids to hide; everything else shows.
const LAYOUT_PRESETS = [
  { id: 'default', label: 'Everything',         note: 'The full console, as it was before presets.', hidePanels: [], hideSources: [] },
  { id: 'quiet',   label: 'Quiet day',          note: 'Radar, wire and the numbers. No video or audio loading.', hidePanels: ['tv', 'cams', 'audio'], hideSources: [] },
  { id: 'net',     label: 'Net active',         note: 'Radar, TV, cams, wire, METARs and the audio deck. Drops the slow-moving telemetry and HF panels.', hidePanels: ['telemetry', 'solar'], hideSources: [] },
  { id: 'field',   label: 'Phone in the field', note: 'Light on data: radar, wire, METARs, local TV and radio. No cams, no national streams.', hidePanels: ['cams', 'telemetry', 'solar'], hideSources: ['foxweather', 'weathernation', 'accuweather', 'maxvel', 'ryanhall'] }
];

// ---- Built from SOURCES. Other files read these names; edit SOURCES above instead. ----
const YT_CHANNELS = SOURCES.filter(s => s.channelId || s.proxy)
  .map(s => s.channelId ? { id: s.id, name: s.name || s.label, channelId: s.channelId } : { id: s.id, name: s.name || s.label, proxy: s.proxy });
const DIRECT_HLS_STREAMS = {};
SOURCES.filter(s => s.hls).forEach(s => { DIRECT_HLS_STREAMS[s.key || s.id] = { label: s.name || s.label, url: s.hls }; });
// Fills each region's tvButtons, newsFeeds and audioChannels from SOURCES, leaving out any id in hiddenIds.
// layout.js calls it again when sources are hidden or shown in the LAYOUT drawer.
function applySourceLists(hiddenIds) {
  const hidden = new Set(hiddenIds || []);
  Object.keys(REGIONS).forEach(rid => {
    const mine = SOURCES.filter(s => sourceInRegion(s, rid) && !hidden.has(s.id));
    REGIONS[rid].tvButtons = mine.filter(s => s.kind === 'tv').map(s => ({
      type: s.hls ? 'hls' : 'yt', key: s.key || s.id, label: `▶ ${s.label}`,
      style: s.style || (s.hls ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200' : 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200')
    }));
    REGIONS[rid].newsFeeds = mine.filter(s => s.kind === 'news').map(s => ({
      name: s.label, proxy: s.rss, badge: `bg-${s.color}-500/20 text-${s.color}-300 border-${s.color}-500/40`
    }));
    REGIONS[rid].audioChannels = mine.filter(s => s.kind === 'radio' || s.kind === 'repeater').map(s => s.kind === 'radio'
      ? { id: s.id, isBroadcast: true, accent: s.accent, call: s.label, county: s.note, freq: s.freq, defaultUrl: s.url || '', webUrl: s.web || '' }
      : { id: s.id, isBroadcast: false, call: s.label, county: s.note, freq: s.freq, defaultUrl: s.url || '', webUrl: s.web || '' });
  });
}
applySourceLists([]);

// Camera sources (Phase 2). TxDOT's public ITS camera feed needs no key; Road511 is an optional extra.
// txdotDistricts: TxDOT district codes whose cameras show for the region. austinOpenData: also load City of Austin cams.
const CAM_SOURCES = {
  TXDOT: { proxy: '/proxy/txdot', direct: 'https://its.txdot.gov/its/DistrictIts', wallSize: 4, nearWarningMiles: 25, refreshSec: 60 },
  // USGS river and creek cameras (HIVIS / NIMS API): public domain, no key, called directly (not through Netlify).
  // Stills every 15-60 min, some daylight only. Cameras with no picture in maxAgeHours are skipped.
  USGS: { api: 'https://api.waterdata.usgs.gov/nims/v0/cameras', radiusMi: 50, maxAgeHours: 24, listRefreshMin: 30 },
  DFW: { txdotDistricts: ['DAL', 'FTW'], austinOpenData: false, usgsRivers: true },
  ATX: { txdotDistricts: ['AUS'], austinOpenData: true, usgsRivers: true }
};
