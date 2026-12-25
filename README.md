# Scanbench

**By Don Tuttle** · OpenAI Codex assisted with the sidewall tests and repair guidance. [Credits and references](docs/credits.md)

How do you fill gaps in a 3D scan without sealing the mounting holes? Try it on a bracket with two missing patches. Scanbench highlights the broken edges in orange and previews the new triangles in teal. The bolt holes and center slot stay open.

**[Open Scanbench](https://donaldtuttle.github.io/Scanbench/)** · **[Download Scanbench 1.3](https://github.com/donaldtuttle/Scanbench/raw/refs/heads/main/Scanbench.html)** · [Work with your own scan](docs/workflow.md) · [Explore all five versions](CHANGELOG.md)

| Find holes · 30 open edges | Preview close mesh · 0 open edges |
| :--- | :--- |
| ![Orange outlines mark two gaps in the top face of a blue bracket.](docs/rims.png) | ![Teal patches fill both gaps while the mounting holes and center slot remain open.](docs/caps.png) |

## Try it in two minutes

[Open Scanbench in your browser](https://donaldtuttle.github.io/Scanbench/) to start immediately. For offline use, download `Scanbench.html` and open it in desktop Chrome or Edge. Both options run the same app and process your scans locally.

1. Switch from **Mirror** to **Repair** and choose **Try the two-hole example**.
2. Leave **Maximum span** at 5 mm. Click **Select within limit**, then **Preview fill (1)**. The smaller gap closes and the open-edge count drops from 30 to 18.
3. Click **Back to selection**, **Select eligible (2)**, then **Preview close mesh**. Switch between **Before** and **After**. Both gaps close with 26 new triangles and zero open edges.
4. Click **Apply fill** to keep the repair. Press **Ctrl+Z** to bring the gaps back.

Each edge around a missing patch belongs to just one triangle. Around a mounting hole, the top face meets the inner wall, so two triangles share each edge.

## Reproduce the labeled bracket

The [labeled-bracket example](examples/labeled-bracket/README.md) exports the
existing intact and damaged practice meshes as indexed geometry in millimeters.
Its two defect labels cover all **30 open edges** in ordered loops of **12 and 18**;
the intact mesh has zero. An annotated view distinguishes those defects from the
intentional bores and slot. Geometry, provenance, labels and the image regenerate
with one Node.js command. This is a controlled synthetic example; real scanner
noise and generalization to other parts remain untested.

## Work with your own scan

Choose **Open scan** to load an STL, OBJ, PLY or supported Revo Scan 3MF. Your geometry stays in the browser.

- **Register** matches two passes of the same part. **Align** squares the part to XYZ.
- **Mirror** rebuilds a broken side from the intact half. **Repair → Find holes** lets you select individual gaps.
- **Refine** smooths or fits a surface. **Compare** shows how far it moved. **Inspect** checks dimensions and mesh topology.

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
