// Run with Node 18+ (node test-registration.cjs). Add --large for the 520k-point benchmark.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Registration=Function(fs.readFileSync(__dirname+'/registration.js','utf8')+';return Registration;')();
let seed=1234;
const rand=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
const mul=(R,[x,y,z])=>[0,3,6].map(i=>R[i]*x+R[i+1]*y+R[i+2]*z);
const apply=({R,t},p)=>mul(R,p).map((x,i)=>x+t[i]);
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const mesh=pts=>({p:Float32Array.from(pts.flat()),f:new Uint32Array()});
function pose(a,b,c,t) {
  const [x,y,z]=[a,b,c].map(Math.cos),[u,v,w]=[a,b,c].map(Math.sin);
  return {R:[z*y,z*v*u-w*x,z*v*x+w*u,w*y,w*v*u+z*x,w*v*x-z*u,-v,y*u,y*x],t};
}
function rigid({R}) {
  assert.ok(Math.abs(R[0]*(R[4]*R[8]-R[5]*R[7])+R[1]*(R[5]*R[6]-R[3]*R[8])+R[2]*(R[3]*R[7]-R[4]*R[6])-1)<1e-9);
  for(const row of [0,3,6]) assert.ok(Math.abs(Math.hypot(...R.slice(row,row+3))-1)<1e-9);
}
const moving=[[0,0,0],[2,0,0],[-1,3,0],[0,0,7],[2,3,9]];
for(const n of [3,4,5]) for(let i=0;i<100;i++) {
  const x=moving.slice(0,n);
  const known=pose(rand()*7,rand()*7,rand()*7,[rand()*50,rand()*10,rand()*30]);
  const got=Registration.pairs(x,x.map(p=>apply(known,p)));
  rigid(got);
  assert.ok(got.rms<1e-10 && dist(got.t,known.t)<1e-10 && dist(got.R,known.R)<1e-10);
}
const line=[[0,1,2],[1,2,3],[2,3,4]],flat=moving.slice(0,3);
assert.throws(()=>Registration.pairs(flat,line));
assert.throws(()=>Registration.pairs(line,flat));
assert.throws(()=>Registration.pairs(flat,flat.slice(0,2)));
assert.throws(()=>Registration.pairs(flat,[[0,0,0],[1,2,3],[1,NaN,3]]));
const mirror=Registration.pairs(moving,moving.map(([x,y,z])=>[-x,y,z]));
rigid(mirror);
assert.ok(mirror.rms>0.01);
const randomPoint=()=>[rand()*95,rand()*54,rand()*18];
const source=Array.from({length:3200},randomPoint);
const known=pose(1.32,0.52,-2.12,[37,-14,72]);
const target=source.map(p=>apply(known,p)).reverse();
const auto=Registration.icp(mesh(source),mesh(target),{auto:true,distance:1});
rigid(auto);
assert.ok(auto.rms<1e-4 && dist(auto.t,known.t)<1e-4 && dist(auto.R,known.R)<1e-4);
assert.equal(auto.count,source.length);
assert.equal(auto.fraction,1);
// Partially overlapping data, point noise, extra unmatched points.
const near=pose(.005,.004,-.003,[.4,-.2,.25]);
const noisy=source.slice(700).map(p=>apply(near,p).map(v=>v+.04*(rand()-.5)));
const local=Registration.icp(mesh([...source,...Array.from({length:400},()=>[200+rand(),300,0])]),mesh(noisy),{distance:1.4});
rigid(local);
assert.ok(dist(local.t,near.t)<.01 && dist(local.R,near.R)<.001);
assert.ok(local.fraction>.65 && local.fraction<.78 && local.rms<.31);
assert.throws(()=>Registration.icp(mesh(source),mesh(target),{distance:.1}));
assert.throws(()=>Registration.icp(mesh(source),mesh(line)));
assert.throws(()=>Registration.icp(mesh(source),mesh(target),{distance:0}));
console.log('PASS • 300 exact landmark fits, degeneracy / reflection checks, global and noisy partial local ICP');
if(process.argv.includes('--large')) {
  const n=520000;
  const A=new Float32Array(3*n), B=new Float32Array(3*n);
  for(let i=0;i<n;i++) {
    const p=randomPoint();
    p[i%3]=0;
    A.set(p,i*3);B.set(apply(known,p).map(v=>v+.06*(rand()-.5)),3*(n-i-1));
  }
  console.time('520k per scan • coarse to fine');
  const result=Registration.icp({p:A},{p:B},{distance:1.5,auto:true});
  console.timeEnd('520k per scan • coarse to fine');
  console.log(result);
  assert.ok(result.rms<.08 && dist(result.t,known.t)<.03 && dist(result.R,known.R)<.001);
  console.log('PASS • large scan registration');
}
