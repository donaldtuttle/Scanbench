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
