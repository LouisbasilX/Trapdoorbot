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
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base)
        status = page.get_by_role('status')
        assert page.evaluate('crossOriginIsolated')
        page.get_by_role('button',name='White p on e2').click()
        page.get_by_role('button',name='e4',exact=True).click()
        page.wait_for_function("""document.querySelector('.status span').textContent === 'Your move' &&
            document.querySelector('.phase')?.textContent.includes('22 plies')""", timeout=24000)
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
