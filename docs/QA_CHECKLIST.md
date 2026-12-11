# QA checklist — run before any PR is marked ready

> **What this is for.** This checks the things you currently catch by sitting there watching: broken sound, a bad mobile layout, blank panels. The agent runs it on every PR and attaches the results. Your job is to look at the screenshots and the report, not to test by hand.

**Tooling (free):** Playwright, loading the Netlify deploy preview for the PR (so the `_redirects` proxies are real). Use local `index.html` only for quick checks.

---

## A. Automated: must pass
Each item is a Playwright test in `tests/`. The PR isn't ready until all of them pass.

### Every viewport: phone (390×844), tablet (820×1180), desktop (1440×900)
- [ ] Page loads with zero console errors
- [ ] No horizontal overflow: `document.documentElement.scrollWidth <= window.innerWidth`
- [ ] Every panel is in the DOM and visible (or reachable by its tab, on a phone)
- [ ] No element is clipped off-screen or overlapping the radar
- [ ] Tap and click targets are at least 44×44px on a phone

### Radar
- [ ] The Leaflet map initializes and has tiles
- [ ] The NEXRAD loop layer is present and animates (frame changes within 10s)
- [ ] The warning-polygon, SPC outlook and range-ring layers are present
- [ ] Switching region (DFW ↔ Austin/San Marcos) moves the map and keeps the layers

### Audio and media
- [ ] Nothing plays automatically on load
- [ ] SOLO: starting source B pauses source A
- [ ] MIX: two sources can play at the same time
- [ ] The hls.js TV stream attaches without an error (or shows "feed unavailable")

### Feed failure (simulated)
- [ ] Block each external feed in turn (Playwright route abort). The panel shows "feed unavailable", and the rest of the page still works

### Regression
- [ ] Desktop screenshot compared against the baseline in `tests/baseline/`. Any visual diff over 2% gets flagged in the report (it doesn't fail the build automatically; you decide)

---

## B. Agent review: second model, before the PR is marked ready
The reviewer (a different vendor from the builder) reads the diff and the screenshots and checks:
- [ ] Every AC in the PRD maps to a passing test or a screenshot
- [ ] Nothing outside the PRD's scope changed
- [ ] No keys, tokens or personal data were added to the repo
- [ ] Code is readable: no dead code, no leftover console.logs
- [ ] The decision queue lists every judgment call the builder made

---

## C. You, about 5 minutes per PR
- [ ] Look at the phone and desktop screenshots in the PR
- [ ] Open the deploy preview on your actual phone for 30 seconds
- [ ] Answer the decision queue
- [ ] Merge, or reply with what's wrong (that becomes the next round's input)

---

### Notes on live data
Weather feeds change constantly, so tests check structure (the layer exists, the panel rendered, no error), not content (it's raining in Plano). That keeps tests from failing just because the sky is clear.
