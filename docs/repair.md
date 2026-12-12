# Hole repair in Scanbench 1.3

[Back to the workshop](../README.md) · [Worker](../src/holes.js) · [Triangulation](../src/cap.js) · [Controls](../src/repair.js)

## How a gap is evaluated

1. **Trace the rim.** The topology audit reports edges that have just one incident face. The worker traces each loop in the direction opposite to that face. A junction with several possible continuations remains unresolved. The rim must have a single connected fan of faces at each vertex.
2. **Project and triangulate.** The rim’s area vector defines a local plane. Ear clipping chooses diagonals in the projected polygon, favoring compact triangles. The resulting indices refer to the original three-dimensional coordinates. A simple rim of *n* vertices receives *n − 2* triangles. The cap can be faceted.
3. **Check contact.** The worker tests proposed triangles against the scan, including contacts and coplanar overlaps near the cap. It checks selected caps against one another at preview time. A conflict rejects the batch. Select a smaller set to isolate the problem.
4. **Verify the preview.** Open edges must fall by exactly the number of selected rim edges. Counts of connected components, degenerate triangles, inconsistent windings, nonmanifold edges and crossing pairs must stay unchanged. Pre-existing faults can remain.
5. **Apply or discard.** A preview uses a new mesh. Applying it creates one undo step. The previous surface is pinned for comparison if that layer had no reference yet. Saving as STL triggers a separate check of the encoded geometry and its connectivity on reimport.

## Limits

| Check | Behavior |
| --- | --- |
| Input | Indexed triangles with positions in mm. A point cloud must be meshed first. |
| Rim size | Up to 1,024 vertices per rim. The size selector uses the 3D diagonal of each axis-aligned rim box. |
| Bending | The depth range along the area normal must be at most 12% of the rim span. Steep faces, projected overlaps and folds can still prevent a fill. |
| Scan complexity | Above 100,000 open edges or 4,096 isolated loops, the worker asks for a simpler input. Crop background surfaces and check for unwelded triangles. |
| Viewport | Up to 250 outlines at once. Page through the list or focus on a rim to show it. Eligible rims come first, with IDs retained. |
| Interpretation | Whole-mesh crossing counts skip pairs that share vertex indices, coplanar overlaps and tangencies. A zero count cannot establish manifoldness, minimum wall thickness or fit. |

A missing corner can have several valid shapes. Scan the adjacent faces again or model the corner from measurements. A flat patch would lose the edge between them.

## Reproduce the practice test

Run `python build.py --test` from the project root. The [worker test](../src/test-worker.cjs) runs the exact embedded code in a Node worker and transfers the buffers. The [geometry tests](../src/test-holes.cjs) also exercise concave openings, branched rims, a washer with an exterior outline, and overlapping surfaces.

| Selection on the example | Added triangles | Remaining open edges |
| --- | ---: | ---: |
| None | 0 | 30 |
| Maximum span of 5 mm | 10 | 18 |
| Both gaps | 26 | 0 |
| Both gaps after STL export and reimport | 26 | 0 |

The [example](../src/repairDemo.js) starts from a closed bracket and removes two patches on one face. The smaller rim has 12 vertices and the larger has 18. The mounting bores and slot are continuous surfaces. After both fills the model has one connected component and 6,920 triangles.

For the simulated controls and viewport tests, install the optional Canvas dependency described in the [contributor guide](../CONTRIBUTING.md#check-a-change) and run `python build.py --canvas`. To reproduce the documentation views, run `node test-workflow.cjs --renders` from `src` after the build. The images appear in `src/tmp`.
