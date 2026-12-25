'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const folder=path.join(__dirname,'../examples/labeled-bracket');
const {sha256,verify}=require(path.join(folder,'geometry.cjs'));
const generator=path.join(folder,'generate.cjs');
const first=require(generator).build();
delete require.cache[require.resolve(generator)];
const second=require(generator).build();
assert.deepEqual(first,second,'Two fresh generator evaluations must be byte-identical');
execFileSync(process.execPath,[generator,'--check'],{stdio:'pipe'});
const intact=fs.readFileSync(path.join(folder,'intact.mesh.json'),'utf8');
const damaged=fs.readFileSync(path.join(folder,'damaged.mesh.json'),'utf8');
const labels=JSON.parse(fs.readFileSync(path.join(folder,'labels.json'),'utf8'));
assert.deepEqual(verify(intact,damaged,labels),{
  intact:{vertices:3418,triangles:6860,open_edges:0},
  damaged:{vertices:3448,triangles:6894,open_edges:30},labeled_loop_edges:[12,18]
});
// Corroborate the independently derived labels with Scanbench's existing scanner.
const modules=['formats','surgery','crossings','cap','holes'];
const {Holes}=new Function(modules.map(n=>fs.readFileSync(path.join(__dirname,n+'.js'),'utf8')).join('\n')+'\nreturn {Holes};')();
const m=JSON.parse(damaged), scan=Holes.scan({p:Float32Array.from(m.positions),f:Uint32Array.from(m.triangles)});
assert.equal(scan.boundary,30);assert.equal(scan.blocked,0);
assert.deepEqual(scan.loops.map(l=>l.ids.length).sort((a,b)=>a-b),[12,18]);
const independent=labels.defects.map(d=>d.boundary_vertex_indices.slice().sort((a,b)=>a-b));
assert.deepEqual(scan.loops.map(l=>l.ids.slice().sort((a,b)=>a-b)).sort((a,b)=>a.length-b.length),independent);

const changed=structuredClone(labels);
changed.defects[0].boundary_vertex_indices[1]=0;
assert.throws(()=>verify(intact,damaged,changed),/exactly one triangle|Loop direction/);
const wrongScope=structuredClone(labels);wrongScope.scope.mesh='intact.mesh.json';
assert.throws(()=>verify(intact,damaged,wrongScope));
const incomplete=structuredClone(labels);incomplete.defects.pop();
assert.throws(()=>verify(intact,damaged,incomplete));
// A format converter may reorder vertices without changing the visible mesh.
// Swap two vertices and remap all faces: the old labels must still be rejected.
const reordered=JSON.parse(damaged);
for(let axis=0;axis<3;axis++)[reordered.positions[axis],reordered.positions[3+axis]]=[reordered.positions[3+axis],reordered.positions[axis]];
reordered.triangles=reordered.triangles.map(i=>i===0?1:i===1?0:i);
const reorderedBytes=JSON.stringify(reordered)+'\n';
assert.notEqual(sha256(reorderedBytes),labels.scope.sha256);
assert.throws(()=>verify(intact,reorderedBytes,labels),/different mesh bytes or vertex order/);
console.log('PASS • labeled bracket: deterministic assets, independent 12/18-edge labels, all 30 boundaries, intact zero, scope and reindex rejection');
