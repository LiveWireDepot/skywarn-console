"""
Phase 4 spotter tools check (offline, no internet needed).

Serves this folder locally with every outside source blocked, except Iowa Environmental Mesonet's
storm report URL, which gets a small built-in sample (or is blocked with --no-lsr), then checks:
  storm report pins and count, the "LSRs unavailable" state, the quiet "alert status unknown" chip,
  drill mode firing the HQ alarm once and Acknowledge silencing it, the report helper's distance,
  bearing and times, the saved report log, the service worker caching only app-shell files,
  and no sideways scrolling at phone width (390px).

Run:  python tests/spotter_check.py --chrome /usr/bin/google-chrome --lib-dir /tmp/sc
      python tests/spotter_check.py --no-lsr ...   (storm report source blocked too)
Port: 8775 by default, or set SPOTTER_TEST_PORT.
"""
import argparse, functools, http.server, json, math, os, re, sys, threading
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import serve_libs, ROOT, OUT  # reuse the CDN library shim

PORT = int(os.environ.get('SPOTTER_TEST_PORT', '8775'))
BASE = f'http://127.0.0.1:{PORT}'
SAMPLE = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [-97.38, 33.65]}, 'properties': {
        'wfo': 'FWD', 'typetext': 'HAIL', 'magnitude': '2.5', 'magf': 2.5, 'unit': 'Inch', 'qualifier': 'M', 'city': 'Muenster',
        'county': 'Cooke', 'st': 'TX', 'source': 'Storm Chaser', 'valid': '2026-12-05T23:16:00Z', 'remark': 'Storm chaser reported 2.50 inch hail <b>in</b> Muenster.', 'lat': 33.65, 'lon': -97.38}},
    {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [-97.31, 32.57]}, 'properties': {
        'wfo': 'FWD', 'typetext': 'TSTM WND GST', 'magnitude': '58', 'magf': 58, 'unit': 'MPH', 'qualifier': 'M', 'city': '3 NE Burleson',
        'county': 'Tarrant', 'st': 'TX', 'source': 'ASOS/AWOS', 'valid': '2026-12-06T07:15:00Z', 'remark': '', 'lat': 32.57, 'lon': -97.31}},
    {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [-96.7, 33.0]}, 'properties': {
        'wfo': 'FWD', 'typetext': 'TORNADO', 'magnitude': '', 'magf': 0, 'unit': '', 'qualifier': 'E', 'city': 'Plano',
        'county': 'Collin', 'st': 'TX', 'source': 'Trained Spotter', 'valid': '2026-12-05T23:40:00Z', 'remark': 'Brief touchdown.', 'lat': 33.0, 'lon': -96.7}},
    # IEM sometimes ignores the office filter; reports from other offices must be dropped
    {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [-83.94, 36.03]}, 'properties': {
        'wfo': 'MRX', 'typetext': 'SNOW', 'magnitude': '0.5', 'magf': 0.5, 'unit': 'inch', 'qualifier': 'M', 'city': '3 S Halls',
        'county': 'Knox', 'st': 'TN', 'source': 'Trained Spotter', 'valid': '2026-12-17T17:35:00Z', 'remark': '', 'lat': 36.03, 'lon': -83.94}},
]}

failures = []
def check(name, ok, detail=''):
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{' — ' + detail if detail else ''}")
    if not ok: failures.append(name)

def haversine(lat1, lon1, lat2, lon2):
    r = math.radians
    a = math.sin(r(lat2 - lat1) / 2) ** 2 + math.cos(r(lat1)) * math.cos(r(lat2)) * math.sin(r(lon2 - lon1) / 2) ** 2
    dist = 3958.8 * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    y = math.sin(r(lon2 - lon1)) * math.cos(r(lat2))
    x = math.cos(r(lat1)) * math.sin(r(lat2)) - math.sin(r(lat1)) * math.cos(r(lat2)) * math.cos(r(lon2 - lon1))
    brng = (math.degrees(math.atan2(y, x)) + 360) % 360
    dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW']
    return dist, dirs[round(brng / 22.5) % 16]

def cached_paths(pg):
    return pg.evaluate("""(async () => { const out = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url); return out; })()""")

def run(chrome, lib_dir, with_lsr):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required']) if chrome else p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, permissions=['clipboard-read', 'clipboard-write'])
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort())
        serve_libs(pg, lib_dir)
        if with_lsr:
            pg.route('https://mesonet.agron.iastate.edu/geojson/lsr.geojson**',
                     lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(SAMPLE), headers={'Access-Control-Allow-Origin': '*'}))
        print(f"\nspotter tools, 390px phone, outside sources blocked, storm reports {'= sample' if with_lsr else 'blocked'}")
        pg.goto(f'{BASE}/index.html', wait_until='domcontentloaded')
        pg.wait_for_timeout(20000)
        check('no JavaScript errors after load', not errors, '; '.join(errors[:3]))
        check('spotter panel on the map', pg.locator('#spotterPanel').count() == 1)
        chips = pg.inner_text('#spChips')
        check('quiet "alert status unknown" chip (NWS blocked)', 'ALERT STATUS UNKNOWN' in chips, chips.replace('\n', ' '))
        check('sound shows "click to arm" before any interaction', 'CLICK TO ARM SOUND' in chips)
        check('no alarm banner on UNKNOWN', pg.locator('#spAlarm').count() == 0)
        pg.click('#spotterHead')
        body = pg.inner_text('#spotterBody')
        if with_lsr:
            check('storm report count = 3 (other office dropped)', 'LSR 3' in pg.inner_text('#spChips'), pg.inner_text('#spChips').replace('\n', ' '))
            check('3 storm report pins drawn', pg.locator('.sp-lsr-icon').count() == 3)
            pg.evaluate("sp.lsrLayer.eachLayer(m => { if (/HAIL/.test(m.getPopup().getContent())) m.openPopup(); })")
            pg.wait_for_timeout(500)
            pop = pg.inner_text('.leaflet-popup-content')
            check('hail popup: type, size, time, place', all(s in pop for s in ('HAIL', '2.5 Inch', 'measured', 'Muenster', 'Cooke', '2316 UTC')), pop.replace('\n', ' | '))
            check('popup escapes remarks HTML', '<b>in</b>' in pop)
            pg.evaluate('map.closePopup()')
        else:
            check('panel says "LSRs unavailable"', 'LSRs unavailable' in body, body[:120].replace('\n', ' '))
            check('LSR chip shows "?"', 'LSR ?' in pg.inner_text('#spChips'))
        check('panel says alert status unknown', 'Alert status at HQ unknown' in body)
        pg.click('#spotterBody [data-sp=hours]'); pg.wait_for_timeout(600)
        check('panel buttons do not leak a map tap', pg.evaluate('sp.lastTap === null') and pg.is_visible('#spotterBody'))
        for _ in range(len([3, 6, 12, 24, 72, 168, 336]) - 1): pg.click('#spotterBody [data-sp=hours]'); pg.wait_for_timeout(150)
        check('time window cycles back to 6H', pg.inner_text('#spotterBody [data-sp=hours]') == '6H')
        sw = pg.evaluate('document.documentElement.scrollWidth')
        check('no sideways scroll with panel open (390px)', sw <= 390, f'{sw}px')
        pg.screenshot(path=os.path.join(OUT, 'spotter-panel-390.png'))

        # Drill mode -> alarm once -> acknowledge
        pg.evaluate('toggleDrillMode()')  # DRILL lives in the LAYOUT drawer on phones
        pg.wait_for_timeout(1000)
        check('drill raises the alarm banner', pg.locator('#spAlarm').count() == 1)
        banner = pg.inner_text('#spAlarm') if pg.locator('#spAlarm').count() else ''
        check('banner is labeled DRILL', 'DRILL' in banner, banner[:80].replace('\n', ' '))
        check('sound is playing (the click unlocked audio)', 'Sounding' in banner)
        check('siren timer running', pg.evaluate('!!sp.sirenTimer'))
        pg.screenshot(path=os.path.join(OUT, 'spotter-alarm-390.png'))
        pg.click('#spAckBtn')
        pg.wait_for_timeout(300)
        check('Acknowledge silences the siren', pg.evaluate('!sp.sirenTimer'))
        check('banner shows Silenced', 'Silenced' in pg.inner_text('#spAlarm'))
        pg.wait_for_timeout(4000)  # drill polygons keep arriving every 1.5s
        check('no re-alarm while the same drill continues', pg.evaluate('!!(sp.alarm && sp.alarm.acked && !sp.sirenTimer)'))
        pg.click('#spAckBtn')  # close banner
        pg.evaluate('toggleDrillMode()')  # DRILL lives in the LAYOUT drawer on phones  # drill off
        pg.wait_for_timeout(2500)
        check('drill off clears coverage', pg.evaluate('sp.covering.size === 0'))
        pg.evaluate('toggleDrillMode()')  # DRILL lives in the LAYOUT drawer on phones; pg.wait_for_timeout(800)
        check('a second drill alarms again', pg.locator('#spAlarm').count() == 1 and pg.evaluate('!!(sp.alarm && !sp.alarm.acked)'))
        pg.click('#spAckBtn'); pg.click('#spAckBtn'); pg.evaluate('toggleDrillMode()')  # DRILL lives in the LAYOUT drawer on phones; pg.wait_for_timeout(2500)

        # Report helper from a map tap
        pg.locator('#radarMap').scroll_into_view_if_needed()
        box = pg.locator('#radarMap').bounding_box()
        x, y = box['x'] + box['width'] * 0.30, box['y'] + box['height'] * 0.35
        if pg.is_visible('#spotterBody'): pg.click('#spotterHead')  # collapse the panel first, as on a phone
        pg.mouse.click(x, y)
        pg.wait_for_timeout(600)
        tap = pg.evaluate('sp.lastTap')
        check('map tap captured', bool(tap))
        btn = pg.locator('.sp-popbtn')
        check('tap popup offers "Make report here"', btn.count() == 1)
        if not tap or not btn.count():
            b.close(); srv.shutdown(); return
        btn.click()
        pg.wait_for_timeout(300)
        pg.select_option('#spType', 'hail'); pg.select_option('#spHail', '1.75'); pg.select_option('#spHow', 'Measured')
        pg.fill('#spRemarks', 'Test only'); pg.fill('#spWho', 'TEST')
        out = pg.input_value('#spOut')
        hq = pg.evaluate('getRegion().hqCoords')
        dist, comp = haversine(hq[0], hq[1], tap['lat'], tap['lng'])
        want = f'{dist:.1f} mi {comp} of Richardson'
        check('location text matches independent distance/bearing', want in out, f'want "{want}"')
        check('lat/lon in report', f"{tap['lat']:.4f}, {tap['lng']:.4f}" in out)
        check('hail line', 'HAIL 1.75 IN (GOLF BALL), MEASURED' in out)
        m = re.search(r'TIME: (.+?) \((\d{4}) UTC (\d+)/(\d+)\)', out)
        check('time has local (CST/CDT) and UTC', bool(m) and ('CST' in m.group(1) or 'CDT' in m.group(1)), m.group(0) if m else out)
        if m:
            now = pg.evaluate("(() => { const d = new Date(); return d.getUTCHours() * 60 + d.getUTCMinutes(); })()")
            hhmm = int(m.group(2)); diff = abs((hhmm // 100) * 60 + hhmm % 100 - now)
            check('UTC time is now (±2 min)', diff <= 2 or diff >= 1438)
        note = pg.inner_text('.sp-modal .sp-note')
        check('official channels reminder (FWD)', '817-429-2631' in note and 'WX5FWD' in note, note[:90])
        sw = pg.evaluate('document.documentElement.scrollWidth')
        check('no sideways scroll with report form open (390px)', sw <= 390, f'{sw}px')
        pg.screenshot(path=os.path.join(OUT, 'spotter-report-390.png'))
        pg.click('#spCopy'); pg.wait_for_timeout(300)
        clip = pg.evaluate('navigator.clipboard.readText()')
        check('copy puts the report on the clipboard', clip == out)
        pg.click('#spSave'); pg.click('#spClose')
        check('report saved to log', pg.evaluate('spGetLog().length') >= 1)
        print('\n  sample report:\n    ' + out.replace('\n', '\n    ') + '\n')

        # Service worker: what is cached
        pg.wait_for_timeout(2000)
        check('service worker registered', pg.evaluate('navigator.serviceWorker.getRegistration().then(r => !!r)'))
        keys = cached_paths(pg)
        bad = [k for k in keys if not re.match(r'^' + re.escape(BASE) + r'/(index\.html|manifest\.webmanifest|js/[\w-]+\.js|icons/[\w.-]+\.png)$', k)]
        check('cache holds only app-shell files', bool(keys) and not bad, f'{len(keys)} files' + (f'; unexpected: {bad}' if bad else ''))
        pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(10000)
        check('page is controlled by the worker after reload', pg.evaluate('!!navigator.serviceWorker.controller'))
        keys2 = cached_paths(pg)
        bad2 = [k for k in keys2 if not re.match(r'^' + re.escape(BASE) + r'/(index\.html|manifest\.webmanifest|js/[\w-]+\.js|icons/[\w.-]+\.png)$', k)]
        check('after a controlled reload (data fetches ran), still only shell files', not bad2, f'{len(keys2)} files' + (f'; unexpected: {bad2}' if bad2 else ''))
        if with_lsr:
            check('storm reports still load with the worker in control', pg.locator('.sp-lsr-icon').count() == 3)
        else:
            check('"LSRs unavailable" still honest with the worker in control', 'LSR ?' in pg.inner_text('#spChips'))
        check('no JavaScript errors overall', not errors, '; '.join(errors[:3]))

        # Region switch
        pg.click('#regBtn_ATX'); pg.wait_for_timeout(2500)
        pg.locator('#radarMap').scroll_into_view_if_needed()
        box = pg.locator('#radarMap').bounding_box()
        pg.mouse.click(box['x'] + box['width'] * 0.4, box['y'] + box['height'] * 0.6); pg.wait_for_timeout(500)
        if pg.locator('.sp-popbtn').count():
            pg.locator('.sp-popbtn').click(); pg.wait_for_timeout(300)
            note = pg.inner_text('.sp-modal .sp-note'); out = pg.input_value('#spOut')
            check('ATX: EWX channels and San Marcos reference', '(830) 629-0130' in note and 'of San Marcos' in out, out.split('\n')[2])
            pg.click('#spClose')
        else: check('ATX: tap popup offers report', False)
        pg.click('#regBtn_DFW'); pg.wait_for_timeout(1500)
        check('no JavaScript errors after region switch', not errors, '; '.join(errors[:3]))
        b.close()
    srv.shutdown()

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--chrome'); ap.add_argument('--lib-dir'); ap.add_argument('--no-lsr', action='store_true')
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    run(a.chrome, a.lib_dir, not a.no_lsr)
    print(f"\n{'PASS' if not failures else 'FAIL: ' + ', '.join(failures)}")
    sys.exit(1 if failures else 0)
