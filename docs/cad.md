# CAD assemblies and polygon export

[Back to Scanbench](../README.md) · [Examples](../examples/cad) · [Credits](credits.md)

## Open a STEP assembly

1. Open [Scanbench](https://donaldtuttle.github.io/Scanbench/) or download [the standalone HTML](../Scanbench.html). Choose **CAD → Try STEP assembly** for the example. Choose **Open STEP or OBJ** for your own model.
2. Enable the STEP reader. **Load from npm** requests the [occt-import-js 0.0.23 package](https://registry.npmjs.org/occt-import-js/-/occt-import-js-0.0.23.tgz). **Choose a saved .tgz** uses a local copy instead. Keep the package compressed.
3. Click the bushing in the viewport or select it under **Parts**. Choose **Isolate selection** for a closer view. **Repair part** and **Refine part** edit just that part. Choose **Back to assembly** to inspect the whole model.
4. Change **Linear deflection** or **Angular deflection** and choose **Retessellate from STEP**. Lower values generally sample curves more densely. This rebuilds every part from the original STEP file and replaces mesh edits. Undo restores the previous assembly.
5. Choose the polygon output and grouping. Click **Preview polygon output** to see the edges that will be exported. Choose **Save OBJ + MTL · ZIP**. Extract the archive before opening the OBJ and keep both files in the same folder.

![A blue mounting plate and orange bushing in the CAD workspace with polygon output counts.](cad.png)

The CAD ZIP always includes the entire assembly, including isolated or hidden parts. The header **Export** button in CAD uses the current settings. On another tab, export the selected part as geometry or choose **Export all parts** to return to CAD. Tools that operate on a standalone scan offer to open a geometry-only copy of the selected part. Undo recovers the assembly.

## Inspect the wireframe

On a phone, scroll the CAD panel to **Polygon output**. The label in the upper left of the viewport shows the current view.

- **Show triangle wireframe** draws the edges of the input triangles. Tap the same button again to return to shading.
- **Preview polygon output** shows the export edges automatically. A quad or larger polygon hides the diagonals inside it. If all faces remain triangles, the two wireframes look the same.
- **Hide output wireframe** returns to shading. Tap **Show output wireframe** to restore the edges without rebuilding the preview.
- Use **+** and **−** to zoom. **Fit view** frames the model again. Very fine edges can be closer together than one screen pixel until you zoom in.

The controls only affect the view. Hiding lines leaves the polygon counts and the exported OBJ and MTL unchanged.

## Keep parts and materials separate

Choose **CAD → Try finishes** before loading a model, or select **Try two parts with three finishes** when an assembly is open. Both example parts touch along one side and use Blue, Amber and Steel. Each starts with 108 triangles.

| Grouping | Objects in this example | Use |
| --- | ---: | --- |
| By part | 2 | Each closed part uses several materials. Choose this when you still need to repair the mesh. |
| Part + material | 6 | Each part and finish pair has its own mesh. The split duplicates vertices along material boundaries for rendering. |

The working mesh shares vertices across finish boundaries within a part. Splitting those boundaries before repair would expose 228 edge segments per part in the example. Once exported separately, a finish mesh can have open borders. Keep the **By part** version for later repair.

## Open an OBJ and its materials

You can select the OBJ and MTL together or load them one at a time.

1. If you downloaded a ZIP, extract it in Files. The OBJ contains the geometry and the material names assigned to its faces. The MTL supplies colors.
2. In Scanbench, choose **CAD → Open STEP or OBJ** and select the OBJ. You may see a single placeholder color at first.
3. Choose **Load MTL** near the OBJ filename and select the matching MTL. If your file picker still dims it, duplicate the MTL in Files and rename the copy from `parts.mtl` to `parts.mtl.txt`. Use **Load MTL** to select that copy.
4. Check the color swatches on each part. **Undo** restores the previous colors. Mesh edits, part selection and material boundaries stay intact.

**Load MTL** matches `newmtl` names to the OBJ’s `usemtl` assignments across all parts. Only matching diffuse colors (`Kd`) change. Unmatched colors stay as they were. If no diffuse colors match, check that you have the right library and that the material names match exactly, including capitalization.

Scanbench uses object names, or group names if there are no objects. A slash in an object name separates parent and child names. Each object has its own position indices, even when the input reuses them across objects. OBJ geometry is interpreted in millimeters. MTL support covers material names and diffuse RGB. Without a supplied MTL the names remain and the preview uses fallback colors.

## What the polygon options mean

The viewer and repair tools use triangles internally. The output preview hides only the diagonals removed from the exported faces. **Quads + tris** pairs suitable triangles. **N-gons** also allows larger convex faces up to eight sides. The exporter retains triangles at bends, material seams, CAD face boundaries, normal discontinuities and complex trims. A hole through a face needs a ring of polygons around it. These modes do not guarantee subdivision-ready quad loops.

| Example and mode | Triangles | Quads | 5–8 sides | Faces |
| --- | ---: | ---: | ---: | ---: |
| Plate and bushing · Triangles | 1,568 | 0 | 0 | 1,568 |
| Plate and bushing · Quads + tris | 204 | 682 | 0 | 886 |
| Plate and bushing · N-gons | 184 | 632 | 34 | 850 |
| Intact bracket · Triangles | 6,860 | 0 | 0 | 6,860 |
| Intact bracket · Quads + tris | 212 | 3,324 | 0 | 3,536 |
| Intact bracket · N-gons | 146 | 3,250 | 70 | 3,466 |

To reproduce the bracket rows, choose **Refine → Try intact bracket**, switch to **CAD** and preview each output. Each grouped face is ordered so a triangle fan from its first vertex recovers the original oriented triangles. Other importers can choose a different diagonal. The export does not preserve arbitrary input polygon layouts.

## Accuracy, appearance and limits

- The practice STEP assembly uses a 60 × 24 × 6 mm plate with two 6 mm bores, a 24 × 6 mm slot, and a separate bushing with a 4 mm inner diameter. At 0.02 mm and 11.25° the mating rings have 64 matching samples. The minimum measured clear radius after OBJ export is about 2.9964 mm on the plate and 1.9976 mm in the bushing.
- Parts are tessellated independently. Different tolerances can produce mismatched samples on touching surfaces. Check clearances and critical dimensions on the actual assembly. A mesh check alone cannot certify a fit.
- Subdivide and Adaptive Remesh keep assembly edge midpoints at double precision. The preview checks the assembled triangles together and warns about crossings before download. Shared indices, coplanar overlaps, tangencies and full containment can escape this check. Other applications may round OBJ coordinates on import. STL and PLY save positions at single precision.
- Imported STEP colors become diffuse finishes. Scans and OBJ files do not gain CAD surfaces. Surface textures, UVs, shader networks, editable CAD features and live assembly constraints are outside this version. OBJ preserves the assembly path in object labels and bakes placement into the coordinates. Some importers group by material by default.
- Subdivide and Adaptive Remesh inherit source material and CAD face IDs. Adaptive diagonal swaps respect seams. If Denoise moves a surface with supplied normals, affected normal groups are recalculated. New hole fills use a separate Repair finish. Edited meshes export as OBJ, without changing the STEP file.
- Inputs are uncompressed STEP Part 21 files up to 64 MiB, or OBJ up to 256 MiB with one optional MTL up to 16 MiB. STEP output is limited to 4,096 parts, two million source vertices and two million triangles. A large model can exhaust browser memory sooner. Use **Cancel** to stop a long tessellation.
- Mixed polygon output accepts 250,000 input triangles. Triangle-only output accepts one million. The exporter also caps object count, positions and generated text size. Try a coarser STEP setting if the assembly is too large.

## Offline use and testing

The standalone HTML includes the scan tools, OBJ support and examples. The optional STEP engine is separate. The app verifies the complete npm archive against its pinned SHA-256 before extracting the reader. The model stays on the device. The network option requests only the package from npm. The engine stays in memory for the current tab. Click **STEP reader ready · Save offline copy** to keep the package for another session.

The [reader adapter](../src/cad-step.js), [OBJ importer](../src/cad-obj.js), [polygon writer](../src/cad-export.js) and [browser checks](../tests/cad-browser.py) are in the repository. See [the contributor guide](../CONTRIBUTING.md#cad-tests) for the test commands.
