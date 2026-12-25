# Scanbench

**By Don Tuttle** · OpenAI Codex assisted with the repair and refinement tools and tests. [Credits and references](docs/credits.md)

How do you fill gaps in a 3D scan without sealing the mounting holes? Try it on a bracket with two missing patches. Scanbench highlights the broken edges in orange and previews the new triangles in teal. The bolt holes and center slot stay open.

**[Open Scanbench](https://donaldtuttle.github.io/Scanbench/)** · **[Get Scanbench 1.5](Scanbench.html)** · [Work with your own scan](docs/workflow.md) · [Explore all seven versions](CHANGELOG.md)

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

Choose **Refine → Try intact bracket** in the [1.5 download](Scanbench.html). Preview each tool with its default settings. Use **Discard preview** between tests so each starts from the same mesh.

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

Choose **Open scan** to load an STL, OBJ, PLY or supported Revo Scan 3MF. Your geometry stays in the browser.

- **Register** matches two passes of the same part. **Align** squares the part to XYZ.
- **Mirror** rebuilds a broken side from the intact half. **Repair → Find holes** lets you select individual gaps.
- **Refine** reduces noise, adds triangles or fits a surface. **Compare** shows how far it moved. **Inspect** checks dimensions and mesh topology.

[See which gaps can be filled](docs/repair.md) and when to scan the surface again.

## Save a result

- **Export → STL** reopens the encoded mesh in memory so you can check the result before saving.
- **Export → PLY** saves a mesh or point cloud. **Export → OBJ** saves faces and vertices, or just the vertices of a point cloud.
- **Compare → Save CSV** records sampled positions and distances in millimeters.

Export before closing the tab. For a replacement part, check the critical dimensions against the original and inspect the slicer layers.

## Contributing and reuse

[Project credits and prior work](docs/credits.md) cover the practice bracket, AI assistance, mesh repair and scan alignment.

[Report an issue](https://github.com/donaldtuttle/Scanbench/issues) or [read the contributor guide](CONTRIBUTING.md) to build the offline edition and check a change.

Scanbench is available under the [MIT License](LICENSE). The current download includes the full notice in the HTML source just below the page title.
