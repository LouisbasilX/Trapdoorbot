"""Optional true-browser smoke. Run the isolated integrated site preview first."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

url = os.environ.get('TRAPDOOR_PREVIEW', 'http://127.0.0.1:8491/')
out = Path(os.environ.get('TRAPDOOR_SCREENSHOTS', 'release/build/qa'))
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as runner:
    chromium = runner.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'), args=['--no-sandbox'])
    desktop = chromium.new_context(viewport={'width': 1600, 'height': 900})
    a = desktop.new_page()
    errors = []
    a.on('pageerror', lambda error: errors.append(str(error)))
    a.goto(url)
    expect(a.locator('#solo-engine option')).to_have_count(2, timeout=13000)
    for picker in ['solo-engine', 'hint-engine', 'white-engine', 'black-engine']:
        assert a.locator('#'+picker+' option').all_text_contents() == ['Main','Branch 2']
    expect(a.locator('#solo-engine')).to_have_value('tuned-safety')
    expect(a.locator('#phase')).to_have_text('Drops after Black’s 12th move')
    expect(a.locator('#countdown')).to_have_text('You have 12 moves until the drop.')
    expect(a.locator('#board .piece')).to_have_count(32)
    assert a.evaluate('Promise.all([...document.querySelectorAll("#board img")].map(i => i.decode())).then(() => true)')
    assert a.evaluate('crossOriginIsolated')
    assert a.locator('#board').bounding_box()['width'] >= 650
    assert a.locator('#board').bounding_box()['x'] < a.locator('.side').bounding_box()['x']
    rects = lambda p: p.locator('#board').evaluate("""b => {
      const box = el => { const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]; };
      return {board:box(b),squares:[...b.children].map(box)};
    }""")
    initial=rects(a)
    a.locator('[data-square="e2"]').click()
    assert rects(a)==initial, 'square/board geometry changed after selection'
    a.locator('[data-square="e2"]').click()
    a.screenshot(path=str(out/'original-layout-desktop.png'))

    tile = lambda p, sq: p.locator('[data-square="'+sq+'"]')
    ply = lambda p, n: expect(p.locator('#board')).to_have_attribute('data-ply', str(n), timeout=22000)
    turn = lambda p, start, end: (tile(p,start).click(), tile(p,end).click())
    a.select_option('#solo-engine','baseline')
    turn(a,'e2','e4')
    ply(a,2)
    assert rects(a)==initial, 'square/board geometry changed after placement'
    a.click('#hint')
    expect(a.locator('#status')).to_contain_text('Branch 2 suggests ', timeout=20000)
    a.click('#back-move')
    expect(a.locator('#review-status')).to_be_visible()
    assert not tile(a,'e2').is_enabled()
    a.click('#live-position')
    expect(a.locator('#review-status')).to_be_hidden()
    ply(a,2)
    a.click('#play-black')
    ply(a,1)
    expect(a.locator('#play-black')).to_have_attribute('aria-pressed','true')
    assert a.locator('#board button').first.get_attribute('data-square')=='h1'
    a.click('#tab-friend')
    a.check('#consent')
    a.click('#create-friend')
    expect(a.locator('#room-code')).to_have_text(__import__('re').compile('^[A-Z2-9]{16}$'))
    public_room= a.locator('#room-code').inner_text()
    mobile = chromium.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
    b = mobile.new_page()
    b.on('pageerror', lambda error: errors.append(str(error)))
    b.goto(url+'#room='+public_room)
    expect(b.locator('#join-code')).to_have_value(public_room)
    expect(b.locator('#mobile-phase')).to_be_visible()
    assert b.locator('.side').bounding_box()['y'] > b.locator('#board').bounding_box()['y']
    assert b.evaluate('document.documentElement.scrollWidth === innerWidth')
    b.screenshot(path=str(out/'original-layout-mobile.png'))
    b.check('#consent')
    b.click('#join')
    expect(b.locator('#room-label')).to_have_text('Black seat')
    turn(a,'e2','e4')
    ply(b,1)
    turn(b,'e7','e5')
    ply(a,2)
    expect(b.locator('#room-hint')).to_be_visible()
    expect(a.locator('#moves')).to_have_text(b.locator('#moves').text_content())

    a.click('#leave')
    a.click('#tab-watch')
    a.select_option('#white-engine','tuned-safety')
    a.select_option('#black-engine','tuned-safety')
    a.click('#watch-live')
    expect(a.locator('#room-label')).to_have_text('Hosting a live duel')
    b.click('#leave')
    b.goto(url+'#room='+a.locator('#room-code').inner_text())
    b.click('#join')
    expect(b.locator('#room-label')).to_have_text('Watching live')
    expect(b.locator('#room-summary')).to_contain_text('Branch 2')
    b.wait_for_function("Number(document.getElementById('board').dataset.ply) >= 2",timeout=25000)
    a.click('#watch-pause')
    expect(a.locator('#watch-pause')).to_have_text('Resume')
    b.wait_for_timeout(2100)
    assert a.locator('#moves').text_content()==b.locator('#moves').text_content()
    a.click('#leave')
    a.click('#tab-archive')
    expect(a.locator('#archive .replays a')).to_have_count(3)
    fix = desktop.new_page()
    fix.goto(url+'king-safety-fixture.html')
    fix.get_by_role('button',name='Run constrained search').click()
    expect(fix.locator('body')).to_contain_text('keep-only-exit-open',timeout=18000)
    assert not errors, errors
    print(json.dumps({'desktop': '1600x900, 650+px board, original PNGs', 'mobile': '390x844, no overflow', 'selectors': 'Main & Branch 2 for all four pickers', 'features':'actual Main reply, Branch 2 hint and guard, history, two human seats, Branch 2 mirror live spectator, replay links'}))
    chromium.close()
