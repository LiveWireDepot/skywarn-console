# SKYWARN Console

A one-screen severe weather dashboard I built for my own storm spotting in the Dallas–Fort Worth area. Everything I want open during a SKYWARN net sits in one browser window: radar, warnings, local TV meteorologists, storm chasers, traffic cams, NWS/SPC bulletins, NOAA Weather Radio and HF propagation. No tab-jumping.

It's a personal tool, not a product. I built it in a couple of hours with AI assistance, and I'm sharing it in case it's useful to other spotters or hams. A second region (Austin / San Marcos) is included for family down there.

## How the screen is laid out

The layout follows how an emergency operations center triages a storm:

| Pane | Question it answers | What's in it |
|---|---|---|
| **Radar (left)** | Where is the storm, and how close is it to me? | 60-min animated NEXRAD loop, NWS warning polygons, SPC Day 1 outlook, 10/25/50 mi range rings, tap-anywhere distance/bearing/ETA |
| **Live TV (top right)** | What are the meteorologists and chasers saying? | Local TV, 24/7 weather networks, storm chasers on YouTube. A red dot marks channels that are live right now; anything else plays labeled NOT LIVE |
| **Cams (bottom right, muted)** | What does it actually look like on the ground? | About 1,500 TxDOT highway cameras (Dallas, Fort Worth, Austin; no key), Austin city cams, USGS river and creek cameras; jumps to cameras inside a warning (river cams first in a flood warning), or nearest a map tap. Dead cameras are skipped automatically |
| **Wire (middle row)** | What's official? | SPC outlooks/watches/MDs, Texas NWS alerts, Area Forecast Discussion, local news, all read in-app |
| **Telemetry & audio (bottom)** | What's the setup, and what's on the air? | Airport METARs, CAPE/LI/wind trend charts, solar flux/Kp/HF conditions, NOAA Weather Radio and local radio, SKYWARN repeater cards |

An **AUDIO: SOLO / MIX** switch keeps the TV and radio from talking over each other. **⚙ LAYOUT** shows or hides any panel or source, with presets (Quiet day, Net active, Phone in the field). On a phone, radar comes first with tabs for the rest. The **SPOTTER** panel on the map has storm reports, the HQ warning alarm and a report helper. It installs to a phone home screen.

## How it's built

- **Plain files, no build step.** `index.html` holds the layout and styles; the script is split by job into `js/` (below). No framework or database. The only server-side piece is one small Netlify edge function, `netlify/edge-functions/ytlive.js`, which tells the page which YouTube channels are live. Leaflet for the map, hls.js for one TV stream, and YouTube embeds for the rest.

  | File | What's in it |
  |---|---|
  | `js/config.js` | Every source: regions, NWS office, METARs, TV, radio, repeaters, camera spots, news feeds, YouTube channels |
  | `js/core.js` | Current region and HQ, timed fetch, diagnostics drawer |
  | `js/map.js` | Radar map, NEXRAD loop, polygons, SPC outlook, range rings, tap-for-ETA, drill mode |
  | `js/cams.js` | Live cameras pane and camera pins |
  | `js/feeds.js` | Alert banner, METARs, telemetry, solar/HF, storm wire, in-app reader |
  | `js/media.js` | Live TV, YouTube, radio and repeater audio |
  | `js/layout.js` | LAYOUT drawer, presets, phone tabs |
  | `js/spotter.js` | Storm reports, HQ alarm, report helper |
  | `js/app.js` | Region switching, refresh cycle, startup (loads last) |
  | `sw.js`, `manifest.webmanifest` | Home-screen install; caches only the app's own files, never weather data |

  Files talk to each other through a small event bus in `js/core.js` (`bus.on` / `bus.emit`); the list of events is at the top of that file.
- **The proxy is a config file, not code.** Many weather and news sources block direct browser requests (CORS). Netlify's `_redirects` file rewrites `/proxy/...` paths to those sources on the server side, so the page sees them as same-origin. The proxy layer has no functions and no code to maintain.
- **YouTube without an API key.** TV and chaser channels are resolved through their public Atom feeds. During severe weather the feed surfaces the live stream, and on quiet days it shows the latest video. This breaks when YouTube changes things, so expect to fix it now and then.
- **No secrets in the source.** The Road511 key and your HQ location are saved only in your own browser (`localStorage`).

### Data sources

| Source | Used for | Key needed |
|---|---|---|
| Iowa Environmental Mesonet | NEXRAD mosaic, GOES IR | No |
| api.weather.gov (NWS) | Alerts, polygons, METARs, AFD | No |
| Storm Prediction Center | Day 1 outlook, watches, MDs | No |
| NOAA SWPC | Solar flux, Kp, R/S/G scales | No |
| Open-Meteo (GFS) | CAPE, lifted index, wind, pressure trends | No |
| City of Austin Open Data | Austin traffic cams | No |
| Road511 | Texas highway cams | Free key (BYOK) |
| YouTube Atom feeds | TV, weather networks, chasers | No |

## Run your own

1. Fork or download this repo.
2. Deploy the folder to Netlify (drag and drop works). The `_redirects` file and `js/` folder must deploy alongside `index.html`.
3. Open the site and click the coordinates in the header to set your own HQ as `lat, lon, label`. The setting stays in your browser and is never written to the code.
4. Optional: paste a free [Road511](https://road511.com) API key into the cams pane for highway cameras.

To adapt it to another area, edit the `REGIONS` object in `js/config.js`: NWS office, METAR stations, TV channels, radio streams, repeaters and camera spots.

## Caveats

- **The TV and radio links are examples.** They point at publicly available streams and channels I watch. Check each station's terms before you rely on them or redistribute them.
- **Endpoints drift.** Stream URLs and feeds change without notice. The diagnostic drawer (`▲`, bottom of the screen) logs each feed's status so you can see what broke.
- **This is not an official warning source.** Use NWS warnings, NOAA Weather Radio and your local alert system for protective decisions.
- Netlify proxy traffic counts toward your Netlify bandwidth. Video comes directly from YouTube or the station, so normal use stays well within the free tier.

## Testing

`tests/smoke.py` checks a deployed copy (normally the PR's Netlify deploy preview) at phone, tablet and desktop sizes, and runs an offline check that blocks every data source to confirm each panel says "unavailable" instead of loading forever or showing ALL CLEAR. Setup and usage are at the top of the file. `tests/layout_check.py` (LAYOUT drawer, presets, phone layout) and `tests/spotter_check.py` (spotter panel) run offline the same way.

## Roadmap

See [docs/ROADMAP.md](docs/ROADMAP.md).

## Ideas, if I get to them

- Installable PWA for full-screen use on a phone or tablet
- An always-on desk display (ESP32-S3 touchscreen) for the telemetry strip
- A guide to piping a local repeater into the audio deck (Raspberry Pi + RTL-SDR + Icecast)

---

Built by Mark Beebe ([LiveWireDepot](https://github.com/LiveWireDepot)).
