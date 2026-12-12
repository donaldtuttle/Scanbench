// Run node test-symmetry.cjs [directory containing aligned.p/.f, clean.p/.f and Baked.p/.f].
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=['surface','symmetry','orient','demo'].map(k=>fs.readFileSync(path.join(__dirname,k+'.js'),'utf8')).join('\n');
const {Symmetry,demoMesh,Orient}=Function(source+';return {Symmetry,demoMesh,Orient}')();
const near=(a,b,tol)=>assert(Math.abs(a-b)<=tol,'Expected '+a+' within '+tol+' of '+b);
const xyz=pts=>({p:Float32Array.from(pts.flat()),f:new Uint32Array()});
const trans=(m,fn)=>{const p=m.p.slice();for(let i=0;i<p.length;i+=3)p.set(fn([...p.subarray(i,i+3)]),i);return {p,f:m.f.slice()}};
const basic=demoMesh(true),copy=basic.p.slice(),indices=basic.f.slice();
const demo=Symmetry.find(basic,{axis:0,tol:.5});
console.log('Damaged demo, locked X',demo);
assert.equal(demo.axis,0);near(demo.offset,0,1e-6);assert(demo.score>.45&&demo.score<.6);assert.equal(demo.kind,'triangles');
assert.deepEqual(basic.p,copy);assert.deepEqual(basic.f,indices);
assert.deepEqual(demo,Symmetry.find(basic,{axis:0,tol:.5}));
const unbroken=demoMesh(false);
const exact=Symmetry.find(unbroken,{tol:.15});
assert.equal(exact.axis,0);assert.equal(exact.offset,0);assert.equal(exact.score,1);assert(exact.rms<1e-6);
// Move a symmetric part into a tilted scanner frame. Recover the axes using
// three known datum locations before asking for an offset in that frame.
const c=Math.cos(.42),s=Math.sin(.42);
const pose=([x,y,z])=>[c*x+s*z+14,y-8,c*z-s*x+37];
const part=trans(unbroken,([x,y,z])=>pose([x+12.75,y,z]));
const {R,t}=Orient.datum([[0,0,0],[20,0,0],[0,20,0]].map(pose));
const leveled=trans(part,p=>t.map((v,i)=>v+R[3*i]*p[0]+R[3*i+1]*p[1]+R[3*i+2]*p[2]));
const fit=Symmetry.find(leveled,{axis:0,tol:.05});
near(fit.offset,12.75,.00001);assert.equal(fit.score,1);
console.log('PASS • demo damage, repeatability, unchanged buffers and datum-aligned transform');
// A missing end, a few gross outliers and noise shift the box center.
let seed=15;
const rand=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
const broken=[];
for(let i=0;i<1600;i++){
  const x=rand()*46+4,y=rand()*50,z=rand()*30;
  broken.push([x+8.5,y,z]);
  if(x<32)broken.push([-x+8.5+.035*(rand()-.5),y+.035*(rand()-.5),z+.035*(rand()-.5)]);
}
broken.push([310,500,-800],[-90,-130,180]);
const cloud=Symmetry.find(xyz(broken),{tol:.14});
console.log('Noisy cloud with a missing end',cloud);
assert.equal(cloud.kind,'points');assert.equal(cloud.axis,0);assert(cloud.score>.7&&cloud.score<.9);
near(cloud.offset,8.5,.005);assert(cloud.rms<.03);
for(const axis of [1,2]){
  const m=xyz(broken.map(row=>{let p=row.slice();[p[axis],p[0]]=[p[0],p[axis]];return p}));
  const r=Symmetry.find(m,{axis,tol:.14});
  near(r.offset,8.5,.005);assert.equal(r.axis,axis);assert(r.score>.7);
}
const cube=[];
for(const x of [-10,10])for(const y of [-10,10])for(const z of [0,20])cube.push([x,y,z]);
const tied=Symmetry.find(xyz(cube),{prefer:1,tol:.2});
assert(tied.ambiguous&&tied.warning&&tied.alternatives.length===2);assert.equal(tied.axis,1);assert.equal(tied.score,1);
assert.throws(()=>Symmetry.find(xyz(cube),{axis:3}));
assert.throws(()=>Symmetry.find(xyz(cube),{tol:0}));
assert.throws(()=>Symmetry.find(xyz(cube),{tol:NaN}));
assert.throws(()=>Symmetry.find(xyz(cube),{tol:100}));
assert.throws(()=>Symmetry.find(xyz(cube.map(([x,y])=>[x,y,0])),{axis:2}));
assert.throws(()=>Symmetry.find(xyz([[0,0,0]])));
assert.throws(()=>Symmetry.find(xyz([[NaN,1,2],...cube])));
assert.throws(()=>Symmetry.find({p:xyz(cube).p,f:new Uint32Array([0,0,0])}));
console.log('PASS • repeated axes, point clouds, unsupported and degenerate inputs');
