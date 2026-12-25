'use strict';
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const edgeKey = (a, b) => a < b ? `${a}/${b}` : `${b}/${a}`;

function topology(mesh) {
  const {positions: p, triangles: f} = mesh;
  assert.equal(mesh.units, 'mm');
  assert.equal(mesh.index_base, 0);
  assert.ok(Array.isArray(p) && p.length > 0 && p.length % 3 === 0 && p.every(Number.isFinite));
  assert.ok(Array.isArray(f) && f.length > 0 && f.length % 3 === 0);
  assert.ok(f.every(i => Number.isInteger(i) && i >= 0 && 3 * i < p.length));
  const edges = new Map(), faces = new Set();
  for (let i = 0; i < f.length; i += 3) {
    const ids = f.slice(i, i + 3);
    assert.equal(new Set(ids).size, 3, 'Repeated triangle vertex');
    const face = [...ids].sort((a,b) => a-b).join('/');
    assert.ok(!faces.has(face), 'Duplicate triangle'); faces.add(face);
    const [a,b,c] = ids.map(j => p.slice(3*j,3*j+3));
    const u=b.map((v,k)=>v-a[k]), v=c.map((n,k)=>n-a[k]);
    assert.ok(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]) > 1e-12, 'Degenerate triangle');
    for (let j = 0; j < 3; j++) {
      const a=ids[j], b=ids[(j+1)%3], key=edgeKey(a,b);
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push([a,b]);
    }
  }
  for (const uses of edges.values()) {
    assert.ok(uses.length <= 2, 'Nonmanifold edge');
    if (uses.length === 2) assert.ok(uses[0][0] === uses[1][1] && uses[0][1] === uses[1][0], 'Inconsistent winding');
  }
  const boundary = new Map([...edges].filter(([,uses])=>uses.length===1));
  return {edges, boundary};
}

// Follow the incident triangle's edge direction. Rotate each loop to its lowest
// index, omit the repeated closing vertex, and sort by length then first index.
function orderedLoops(boundary) {
  const next = new Map(), incoming = new Set();
  for (const [[a,b]] of boundary.values()) {
    assert.ok(!next.has(a) && !incoming.has(b), 'Boundary branches');
    next.set(a,b); incoming.add(b);
  }
  assert.ok([...next.keys()].every(v=>incoming.has(v)), 'Boundary is not closed');
  const remaining = new Set(next.keys()), loops=[];
  for (const start of [...next.keys()].sort((a,b)=>a-b)) {
    if (!remaining.has(start)) continue;
    const loop=[]; let v=start;
    do {
      assert.ok(remaining.delete(v), 'Repeated boundary vertex');
      loop.push(v); v=next.get(v);
    } while (v!==start);
    loops.push(loop);
  }
  return loops.sort((a,b)=>a.length-b.length || a[0]-b[0]);
}

function verify(intactBytes, damagedBytes, labels) {
  const intact=JSON.parse(intactBytes), damaged=JSON.parse(damagedBytes);
  assert.equal(labels.units, 'mm');
  assert.equal(labels.scope.mesh, 'damaged.mesh.json');
  assert.equal(labels.scope.index_base, 0);
  assert.equal(labels.scope.vertex_count, damaged.positions.length/3);
  assert.equal(labels.scope.triangle_count, damaged.triangles.length/3);
  assert.equal(labels.scope.sha256, sha256(damagedBytes), 'Labels refer to different mesh bytes or vertex order');
  const a=topology(intact), b=topology(damaged);
  assert.equal(a.boundary.size,0);
  assert.equal(b.boundary.size,30);
  assert.equal(labels.defects.length,2);
  assert.deepEqual(labels.defects.map(d=>d.boundary_vertex_indices.length),[12,18]);
  const accounted=new Set();
  for (const d of labels.defects) {
    assert.equal(d.kind,'missing_surface_patch');
    const ids=d.boundary_vertex_indices;
    assert.equal(d.edge_count,ids.length);
    assert.equal(new Set(ids).size,ids.length);
    for(let i=0;i<ids.length;i++) {
      const a=ids[i],c=ids[(i+1)%ids.length],key=edgeKey(a,c),uses=b.edges.get(key);
      assert.ok(uses && uses.length===1,'Labeled edge must belong to exactly one triangle');
      assert.deepEqual(uses[0],[a,c],'Loop direction must follow the incident triangle');
      assert.ok(!accounted.has(key),'Boundary edge labeled twice'); accounted.add(key);
    }
  }
  assert.deepEqual([...accounted].sort(),[...b.boundary.keys()].sort(),'Labels must cover all open edges');
  assert.deepEqual(labels.defects.map(d=>d.boundary_vertex_indices),orderedLoops(b.boundary));
  return {intact:{vertices:intact.positions.length/3,triangles:intact.triangles.length/3,open_edges:a.boundary.size},damaged:{vertices:damaged.positions.length/3,triangles:damaged.triangles.length/3,open_edges:b.boundary.size},labeled_loop_edges:labels.defects.map(d=>d.edge_count)};
}
module.exports={sha256,edgeKey,topology,orderedLoops,verify};
