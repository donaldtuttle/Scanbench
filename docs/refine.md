# Refine a triangle mesh

[Back to Scanbench](../README.md) · [Workflow](workflow.md) · [Credits](credits.md)

Choose **Refine → Try intact bracket** to load the full part. Choose a tool, preview it, and switch between **Before** and **After**. Use **Discard preview** before trying another tool on the same input. **Apply edit** keeps the result and pins the original for comparison if the layer has no reference.

## Choose a tool

- **Denoise** uses the earlier Smooth operation. It moves vertices along local normals. The default is three passes with a 40° sharp-edge lock and a total movement limit of 0.08 mm. The **Motion** colors show the distance moved. A clean or fully protected surface may show no movement.
- **Subdivide** inserts a shared midpoint on every edge. It replaces each triangle with four. An open rim gets twice as many segments along the same path.
- **Adaptive Remesh** marks both triangles at each bend of at least 5°. It splits an interior edge if both neighboring triangles are marked and the edge is at least 1 mm long. It then swaps selected diagonals on flat, convex patches to improve the shape of the worse triangle. Open rims stay fixed. Lower the angle or length threshold to include more edges.

![Adaptive Remesh on the intact bracket. The bores have closely spaced triangles and the flat top keeps broad triangular faces.](refine.png)

Use **Wireframe** to inspect the two density tools. Both keep original vertices fixed. Neither removes vertices, restores missing curvature or creates CAD surfaces. A preview with no changes cannot be applied. Resolve degenerate triangles, nonmanifold edges, inconsistent winding or crossings before splitting. The limit is 2,000,000 output triangles per pass. Scanbench also rejects unsafe midpoint rounding and failed mesh checks.

## Measured triangle counts

Each tool ran independently at the defaults in the standalone download. The broken bracket loads at startup. The intact bracket contains both mounting ears.

| Input | Before | Denoise | Subdivide | Adaptive Remesh |
| --- | ---: | ---: | ---: | ---: |
| Intact | 6,860 | 6,860 | 27,440 | 21,218 |
| Broken at startup | 4,656 | 4,656 | 18,624 | 14,010 |

On the intact part, Denoise moved 1,674 of 3,418 vertices. Subdivide produced 13,708 vertices and Adaptive Remesh produced 10,597. Adaptive used 6,222 fewer triangles than uniform subdivision on this input.

## What stayed intact

The [bracket test](../src/test-refine-bracket.cjs) checks positions and connectivity in the returned meshes independently of the displayed counts.

- **Sharp edges.** All 1,744 original crease paths on the intact part and 1,343 on the broken part retained their endpoints and stayed at or above 40°. Splitting can turn one edge into several. The largest measured path offset was below 0.000003 mm. Denoise changed adjacent face angles by up to 1.62°.
- **Openings.** The test projects every triangle onto the plane perpendicular to the bores and checks clearance along the full slot centerline and at each bore center. All six bores and the slot on the intact mesh and all five passages on the broken part stayed clear. The maximum change in clearance was below 0.000002 mm. The 0.00001 mm comparison tolerance describes numerical agreement on these meshes, not real-world accuracy.
- **Connectivity.** Each output had one connected surface, zero open edges, consistent winding, and no detected degeneracies, nonmanifold edges or crossing triangles. A separate [remeshing test](../src/test-remesh.cjs) checks open surfaces and rescan warnings, including repeated subdivision.
- **Noise.** After one uniform subdivision of the intact mesh, 544 interior vertices on the flat top received random height errors up to ±0.05 mm. Across 12 seeds, Denoise reduced the mean root mean square height error from 0.02890 to 0.01794 mm. This test isolates simulated height noise on one flat surface.

## Reproduce the checks

From the repository root with Python 3.9+ and Node.js 22+ run

```sh
python3 build.py
node src/test-refine-bracket.cjs
node src/test-remesh.cjs
```

The [full suite](../CONTRIBUTING.md#check-a-change) also exercises the interface and STL round trips. To regenerate the viewport image after installing the optional canvas dependency, run `node test-workflow.cjs --renders` from `src` and use `tmp/ref-adaptive.png`.
