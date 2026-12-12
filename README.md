# Scanbench 1.2

Scanbench is an offline 3D scan editor for mechanical parts. Open a scan, align the part to world axes, and rebuild a broken side by reflecting the intact one. All geometry stays in the browser. Coordinates use millimeters.

## Run the app

Choose **Code → Download ZIP**, extract the folder, then open [Scanbench.html](Scanbench.html) in desktop Chrome or Edge. There is no server or installation step. GitHub's file viewer shows source code. Open the downloaded file to use the application.

## Try a repair

1. Start with the built-in synthetic bracket. Choose **Mirror** and keep the negative X side with the plane at 0 mm.
2. Preview the reflected half, check the seam, then apply the repair.
3. Inspect the dimensions. Use **Export** to save a new file before closing the tab.

## Version history

The files below are the original standalone builds. The first, previously unnumbered build is labeled 1.0 here.

| Build | Changes |
| --- | --- |
| [1.0](versions/Scanbench-1.0.html) | Open, crop, register, orient and mirror scans. Measure distances and save a new mesh. |
| [1.1](versions/Scanbench-1.1.html) | Recover perpendicular axes, load simple 3MF meshes and inspect crossing triangles. |
| [1.1.1](versions/Scanbench-1.1.1.html) | Reopen encoded STL bytes before saving and check how coordinate welding changes connectivity. |
| [1.2](versions/Scanbench-1.2.html) | Refine rigid alignment, estimate symmetry, smooth edges selectively, fit faces and fillets, compare surfaces and gauge sections. |

## Development

The app has no runtime packages. From the repository root, use Python 3.9+ to assemble the HTML from the modules in [src](src). The core tests use Node.js 22+. No personal scan files are required.

```sh
python build.py
python build.py --test
```

For the optional Canvas control tests, install `@napi-rs/canvas` in your development environment, then run `python build.py --canvas`.

A mesh check cannot confirm dimensions or physical fit. Verify critical features against the original part and inspect the slicer preview before making a replacement.
