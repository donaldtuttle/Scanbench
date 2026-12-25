# From a scan to a replacement part

[Back to Scanbench](../README.md) · [Try the practice bracket](../README.md#try-it-in-two-minutes) · [Hole repair details](repair.md)

## Open the offline edition

Download [Scanbench.html](../Scanbench.html) and open it in desktop Edge or Chrome. If GitHub shows the source, choose **Download raw file**. You can also [download the project ZIP](https://github.com/donaldtuttle/Scanbench/archive/refs/heads/main.zip), extract it and open the HTML at the top level.

Drag to orbit, hold Shift and drag to pan, scroll to zoom and press **F** to fit the view. **Esc** cancels a preview. Use **Ctrl+Z** and **Ctrl+Y** to undo and redo. Scanbench keeps up to ten edits in memory.

## Choose a workflow

For STEP assemblies and OBJ models with named objects or finishes, start with [CAD and polygon output](cad.md). Use **Repair part** or **Refine part** on the selected object. For the full set of scan tools, open the selected part as a geometry-only copy.

## Prepare the part

Choose **Open** or drop a file onto the viewport. Scanbench interprets coordinates in millimeters. Use **Inspect → Measure distance** to check a known dimension before combining scans.

| Input | What to check |
| --- | --- |
| STL, OBJ or PLY mesh | Use a triangle mesh for hole repair and STL export. |
| PLY or OBJ point cloud | Crop away stray points. Choose [Surface or Density](point-cloud.md) in **Prepare**, preview the result and apply the mesh before repairing gaps. |
| Revo Scan 3MF | Use a simple single-mesh archive in millimeters. For assemblies, transformed builds and slicer projects, export the part as STL or OBJ first. |

In **Prepare**, crop away the table and loose fragments. The crop rectangle passes through the entire part. Rotate the view afterward to check for lost tabs or contact faces. **Keep largest surface** keeps the connected surface with the most triangles.

Use **Surface** for samples on a part’s skin. If the points instead cluster around wires or fill a volume, try **Density** at **Medium** detail and **25%**. Choose **Preview mesh** and compare **Points**, **Shaded** and **Wireframe** (**Quad wire** in Density). Density estimates the thickness of the material, so check that clearances remain open. To keep its original quads, choose **Apply mesh → Export → OBJ · Quads** in Prepare before editing.

## Match two passes

If tracking slipped, export the clean portions as separate passes with some shared geometry. In **Register**, choose **Add moving scan**. Pick at least three widely spaced, noncollinear landmarks on **Fixed**, then pick the same landmarks in the same order on **Moving**. Choose **Fit pairs**, then **Refine in place**. Check for doubled edges around mounting holes from several views.

**Join triangle sets** keeps both surfaces, including overlap. **Merge as point cloud** averages the samples in each voxel and discards the faces. Choose **Prepare → Preview mesh** on the resulting cloud. Check thin walls because merging can average both sides into a single layer.

## Align and mirror

1. For a part with perpendicular faces, choose **Align → Align flat faces to XYZ**. If two scans are already registered, choose **Align both to fixed axes** to keep their relative positions.
2. Check **Top** and **Front**. For manual alignment, use **Pick datum points**. Pick the origin, a point along positive X and a third point toward positive Y on the same face.
3. In **Mirror**, set the plane from matching features on the part. Missing material shifts the bounding-box center. Select the intact side and click **Preview repair**.
4. Review the teal half and the seam. Choose **Apply repair** when the mounting features line up. **Reflect entire part** creates an opposite-handed copy and keeps the break.

On the built-in broken bracket, keep the negative X side at 0 mm. The repaired bounding box measures **124 × 58 × 14 mm**.

## Fill the remaining gaps

Choose **Repair → Find holes** or **Inspect → Mesh checks → Fill holes / Close mesh**. Click an orange rim or its numbered row. The focus icon zooms to a rim. Outlines show through the part, so rotate to check the far side. Dashed magenta outlines mark areas that Scanbench will leave open.

Under **Rescan first**, choose **Focus** to center the marked area. **Previous** and **Next** move between areas. Two rims with one area number need inspection together. On a bore, scan into both ends at a tilt and look for a shoulder or a floor. If the middle stays hidden, measure the depth from each end.

Choose **Save rescan list** before leaving Repair. The CSV lists the active layer, rim numbers, XYZ locations in millimeters, and what to capture. Use the same part orientation and origin or align to the same datums. The coordinates change when you move the model. Overlap each new pass with intact material, rebuild the mesh and run **Find holes** again.

**Select within limit** replaces your selection using the diagonal of each rim’s XYZ bounding box. **Select eligible** includes every suitable rim. Leave intentional sheet openings unchecked. Preview the caps and check the open-edge count before applying the fill.

A cap spans the existing edges. If the gap wraps around a corner or follows a curved profile, another scan may preserve its shape better. [See the repair limits](repair.md#limits).

## Refine a surface

Choose **Denoise** to reduce noise and check **Motion** for displacement in millimeters. Choose **Subdivide** for an even fourfold increase in triangle count, or **Adaptive Remesh** to add triangles near bends. Switch **Before** and **After** in **Wireframe** to see the edge layout. **Discard preview** lets you compare another method against the same original. **Apply edit** adds one undo step.

[See the defaults and bracket results](refine.md). Increasing the triangle count alone cannot recover detail that was never scanned.

## Check the result

Use **Refine** to limit movement when smoothing or fitting a face. Use **Compare** to check the edited surface against a pinned reference. In **Inspect**, check the mesh topology, wall thickness, mounting gap and other critical dimensions.

Zero open edges alone cannot confirm a printable solid. Review nonmanifold edges, winding conflicts, disconnected surfaces and crossing triangles. **Export → STL** checks connectivity again after joining identical positions. Inspect the slicer layers and verify the fit against the original part.

Export your work before closing the tab. Use the [CAD workspace](cad.md) for named parts, material assignments and polygon output. Scan exports save individual layers as geometry. UVs, textures and edit history do not survive export. Keep the source files.
