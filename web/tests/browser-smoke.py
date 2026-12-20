"""Actual desktop/mobile interaction checks. Needs Python Playwright and Chromium."""
from os import environ
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = (root / 'build/Trapdoorbot-offline.html').resolve()
with sync_playwright() as pw:
    options = {'args': ['--no-sandbox', '--disable-dev-shm-usage']}
    if chromium := environ.get('CHROMIUM_BIN'):
        options['executable_path'] = chromium
    browser = pw.chromium.launch(**options)
    for w, h in [(1280,850), (390,844)]:
        page = browser.new_page(viewport={'width':w,'height':h}, offline=True)
        errors, net = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: net.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
        page.goto(out.as_uri())
        board = page.locator('#board')
        assert board.locator('button').count() == 64
        def square(s):
            return page.locator(f'[data-square={s}]')
        square('e2').click()
        square('e4').click()
        page.wait_for_function("document.querySelector('#board').dataset.ply === '2'", timeout=15000)
        page.locator('#drop').click()
        assert '1 ply until' in page.locator('#phase').inner_text()
        square('d7').click()
        square('d5').click()
        assert '6×6' in page.locator('#phase').inner_text()
        assert board.locator('.rim:disabled').count() == 28
        square('e5').click()
        square('d6').click()
        assert square('d6').get_attribute('aria-label') == 'White pawn on d6'
        assert square('d5').get_attribute('aria-label') == 'd5'
        page.locator('#undo').click()
        page.locator('#undo').click()
        assert '8×8' in page.locator('#phase').inner_text()
        page.locator('#redo').click()
        assert '6×6' in page.locator('#phase').inner_text()
        page.locator('#train').click()
        assert page.locator('#stop').is_enabled()
        page.locator('#stop').click()
        assert 'Stopped' in page.locator('#training-status').inner_text()
        assert page.locator('#save').is_disabled()
        assert page.evaluate('document.documentElement.scrollWidth===innerWidth')
        assert not errors, errors
        assert not net, net
        if dest := environ.get('SCREENSHOT_DIR'):
            page.screenshot(path=str(Path(dest)/f'trapdoor-offline-{w}.png'), full_page=True)
        print(f'Offline {w}×{h}: bot reply, 28-square drop, E.P., undo and redo, train/stop, no HTTP or overflow')
        page.close()

    if base := environ.get('NEXT_TEST_URL'):
        page = browser.new_page()
        errors, workers = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('worker', lambda worker: workers.append(worker.url))
        page.goto(base)
        status = page.get_by_role('status')
        assert page.evaluate('crossOriginIsolated')
        page.get_by_role('button',name='White p on e2').click()
        page.get_by_role('button',name='e4',exact=True).click()
        page.wait_for_function("""document.querySelector('.status span').textContent === 'Your move' &&
            document.querySelector('.phase')?.textContent.includes('22 plies')""", timeout=24000)
        # Use the actual bundled worker with a reproducible, legal 26-ply
        # history that gets both kings off the rim in time.
        worker_url = next(url for url in workers if 'turbopack-worker' in url or 'engine.worker' in url)
        line = ('e2e4 e7e5 e1e2 e8e7 d2d4 c7c6 f2f4 g7g5 g1f3 d8b6 d4d5 c6c5 d1d2 '
                'b6e6 b1c3 e7d6 g2g4 e6f5 d2e3 f5e6 f3d4 b7b6 d4b3 f8g7 c3b5 d6e7').split()
        for ply in [23,24,26]:
            engine = page.evaluate('''async ({url, moves}) => {
              const w = new Worker(url);
              return await new Promise(resolve => {
                const timeout = setTimeout(() => { w.terminate(); resolve({error:"timeout"}); }, 18000);
                const finish = data => { clearTimeout(timeout); w.terminate(); resolve(data); };
                w.onmessage = event => finish(event.data);
                w.onerror = () => finish({error:"worker error"});
                w.postMessage({moves, mode:"stockfish", movetime:160});
              });
            }''', {'url':worker_url,'moves':line[:ply]})
            assert engine.get('move'), (ply,engine)
            if ply >= 24:
                assert all(c in 'bcdefg234567' for c in engine['move'][:4]), (ply,engine)
            print(f'Next WASM search via FEN at ply {ply}: {engine["move"]}')
        page.get_by_role('button',name='Black',exact=True).click()
        page.wait_for_function("""document.querySelector('.status span').textContent === 'Your move' &&
            document.querySelector('.phase')?.textContent.includes('23 plies')""", timeout=24000)
        page.get_by_role('button',name='New game').click()
        page.wait_for_function("""document.querySelector('.status span').textContent === 'Your move' &&
            document.querySelector('.phase')?.textContent.includes('23 plies')""", timeout=24000)
        page.locator('#engine').select_option('adaptive')
        page.wait_for_function("""document.querySelector('.status span').textContent === 'Your move' &&
            document.querySelector('.phase')?.textContent.includes('23 plies')""", timeout=24000)
        page.get_by_role('link', name='Self-play lab').click()
        page.locator('#pairs').select_option('2')
        page.get_by_role('button', name='Run self-play').click()
        page.get_by_role('button', name='Stop', exact=True).click()
        assert 'Stopped' in page.get_by_role('status').inner_text()
        assert not errors, errors
        print('Next app: real WASM move, Black restart, Adaptive move, lab start/stop')
        page.close()
    browser.close()
