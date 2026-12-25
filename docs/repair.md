# Hole repair in Scanbench

[Back to the workshop](../README.md) · [Worker](../src/holes.js) · [Triangulation](../src/cap.js) · [Controls](../src/repair.js)

## Where to rescan

Use **Repair → Try missing walls** for the example or **Repair → Find holes** for your mesh. **Focus** zooms to a marked area. A click on a dashed magenta outline brings up the same guidance. The outline shows through the mesh, so orbit to check which face needs another pass.

| Warning | What to capture |
| --- | --- |
| Opposing rims | Scan into both ends at an angle. Include the inner wall, any step and the bottom of each recess. Two matching openings can hide a solid divider. |
| Several aligned rims | Check each opening and measure depth from both faces. The software cannot choose which rims connect. |
| Possible missing wall | Aim into the missing section from both ends. Overlap the two long edges and the wall that is still visible. |
| Round opening | Check the opposite face and measure depth before deciding whether an isolated rim is a drilled feature. |
| Curved gap | Capture both adjacent faces and the deepest point from two angles. |
| Irregular boundary or untraced edges | Check for duplicate surfaces, tears or split edges. Clean the mesh or scan across the break in one pass. |

**Save rescan list** writes one CSV row per rim or group of untraced edges. Both ends of a paired opening share an area number. XYZ values are perimeter-weighted rim centers or the center of an untraced region’s bounding box, in the current layer’s coordinates in mm. A center may fall in empty space. These locations help identify the region on the part. They do not specify a scanner pose. Export the list before changing the mesh or its coordinate frame.

## How a gap is evaluated

1. **Trace the rim.** The topology audit reports edges that have just one incident face. The worker traces each loop in the direction opposite to that face. A junction with several possible continuations remains unresolved. The rim must have a single connected fan of faces at each vertex.
2. **Project and triangulate.** The rim’s area vector defines a local plane. Ear clipping chooses diagonals in the projected polygon, favoring compact triangles. The resulting indices refer to the original three-dimensional coordinates. A simple rim of *n* vertices receives *n − 2* triangles. The cap can be faceted.
3. **Check contact.** The worker tests proposed triangles against the scan, including contacts and coplanar overlaps near the cap. It checks selected caps against one another at preview time. A conflict rejects the batch. Select a smaller set to isolate the problem.
4. **Check for ambiguity.** The [rescan rules](../src/rescan.js) compare rim positions, normals and sizes. They also look for opposed long edges, large depth changes and nearly circular rims. After subdivision, the detector also checks consecutive straight segments together so that splitting an edge does not hide a long wall edge or an approximately round opening. A failed mesh check flags a rim for review. Untraced edges are grouped by connectivity. Manual selection and both batch selectors skip flagged regions. The fill command repeats the geometry checks and rejects a batch that contains a flagged rim.
5. **Verify the preview.** Open edges must fall by exactly the number of selected rim edges. Counts of connected components, degenerate triangles, inconsistent windings, nonmanifold edges and crossing pairs must stay unchanged. Pre-existing faults can remain.
6. **Apply or discard.** A preview uses a new mesh. Applying it creates one undo step. The previous surface is pinned for comparison if that layer had no reference yet. Saving as STL triggers a separate check of the encoded geometry and its connectivity on reimport.

## Limits

| Check | Behavior |
| --- | --- |
| Input | Indexed triangles with positions in mm. A point cloud must be meshed first. |
| Rim size | Up to 1,024 vertices per rim. The size selector uses the 3D diagonal of each axis-aligned rim box. |
| Bending | The depth range along the area normal must be at most 12% of the rim span. Steep faces, projected overlaps and folds can still prevent a fill. |
| Scan complexity | Above 100,000 open edges or 4,096 isolated loops, the worker asks for a simpler input. Crop background surfaces and check for unwelded triangles. |
| Viewport | Up to 250 outlines at once. Page through the list or focus on a rim to show it. Eligible rims come first, with IDs retained. |
| Interpretation | Whole-mesh crossing counts skip pairs that share vertex indices, coplanar overlaps and tangencies. A zero count cannot establish manifoldness, minimum wall thickness or fit. |

The warnings are rules of thumb. For example, a depth range over 8.5% of twice the maximum distance to the rim center triggers a curved-gap warning before the capper’s own 12% span limit becomes relevant. A circular opening needs at least eight rim vertices, low variation in radius and a compact outline. Noise can trigger a warning on flat material. Coarse, irregular or already sealed features can escape detection. An eligible rim still needs visual inspection.

The software has no original CAD file, sensor poses or measurements of hidden surfaces. It cannot infer wall thickness or guarantee that a passage continues. Check dimensions directly when a new view cannot resolve the geometry.

## Reproduce the practice test

Run `python build.py --test` from the project root. The [worker test](../src/test-worker.cjs) runs the exact embedded code in a Node worker and transfers the buffers. The [geometry tests](../src/test-holes.cjs) also exercise concave openings, branched rims, a washer with an exterior outline, and overlapping surfaces.

| Selection on the example | Added triangles | Remaining open edges |
| --- | ---: | ---: |
| None | 0 | 30 |
| Maximum span of 5 mm | 10 | 18 |
| Both gaps | 26 | 0 |
| Both gaps after STL export and reimport | 26 | 0 |

The [example](../src/repairDemo.js) starts from a closed bracket and removes two patches on one face. The smaller rim has 12 vertices and the larger has 18. The mounting bores and slot are continuous surfaces. After both fills the model has one connected component and 6,920 triangles.

## Reproduce the missing-wall test

Run `python3 build.py --test` from the repository root. The [uncertainty test](../src/test-uncertainty.cjs) creates two different solids, one with a through-hole and one with two opposing blind pockets separated by 2 mm. Removing their interiors leaves identical observed meshes. The worker must hold the two rims for inspection in both cases. Other checks cover a slot, partial walls, rotated and noisy inputs, round boundaries, competing matches, branched tears and a direct attempt to fill protected rims.

The [missing-wall example](../src/rescan-ui.js) adds damage to the standard two-patch bracket. It has 160 open edges. The missing left bore wall exposes two 48-edge rims and the partial right wall exposes one 34-edge rim. Filling the two ordinary patches adds 26 triangles. The remaining 130 edges mark the two areas to rescan.

For the simulated controls and viewport tests, install the optional Canvas dependency described in the [contributor guide](../CONTRIBUTING.md#check-a-change) and run `python build.py --canvas`. To reproduce the documentation views, run `node test-workflow.cjs --renders` from `src` after the build. The images appear in `src/tmp`.
