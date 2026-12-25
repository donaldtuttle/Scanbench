# Contributing to Scanbench

## Report a problem

[Open an issue](https://github.com/donaldtuttle/Scanbench/issues) with your Scanbench version, operating system, browser, file format and the steps that produced the problem. Include what you expected and what you saw. For a mesh repair, include the open-edge count before and after the edit and any warning from the STL export check.

Try to reproduce the problem on the [practice bracket](README.md#try-it-in-two-minutes). If it takes a different shape to reproduce the problem, use a small synthetic example you can share. Keep personal scans, customer parts and raw scanner projects out of the repository.

## Run the editable source

Edit the modules in [src](src). The root build script uses the Python 3.9+ standard library to assemble `Scanbench.html`. Open that file directly in a desktop browser. The finished app runs offline.

**Windows**

```powershell
py -3 build.py
Start-Process .\Scanbench.html
```

**macOS or Linux**

```sh
python3 build.py
```

## Check a change

Use Node.js 22+ for the tests. Run the commands from the repository root. On Windows you can replace `python3` with `py -3`.

```sh
python3 build.py --test
```

The optional viewport and export dialog tests use `@napi-rs/canvas`. This development dependency stays out of the standalone app. The following command runs the full suite, including the core tests.

```sh
npm install --no-save --no-package-lock @napi-rs/canvas@0.1.100
python3 build.py --canvas
```

For a browser check, open the rebuilt HTML offline and run the [two-minute example](README.md#try-it-in-two-minutes). Check that a 5 mm selection leaves 18 open edges and that filling both gaps leaves zero. Export STL, reopen it, and choose **Inspect → Check topology**. Check that the slot and mounting holes remain open.

## Submit a change

Open a pull request against `main` with the change and the checks you ran. Include the rebuilt `Scanbench.html` when the app changes. For interface changes, show the result using the practice geometry.

The files in [versions](versions) preserve earlier builds. For a new version, archive a copy of the tested HTML under its new version number and add the milestone to the [changelog](CHANGELOG.md).

## Point cloud tests

The regular suite exercises both meshers. Run the [synthetic scanner comparison](docs/point-cloud.md) after building to check Surface coverage and openings against the reference bracket. The optional browser checks use Python Playwright with Chromium and WebKit installed. They open the standalone HTML offline, import OBJ and PLY and compare the rendered views at desktop and phone sizes. They also exercise apply, discard, undo, redo, OBJ export and reimport.

```sh
node tests/cloud-bracket.cjs
python3 tests/cloud-browser.py
python3 tests/cloud-browser.py --webkit
```

For a manual Density check, use a synthetic cloud around a closed ring. Choose **Prepare → Density → Medium**, keep **Threshold** at **25%** and select **Preview mesh**. Check for a clear center, one connected surface and zero open edges. **Apply mesh**, then choose **Export → OBJ · Quads** in Prepare. Verify four distinct indices on each face and two incident faces per edge. Reopen the OBJ and check the center and topology again.

## CAD tests

The regular suite checks the STEP adapter with synthetic inputs. To run the real reader and the full canvas suite on macOS or Linux, use the repository root and Node.js 22+.

```sh
npm install --no-save --no-package-lock @napi-rs/canvas@0.1.100 occt-import-js@0.0.23
SCANBENCH_OCCT=occt-import-js python3 build.py --canvas
```

In PowerShell set `$env:SCANBENCH_OCCT = "occt-import-js"` before `py -3 build.py --canvas`. The integration tests exercise the actual reader when this variable is set. Otherwise the STEP fixture test reports a skip.

For the offline browser test, install Python Playwright and Chromium in a development environment. The test uses only the local HTML and the saved package.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
npm pack occt-import-js@0.0.23 --ignore-scripts
python3 tests/cad-browser.py occt-import-js-0.0.23.tgz
```

For WebKit, install it with `python3 -m playwright install webkit` and add `--webkit` to the browser test command. The optional `SCANBENCH_CHROMIUM` and `SCANBENCH_WEBKIT` variables select existing executables. Both runs check that the model picker has no extension filter, that the OBJ and MTL can be selected separately, and that a text copy gives the same colors. Automation supplies files directly. To check native selection on iOS, open the example OBJ in Safari, tap **Load MTL** and check that Files lets you select the MTL and the three swatches update.

The browser test compares the rendered canvas before and after taps on both CAD wireframe controls and checks zoom. It also checks desktop and phone-sized viewports, the altered-package rejection, STEP import, retessellation, isolated editing, undo, export, OBJ and MTL reimport and the absence of HTTP requests.

Keep third-party binaries and private CAD data out of commits. The build embeds only the synthetic example data. The optional reader loads separately after the user chooses it. Its generated bindings require the JavaScript Function constructor in the worker. The build pins the inline app script by hash and the reader by the exact archive digest. Review both the package and its notices when changing versions.
