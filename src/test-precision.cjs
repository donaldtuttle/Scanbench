'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=['formats','surface','registration','precision','ops'].map(s=>fs.readFileSync(path.join(__dirname,s+'.js'),'utf8')).join('\n');
const {Precision,Registration,Surface,Formats,transform}=Function(src+';return {Precision,Registration,Surface,Formats,transform};')();
function known(x,y,z,t) {
  const [a,b,c]=[x,y,z].map(Math.cos),[d,e,f]=[x,y,z].map(Math.sin);
  return {R:[b*c,d*e*c-a*f,a*e*c+d*f,b*f,d*e*f+a*c,a*e*f-d*c,-e,d*b,a*b],t};
}
function rigid({R}) {
  const det=R[0]*(R[4]*R[8]-R[5]*R[7])+R[1]*(R[5]*R[6]-R[3]*R[8])+R[2]*(R[3]*R[7]-R[4]*R[6]);
  assert.ok(Math.abs(det-1)<1e-10);
  for(const i of [0,3,6])assert.ok(Math.abs(Math.hypot(...R.slice(i,i+3))-1)<1e-10);
}
function maxDiff(a,b){
  let m=0;assert.equal(a.p.length,b.p.length);
  for(let i=0;i<a.p.length;i++)m=Math.max(m,Math.abs(a.p[i]-b.p[i]));
  return m;
}
const box={
  p:Float32Array.of(-20,-12,-6,20,-12,-6,20,12,-6,-20,12,-6,-20,-12,6,20,-12,6,20,12,6,-20,12,6),
  f:Uint32Array.of(0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7)
};
const shift=known(.019,-.024,.017,[.35,-.21,.31]);
const moving=transform(box,shift),result=Precision.fit(moving,box,{distance:2});
rigid(result);assert.ok(result.rms<2e-6&&result.before>.1&&result.overlap===1);
assert.ok(maxDiff(box,transform(moving,result))<3e-6);
assert.deepEqual(result,Precision.fit(moving,box,{distance:2}));
assert.deepEqual(moving,transform(box,shift));
const zero=Precision.fit(box,box);
assert.equal(zero.iterations,0);assert.ok(zero.rms<1e-12);
assert.equal(maxDiff(transform(box,zero),box),0);
console.log('PASS  Rigid recovery on a triangle mesh, unchanged input, deterministic repeat and no drift at identity.');
// Inexact moving cloud with partial surface coverage and 20% outliers.
let seed=222;
const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)+.5)/4294967296;
const cloud={p:new Float32Array(6000),f:new Uint32Array()};
for(let i=0;i<2000;i++){
  const p=[20,12,6].map((v,k)=>v*(k===i%3?1:1.8*rand()-.9)+(rand()-.5)*.05);
  if(i>=1600)p[0]+=100;
  cloud.p.set(p,3*i);
}
const noisy=transform(cloud,shift),fit=Precision.fit(noisy,box);
rigid(fit);assert.equal(fit.n,1600);assert.equal(fit.overlap,.8);
assert.ok(maxDiff(cloud,transform(noisy,fit))<.03);
const tree=Surface.build(box);
function score(m,n=1600) {
  let sum=0;
  for(let i=0;i<3*n;i+=3)sum+=tree.nearest(m.p[i],m.p[i+1],m.p[i+2]).d2;
  return Math.sqrt(sum/n);
}
assert.ok(Math.abs(fit.before-score(noisy))<1e-12);
assert.ok(Math.abs(fit.rms-score(transform(noisy,fit)))<1e-6);
console.log('PASS  Partial moving cloud with noise, 20% outliers, before/after support check.',JSON.stringify(fit));
// Ten vertices leave the gate and five enter. A shrinking denominator
// must not make the remaining RMS artificially smaller.
const spill={p:noisy.p.slice(),f:noisy.f};
for(let k=1600;k<1610;k++)spill.p.set([21.79,0,0],3*k);
for(let k=1610;k<1620;k++)spill.p.set([-21.79,0,0],3*k);
for(let k=1620;k<1625;k++)spill.p.set([22.09,0,0],3*k);
const gated=Precision.fit(spill,box);
assert.equal(gated.n,1620);assert.equal(gated.count,1615);
assert.ok(Math.abs(gated.before-score(spill,1620))<1e-12);
assert.ok(Math.abs(gated.rms-score(transform(spill,gated),1620))<1e-6);
console.log('PASS  RMS support remains fixed when matches enter and leave the distance gate.');
const plane={p:box.p,f:box.f.slice(0,6)};
assert.throws(()=>Precision.fit(plane,plane),/constrain/);
assert.throws(()=>Precision.fit(moving,cloud),/fixed/);
assert.throws(()=>Precision.fit(transform(box,{t:[0,0,200]}),box),/overlap/);
assert.throws(()=>Precision.fit(moving,box,{distance:0}));
assert.throws(()=>Precision.fit(moving,box,{iterations:0}));
assert.throws(()=>Precision.fit({p:Float32Array.of(NaN,0,0,0,0,0,0,0,0)},box));
console.log('PASS  Planar degeneracy, missing surface, absent overlap and invalid input guards.');
