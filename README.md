# Scanbench

**By Don Tuttle** · OpenAI Codex assisted with the CAD, point cloud, repair and refinement tools and tests. [Credits and references](docs/credits.md)

Prepare CAD assemblies for rendering and repair 3D scans in your browser. Tessellate STEP models, keep part names and finishes, and export triangles, quads or larger polygons. The repair tools flag openings that need another look before filling.

**[Open live app](https://donaldtuttle.github.io/Scanbench/)** · **[Get Scanbench 2.3](Scanbench.html)** · [Work with your own scan](docs/workflow.md) · [Version history](CHANGELOG.md)

## Turn scanner points into a mesh

Open an OBJ or PLY with points and no faces. Choose **Prepare → Analyze & recommend** to check point spacing, estimated normal axes and possible outliers. Scanbench suggests Surface or Density when the evidence is clear. You can also choose a method yourself.

| Method | Use it for | Start with |
| --- | --- | --- |
| **Surface** | Points measured on a part’s surface, such as a plate with holes | **Maximum edge** at **0** for automatic spacing |
| **Density** | Points scattered around wires or throughout a volume | **Medium** detail and a **25%** threshold |
| **Advanced** | A surface scan with patches of uneven spacing | **Maximum edge** at **0** to let the edge limit vary locally |

Choose **Preview mesh**. If Surface shows a sparse mesh warning, tap **Try Density** to preview the same point cloud immediately. Switch between **Points**, **Shaded** and **Wireframe** (**Quad wire** in Density) to check thin walls and openings. Density estimates thickness and can join nearby parts. Choose **Apply mesh** to keep the result. **Undo** restores the points.

For the original Density quads, stay in **Prepare** and choose **Export → OBJ · Quads** immediately after applying. For a Surface mesh, **CAD → Quads + tris** pairs compatible triangles and leaves the others intact.

To compare methods, start on the bracket and choose **Prepare → Try uneven scan → Preview mesh**. Check the opening and the more widely spaced points on the right. Choose **Discard → Surface → Preview mesh** to see the same points with standard settings. [Read the point cloud guide](docs/point-cloud.md).

## From a STEP assembly to separate render meshes

In [Scanbench](Scanbench.html), choose **CAD → Try STEP assembly**. Enable the optional reader from npm or choose a previously saved package. Click the bushing, isolate it and inspect the bore. Return to **Assembly**, choose **N-gons** and click **Preview polygon output**.

![Scanbench 2.0 showing a plate with a separate bushing and polygon output counts.](docs/cad.png)

CAD opens in **Shaded** view. Tap **Show triangle wireframe** to see the input edges. **Preview polygon output** turns on the output edges automatically. Tap **Hide output wireframe** to see the surface again. Use **+** or **−** to zoom, especially on a phone.

The example goes from **1,568 triangles to 850 faces** with 632 quads, 34 larger polygons and 184 triangles. Choose **By part** to keep a closed part with several materials. **Part + material** creates separate meshes for each finish at export. Save the ZIP and extract the OBJ and MTL together.

**On iPhone or iPad**, extract the ZIP in Files. Open the OBJ first, then choose **CAD → Load MTL** and select the matching MTL. If Files still dims it, duplicate the MTL and add `.txt` to the copy’s name. Load the copy with **Load MTL**. [See the file steps](docs/cad.md#open-an-obj-and-its-materials).

**Try finishes** opens two touching parts with three finishes each. The working parts stay separate and the color boundaries remain connected during repair. [See the CAD guide, test results and limits](docs/cad.md).

STEP import uses [occt-import-js](https://github.com/kovacsv/occt-import-js) and [Open CASCADE Technology](https://github.com/Open-Cascade-SAS/OCCT). Models stay local. Only the optional reader requires a download. [Credits, licenses and design references](docs/credits.md#cad-import-and-polygon-output)

## Repair a scanned bracket

Try the bracket with two missing patches. Orange outlines mark broken edges and teal triangles show the proposed repairs. The six bolt holes and center slot stay open.

| Find holes · 30 open edges | Preview close mesh · 0 open edges |
| :--- | :--- |
| ![Orange outlines mark two gaps in the top face of a blue bracket.](docs/rims.png) | ![Teal patches fill both gaps while the mounting holes and center slot remain open.](docs/caps.png) |

## Try it in two minutes

[Open Scanbench in your browser](https://donaldtuttle.github.io/Scanbench/) to start immediately. For offline use, open [Scanbench.html](Scanbench.html), choose **Download raw file** and open the saved file in desktop Chrome or Edge. Your scans stay on your device.

1. Switch from **Mirror** to **Repair** and choose **Try the two-hole example**.
2. Leave **Maximum span** at 5 mm. Click **Select within limit**, then **Preview fill (1)**. The smaller gap closes and the open-edge count drops from 30 to 18.
3. Click **Back to selection**, **Select eligible (2)**, then **Preview close mesh**. Switch between **Before** and **After**. Both gaps close with 26 new triangles and zero open edges.
4. Click **Apply fill** to keep the repair. Press **Ctrl+Z** to bring the gaps back.

Each edge around a missing patch belongs to just one triangle. Around a mounting hole, the top face meets the inner wall, so two triangles share each edge.

## Find out where to rescan

Choose **Repair → Try missing walls**. The scanner missed the inside of a small hole and part of a larger one. Two matching rims could be a through-hole or two blind pockets with a thin divider. Filling both would hide the difference.

![A small bore on the left has two dashed magenta rims labeled Rescan 1. A partial wall on the right is marked Rescan 2. Two orange gaps remain available for repair.](docs/rescan.png)

1. Choose **Focus** to see both ends of the small bore. Use **Next** to inspect the missing section of the right bore. Each area includes a reason and a suggested viewing angle.
2. Choose **Save rescan list** to take the locations and instructions back to the scanner.
3. Choose **Select eligible (2)** and **Preview fill (2)**. The orange gaps close. The two magenta areas stay open with 130 edges left to check.

For your own mesh, choose **Repair → Find holes**. Check every proposed patch against the part. [How the warnings work](docs/repair.md#where-to-rescan).

## Compare three ways to refine a mesh

Choose **Refine → Try intact bracket** in the [current download](Scanbench.html). Preview each tool with its default settings. Use **Discard preview** between tests so each starts from the same mesh.

| Tool | Before → after | What to look for |
| --- | ---: | --- |
| Denoise | 6,860 → 6,860 | **Motion** shows which vertices moved. The triangle count stays the same. |
| Subdivide | 6,860 → 27,440 | **Wireframe** shows four smaller triangles for every original triangle. |
| Adaptive Remesh | 6,860 → 21,218 | Look near the bends and compare the long triangles on the flat top. |

All three kept the six bores and center slot clear. [See the wireframe, sharp-edge checks and limits](docs/refine.md).

## Reproduce the labeled bracket

The [labeled-bracket example](examples/labeled-bracket/README.md) exports the
existing intact and damaged practice meshes as indexed geometry in millimeters.
Its two defect labels cover all **30 open edges** in ordered loops of **12 and 18**.
The intact mesh has zero. An annotated view distinguishes those defects from the
intentional bores and slot. Geometry, provenance, labels and the image regenerate
with one Node.js command. These examples use simulated damage. The rescan rules still need testing on real scans and other parts.

## Work with your own scan

Choose **Open** to load an STL, OBJ, PLY or supported Revo Scan 3MF. Select an OBJ and its MTL together or add colors later with **Load MTL**. Your geometry stays in the browser.

- **Register** matches two passes of the same part. **Align** squares the part to XYZ.
- **Mirror** rebuilds a broken side from the intact half. **Repair → Find holes** lets you select individual gaps.
- **Refine** reduces noise, adds triangles or fits a surface. **Compare** shows how far it moved. **Inspect** checks dimensions and mesh topology.

[See which gaps can be filled](docs/repair.md) and when to scan the surface again.

## Save a result

- **CAD → Save OBJ + MTL · ZIP** preserves object names, material assignments and polygon output.
- **Export → OBJ · Quads** saves the original four-sided faces of an applied Density mesh.
- **Export → STL** reopens the encoded mesh in memory so you can check the result before saving.
- **Export → PLY** saves a mesh or point cloud. Outside CAD, **Export → OBJ** saves faces and vertices, or just the vertices of a point cloud.
- **Compare → Save CSV** records sampled positions and distances in millimeters.

Export before closing the tab. For a replacement part, check the critical dimensions against the original and inspect the slicer layers.

## Contributing and reuse

[Project credits and prior work](docs/credits.md) cover the practice bracket, AI assistance, mesh repair and scan alignment.

[Report an issue](https://github.com/donaldtuttle/Scanbench/issues) or [read the contributor guide](CONTRIBUTING.md) to build the offline edition and check a change.

Scanbench is available under the [MIT License](LICENSE). The current download includes the full notice in the HTML source just below the page title.
