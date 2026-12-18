# SKYWARN Console roadmap

**Goal:** one screen where I can mix and match the local media and data that matter during a severe-weather event in North Central Texas, with as many live pictures from the ground as possible.

## How the screen fits together

The console answers three questions during a storm:

| Layer | Question | Today |
|---|---|---|
| **Radar** | Where is the storm, and how close is it to me? | Strong: NEXRAD loop, polygons, rings, tap-for-ETA |
| **Ground truth** | What does it actually look like out there? | Weak: DFW camera pins are hand-placed markers with no images behind them unless a Road511 key is entered |
| **Official word and chatter** | What's official, and what are people saying? | Mostly works: NWS/SPC wire, TV, chasers, radio |

"Mix and match" lives in layers 2 and 3, which are hard-coded today.

## How work gets done

- Each piece of work is a branch and a pull request. Netlify builds a deploy preview for every PR, so the live site only changes when a PR is merged.
- Before a PR is marked ready, Claude runs `tests/smoke.py` and checks the deploy preview at phone, tablet and desktop sizes, then attaches a short report with screenshots.
- Mark reviews the report and merges. Gemini is consulted for ideas and second opinions.

## Phase 1: Fix what's broken (done, PR #3)

- [x] Solar flux parsing (SWPC changed its format)
- [x] Barometer uses sea-level pressure, so it matches the airport METARs
- [x] YouTube channels use fixed channel IDs (`@kvue` was an unrelated person's channel; `@kxan` was a 404; `@fox7austin` redirected)
- [x] KERA, Dallas City News and KUT news feeds moved to working URLs
- [x] Stream audit: all TV and radio streams play; K5FTW link pointed at the Tarrant County feed list (its old feed is gone)
- [x] Alert banner never shows ALL CLEAR when NWS can't be reached; it shows NO DATA
- [x] Every feed request has a timeout; panels say "feed unavailable" instead of loading forever
- [x] `tests/smoke.py` (live and offline checks)
- [ ] Turn off the Netlify badge that covers the bottom status bar (Netlify site setting, not code)

## Foundation (done)

The script is split into plain files by job in `js/` (see the README). No build step, and the page works exactly the same. This lets Phases 2–4 be built at the same time.

### Working in parallel: who owns what

| Phase | Owns (edits freely) | Shared (small, additive edits only) |
|---|---|---|
| 2. Cameras | `js/cams.js` | `js/config.js` (camera sources), `js/map.js` (camera layer hooks), `_redirects` (TxDOT proxy) |
| 3. Mix and match | `js/config.js` structure, layout in `index.html`, new `js/layout.js` | `js/app.js` (startup) |
| 4. Spotter tools | new `js/spotter.js` | `js/map.js` (storm report layer), `js/feeds.js` (alarm hook), `index.html` (one panel) |

Rules for shared files: add, don't reshuffle. New code goes in new functions or a new block at the end of the file. Merge order: 3's config restructure first if it moves sources around, then 2, then 4, rebasing and retesting after each merge.

## Phases 2–4 (done, merged together)

Built in parallel (PRs #6, #7, #8), then combined with the live-TV fix in one PR. Details are in those PRs.

### Phase 2: Pictures from the ground

- **TxDOT cameras, no key needed.** TxDOT's public camera site runs on a JSON feed: about 800 cameras online in the Dallas district, 485 in Fort Worth and 246 in Austin, each with an exact location and a live JPEG. Replace the hand-placed pins with real cameras; clicking one shows its image. Road511 becomes optional. The feed is undocumented, so load images on demand and keep refresh light.
- **Storm-following camera wall.** When a warning is issued, show the cameras inside or nearest the warning polygon automatically. Tap the map to see the nearest cameras to that point.
- **More sources to evaluate:** TV station tower cams on YouTube, personal weather station cams, city cams. Report what's usable before building.

### Phase 3: Mix and match

- Every source (TV, chasers, radio, repeaters, feeds, cameras) defined in one list in `config.js`, so adding one is a one-line change
- Choose which panels and sources show, saved in the browser, with presets: "Quiet day", "Net active", "Phone in the field"
- Phone layout per [PRD_mobile-layout.md](PRD_mobile-layout.md): radar first, other panels one tap away

### Phase 4: Spotter tools

- NWS Local Storm Reports (hail, wind, tornado) on the map
- Alarm when a warning polygon covers my location or county
- Quick report helper: tap the map, get location, time and a ready-to-send report for NWS Fort Worth
- Installable on a phone home screen (PWA)

### Live TV fix (with the combined merge)

- `netlify/edge-functions/ytlive.js` checks which YouTube channels are live now (no API key) and returns a small JSON; Netlify caches it 2 minutes
- Buttons get a red dot when live; tapping a live channel plays the live stream; otherwise the latest video plays labeled NOT LIVE with its age
- Old clips titled "LIVE: ..." no longer count as live

## Follow-ups (Dec 18, 2026)

- [x] NWS alert check retries every 30 seconds after a failure (was: wait for the 5-minute cycle)
- [x] Dead TxDOT cameras skipped: "Video Stream Not Available" screens and solid-colour (e.g. all-green) pictures, found as they load
- [x] Camera refresh every 60 s by default; pauses while the tab is in the background or the cams panel is hidden
- [x] USGS river and creek cameras (HIVIS/NIMS API, public domain, no key): about a dozen near DFW, Blanco River and others near San Marcos; RIVERS button on the map; flood warnings show river cams first
- [ ] Turn off the Netlify badge: Netlify UI > Project configuration > General > Powered by Netlify badge
- Decided: alarm sounds for every warning at HQ; storm-report window stays 6 h; presets stay as built

## Next up

- Check the dead-camera filter at night (built and tested in daylight)

## Later

- ESP32-S3 desk display for the telemetry strip
- Local repeater audio into the deck (Raspberry Pi + RTL-SDR + Icecast)
- If Leaflet's CDN is down, the whole page stops; consider a local fallback copy

## Known quirks

- Fixed in PR #5: an empty (but "OK") feed response now counts as unavailable.

- Routing NWS requests through the Netlify proxy (RADAR: PROXY) is slow and can time out. Direct mode, the default, works.
