"""
SKYWARN Console layout check (Phase 3: mix and match + phone layout).

Serves this folder locally with every data source blocked and checks the LAYOUT drawer, presets,
saved settings, source toggles and the phone layout (PRD_mobile-layout.md) at 390x844, plus
no-sideways-scroll at tablet and desktop sizes.

Setup (once):  pip install playwright && playwright install chromium
               npm install leaflet@1.9.4 hls.js@1.5.17 @tailwindcss/browser@4   (in any folder, e.g. /tmp/sc)
Run:           python tests/layout_check.py --lib-dir /tmp/sc [--chrome /usr/bin/google-chrome]
Options:       --lib-dir DIR  serve Leaflet, hls.js and Tailwind from DIR/node_modules (the CDNs are blocked here).
                              Tailwind's Play CDN can't be served locally, so its v4 browser build stands in;
                              sizes are close to, not identical to, the live site. Check the deploy preview too.
               SKYWARN_TEST_PORT=8766 (env) to change the local port.
Exit code 0 = pass. Screenshots go to tests/out/layout/.
"""
import argparse, functools, http.server, threading, os, sys
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('--chrome'); ap.add_argument('--lib-dir', required=True)
a = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('SKYWARN_TEST_PORT', '8766')); OUT = os.path.join(ROOT, 'tests', 'out', 'layout'); MODE = 'all'
os.makedirs(OUT, exist_ok=True)
NM = os.path.join(a.lib_dir, 'node_modules')
LIBS = {
 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js': os.path.join(NM, 'leaflet/dist/leaflet.js'),
 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css': os.path.join(NM, 'leaflet/dist/leaflet.css'),
 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js': os.path.join(NM, 'hls.js/dist/hls.min.js'),
 'https://cdn.tailwindcss.com/': os.path.join(NM, '@tailwindcss/browser/dist/index.global.js'),
}
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(n, ok, d=''):
    print(f"  [{'PASS' if ok else 'FAIL'}] {n}{' — '+str(d) if d else ''}"); 
    if not ok: fails.append(n)
def route(r):
    u = r.request.url
    for k, v in LIBS.items():
        if u.startswith(k): return r.fulfill(path=v, content_type='text/css' if v.endswith('.css') else 'application/javascript')
    if u.startswith(f'http://127.0.0.1:{PORT}'): return r.continue_()
    return r.abort()
def page(b, w, h, ctx=None):
    ctx = ctx or b.new_context(viewport={'width': w, 'height': h})
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/*', route)
    return ctx, pg, errs
def load(pg, wait=3500):
    pg.goto(f'http://127.0.0.1:{PORT}/index.html', wait_until='domcontentloaded'); pg.wait_for_timeout(wait)
JS_TAP = """() => { const bad = [];
  document.querySelectorAll('button, input:not([type=hidden]), select, a').forEach(el => {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden') return;
    if (el.closest('.leaflet-control-attribution')) return;
    if (el.tagName === 'A' && cs.display === 'inline') return;   // links inside sentences
    const isBox = el.type === 'checkbox' || el.type === 'radio';
    const tgt = isBox ? (el.closest('label') || el) : el; const rr = tgt.getBoundingClientRect();
    const minW = (el.tagName === 'INPUT' && !isBox) ? 0 : 44;
    if (rr.height < 43.5 || rr.width < minW - 0.5) bad.push(`${el.tagName}#${el.id}:${(el.textContent||el.placeholder||'').trim().slice(0,18)} ${Math.round(rr.width)}x${Math.round(rr.height)}`);
  }); return bad; }"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=a.chrome, args=['--no-sandbox']) if a.chrome else p.chromium.launch()
    if MODE in ('all', 'shots'):
        for name, (w, h) in {'phone': (390, 844), 'tablet': (820, 1180), 'desktop': (1440, 900)}.items():
            ctx, pg, errs = page(b, w, h); load(pg, 5000)
            pg.evaluate("document.getElementById('clockDisplay').textContent='CLOCK'")
            pg.screenshot(path=f'{OUT}/{name}.png', full_page=(name=='desktop'))
            check(f'{name}: no JS errors', not errs, errs[:2])
            sw = pg.evaluate('document.documentElement.scrollWidth'); iw = pg.evaluate('innerWidth')
            check(f'{name}: no sideways scroll', sw <= iw, f'{sw} in {iw}')
            ctx.close()
    if MODE == 'all':
        print('\nphone 390x844')
        ctx, pg, errs = page(b, 390, 844); load(pg)
        r = pg.evaluate("(() => { const m = document.getElementById('radarMap').getBoundingClientRect(); return {top: m.top, h: m.height, ih: innerHeight}; })()")
        check('AC-2 radar map >= 60% of screen height', r['h'] / r['ih'] >= 0.6, f"{round(100*r['h']/r['ih'])}% ({r['h']:.0f}px of {r['ih']}), top at {r['top']:.0f}px")
        tb = pg.evaluate("(() => { const t = document.getElementById('phoneTabBar'); const r=t.getBoundingClientRect(); return {d: getComputedStyle(t).display, n: t.querySelectorAll('button').length, top: r.top}; })()")
        check('phone tab bar shown with 6 tabs', tb['d'] != 'none' and tb['n'] == 6, tb)
        check('radar map bottom above the tab bar', r['top'] + r['h'] <= tb['top'] + 1, f"map ends {r['top']+r['h']:.0f}, bar at {tb['top']:.0f}")
        vis = lambda: pg.evaluate("Array.from(document.querySelectorAll('[data-panel]')).filter(e=>!e.hidden).map(e=>e.dataset.panel)")
        check('radar tab shows only radar', vis() == ['radar'], vis())
        expect = {'tv': ['tv'], 'wire': ['wire'], 'audio': ['audio'], 'data': ['metars', 'telemetry', 'solar'], 'cams': ['cams']}
        for i, (tab, want) in enumerate(expect.items()):
            pg.locator('#phoneTabBar button').nth(i + 1).click(); pg.wait_for_timeout(300)
            check(f'AC-3 one tap to {tab}', sorted(vis()) == sorted(want), vis())
            sw = pg.evaluate('document.documentElement.scrollWidth')
            check(f'AC-1 {tab} tab: no sideways scroll', sw <= 390, sw)
            bad = pg.evaluate(JS_TAP)
            check(f'tap targets >= 44px on {tab} tab', not bad, bad[:6])
            pg.screenshot(path=f'{OUT}/phone-{tab}.png')
        # cams gate
        pg.evaluate("document.getElementById('liveCamStage').insertAdjacentHTML('beforeend','<img id=tcam src=\"http://127.0.0.1:9/x.jpg\">')")
        pg.wait_for_timeout(100)
        held = pg.evaluate("[document.getElementById('tcam').getAttribute('src'), document.getElementById('tcam').getAttribute('data-lay-src'), document.getElementById('camsPhoneGate').hidden, document.querySelector('#panelCams > section').hidden]")
        check('cams held back on phone until tapped', held[0] is None and held[1] and held[2] is False and held[3] is True, held)
        pg.click('#camsPhoneGate button'); pg.wait_for_timeout(200)
        rel = pg.evaluate("[document.getElementById('tcam').getAttribute('src'), document.getElementById('camsPhoneGate').hidden, document.querySelector('#panelCams > section').hidden]")
        check('LOAD CAMS releases images', rel[0] and rel[1] is True and rel[2] is False, rel)
        pg.screenshot(path=f'{OUT}/phone-cams-loaded.png')
        bad = pg.evaluate(JS_TAP); check('tap targets >= 44px on loaded cams', not bad, bad[:6])
        pg.locator('#phoneTabBar button').nth(0).click(); pg.wait_for_timeout(300)
        bad = pg.evaluate(JS_TAP); check('tap targets >= 44px on radar tab', not bad, bad[:8])
        # header controls
        hdr = pg.evaluate("['regBtn_DFW','regBtn_ATX','audioModeBtn','layoutBtn'].map(id => { const r=document.getElementById(id).getBoundingClientRect(); return [id, r.width>0 && r.bottom < 200]; })")
        check('region switch, SOLO/MIX and LAYOUT reachable in phone header', all(x[1] for x in hdr), hdr)
        # AC-4 solo
        pg.click('#audioModeBtn'); m1 = pg.inner_text('#audioModeBtn'); pg.click('#audioModeBtn'); m2 = pg.inner_text('#audioModeBtn')
        check('AC-4 SOLO/MIX toggles on phone', 'MIX' in m1 and 'SOLO' in m2, (m1, m2))
        # AC-4: in SOLO, starting a second radio stream stops the first (streams are stubbed; no network here)
        solo = pg.evaluate("""(() => {
          Object.values(audioElements).forEach(a => { Object.defineProperty(a, 'paused', { configurable: true, get() { return this._p !== false; } });
            a.play = function () { this._p = false; return Promise.resolve(); }; a.pause = function () { this._p = true; }; a.load = function () {}; });
          const [x, y] = Object.keys(audioElements).filter(id => document.getElementById('url_' + id).value);
          toggleChannelAudio(x); toggleChannelAudio(y);
          const r = { solo: [audioElements[x].paused, audioElements[y].paused] };
          toggleAudioFocusMode(); toggleChannelAudio(x); r.mix = [audioElements[x].paused, audioElements[y].paused];
          stopAllAudio(); toggleAudioFocusMode(); return r; })()""")
        check('AC-4 SOLO: second stream stops the first; MIX: both play', solo['solo'] == [True, False] and solo['mix'] == [False, False], solo)
        # region switch on phone
        pg.click('#regBtn_ATX'); pg.wait_for_timeout(800)
        check('region switch to ATX on phone', 'ATX' in pg.inner_text('#headerTitle'))
        pg.click('#regBtn_DFW'); pg.wait_for_timeout(800)
        # drawer on phone
        pg.click('#layoutBtn'); pg.wait_for_timeout(300)
        dr = pg.evaluate("(() => { const a=document.querySelector('#layoutDrawer aside').getBoundingClientRect(); return [a.width, innerWidth, document.documentElement.scrollWidth]; })()")
        check('drawer fits phone width', dr[0] <= dr[1] and dr[2] <= dr[1], dr)
        bad = pg.evaluate(JS_TAP); check('tap targets >= 44px in drawer', not bad, bad[:6])
        pg.screenshot(path=f'{OUT}/phone-drawer.png')
        check('phone: no JS errors', not errs, errs[:3])
        ctx.close()

        print('\ndesktop 1440x900: presets, persistence, reset')
        ctx, pg, errs = page(b, 1440, 900); load(pg)
        vis = lambda: pg.evaluate("Array.from(document.querySelectorAll('[data-panel]')).filter(e=>!e.hidden).map(e=>e.dataset.panel)")
        check('default: all 8 panels visible', len(vis()) == 8, vis())
        check('default: nothing saved', pg.evaluate("localStorage.getItem('skywarn_layout_v1')") is None)
        rows = pg.evaluate("['localTvBtnBar','wxNetBtnBar','chaserBtnBar'].map(id => document.getElementById(id).innerText.replace(/\\s+/g,' ').trim())")
        print('   rows:', rows)
        check('24/7 WX and SPOTTERS rows rendered from config', '24/7 WX: ▶ FOX WEATHER ▶ WEATHERNATION ▶ ACCUWEATHER' in rows[1] and 'SPOTTERS: ▶ TX CHASERS ▶ POW PONDER ▶ MAX VEL ▶ RYAN HALL' in rows[2], rows)
        pg.click('#layoutBtn'); pg.wait_for_timeout(200)
        pg.click('#layoutDrawer [data-preset="quiet"]'); pg.wait_for_timeout(300)
        check('Quiet day hides TV, cams, audio', sorted(vis()) == sorted(['radar','metars','telemetry','solar','wire']), vis())
        lw = pg.evaluate("[document.getElementById('colLeft').classList.contains('lay-span-full'), document.getElementById('colRight').hidden, Math.round(document.getElementById('panelRadar').getBoundingClientRect().width)]")
        check('Quiet day: left column takes full width', lw[0] and lw[1] and lw[2] > 1300, lw)
        pg.screenshot(path=f'{OUT}/desktop-quiet.png', full_page=True)
        pg.click('#layoutDrawer [data-preset="net"]'); pg.wait_for_timeout(300)
        check('Net active hides telemetry, solar', sorted(vis()) == sorted(['radar','tv','cams','wire','metars','audio']), vis())
        pg.screenshot(path=f'{OUT}/desktop-net.png', full_page=True)
        pg.click('#layoutDrawer [data-preset="field"]'); pg.wait_for_timeout(300)
        check('Phone in the field hides cams, telemetry, solar', sorted(vis()) == sorted(['radar','tv','wire','metars','audio']), vis())
        rows = pg.evaluate("['wxNetBtnBar','chaserBtnBar'].map(id => [document.getElementById(id).hidden, document.getElementById(id).innerText.replace(/\\s+/g,' ').trim()])")
        check('Phone in the field drops national streams', rows[0][0] is True and 'MAX VEL' not in rows[1][1] and 'TX CHASERS' in rows[1][1], rows)
        pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(2500)
        check('preset persists across reload', sorted(vis()) == sorted(['radar','tv','wire','metars','audio']) and pg.evaluate("JSON.parse(localStorage.getItem('skywarn_layout_v1')).preset") == 'field', vis())
        # source toggles
        pg.click('#layoutBtn'); pg.wait_for_timeout(200)
        pg.click('#layoutDrawer [data-preset="default"]'); pg.wait_for_timeout(300)
        pg.locator('#layoutDrawer label', has_text='CBS 11 TX').locator('input').uncheck(); pg.wait_for_timeout(200)
        pg.locator('#layoutDrawer label', has_text='NOAA KEC56').locator('input').uncheck(); pg.wait_for_timeout(200)
        tv = pg.inner_text('#localTvBtnBar'); cards = pg.evaluate("!!document.getElementById('btn_kec56')")
        check('hiding a TV button removes it', 'CBS 11' not in tv and 'NBC 5' in tv, tv)
        check('hiding a radio stream removes its card', cards is False and pg.evaluate("!!document.getElementById('btn_wbap820')"))
        # save custom
        pg.once('dialog', lambda d: d.accept('Chase day'))
        pg.click('#layoutDrawer button:has-text("SAVE CURRENT")'); pg.wait_for_timeout(300)
        cp = pg.evaluate("JSON.parse(localStorage.getItem('skywarn_layout_presets_v1'))")
        check('save own preset', 'Chase day' in cp and 'cbs11' in cp['Chase day']['hidden'], cp)
        pg.click('#layoutDrawer [data-preset="quiet"]'); pg.wait_for_timeout(300)
        pg.click('#layoutDrawer [data-preset="custom:Chase day"]'); pg.wait_for_timeout(300)
        check('apply own preset brings back its sources', 'CBS 11' not in pg.inner_text('#localTvBtnBar') and len(vis()) == 8, vis())
        pg.click('#layoutDrawer button:has-text("CLOSE")'); pg.wait_for_timeout(200)
        pg.click('#regBtn_ATX'); pg.wait_for_timeout(1000)
        tv = pg.inner_text('#localTvBtnBar'); check('ATX region: its own TV buttons show', 'KVUE' in tv and 'CBS' not in tv, tv)
        check('ATX audio cards built', pg.evaluate("!!document.getElementById('btn_kut905')"))
        pg.screenshot(path=f'{OUT}/desktop-atx.png', full_page=True)
        pg.click('#regBtn_DFW'); pg.wait_for_timeout(800)
        pg.click('#layoutBtn'); pg.wait_for_timeout(200)
        pg.click('#layoutDrawer button:has-text("RESET TO DEFAULT")'); pg.wait_for_timeout(300)
        check('reset: all panels back', len(vis()) == 8, vis())
        check('reset: sources back', 'CBS 11' in pg.inner_text('#localTvBtnBar') and pg.evaluate("!!document.getElementById('btn_kec56')"))
        check('reset: saved layout cleared', pg.evaluate("localStorage.getItem('skywarn_layout_v1')") is None)
        pg.once('dialog', lambda d: d.accept())
        pg.click('#layoutDrawer [data-preset="Chase day"]'); pg.wait_for_timeout(300)
        check('delete own preset', 'Chase day' not in (pg.evaluate("JSON.parse(localStorage.getItem('skywarn_layout_presets_v1'))") or {}))
        # hidden cams on desktop hold media
        pg.click('#layoutDrawer [data-preset="quiet"]'); pg.wait_for_timeout(300)
        pg.evaluate("document.getElementById('liveCamStage').insertAdjacentHTML('beforeend','<iframe id=tfr src=\"http://127.0.0.1:9/yt\"></iframe>')"); pg.wait_for_timeout(100)
        check('hidden cams pane holds back iframes', pg.evaluate("document.getElementById('tfr').getAttribute('src')") is None)
        # localStorage broken
        pg.evaluate("localStorage.setItem('skywarn_layout_v1', '{not json')")
        pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(2000)
        check('corrupt saved layout falls back to default', len(vis()) == 8, vis())
        check('desktop: no JS errors', not errs, errs[:3])
        ctx.close()
    b.close()
srv.shutdown()
print('\n' + ('PASS' if not fails else 'FAIL: ' + '; '.join(fails)))
sys.exit(1 if fails else 0)
