"""Run from this directory with Python 3.9+. All dependencies are local."""
from pathlib import Path
import re
def js(*names):
    return '\n'.join(Path(n+'.js').read_text(encoding='utf-8') for n in names)
parts={
    'ENGINE': js('formats','threeMF','orient','registration','surgery','crossings','relax',
                 'preflight','surface','precision','symmetry','smooth','remesh','reconstruct','sections','quality','cap','holes','rescan','ops'),
    'COMMON': js('ops').split('function crop(')[0],
    'DEMO':js('demo','repairDemo'), 'VIEW':js('view'), 'APP':js('studio','rescan-ui','repair','app')
}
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
Path('Scanbench.html').write_bytes(html.encode('utf-8'))
