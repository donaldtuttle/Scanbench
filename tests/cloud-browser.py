"""Offline point cloud workflow in the standalone build. Pass --webkit for WebKit."""
from math import cos, dist, hypot, sin, tau
from pathlib import Path
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]

# A 1 mm grid with a 3 × 3 patch deliberately missing. Diagonals fit the
# 1.6 mm cutoff, but no edge should span the opening.
samples = [(x, y, 0) for y in range(15) for x in range(15)
           if not (6 <= x <= 8 and 6 <= y <= 8)]
rows = [f'{x} {y} {z}\n' for x, y, z in samples]
obj = ('o ScannedPlate\nvn 0 0 1\n' + ''.join('v ' + row for row in rows)
       + 'p ' + ' '.join(str(i + 1) for i in range(len(rows))) + '\n').encode()
ply = (f'ply\nformat ascii 1.0\nelement vertex {len(rows)}\n'
       'property float x\nproperty float y\nproperty float z\nend_header\n'
       + ''.join(rows)).encode()


def ring_obj(wide_steps=1000):
    # Sample three heights for part or all of the ring and a line elsewhere.
    rows = []
    for i in range(1000):
        t = i * tau / 1000
        heights = (-.007, 0, .007) if i < wide_steps else (0,)
        rows.extend(f'v {cos(t)} {sin(t)} {z}\n' for z in heights)
    return ''.join(rows).encode()


def check_obj(data, triangles):
    lines = data.decode().splitlines()
    points = [tuple(map(float, line.split()[1:])) for line in lines if line.startswith('v ')]
    faces = [tuple(map(int, line.split()[1:])) for line in lines if line.startswith('f ')]
    assert len(faces) == triangles >= len(samples)
    assert set(points) <= set(samples)
    assert len({tuple(sorted(face)) for face in faces}) == triangles
    for face in faces:
        assert len(face) == len(set(face)) == 3 and min(face) > 0 and max(face) <= len(points)
        a, b, c = (points[i - 1] for i in face)
        assert max(dist(a, b), dist(b, c), dist(c, a)) <= 1.6, (a, b, c)


def check_quad_ring(data, triangles):
    lines = data.decode().splitlines()
    points = [tuple(map(float, line.split()[1:])) for line in lines if line.startswith('v ')]
    faces = [tuple(int(s.split('/')[0]) - 1 for s in line.split()[1:])
             for line in lines if line.startswith('f ')]
    assert 2 * len(faces) == triangles > 0
    neighbors = [set() for _ in points]
    for face in faces:
        assert len(face) == len(set(face)) == 4 and min(face) >= 0 and max(face) < len(points)
        # Even the convex hull of each quad must miss the central axis.
        x, y, _ = first = points[face[0]]
        assert hypot(x, y) > .8 and max(dist(first, points[i]) for i in face) < .2
        for a, b in zip(face, face[1:] + face[:1]):
            assert b not in neighbors[a], 'Repeated directed edge'
            neighbors[a].add(b)
    assert all(a in neighbors[b] for a, row in enumerate(neighbors) for b in row)
    seen, pending = {0}, [0]
    while pending:
        new = neighbors[pending.pop()] - seen
        seen.update(new)
        pending.extend(new)
    assert len(seen) == len(points), 'Disconnected shell or unused points'
    edges = sum(map(len, neighbors)) // 2
    assert len(points) - edges + len(faces) == 0, 'Expected one tunnel'
    return len(faces)


def verify(browser, width, height):
    mobile = width < 500
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=mobile, has_touch=mobile,
                            device_scale_factor=3 if mobile else 1, accept_downloads=True)
    page.set_default_timeout(15000)
    errors, network = [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('dialog', lambda dialog: dialog.accept())
    page.on('request', lambda req: network.append(req.url) if req.url.startswith('http') else None)
    faces = page.locator('#faces')
    undo, redo = page.locator('#undo'), page.locator('#redo')
    try_density = page.locator('[data-action="cloudTryDensity"]')

    def act(key):
        button = page.locator(f'[data-action="{key}"]')
        if mobile:
            button.tap()
        else:
            button.click()

    def upload(name, data):
        with page.expect_file_chooser() as chooser:
            page.locator('#open').click()
        chooser.value.set_files(dict(name=name, mimeType='text/plain', buffer=data))
        expect(page.locator('#title')).to_have_text(name)
        expect(undo).to_be_disabled()

    def expect_points():
        expect(faces).to_have_text('Point cloud')
        expect(page.locator('#verts')).to_have_text(f'{len(samples)} vertices')

    def preview(edge):
        page.locator('#cloudMaxEdge').fill(edge)
        act('cloudPreview')
        expect(page.locator('[data-action="cloudApply"]')).to_be_enabled()
        expect(page.locator('[data-action="cloudView-2"]')).to_have_class(re.compile(r'\bactive\b'))
        expect(faces).to_have_text(re.compile(r'^[1-9][\d,]* triangles$'))
        return faces.text_content()

    def pixels():
        # Wait for the canvas draw. Changing only the active button must fail.
        return page.locator('#world').evaluate("""async canvas => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return canvas.toDataURL();
        }""")

    page.goto((root / 'Scanbench.html').as_uri())
    upload('plate.obj', obj)
    expect_points()
    page.locator('[data-tab="Inspect"]').click()
    act('cloudPrepare')
    result = preview('1.6')
    expect(try_density).to_have_count(0)
    wire = pixels()
    act('cloudView-0')
    expect_points()
    points = pixels()
    act('cloudView-1')
    expect(faces).to_have_text(result)
    shaded = pixels()
    assert len({points, shaded, wire}) == 3
    act('cloudView-2')
    assert pixels() == wire
    page.locator('#export').click()
    expect(page.locator('#notice.error')).to_contain_text('Apply or discard')
    act('cloudDiscard')
    expect_points()
    expect(undo).to_be_disabled()

    repeated = preview('1.6')
    assert repeated == result
    act('cloudView-0')
    expect_points()
    act('cloudApply')
    expect(faces).to_have_text(result)
    undo.click()
    expect_points()
    redo.click()
    expect(faces).to_have_text(result)
    page.locator('#export').click()
    expect(page.locator('[data-action="download-quads"]')).to_be_hidden()
    with page.expect_download() as saving:
        act('download-obj')
    exported = saving.value.path().read_bytes()
    check_obj(exported, int(result.split()[0].replace(',', '')))
    upload('reopened.obj', exported)
    expect(faces).to_have_text(result)

    act('cloudDemo')
    expect(faces).to_have_text('Point cloud')
    preview('0')
    undo.click()
    expect(faces).to_have_text('Point cloud')
    expect(page.locator('[data-action="cloudPreview"]')).to_be_visible()

    upload('plate.ply', ply)
    expect_points()
    auto = preview('0')
    act('cloudApply')
    expect(faces).to_have_text(auto)
    undo.click()
    expect_points()

    # Only one quarter has enough width to triangulate as a skin. The
    # shortcut must wrap the original ring, including the unsupported arc.
    upload('sparse-ring.obj', ring_obj(250))
    act('cloudPreview')
    warning = page.locator('.note.warn').filter(has_text='Sparse mesh')
    expect(warning.get_by_role('button', name='Try Density', exact=True)).to_be_in_viewport(ratio=1)
    if mobile:
        assert try_density.bounding_box()['height'] >= 44
    act('cloudTryDensity')
    expect(page.locator('#panel')).to_contain_text('Density preview', timeout=30000)
    expect(try_density).to_have_count(0)
    expect(page.locator('[data-action="cloudApply"]')).to_be_enabled()
    shortcut = faces.text_content()
    act('cloudView-0')
    expect(faces).to_have_text('Point cloud')
    expect(page.locator('#verts')).to_have_text('1,500 vertices')
    act('cloudDiscard')
    expect(faces).to_have_text('Point cloud')
    expect(undo).to_be_disabled()
    expect(redo).to_be_disabled()
    expect(page.locator('[data-action="cloudMethod-1"]')).to_have_class('active')
    expect(page.locator('[data-action="cloudDetail-1"]')).to_have_class('active')
    expect(page.locator('#cloudThreshold')).to_have_value('25')
    act('cloudPreview')
    expect(faces).to_have_text(shortcut, timeout=30000)
    undo.click()
    expect(faces).to_have_text('Point cloud')
    expect(undo).to_be_disabled()
    expect(redo).to_be_disabled()

    upload('ring.obj', ring_obj())
    expect(faces).to_have_text('Point cloud')
    act('cloudMethod-1')
    expect(page.locator('#cloudThreshold')).to_have_value('25')
    act('cloudMethod-0')
    expect(page.locator('#cloudMaxEdge')).to_be_visible()
    act('cloudMethod-1')
    act('cloudDetail-1')
    act('cloudPreview')
    expect(page.locator('[data-action="cloudApply"]')).to_be_enabled(timeout=30000)
    expect(faces).to_have_text(re.compile(r'^[1-9][\d,]* triangles$'))
    density = faces.text_content()
    act('cloudView-1')
    shaded_ring = pixels()
    act('cloudView-0')
    expect(faces).to_have_text('Point cloud')
    assert pixels() != shaded_ring
    act('cloudView-2')
    expect(faces).to_have_text(density)
    wire_ring = pixels()
    assert wire_ring != shaded_ring
    act('cloudZoom-1')
    assert pixels() != wire_ring
    act('cloudZoom-0')
    act('cloudApply')
    expect(faces).to_have_text(density)
    page.locator('#export').click()
    with page.expect_download() as saving:
        act('download-quads')
    assert saving.value.suggested_filename.lower().endswith('.obj')
    quad_obj = saving.value.path().read_bytes()
    quads = check_quad_ring(quad_obj, int(density.split()[0].replace(',', '')))
    undo.click()
    expect(faces).to_have_text('Point cloud')
    expect(page.locator('#verts')).to_have_text('3,000 vertices')
    upload('ring-quads.obj', quad_obj)
    expect(faces).to_have_text(density.replace('triangles', 'input tris'))
    assert not errors and not network, (errors, network)
    print(f'PASS {width} × {height}, {len(samples)} points → {result} (OBJ), {auto} (PLY auto), '
          f'demo, view pixels, discard, apply, undo/redo, OBJ round trip, open center, '
          f'Try Density, Density → {quads} closed ring quads, CAD reimport, offline')
    page.close()


with sync_playwright() as pw:
    if '--webkit' in sys.argv[1:]:
        browser = pw.webkit.launch(executable_path=os.getenv('SCANBENCH_WEBKIT'))
    else:
        browser = pw.chromium.launch(executable_path=os.getenv('SCANBENCH_CHROMIUM'))
    for viewport in [(1440, 980), (390, 844)]:
        verify(browser, *viewport)
    browser.close()
