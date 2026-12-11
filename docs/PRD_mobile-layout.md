# PRD: SKYWARN Console — usable on a phone

> **Example PRD.** The feature here is a sample I picked to show the format, based on your "looks funny on mobile" problem. The design calls below are my guesses: change anything that's wrong before you approve it.

**Status:** In review (PR open)
**Repo:** LiveWireDepot/skywarn-console
**Owner:** Mark
**Builder:** Claude Code · **Reviewer:** Codex
**Budget:** 3 build attempts, then stop and report

---

## 1. Why
The console is a one-screen desktop layout: radar on the left, TV and cams on the right, wire and telemetry below. When I'm out spotting, the phone is what I have. Right now it's hard to use on a small screen.

## 2. What "done" looks like
- [ ] AC-1: On a 390px-wide phone screen, nothing overflows sideways. No horizontal scrolling anywhere.
- [ ] AC-2: On a phone, radar is the first thing I see, and it's at least 60% of the screen height.
- [ ] AC-3: On a phone, the other panels (TV, Wire, Telemetry and audio, Cams) are reachable with one tap each.
- [ ] AC-4: The AUDIO SOLO / MIX switch still works on a phone. In SOLO, starting one audio source stops the others.
- [ ] AC-5: Warning polygons and range rings still show on the radar at phone size.
- [ ] AC-6: Desktop (1440px) looks and works exactly as it does today.
- [ ] AC-7: If a feed fails to load, its panel shows a "feed unavailable" message instead of a blank box or a page error.
- [ ] AC-8: No JavaScript errors in the console on first load, on phone or desktop.

## 3. Design calls already made
| Question | Decision |
|---|---|
| Phone layout | Radar on top; the other panels in a tab bar below it |
| Cams on a phone | Hidden by default (bandwidth); one tap to load them |
| Auto-play on a phone | Nothing plays until I tap it |
| Breakpoint | Phone layout below 768px; tablet can use desktop for now |
| Region switch (DFW / Austin–San Marcos) | Stays reachable from the top bar on a phone |

## 4. Out of scope
- No new data sources or panels
- No framework, build step or backend. It stays plain HTML, CSS and JS in index.html
- Don't change `_redirects` or how the feeds are proxied
- No changes to the HQ-location or Road511-key settings

## 5. Constraints
- Deploys to Netlify from GitHub; `_redirects` must still deploy alongside index.html
- Leaflet for the map, hls.js for the TV stream, YouTube embeds: keep all three
- Must work in Safari on iPhone and Chrome on Android
- Free data sources only (Road511 key stays optional)

---

## 6. Plan
- **Approach:** A phone-only layer (below 768px) on top of the existing page. Tablet and desktop CSS are untouched. Each panel is tagged with a `data-mtab` attribute. A tab bar under the radar shows one panel at a time.
- **Files changed:** `index.html` only (CSS block, a few attributes, one JS block, the alert banner). Tests are in `tests/`. A CI workflow is in `.github/workflows/qa.yml`.
- **Tests added:** `tests/specs/*.spec.js`, one or more per AC (see section 8).
- **Risks:** Tailwind loads from a CDN at runtime, so all phone CSS uses plain selectors and `!important` only where Tailwind utility classes would otherwise win.

## 7. Decision queue
| # | Question | Default taken | Your call |
|---|---|---|---|
| D-1 | Which tab opens first on a phone? | **WIRE** (alerts and text, light on data). The last tab you used is remembered in that browser. | **Keep Wire.** |
| D-2 | The sticky header takes about 145px on a phone | Header **scrolls away on a phone** (still sticky on tablet/desktop), so the radar gets the screen | |
| D-3 | Two rows of radar layer and map-cam buttons push the map down | Folded behind a **LAYERS ▾** button on a phone | |
| D-4 | AC-4 says SOLO "stops the others", but today SOLO only stops radio when TV starts and mutes TV when radio starts. Two radio channels can still play together. | **Kept today's behavior** (out of scope to change). Want radio-to-radio exclusivity in SOLO? | **Keep as is.** Mark wants to be able to play several radio channels at once. |
| D-5 | **Safety bug found:** if the NWS alerts feed failed, the banner still said **ALL CLEAR** (it started that way and never changed) | **Fixed under AC-7.** The banner starts as CHECKING and shows **FEED DOWN, "this is NOT an all-clear"** if NWS can't be reached. The wire panel flags missing feeds the same way. | |
| D-6 | When radar tiles fail, the only sign is the small "TILES: 0 OK / N ERR" counter | Left as is. **Possible follow-up:** a clear "radar unavailable" overlay | |
| D-7 | Telemetry and solar cards show "--" when their feeds fail, not the word "unavailable" | Left as is ("--" isn't blank). **Possible follow-up** | |
| D-8 | The new tab buttons are 44px tall. Existing small buttons (layer toggles etc.) are smaller. | Only the new buttons were changed. **Possible follow-up:** enlarge the rest on a phone | |
| D-9 | QA screenshots are committed under `docs/qa/` | Netlify will publish them with the site (harmless). Say if you'd rather keep them out | |

## 8. Done report
**Build attempts used:** 2 of 3

| AC | Result | Proof |
|---|---|---|
| AC-1 no sideways overflow | ✅ pass (phone, tablet, desktop, every phone tab) | `layout.spec.js` |
| AC-2 radar first, ≥60% of screen | ✅ pass: map is 62% of screen height and starts in the top 40% | `layout.spec.js`, `docs/qa/mobile-layout/phone.png` |
| AC-3 one tap to each panel | ✅ pass: 5 tabs, each shows only its panel, all ≥44px | `layout.spec.js`, `phone-tab-*.png` |
| AC-4 SOLO/MIX works on phone | ✅ pass (today's behavior, see D-4) | `audio.spec.js` |
| AC-5 polygons and rings on radar | ✅ pass with a test warning polygon over Richardson | `radar.spec.js` |
| AC-6 desktop unchanged | ✅ pass: pixel comparison before/after differs only in the alert banner (D-5, intended) | `layout.spec.js`, `docs/qa/mobile-layout/desktop.png` |
| AC-7 failed feed shows "unavailable" | ✅ pass for NWS banner, wire and METARs. Partial for telemetry/solar/radar (D-6, D-7) | `feeds.spec.js` |
| AC-8 no JS errors on load | ✅ pass on all three sizes | `layout.spec.js` |

**Test run:** 36 passed, 9 skipped (phone-only tests skip on tablet/desktop and the reverse), 0 failed.

**How it was tested:** Playwright with Chrome at 390×844, 820×1180 and 1440×900. The build sandbox can't reach the CDNs or the weather feeds, so tests ran with local copies of Tailwind/Leaflet/hls.js (`npm run test:offline`) and all live feeds blocked. The CI workflow (`.github/workflows/qa.yml`) runs the same tests against the real CDNs and live feeds on every PR. **It passed on this PR.** (The first run caught a test aimed at the wrong METAR address; fixed in attempt 2.)

**Not done:** The second-model review (Codex) didn't run: no Codex access from this build. I did a self-review of the diff against section 4 (out of scope): no new data sources, no framework or build step, `_redirects` untouched, HQ and Road511 settings untouched.
