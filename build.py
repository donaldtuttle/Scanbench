"""Build the offline app, then optionally run the fixture-free test suite."""
from pathlib import Path
from subprocess import run
import sys
root = Path(__file__).resolve().parent
src = root / 'src'
run([sys.executable, 'build.py'], cwd=src, check=True)
app = (src / 'Scanbench.html').read_bytes().replace(b'\r\n',b'\n')
(root / 'Scanbench.html').write_bytes(app)
if '--test' in sys.argv or '--canvas' in sys.argv:
    for suite in sorted(src.glob('test-*.cjs')):
        if '@napi-rs/canvas' in suite.read_text(encoding='utf-8') and '--canvas' not in sys.argv:
            continue
        print(suite.name, flush=True)
        run(['node', suite.name], cwd=src, check=True)
