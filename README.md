# Scanbench

**An offline 3D scan editor for mechanical parts.** Register two passes, align a part to XYZ, mirror an intact side, fill gaps and verify the resulting mesh before export. Geometry stays in your browser.

[Download the project](https://github.com/donaldtuttle/Scanbench/archive/refs/heads/main.zip) · [Current app](Scanbench.html) · [Earlier builds](versions) · [Commit history](https://github.com/donaldtuttle/Scanbench/commits/main/)

| Find holes · 30 open edges | Preview fill · 0 open edges |
| :--- | :--- |
| ![Two orange outlines mark the missing top surfaces of a bracket.](docs/rims.png) | ![Two teal patches close the missing surfaces. All mounting holes and the center slot remain open.](docs/caps.png) |

The built-in practice bracket has two missing patches. Filling them adds 26 triangles. The mounting holes and long slot already have inner walls, so they stay open.

## Run on Windows

1. Download and extract the project ZIP. Open **Scanbench.html** in desktop Edge or Chrome. You can move this single file anywhere.
2. Choose **Open scan** or drop a model onto the viewport. Verify one known dimension in **Inspect**. The app treats coordinates as millimeters.
3. Choose **Export** to save your work before closing the tab. The app holds up to ten edits in memory.

The GitHub file viewer displays source code. To get just one build, open its file on GitHub and use **Download raw file**. No server, Python installation or internet access is needed to run the downloaded editor.

## Try Fill holes / Close mesh in 1.3

Open **Repair → Try the two-hole example**. For your own mesh, choose **Repair → Find holes**. The same tool is available under **Inspect → Mesh checks**.

1. **Choose the gaps.** Click an orange outline or its numbered row. Outlines are visible through the part. Rotate to check the far side or use the focus icon beside a row. Dashed rims include an explanation for why they are excluded.
2. **Limit the fill.** A 5 mm maximum span selects just the smaller gap in the example. Span means the diagonal of the rim’s XYZ bounding box. Use **Select eligible** to choose both. No gaps are selected by default.
3. **Preview the change.** Switch between **Before** and **After**. The new faces appear in teal. Check the open-edge count and the other mesh checks. **Esc** returns to the selection.
4. **Apply fill** commits the new faces. **Ctrl+Z** restores the previous mesh. Export STL to check the encoded result after coincident coordinates have been joined.

### What the checker can tell you

An open edge belongs to one triangle. A designed bore with a continuous inner wall has no open rim. An intentional opening in a thin sheet can look like missing scan data, so review the selection before filling it.

The tool adds triangles across simple, near-planar rims using their existing vertices. It checks for collisions and winding errors, then compares the mesh statistics. Ambiguous branches, severe bends, conflicting caps and overlapping faces can prevent a fill. If the missing surface turns a corner or follows a complex curve, scan that area again. A cap cannot infer wall thickness or the original profile.

Zero open edges alone cannot guarantee a printable solid. Check for nonmanifold edges, separate shells and intersections. Measure contact surfaces and inspect the slicer layers before printing. [Implementation and test notes](docs/repair.md)

## Scan workflow

| Task | Tool |
| --- | --- |
| Remove surrounding surfaces | **Prepare** crops through all depths and can isolate the largest connected surface. |
| Combine two passes | **Register** matches landmarks and refines the fit. Joining triangle sets retains overlapping surfaces. Merging points produces a cloud that needs meshing. |
| Square up the part | **Align** fits flat faces or a manual datum. Confirm with Top and Front views, then center XY and ground Z. |
| Restore a broken side | **Mirror** reflects the intact half at a chosen plane. Check the center using matching features. |
| Clean up the surface | **Refine** limits vertex motion. **Compare** measures deviation from a pinned reference or another scan. |
| Verify the shape | **Inspect** measures sections, distances and mesh topology. |

Inputs include STL, OBJ, PLY and supported single-mesh millimeter 3MF files. Export mesh geometry as STL, OBJ or PLY. Use PLY for point clouds. Hole repair needs triangles. Export a mesh from the scanning software first. Textures, raw scanner projects and multi-part slicer projects are outside this workflow.

## Version history

Each archived file runs on its own. The first build was unnumbered and is labeled 1.0 here. The source links show the code at each milestone.

| Build | Changes | Snapshot |
| --- | --- | --- |
| [1.0](versions/Scanbench-1.0.html) | Register, crop, align, measure and mirror a scan. | [Source](https://github.com/donaldtuttle/Scanbench/tree/590d4c4c46e838e61dd11ea48c6aefd3dc107bbe) |
| [1.1](versions/Scanbench-1.1.html) | Fit flat faces to XYZ, open basic 3MF files and check for crossing triangles. | [Source](https://github.com/donaldtuttle/Scanbench/tree/a64c8d7936e106d15dd8ef31368b627bd13b958f) |
| [1.1.1](versions/Scanbench-1.1.1.html) | Reopen the actual STL bytes and inspect connectivity before saving. | [Source](https://github.com/donaldtuttle/Scanbench/tree/e460fc8a5689e935edd28e5f65013dfc9c8198f3) |
| [1.2](versions/Scanbench-1.2.html) | Refine surfaces, estimate symmetry, compare deviations and measure sections. | [Source](https://github.com/donaldtuttle/Scanbench/tree/290bc267dd7def7a832e218d14a8946dcd138de4) |
| [1.3](versions/Scanbench-1.3.html) | Find open rims, preview selective or batch fills and verify the result. | [Source](src) |

[Compare the original build with 1.2](https://github.com/donaldtuttle/Scanbench/compare/590d4c4c46e838e61dd11ea48c6aefd3dc107bbe...290bc267dd7def7a832e218d14a8946dcd138de4) · [Changes since 1.2](https://github.com/donaldtuttle/Scanbench/compare/290bc267dd7def7a832e218d14a8946dcd138de4...main)

## Development

Use Python 3.9+ for assembly and Node.js 22+ for tests. The test meshes are synthetic. Personal scans and their exports are excluded.

```sh
python build.py
python build.py --test
```

The optional viewport and export dialog tests use `@napi-rs/canvas`. These tests simulate controls and render the packaged app in Node.

```sh
npm install --no-save --no-package-lock @napi-rs/canvas@0.1.100
python build.py --canvas
```
