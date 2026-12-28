# Mesh a scanner point cloud

[Scanbench](../README.md) · [Scan workflow](workflow.md) · [Credits](credits.md#point-cloud-meshing)

Start with **Open** and choose an OBJ or PLY containing points without faces. To experiment without a scanner, choose **Prepare → Try point cloud** on the starting bracket. The example contains 1,986 points on a curved plate. Its center opening is intentional.

![Wireframe of the curved plate with the opening visible. The preview uses 1,986 points and has 3,748 triangles.](cloud.png)

## Inspect the points

In **Prepare**, choose **Analyze & recommend**. The analysis needs at least 12 distinct positions and accepts up to 250,000 points per pass. Crop larger scans first. If Scanbench says **Compare methods**, inspect the previews yourself. Advanced is always a manual choice.

- **Density** shows point spacing. Blue means close together. Warm colors mark sparse regions. This view leaves the points unchanged.
- **Normals** shows a short teal line wherever a local plane fits well. Each line shows an axis without assigning an inside or outside.
- **Outliers** marks isolated points in red. Choose **Show retained** to check what would remain. Check thin details before choosing **Apply removal**. **Undo** restores removed points.

## Choose a method

Verify a known distance with **Inspect**. Scanbench reads coordinates in millimeters. In **Prepare**, crop the scan bed and remove stray points. If you have multiple passes, register them and check for doubled edges before merging.

| Where are the points? | Method | What the mesh represents |
| --- | --- | --- |
| On the skin of a part | **Surface** | Triangles between measured positions. One-sided sheets can stay open. |
| Around the centerlines of wires or throughout a volume | **Density** | A surface around dense regions. Thickness depends on sampling and settings. |
| On one surface with uneven spacing | **Advanced** | Surface triangles plus locally supported connections in sparse regions. |

Select the method in **Prepare → Mesh point cloud** and choose **Preview mesh**. Switch between **Points**, **Shaded** and **Wireframe** (**Quad wire** in Density) without changing the camera. Orbit the part, use **+** or **−** to zoom and look through each passage. Inspect thin rims and areas where two surfaces nearly touch.

### Advanced Surface

From the starting bracket, choose **Prepare → Try uneven scan → Preview mesh**. Inspect the change in spacing and the deliberate opening in wireframe. Use **Discard** to compare **Surface** on the same points.

Leave **Maximum edge** at **0** for adaptive spacing. A positive value runs standard Surface with that fixed limit. Advanced can take longer. Sharp folds may remain split, and a narrow gap can be hard to distinguish from missing samples. Inspect openings, thin walls and nearby parts before applying.

### Surface

Leave **Maximum edge** at **0** for automatic spacing. If a triangle bridges a gap, choose **Discard** and enter a smaller positive limit in millimeters. On a 1 mm square grid the diagonal is about 1.41 mm, so 1.5 mm allows both halves of each square. Too small a limit can leave islands or no triangles.

When fewer than 65% of the Surface samples form triangles, the sparse mesh warning includes **Try Density**. Tap it to preview the full current cloud, including points that Surface skipped. It starts at **Medium** and **25%** unless you already chose Density settings for this cloud. **Cancel** during processing keeps the Surface preview. **Discard** after processing returns to the points with the Density controls visible. Only **Apply mesh** changes the model.

Rescan sparse areas if you need the missing surface. Deleting face records from a CAD mesh can leave just the corners of an entire panel. Keep the original faces when available.

### Density

Start with **Medium** grid detail and **Threshold** at **25%**. For example, if points scatter around a wire loop, inspect the center and check that the wire connects all the way around.

- If the wire looks too thick or two nearby bars join, discard the preview and raise the threshold.
- If the wire looks too thin or breaks into pieces, try a lower threshold.
- Changing grid detail also changes the smoothing distance. Higher detail can separate closely spaced features or expose noise. Check the result again after each change.

The threshold ranges from 5% to 95% of the mean density at the input points. Sampling one region more densely can make it appear thicker. Density can close small gaps or give a thin sheet a second skin. Use Surface when the scanner measured the outside of the part and you want to preserve those positions.

## Apply and export

The preview blocks **Apply mesh** if the final check detects crossing triangle interiors, nonmanifold edges, degenerate triangles or inconsistent winding. Density also requires zero open edges. Surface allows open boundaries. The crossing check excludes coplanar overlap, shared indices and contact. A closed mesh can still obstruct a real opening.

Choose **Apply mesh** to continue into Inspect, Repair, Refine or export. **Undo** restores the points. Keep the source scan.

- **Density quads.** Stay in **Prepare** and choose **Export → OBJ · Quads** immediately after applying. This preserves the four-sided faces generated on the grid. Each quad corresponds to two display triangles. Some quads curve slightly, so other applications may split them along a different diagonal.
- **Surface polygons.** Choose **CAD → Quads + tris → Preview polygon output**. Scanbench pairs compatible triangles and keeps the remaining triangles. Inspect the counts and use **Save OBJ + MTL · ZIP**. [CAD export details](cad.md)
- **Triangle mesh.** Outside CAD, choose the standard mesh export in OBJ, PLY or STL. Verify critical dimensions and inspect the slicer layers before printing.

## Input and limits

Point-only OBJ reads all XYZ vertex records. Point groups, point index selections, normals, colors, textures and materials do not guide reconstruction or carry into the mesh. Vertex-only PLY follows the same geometry-only workflow. A file with faces opens as a mesh. The browser must fit the input in memory.

[Surface](../src/cloud-mesh.js) keeps up to 65,536 samples. Above this limit it chooses a measured point near the center of each occupied grid cell and reports the reduced count. Crop before meshing to retain more detail in the area of interest.

Surface removes duplicate coordinates, finds up to 24 neighbors per point and estimates a local tangent plane. It checks for two locally parallel layers at thin edges. At least two corners must agree on a proposed triangle. The automatic edge limit is 1.95 times the median distance to the fourth neighbor, using the farthest available neighbor for smaller inputs. Surface rejects conflicting neighbors, removes both faces in a detected crossing pair and checks the mesh again. It omits unsupported points and leaves holes for review.

[Density](../src/density.js) uses all points. It distributes each point’s weight across a 3D grid, smooths the grid and builds quads where the density crosses the threshold. Low, Medium and High use 80, 112 and 144 intervals across the longest dimension. Stray points can enlarge the grid spacing and obscure small features. If too many cells intersect the surface, crop the cloud or lower the detail.

## Synthetic checks

Run these commands at the repository root with Python 3.9+ and Node.js 22+.

```sh
python3 build.py --test
node tests/cloud-bracket.cjs
node tests/advanced-bracket.cjs
node tests/advanced-slots.cjs
```

The Advanced checks repeat the bracket tests and look for accidental connections across gaps of five widths. For browser checks, install Python Playwright, Pillow and a Playwright browser. Run `python3 tests/cloud-analysis-browser.py` and `python3 tests/advanced-browser.py`. Add `--webkit` for WebKit.

The [Surface comparison](../tests/cloud-bracket.cjs) samples the 6,860-triangle reference bracket, shuffles the points and gives the mesher only XYZ coordinates. The dense case uses a minimum separation of 1 mm. For the damaged case, the test removes an 8 mm diameter disk and adds up to ±0.03 mm error on each axis. Coverage is the percentage of 25,000 independent, area-weighted reference samples within 0.25 mm of the reconstructed surface.

| Input | Points | Triangles | Open edges | Connected surfaces | Coverage |
| --- | ---: | ---: | ---: | ---: | ---: |
| Reference vertices with faces removed | 3,418 | 2,032 | 954 | 15 | 7.55% |
| Evenly sampled surface | 9,724 | 18,518 | 1,832 | 12 | 96.90% |
| Missing disk and noise | 9,693 | 18,564 | 1,558 | 5 | 96.84% |

All 819 rays through the interiors of the six bores and the center slot passed in each case. A missing wall can pass this test too. Separate checks placed 100% and 99.90% of sampled inner wall locations within 0.25 mm for the dense and noisy cases, respectively. The center of the missing disk remained 3.93 mm from the nearest reconstructed surface. Both dense results had gaps and multiple components. Neither was a watertight copy.

The suite also checks a flat plate with an opening, an open cylinder, a closed sphere, parallel layers, shuffled and repeated samples, maximum edge limits and a 100,000-point grid. The [Density test](../src/test-density.cjs) checks a ring at all three grid detail settings and verifies that its tunnel stays open. These are controlled examples. Results on physical scanner data will depend on the scanner, part and capture.
