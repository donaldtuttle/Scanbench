"""Run from this directory with Python 3.9+. All dependencies are local."""
from pathlib import Path
import re
def js(*names):
    return '\n'.join(Path(n+'.js').read_text(encoding='utf-8') for n in names)
parts={
    'ENGINE': js('formats','threeMF','orient','registration','surgery','crossings','relax',
                 'preflight','surface','precision','symmetry','smooth','reconstruct','sections','quality','cap','holes','ops'),
    'COMMON': js('ops').split('function crop(')[0],
    'DEMO':js('demo','repairDemo'), 'VIEW':js('view'), 'APP':js('studio','repair','app')
}
html=Path('index.in.html').read_text(encoding='utf-8')
for k,v in parts.items():
    assert '</script' not in v.lower()
    html=html.replace('/* '+k+' */',v)
assert len(re.findall('<script',html))==2
Path('Scanbench.html').write_bytes(html.encode('utf-8'))
