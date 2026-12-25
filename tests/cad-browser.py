"""Browser check using the standalone build and a saved, unmodified npm package."""
from io import BytesIO
from pathlib import Path
import os
import sys
from zipfile import ZipFile
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
archive = Path(sys.argv[1]).read_bytes()
example = root / 'examples' / 'cad'


def verify(browser, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=width < 500, has_touch=width < 500,
                            device_scale_factor=3 if width < 500 else 1, accept_downloads=True)
    page.set_default_timeout(15000)
    errors, network = [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('dialog', lambda dialog: dialog.accept())
    page.on('request', lambda req: network.append(req.url) if req.url.startswith('http') else None)
    panel = page.locator('#panel')

    def act(key):
        page.locator(f'[data-action="{key}"]').click()

    def upload(files, action=None):
        with page.expect_file_chooser() as chooser:
            if action:
                act(action)
            else:
                page.locator('#open').click()
        # Playwright can supply a file even when a native picker would gray it
        # out. Check the input as it actually appeared to the OS.
        assert chooser.value.element.get_attribute('accept') is None
        assert chooser.value.is_multiple() == (action != 'cadMtl')
        chooser.value.set_files(files)

    def wire_check():
        # Compare only canvas pixels. A label or button changing by itself
        # must not satisfy the test. Exercise actual taps on the phone layout.
        def pixels():
            return page.locator('#world').evaluate("""async canvas => {
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                return canvas.toDataURL();
            }""")

        def press(key):
            button = panel.locator(f'[data-action="{key}"]')
            if width < 500:
                button.tap()
            else:
                button.click()

        toggle = panel.locator('[data-action="cadWire"]')
        badge = page.locator('#cadSelection')
        expect(toggle).to_have_text('Show triangle wireframe')
        expect(toggle).to_have_attribute('aria-pressed', 'false')
        shaded = pixels()
        press('cadWire')
        expect(badge).to_contain_text('Triangle wireframe')
        expect(toggle).to_have_text('Hide triangle wireframe')
        triangles = pixels()
        assert triangles != shaded
        press('cadWire')
        expect(badge).to_contain_text('Shaded')
        assert pixels() == shaded
        press('cadPreview')
        expect(toggle).to_have_text('Hide output wireframe')
        expect(badge).to_contain_text('Output wireframe')
        output = pixels()
        assert output != triangles and output != shaded
        press('cadWire')
        expect(toggle).to_have_text('Show output wireframe')
        assert pixels() == shaded
        press('cadWire')
        expect(toggle).to_have_attribute('aria-pressed', 'true')
        assert pixels() == output
        press('cadZoom-1')
        assert pixels() != output
        press('cadZoom-0')
        expect(panel.locator('[data-action="cadSave"]')).to_be_visible()

    def export(objects, faces=None, check_wire=False):
        if check_wire:
            wire_check()
        else:
            act('cadPreview')
        with page.expect_download() as saving:
            act('cadSave')
        with ZipFile(BytesIO(saving.value.path().read_bytes())) as z:
            assert not z.testzip()
            assert z.namelist() == ['Scanbench.obj', 'Scanbench.mtl']
            obj = z.read('Scanbench.obj').decode()
            assert obj.count('\no ') == objects
            if faces is not None:
                assert obj.count('\nf ') == faces
            return [dict(name=name, mimeType='text/plain', buffer=z.read(name)) for name in z.namelist()]

    page.goto((root / 'Scanbench.html').as_uri())
    upload([example / 'fixture.step'])
    pick = page.locator('#readerFile')
    damaged = bytearray(archive)
    damaged[-1] ^= 1
    pick.set_input_files(dict(name='bad.tgz', mimeType='application/gzip', buffer=bytes(damaged)))
    expect(page.locator('#readerStatus')).to_contain_text('verification failed')
    pick.set_input_files(dict(name='reader.tgz', mimeType='application/gzip', buffer=archive))
    expect(panel).to_contain_text('1,056 tris')
    expect(panel).to_contain_text('512 tris')
    saved = export(2, 850, check_wire=True)
    assert b'o Fixture/Plate' in saved[0]['buffer'] and b'o Fixture/Bushing' in saved[0]['buffer']
    assert saved[1]['buffer'].count(b'newmtl ') == 2
    act('cadMode-0')
    export(2, 1568)
    act('cadMode-1')
    export(2, 886)
    act('cadPart-1')
    act('cadSolo-1')
    act('cadRefine')
    act('refTool-4')
    act('tryFit')
    act('applyFit')
    act('cadBack')
    expect(panel).to_contain_text('2,048 tris')
    expect(panel).to_contain_text('1,056 tris')
    page.locator('#undo').click()
    expect(panel).to_contain_text('512 tris')
    page.locator('#cadDeflection').fill('0.04')
    page.locator('#cadAngle').fill('22.5')
    act('cadRetess')
    expect(panel).to_contain_text('256 tris')
    page.locator('#undo').click()
    expect(panel).to_contain_text('512 tris')
    upload(saved)
    expect(panel).to_contain_text('Plate_finish_1')
    act('cadPart-1')
    expect(panel).to_contain_text('Bushing_finish_1')
    act('cadRepair')
    act('findHoles')
    expect(panel).to_contain_text('No open edges')
    upload([example / 'parts-source.obj', example / 'parts.mtl'])
    expect(panel).to_contain_text('Amber')
    paired = export(2, check_wire=True)
    for entry in (example / 'parts.mtl').read_bytes().split(b'\n\n'):
        assert entry.strip() in paired[1]['buffer']

    # Open the OBJ first, with no companion selected. Export once before
    # attaching the MTL so a stale preview cannot hide a failed color update.
    upload([example / 'parts-source.obj'], 'cadOpen')
    expect(panel.locator('[data-action="cadPreview"]')).to_be_visible()
    expect(panel.locator('[data-action="cadMtl"]')).to_be_in_viewport()
    plain = export(2)
    assert plain[0] == paired[0] and plain[1] != paired[1]
    upload([example / 'parts.mtl'], 'cadMtl')
    expect(page.locator('#undo')).to_be_enabled()
    assert export(2) == paired
    page.locator('#undo').click()
    assert export(2) == plain
    page.locator('#redo').click()
    upload([dict(name='wrong.png', mimeType='image/png', buffer=b'unrelated')], 'cadMtl')
    expect(page.locator('#notice.error')).to_be_visible()
    assert export(2) == paired
    page.locator('#undo').click()
    upload([dict(name='parts.mtl.txt', mimeType='text/plain',
                 buffer=(example / 'parts.mtl').read_bytes())], 'cadMtl')
    expect(panel).to_contain_text('parts.mtl.txt')
    assert export(2) == paired
    act('cadGroup-1')
    export(6)
    act('cadPart-1')
    act('cadRefine')
    act('refTool-5')
    act('tryFit')
    act('applyFit')
    act('cadBack')
    expect(panel).to_contain_text('218 tris')
    expect(panel).to_contain_text('108 tris')
    export(6)
    assert not errors and not network, (errors, network)
    print(f'PASS {width} × {height}, CAD wireframe pixels, zoom, STEP, OBJ, paired and separate MTL, .txt fallback, reader verification, isolated edits, undo, ZIP, offline')
    page.close()


with sync_playwright() as pw:
    if '--webkit' in sys.argv[2:]:
        browser = pw.webkit.launch(executable_path=os.getenv('SCANBENCH_WEBKIT'))
    else:
        browser = pw.chromium.launch(executable_path=os.getenv('SCANBENCH_CHROMIUM'))
    for viewport in [(1440, 980), (390, 844)]:
        verify(browser, *viewport)
    browser.close()
