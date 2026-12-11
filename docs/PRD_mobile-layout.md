# PRD: SKYWARN Console — usable on a phone

> **Example PRD.** The feature here is a sample I picked to show the format, based on your "looks funny on mobile" problem. The design calls below are my guesses: change anything that's wrong before you approve it.

**Status:** Draft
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
*(Agent fills in, you approve.)*

## 7. Decision queue
| # | Question | Default the agent took | Your call |
|---|---|---|---|
| | | | |

## 8. Done report
*(Agent attaches to the PR: AC results, QA checklist, phone and desktop screenshots, Netlify deploy preview link.)*
