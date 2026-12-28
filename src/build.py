"""Run from this directory with Python 3.9+. All dependencies are local."""
from pathlib import Path
import re, json, hashlib, base64
def js(*names):
    return '\n'.join(Path(n+'.js').read_text(encoding='utf-8') for n in names)
parts={
    'ENGINE': js('formats','threeMF','orient','registration','surgery','crossings','relax',
                 'preflight','surface','precision','symmetry','smooth','remesh','reconstruct','sections','quality','cap','holes','rescan','cad-step','cad-obj','cad-export','cad-worker','cloud-mesh','cloud-analysis','density','ops'),
    'COMMON': js('ops').split('function crop(')[0],
    'DEMO':js('demo','repairDemo','cloud-demo'), 'VIEW':js('view'), 'APP':js('studio','rescan-ui','repair','cad-reader','cad-ui','cloud-analysis','cloud-ui','app')
}
example = Path('../examples/cad')
parts['CAD_EXAMPLES'] = 'const cadExamples=' + json.dumps({
    'step': (example/'fixture.step').read_text(encoding='ascii'),
    'obj': (example/'parts-source.obj').read_text(encoding='ascii'),
    'mtl': (example/'parts.mtl').read_text(encoding='ascii')
}, ensure_ascii=True).replace('<',r'\u003c') + ';'
html=Path('index.in.html').read_text(encoding='utf-8')
for k,v in parts.items():
    assert '</script' not in v.lower()
    html=html.replace('/* '+k+' */',v)
# The notice travels with the offline file. Keep the charset declaration first.
marker = '<!-- SCANBENCH_LICENSE -->'
notice = Path('../LICENSE').read_text(encoding='utf-8').rstrip('\n')
if html.count(marker) != 1 or not notice.strip() or '--' in notice:
    raise ValueError('Expected one license marker and a nonempty, comment-safe LICENSE.')
html = html.replace(marker, f'<!--\n{notice}\n-->')
assert len(re.findall('<script',html))==2
# Bind script execution to this build. The optional STEP reader's Emscripten
# bindings use the Function constructor. Only verified bytes enter its worker.
app = html.split('<script>')[1].split('</script>')[0].encode('utf-8')
assert html.count('APP_DIGEST') == 1
html = html.replace('APP_DIGEST',base64.b64encode(hashlib.sha256(app).digest()).decode('ascii'))
Path('Scanbench.html').write_bytes(html.encode('utf-8'))
