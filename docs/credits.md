# Scanbench credits and prior work

[Back to Scanbench](../README.md) · [Repair guide](repair.md) · [MIT License](../LICENSE)

**Don Tuttle** created Scanbench and its synthetic practice bracket. Copyright (c) 2026 Don Tuttle. The [build script](../src/build.py) includes the MIT notice in the downloadable HTML source.

The [labeled bracket](../examples/labeled-bracket/README.md) comes from Scanbench’s [part generator](../src/demo.js) and [two-patch damage generator](../src/repairDemo.js). The [source record](../examples/labeled-bracket/provenance.json) identifies the exact revision and file checksums.

## Sidewall tests and AI assistance

Don proposed testing whether a repair could keep the mounting holes and slot open when a scan misses their inner walls. OpenAI Codex helped build and run the simulations, compare the results with the intact bracket, and develop the rescan guidance.

The tests exposed a limitation of counting open edges. A cap can seal a bolt hole and leave a mesh with zero open edges. The rescan guidance highlights where another view or measurement can help resolve a missing wall. Joining rims or copying a wall from the opposite bore were separate experiments. The app does not perform either operation automatically.

OpenAI Codex also assisted with the Refine controls, mesh operations and [bracket measurements](refine.md). Denoise exposes Scanbench’s existing constrained smoothing. The adaptive pass uses midpoint splits and limited planar edge flips. The references below give background on these families of methods.

## Point cloud meshing

[Point cloud analysis](../src/cloud-analysis.js) reuses Scanbench’s nearest-neighbor search and Jacobi eigensolver. It uses principal component analysis to estimate local plane normals and median absolute deviation with local spacing checks to flag isolated points.

[Advanced Surface](../src/cloud-mesh.js) extends the Surface implementation below. It considers extra triangles in sparsely sampled areas and checks local plane agreement, distance to the plane and triangle intersections. Don Tuttle developed these tools with assistance from OpenAI Codex. The additions use the [Scanbench MIT license](../LICENSE) and introduce no new runtime libraries.

OpenAI Codex assisted with both meshers, the preview controls, quad export and [synthetic scanner tests](../tests/cloud-bracket.cjs). Both methods run locally without additional third-party runtime dependencies.

[Surface](../src/cloud-mesh.js) reuses Scanbench’s registration search tree and plane fitting math. M. Gopi, S. Krishnan and C. T. Silva (2000) describe related work in [Surface Reconstruction based on Lower Dimensional Localized Delaunay Triangulation](https://doi.org/10.1111/1467-8659.00439). Scanbench uses local tangent planes, weighted bisectors, a check for parallel layers and agreement between neighboring samples. The paper provides background. Scanbench implements its own rules and makes no claim to the paper’s guarantees.

[Density](../src/density.js) draws on the surface nets approach described by S. Frisken Gibson in [Mitsubishi Electric Research Laboratories report TR99-24](https://merl.com/publications/TR99-24). Scanbench independently implements a smoothed point-density grid, averages threshold crossings to place vertices, then smooths their positions along the quad edges. Thickness depends on point distribution and user settings.

## Methods and references

These works explain the techniques behind the tools and experiments. The links in the first column lead to Scanbench’s implementation or documentation.

| Task | Background |
| --- | --- |
| [Denoise a surface](../src/smooth.js) | G. Taubin (1995), [A Signal Processing Approach to Fair Surface Design](https://research.ibm.com/publications/signal-processing-approach-to-fair-surface-design) |
| [Split neighboring triangles consistently](../src/remesh.js) | W. F. Mitchell, [30 Years of Newest Vertex Bisection](https://www.nist.gov/publications/30-years-newest-vertex-bisection), a survey including red and green refinement |
| [Improve triangle shapes](../src/remesh.js) | M. Botsch and L. Kobbelt (2004), [A Remeshing Approach to Multiresolution Modeling](https://diglib.eg.org/items/eb9aa09f-d8f7-464a-bc41-4b5ea7b8136d) |
| [Trace mesh boundaries](../src/holes.js) | P. Liepa (2003), [Filling Holes in Meshes](https://diglib.eg.org/items/bd5c3658-4de6-4336-a7bd-0baf4f5618ac) |
| [Triangulate a flat or nearly flat rim](../src/cap.js) | D. Eberly, [Triangulation by Ear Clipping](https://www.geometrictools.com/Documentation/TriangulationByEarClipping.pdf) |
| [Find a plane among noisy samples](../src/orient.js) | M. A. Fischler and R. C. Bolles (1981), [Random sample consensus (RANSAC)](https://doi.org/10.1145/358669.358692) |
| [Align matching landmarks](../src/registration.js) | B. K. P. Horn (1987), [Absolute orientation using unit quaternions](https://opg.optica.org/josaa/abstract.cfm?uri=josaa-4-4-629) |
| [Refine alignment with iterative closest points](../src/registration.js) | P. J. Besl and N. D. McKay (1992), [A method for registration of 3-D shapes](https://doi.org/10.1109/34.121791) |
| [Refine alignment using point-to-plane distances](../src/precision.js) | Y. Chen and G. Medioni (1992), [Object modelling by registration of multiple range images](https://www.sciencedirect.com/science/article/pii/026288569290066C) |

H. Fuchs, Z. M. Kedem and S. P. Uselton (1977) describe joining contours in [Optimal Surface Reconstruction from Planar Contours](https://doi.org/10.1145/359842.359846). The sidewall experiment used a simpler match between two rings with equal vertex counts.

## Related projects and software

[CGAL Polygon Mesh Repair](https://doc.cgal.org/latest/PMP_Mesh_repair/) by S. Loriot, M. Rouxel-Labbé and I. O. Yaz documents mesh repair methods. [shilinma/CAD_Hole_Fill](https://github.com/shilinma/CAD_Hole_Fill) provides synthetic damage cases for mechanical parts. The bracket study took no code or data from these projects and did not benchmark either tool.

The offline app runs the JavaScript modules in this repository. The [contributor guide](../CONTRIBUTING.md) covers the Python build, Node.js tests and optional `@napi-rs/canvas` dependency for interface tests.

## CAD import and polygon output

- [Viktor Kovacs and the occt-import-js contributors](https://github.com/kovacsv/occt-import-js) provide the browser interface to [Open CASCADE Technology](https://github.com/Open-Cascade-SAS/OCCT). The STEP reader uses the separately loaded [occt-import-js 0.0.23 npm package](https://www.npmjs.com/package/occt-import-js/v/0.0.23). Its distribution includes the library notices in `dist/license.occt-import-js.txt` and `dist/license.occt.txt`. The package identifies occt-import-js as LGPL-2.1. The Scanbench MIT notice covers Scanbench’s own code.
- [CadQuery](https://github.com/CadQuery/cadquery) and [OCP](https://github.com/CadQuery/OCP) generated the synthetic [plate and bushing assembly](../examples/cad/fixture.step). The bracket and [two-part finish example](../examples/cad/parts-source.obj) were created for Scanbench.
- The [MoI meshing options](https://moi3d.com/4.0/docs/moi_command_reference11.htm) inspired the choices of triangles, mixed quads and larger polygons. Scanbench implements its own [convex face grouping](../src/cad-export.js) on tessellated triangles. No MoI source code or models are included.
- Don Tuttle proposed extending the repair workflow to CAD tessellation and independent part and finish grouping. OpenAI Codex assisted with the assembly workflow, fixture generation, implementation and testing.
