"""
SKYWARN Console smoke test.

Two checks:
  live     Load a deployed copy (normally the Netlify deploy preview for a PR) and
           confirm the core panels fill with real data, at phone, tablet and desktop sizes.
  offline  Serve this folder locally with every data source blocked, and confirm each
           panel says it is unavailable instead of loading forever or showing ALL CLEAR.

Setup (once):  pip install playwright && playwright install chromium
Run:           python tests/smoke.py live https://deploy-preview-2--radarscope.netlify.app
               python tests/smoke.py offline
Options:       --chrome PATH   use an installed Chrome instead of Playwright's Chromium
               --lib-dir DIR   serve Leaflet/hls.js from DIR/node_modules when the CDNs are unreachable
Exit code 0 = pass. Screenshots go to tests/out/.
"""
import argparse, functools, http.server, json, os, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'tests', 'out')
VIEWPORTS = {'phone': (390, 844), 'tablet': (820, 1180), 'desktop': (1440, 900)}
CDN_LIBS = {
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js': 'leaflet/dist/leaflet.js',
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css': 'leaflet/dist/leaflet.css',
    'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js': 'hls.js/dist/hls.min.js',
}
LIB_HOSTS = ('https://unpkg.com/', 'https://cdn.jsdelivr.net/', 'https://cdn.tailwindcss.com')

failures = []
def check(name, ok, detail=''):
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{' — ' + detail if detail else ''}")
    if not ok: failures.append(name)

def serve_libs(page, lib_dir):
    """Answer CDN library requests from a local node_modules folder."""
    def handler(route):
        url = route.request.url
        if url in CDN_LIBS and lib_dir:
            path = os.path.join(lib_dir, 'node_modules', CDN_LIBS[url])
            ctype = 'text/css' if url.endswith('.css') else 'application/javascript'
            return route.fulfill(path=path, content_type=ctype)
        return route.abort() if lib_dir else route.continue_()
    for host in LIB_HOSTS:
        page.route(host + '**', handler)

def run_live(p, base, chrome, lib_dir):
    for name, (w, h) in VIEWPORTS.items():
        print(f'\n{name} {w}x{h}')
        b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox']) if chrome else p.chromium.launch()
        pg = b.new_page(viewport={'width': w, 'height': h})
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        if lib_dir: serve_libs(pg, lib_dir)
        pg.goto(base, wait_until='domcontentloaded')
        pg.wait_for_timeout(15000)
        badge = pg.inner_text('#alertBadge').strip()
        check('no JavaScript errors', not errors, '; '.join(errors[:3]))
        check('NWS alert banner resolved', badge in ('ALL CLEAR', 'WARNING', 'ADVISORY'), badge)
        tiles = pg.inner_text('#radarTileStats')
        check('radar tiles loaded', not tiles.startswith('TILES: 0 OK'), tiles)
        metars = pg.inner_text('#metarStrip')
        check('airport METARs loaded', 'Fetching' not in metars and 'unavailable' not in metars, metars[:60].replace('\n', ' '))
        check('telemetry filled', pg.inner_text('#valTempDew').strip() != '--')
        check('solar flux filled', pg.inner_text('#valSfi').strip() != '--')
        wire = pg.inner_text('#wireContent')
        check('storm wire loaded', 'Loading' not in wire and 'unavailable' not in wire, wire[:80])
        sw = pg.evaluate('document.documentElement.scrollWidth'); iw = pg.evaluate('window.innerWidth')
        check('no sideways scrolling', sw <= iw, f'{sw}px content in {iw}px window')
        pg.screenshot(path=os.path.join(OUT, f'live-{name}.png'))
        b.close()

def run_offline(p, chrome, lib_dir):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox']) if chrome else p.chromium.launch()
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    # Block every data source (registered first, so library routes below take priority)
    pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort())
    serve_libs(pg, lib_dir)
    print('\noffline: every data source blocked')
    pg.goto('http://127.0.0.1:8765/index.html', wait_until='domcontentloaded')
    pg.wait_for_timeout(25000)
    check('no JavaScript errors', not errors, '; '.join(errors[:3]))
    badge = pg.inner_text('#alertBadge').strip()
    check('banner says NO DATA, never ALL CLEAR', badge == 'NO DATA', badge)
    wire = pg.inner_text('#wireContent')
    check('storm wire says feed unavailable', 'unavailable' in wire, wire[:80])
    check('telemetry says NO DATA', pg.inner_text('#meteoSourceBadge').strip() == 'NO DATA')
    pg.screenshot(path=os.path.join(OUT, 'offline.png'))
    b.close(); srv.shutdown()

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['live', 'offline'])
    ap.add_argument('url', nargs='?', default='https://radarscope.netlify.app')
    ap.add_argument('--chrome'); ap.add_argument('--lib-dir')
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        run_live(p, a.url, a.chrome, a.lib_dir) if a.mode == 'live' else run_offline(p, a.chrome, a.lib_dir)
    print(f"\n{'PASS' if not failures else 'FAIL: ' + ', '.join(failures)}")
    sys.exit(1 if failures else 0)
