# Scanbench version history

[Current workshop](README.md) · [All standalone builds](versions) · [Commit history](https://github.com/donaldtuttle/Scanbench/commits/main/)

Each build runs on its own. Open a build on GitHub, choose **Download raw file**, and open the saved HTML in a desktop browser. The source links preserve the code at each milestone.

The [current download](https://github.com/donaldtuttle/Scanbench/raw/refs/heads/main/Scanbench.html) includes the MIT notice. The archived builds below are unchanged. Include [LICENSE](LICENSE) when sharing an archived copy.

## [2.3](versions/Scanbench-2.3.html) · Inspect point clouds and mesh uneven scans

Choose **Analyze & recommend** to compare point spacing, estimated normal axes and isolated points. Preview outlier removal before applying it. Use **Advanced** with automatic spacing to connect more of an uneven surface scan. **Surface** and **Density** remain available. [Try the uneven plate and compare methods](docs/point-cloud.md#advanced-surface).

## [2.1.1](versions/Scanbench-2.1.1.html) · Try Density from a sparse preview

Tap **Try Density** in the sparse Surface warning to preview the same point cloud in Density mode. The camera stays in place. Cancelling the calculation keeps the Surface preview. Choose **Apply mesh** to keep the result.

## [2.1](versions/Scanbench-2.1.html) · Mesh point clouds

Open a point-only OBJ or PLY in **Prepare**. **Surface** connects samples on the outside of a part. **Density** wraps a surface around concentrations of points and estimates thickness. Compare the source points, shaded mesh and wireframe before applying. Save the original Density faces with **Export → OBJ · Quads**. The OBJ reader also accepts gently bent convex quads while hole repairs keep their existing flatness check. [Point cloud guide and tests](docs/point-cloud.md)

## [2.0.2](versions/Scanbench-2.0.2.html) · CAD wireframe controls

CAD opens shaded. One button switches the wireframe on and off, and a label in the viewport identifies the active view. Output preview shows just the exported edges. Lines switch between light and dark to stay visible against material colors. Use **+** and **−** beside the button to inspect closely spaced edges on a phone.

## [2.0.1](versions/Scanbench-2.0.1.html) · Load OBJ materials separately

The model picker now shows all files and Scanbench checks the selection after you choose it. Open an OBJ, then use **Load MTL** to add colors without replacing the mesh. A plain-text copy also works if a file provider dims the MTL. [iPhone and iPad workflow](docs/cad.md#open-an-obj-and-its-materials)

## [2.0](versions/Scanbench-2.0.html) · CAD assemblies and polygon output

Open STEP with an optional local reader or load OBJ and MTL together. Select a part to repair or refine, and preview the entire assembly as triangles, mixed quads or convex n-gons. Export OBJ and MTL together by part or by part and material. The STEP example contains a separate plate and bushing.

[CAD guide](docs/cad.md) · [Examples](examples/cad) · [Browser checks](tests/cad-browser.py) · [Credits](docs/credits.md#cad-import-and-polygon-output)

## [1.5](versions/Scanbench-1.5.html) · Compare surface motion and triangle density

**Refine → Try intact bracket** opens the reference part. Denoise shows vertex motion. Subdivide and Adaptive Remesh show the new edges in wireframe. Preview counts compare both triangles and vertices. Repair now checks straight runs along subdivided rims when recognizing missing walls and possible drilled openings.

[Refine guide](docs/refine.md) · [Mesh operations](src/remesh.js) · [Bracket checks](src/test-refine-bracket.cjs) · [Credits](docs/credits.md)

## [1.4](versions/Scanbench-1.4.html) · Find out where to rescan

**Repair → Try missing walls** highlights a missing bore wall and a partial wall. Click a dashed magenta outline for a close view, the reason for the warning and a suggested scan angle. Export the locations as CSV. Individual and batch fills leave these areas open.

[Repair guide](docs/repair.md) · [Detection rules](src/rescan.js) · [Regression tests](src/test-uncertainty.cjs) · [Credits](docs/credits.md)

## [1.3](versions/Scanbench-1.3.html) · Fill holes and close a mesh

Trace open rims, choose individual gaps or select them by size, and preview the new triangles. The two-hole example shows how the mesh checks change before and after filling. [Try the example](README.md#try-it-in-two-minutes).

[Source at 1.3](https://github.com/donaldtuttle/Scanbench/tree/5fffaf9553609d86678b6b2b07fc73d4553f9e00) · [Changes from 1.2](https://github.com/donaldtuttle/Scanbench/compare/290bc267dd7def7a832e218d14a8946dcd138de4...5fffaf9553609d86678b6b2b07fc73d4553f9e00)

## [1.2](versions/Scanbench-1.2.html) · Refine and compare surfaces

Estimate a symmetry plane, refine a registration, fit flat faces or fillets, and measure sections. Compare the edited surface with a reference and save the sampled distances as CSV.

[Source at 1.2](https://github.com/donaldtuttle/Scanbench/tree/290bc267dd7def7a832e218d14a8946dcd138de4) · [Changes from 1.1.1](https://github.com/donaldtuttle/Scanbench/compare/e460fc8a5689e935edd28e5f65013dfc9c8198f3...290bc267dd7def7a832e218d14a8946dcd138de4)

## [1.1.1](versions/Scanbench-1.1.1.html) · Check the exported STL

Reopen the encoded STL in memory and check triangle positions, winding and connectivity. Review the result before saving.

[Source at 1.1.1](https://github.com/donaldtuttle/Scanbench/tree/e460fc8a5689e935edd28e5f65013dfc9c8198f3) · [Changes from 1.1](https://github.com/donaldtuttle/Scanbench/compare/a64c8d7936e106d15dd8ef31368b627bd13b958f...e460fc8a5689e935edd28e5f65013dfc9c8198f3)

## [1.1](versions/Scanbench-1.1.html) · Align flat faces to XYZ

Use perpendicular faces to orient mechanical parts. Open simple Revo Scan 3MF files and check for crossing triangles.

[Source at 1.1](https://github.com/donaldtuttle/Scanbench/tree/a64c8d7936e106d15dd8ef31368b627bd13b958f) · [Changes from 1.0](https://github.com/donaldtuttle/Scanbench/compare/590d4c4c46e838e61dd11ea48c6aefd3dc107bbe...a64c8d7936e106d15dd8ef31368b627bd13b958f)

## [1.0](versions/Scanbench-1.0.html) · Original workshop

Crop a scan, register two passes, align the part, measure a span and mirror an intact side. The original unnumbered build is labeled 1.0 in this archive.

[Source at 1.0](https://github.com/donaldtuttle/Scanbench/tree/590d4c4c46e838e61dd11ea48c6aefd3dc107bbe)
