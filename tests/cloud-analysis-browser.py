"""Offline regression on synthetic point clouds."""
import argparse, hashlib, io, os, re, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from PIL import Image

arg=argparse.ArgumentParser()
arg.add_argument('--webkit',action='store_true')
arg.add_argument('--evidence',type=Path)
args=arg.parse_args()
root=Path(__file__).resolve().parents[1]
valid=[(x*.2,y*.2,0.) for x in range(45) for y in range(45)]
valid += [(14+x*.75,y*.75,0.) for x in range(14) for y in range(14)]
noise=[(.4+1.6*(i%6),.4+1.6*(i//6),1.1) for i in range(30)]
def obj(rows):return ''.join('v %.7f %.7f %.7f\n'%q for q in rows).encode()
def verify(browser,width,height):
 mobile=width<500
 page=browser.new_page(viewport=dict(width=width,height=height),is_mobile=mobile,has_touch=mobile,
                       device_scale_factor=2 if mobile else 1,accept_downloads=True)
 page.set_default_timeout(30000)
 errors=[];network=[];choosers=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('request',lambda r:network.append(r.url) if r.url.startswith(('http:','https:')) else None)
 page.on('dialog',lambda d:d.accept())
 page.goto((root/'Scanbench.html').as_uri())
 panel=page.locator('#panel');faces=page.locator('#faces');verts=page.locator('#verts')
 undo=page.locator('#undo'); redo=page.locator('#redo')
 def act(k):
  loc=page.locator(f'[data-action="{k}"]')
  (loc.tap if mobile else loc.click)()
 def trigger(loc):(loc.tap if mobile else loc.click)()
 def load(file):
  with page.expect_file_chooser() as chooser:trigger(page.locator('#open'))
  chooser.value.set_files(file)
  expect(faces).to_have_text('Point cloud')
  expect(undo).to_be_disabled()
 def check(n):
  expect(verts).to_have_text(f'{n:,} vertices')
  expect(faces).to_have_text('Point cloud')
 def snapshot(name):
  page.wait_for_timeout(160)
  data=page.locator('#world').screenshot(scale='css')
  if args.evidence:
   args.evidence.mkdir(parents=True,exist_ok=True)
   page.screenshot(path=str(args.evidence/(browser.browser_type.name+'-'+str(width)+'-'+str(height)+'-'+name+'.png')),scale='css')
  return data
 def hashshot(name):return hashlib.sha256(snapshot(name)).hexdigest()
 def save_obj(k):
  with page.expect_download() as dl:act(k)
  return dl.value.path().read_bytes()
 def geometry(data):
  return [tuple(map(float,s.split()[1:4])) for s in data.decode().splitlines() if s.startswith('v ')]
 data=obj(valid+noise)
 load(dict(name='two-plates-with-isolated-debris.obj',mimeType='text/plain',buffer=data));check(len(valid)+len(noise))
 analyze=page.locator('[data-action="cloudAnalyze"]')
 expect(analyze).to_be_in_viewport(ratio=1)
 t=time.monotonic();act('cloudAnalyze')
 expect(panel).to_contain_text('Surface recommended')
 print(f'{width}x{height} analysis completed {time.monotonic()-t:.2f}s',flush=True)
 expect(panel).to_contain_text('Cloud analysis')
 check(2251)
 trigger(page.locator('[data-cam="Iso"]'))
 base=hashshot('points')
 act('cloudDiagView-1');expect(page.locator('#legend')).to_contain_text('Local spacing')
 heat=hashshot('heatmap');assert heat!=base
 act('cloudDiagView-2');expect(page.locator('#legend')).to_be_hidden()
 normal=hashshot('normals');assert normal not in [base,heat]
 act('cloudDiagView-3')
 expect(panel).to_contain_text('Flagged points')
 expect(panel.locator('.row.end.small').filter(has_text='Flagged points').get_by_text('30',exact=True)).to_be_visible()
 img=snapshot('flags')
 red=sum(1 for r,g,b in Image.open(io.BytesIO(img)).convert('RGB').getdata() if r>130 and r>1.65*g and r>1.55*b)
 assert red>30,red
 act('cloudDiagKept');check(2221);assert hashshot('retained')!=hashlib.sha256(img).hexdigest()
 act('cloudDiagKept');check(2251)
 act('cloudDiagLevel-2');expect(panel.get_by_text('Less (6)',exact=True)).to_have_class('active')
 act('cloudDiagLevel-1');expect(panel.locator('.row.end.small').filter(has_text='Flagged points').get_by_text('30',exact=True)).to_be_visible()
 # Exit using Undo during preview. No edit belongs in the history.
 trigger(undo);check(2251);expect(undo).to_be_disabled();expect(redo).to_be_disabled()
 act('cloudAnalyzeOutliers')
 expect(panel.locator('.row.end.small').filter(has_text='Flagged points').get_by_text('30',exact=True)).to_be_visible()
 act('cloudDiagApply');check(2221)
 trigger(page.locator('#export'));clean=save_obj('download-obj')
 # Compare every retained point, with only the original Float32 file import rounding allowed.
 actual=geometry(clean);assert len(actual)==len(valid)
 assert all(abs(x-y)<2e-6 for a,b in zip(actual,valid) for x,y in zip(a,b))
 trigger(undo);check(2251)
 trigger(redo);check(2221)
 trigger(undo);check(2251)
 load(dict(name='one-plane.obj',mimeType='text/plain',buffer=obj([(x,y,0) for x in range(21) for y in range(21) if not (8<=x<=12 and 8<=y<=12)])))
 act('cloudAnalyze');expect(panel).to_contain_text('Surface recommended');act('cloudUseAdvice')
 expect(panel).to_contain_text('Mesh preview');expect(faces).to_have_text(re.compile(r'^[\d,]+ triangles$'))
 expect(panel).not_to_contain_text('Sparse mesh')
 act('cloudDiscard');check(416)
 assert not errors and not network,(errors,network)
 print(f'PASS {width}x{height} points, density heat, normals, flag pixels, preview, apply, undo, redo, recommendations, offline',flush=True)
 page.close()
with sync_playwright() as pw:
 engine=pw.webkit if args.webkit else pw.chromium
 options=dict(executable_path=os.getenv('SCANBENCH_WEBKIT' if args.webkit else 'SCANBENCH_CHROMIUM'))
 if not args.webkit:options['args']=['--disable-gpu','--no-sandbox','--disable-dev-shm-usage']
 browser=engine.launch(**options)
 for w,h in [(1280,900),(390,844),(353,579)]:verify(browser,w,h)
 browser.close()
