"""Offline Advanced Surface UI and OBJ audit. Use --webkit for WebKit."""
from collections import defaultdict
from math import dist
from pathlib import Path
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

app = Path(__file__).resolve().parents[1] / 'Scanbench.html'
# All coordinates are exactly representable in Float32. Dense and sparse
# regions share a boundary. The dense side has an intentional 4x4 omission.
samples = [(x,y,0) for x in range(23) for y in range(26)
           if not (8 <= x <= 11 and 10 <= y <= 13)]
samples += [(22 + x*25/16, y*25/16, 0) for x in range(1,11) for y in range(17)]
source = ''.join(f'v {x} {y} {z}\n' for x,y,z in samples).encode()
source_set = set(samples)


def parse(data):
    rows = data.decode().splitlines()
    vertices = [tuple(map(float,r.split()[1:])) for r in rows if r.startswith('v ')]
    faces = [tuple(int(i)-1 for i in r.split()[1:]) for r in rows if r.startswith('f ')]
    return vertices, faces


def check_export(data, stats, limit):
    """Recompute the topology and the hole probes independently from OBJ."""
    points, faces = parse(data)
    assert len(faces) == stats['Triangles'] and set(points) <= source_set
    assert len(set(tuple(sorted(f)) for f in faces)) == len(faces)
    edges = defaultdict(list)
    longest = 0

    def orient(a,b,p):
        return (b[0]-a[0])*(p[1]-a[1]) - (b[1]-a[1])*(p[0]-a[0])

    for index, f in enumerate(faces):
        assert len(f) == len(set(f)) == 3 and min(f) >= 0 and max(f) < len(points)
        a,b,c = (points[i] for i in f)
        assert orient(a,b,c) != 0
        for u,v in zip(f, f[1:] + f[:1]):
            edges[tuple(sorted((u,v)))].append(index)
            longest = max(longest, dist(points[u], points[v]))
        # 25 rays through the central 2x2 mm of the opening, including edges.
        if min(a[0],b[0],c[0]) > 10.5 or max(a[0],b[0],c[0]) < 8.5:
            continue
        for i in range(5):
            for j in range(5):
                p = (8.5+i/2, 10.5+j/2)
                signs = orient(a,b,p), orient(b,c,p), orient(c,a,p)
                assert min(signs) < 0 < max(signs), ('covered hole', p, f)
    if limit:
        assert longest <= limit, ('edge exceeds manual cap', longest, limit)
    assert sum(len(adj)==1 for adj in edges.values()) == stats['Open edges']
    adjacent = [set() for _ in faces]
    for adj in edges.values():
        assert len(adj) <= 2
        if len(adj) == 2:
            x,y = adj
            adjacent[x].add(y)
            adjacent[y].add(x)
    unseen = set(range(len(faces)))
    components = 0
    while unseen:
        components += 1
        stack = [unseen.pop()]
        while stack:
            neighbors = adjacent[stack.pop()] & unseen
            unseen -= neighbors
            stack.extend(neighbors)
    assert components == stats['Components']
    return longest


def run(browser, width, height):
    mobile = width < 500
    page = browser.new_page(viewport=dict(width=width,height=height),
                            is_mobile=mobile, has_touch=mobile, accept_downloads=True,
                            device_scale_factor=2 if mobile else 1)
    page.set_default_timeout(20000)
    errors, network = [], []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('request', lambda r: network.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.on('dialog', lambda d: d.accept())
    page.goto(app.as_uri())
    panel = page.locator('#panel')
    faces = page.locator('#faces')
    undo, redo = page.locator('#undo'), page.locator('#redo')
    edge = page.locator('#cloudMaxEdge')

    def action(key):
        return page.locator(f'[data-action="{key}"]')

    def trigger(button):
        (button.tap if mobile else button.click)()

    def act(key):
        trigger(action(key))

    def check_points():
        expect(faces).to_have_text('Point cloud')
        expect(page.locator('#verts')).to_have_text(f'{len(samples):,} vertices')

    def selected(i):
        expect(action(f'cloudMethod-{i}')).to_have_class(re.compile(r'\bactive\b'))

    def preview(limit, advanced):
        edge.fill(str(limit))
        act('cloudPreview')
        expect(action('cloudApply')).to_be_enabled()
        heading = 'Advanced Surface preview' if advanced else 'Mesh preview'
        expect(panel.locator('h2').first).to_have_text(heading)
        expect(faces).to_have_text(re.compile(r'^[1-9][\d,]* triangles$'))
        if advanced:
            expect(panel).to_contain_text('Manual · standard Surface' if limit else 'Automatic')
        card = panel.locator('section').first
        labels = ['Triangles','Extra triangles','Components','Open edges'] if advanced else ['Triangles']
        result = {}
        for key in labels:
            row = card.locator('.row.end.small').filter(has=page.get_by_text(key,exact=True))
            result[key] = int(row.locator('b').inner_text().replace(',',''))
        expect(faces).to_have_text(f"{result['Triangles']:,} triangles")
        return result

    def export():
        trigger(page.locator('#export'))
        with page.expect_download() as download:
            act('download-obj')
        return download.value.path().read_bytes()

    def pixels():
        return page.locator('#world').evaluate("""async c => {
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            return c.toDataURL();
        }""")

    trigger(page.locator('[data-tab="Prepare"]'))
    act('cloudUneven')
    check_points()
    selected(2)
    demo = preview(0, True)
    assert demo['Extra triangles'] > 0
    act('cloudDiscard')
    assert parse(export()) == (samples, [])
    with page.expect_file_chooser() as chooser:
        trigger(page.locator('#open'))
    chooser.value.set_files(dict(name='two-spacings.obj',mimeType='text/plain',buffer=source))
    check_points()
    selected(0)
    advanced = action('cloudMethod-2')
    advanced.scroll_into_view_if_needed()
    expect(advanced).to_be_in_viewport(ratio=1)
    if mobile:
        assert advanced.bounding_box()['height'] >= 44
    legacy = preview(0, False)
    act('cloudDiscard')
    check_points()
    act('cloudMethod-2')
    selected(2)
    auto = preview(0, True)
    assert auto == demo
    assert auto['Extra triangles'] == auto['Triangles'] - legacy['Triangles'] > 0
    wire = pixels()
    act('cloudView-0')
    check_points()
    dots = pixels()
    act('cloudView-1')
    assert len({wire, dots, pixels()}) == 3
    trigger(page.locator('#export'))
    expect(page.locator('#notice.error')).to_contain_text('Apply or discard')
    act('cloudDiscard')
    selected(2)
    check_points()
    expect(undo).to_be_disabled()
    expect(redo).to_be_disabled()
    assert parse(export()) == (samples, [])

    assert preview(0, True) == auto
    act('cloudApply')
    expect(faces).to_have_text(f"{auto['Triangles']:,} triangles")
    trigger(undo)
    check_points()
    trigger(redo)
    expect(faces).to_have_text(f"{auto['Triangles']:,} triangles")
    longest = check_export(export(), auto, 0)
    trigger(undo)
    check_points()
    assert parse(export()) == (samples, [])

    # A hard cap must survive method switching, including a trip to Density.
    act('cloudMethod-2')
    edge.fill('1.6')
    act('cloudMethod-1')
    selected(1)
    expect(page.locator('#cloudThreshold')).to_have_value('25')
    act('cloudMethod-0')
    selected(0)
    expect(edge).to_have_value('1.6')
    assert preview(0, False) == legacy
    act('cloudDiscard')
    act('cloudMethod-2')
    capped = preview(1.6, True)
    assert capped['Extra triangles'] == 0
    act('cloudApply')
    capped_max = check_export(export(), capped, 1.6)
    assert not network and not errors, (network, errors)
    print(f'PASS {browser.browser_type.name} {width}x{height}, {len(samples)} samples, '
          f'auto legacy {legacy}, advanced {auto}, max edge {longest:.4f}, '
          f'1.6 mm cap {capped}, max edge {capped_max:.4f}, hole 25/25 clear in each OBJ, '
          'view pixels, discard, apply, undo/redo, original coordinates, topology, method switching, offline',
          flush=True)
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        webkit = '--webkit' in sys.argv[1:]
        engine = pw.webkit if webkit else pw.chromium
        binary = os.getenv('SCANBENCH_WEBKIT' if webkit else 'SCANBENCH_CHROMIUM')
        browser = engine.launch(executable_path=binary)
        for viewport in [(1280,900),(390,844),(353,579)]:
            run(browser,*viewport)
        browser.close()
