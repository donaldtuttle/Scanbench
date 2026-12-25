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
                            has_touch=width < 500, accept_downloads=True)
    page.set_default_timeout(15000)
    errors, network = [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('dialog', lambda dialog: dialog.accept())
    page.on('request', lambda req: network.append(req.url) if req.url.startswith('http') else None)
    panel = page.locator('#panel')

    def act(key):
        page.locator(f'[data-action="{key}"]').click()

    def upload(files):
        with page.expect_file_chooser() as chooser:
            page.locator('#open').click()
        chooser.value.set_files(files)

    def export(objects, faces=None):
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
    saved = export(2, 850)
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
    export(2)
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
    print(f'PASS {width} × {height}, STEP, OBJ, MTL, reader verification, isolated edits, undo, ZIP, offline')
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('SCANBENCH_CHROMIUM'))
    for viewport in [(1440, 980), (390, 844)]:
        verify(browser, *viewport)
    browser.close()
