'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Orient=vm.runInNewContext(fs.readFileSync(__dirname+'/orient.js','utf8')+'\nOrient');
const mesh=p=>({p:new Float32Array(p.flat()),f:new Uint32Array()});
const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps, a+' differs from '+b+' by '+Math.abs(a-b));
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const mat=R=>[R.slice(0,3),R.slice(3,6),R.slice(6,9)];
const apply=({R,t},p)=>mat(R).map((v,i)=>dot(v,p)+t[i]);
function check({R,t}) {
  assert.equal(R.length,9); assert.equal(t.length,3);
  const rows=mat(R);
  for(let i=0;i<3;i++) for(let j=0;j<=i;j++) near(dot(rows[i],rows[j]),i===j?1:0,1e-12);
  near(dot(cross(rows[0],rows[1]),rows[2]),1,1e-12);
}
function bounds(m,xf) {
  const a=[Infinity,Infinity,Infinity], b=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<m.p.length;i+=3) apply(xf,m.p.subarray(i,i+3)).forEach((v,d)=>{
    a[d]=Math.min(a[d],v); b[d]=Math.max(b[d],v);
  });
  for(let i=0;i<2;i++) near(a[i]+b[i],0);
  return [a,b];
}
const X=[.6,.8,0], Y=[.64,-.48,.6], Z=cross(X,Y);
const rot=([x,y,z])=>[60,-15,32].map((v,i)=>v+x*X[i]+y*Y[i]+z*Z[i]);
let points=[];
for(const x of [-52,52]) for(const y of [-18,18]) for(const z of [-4,4]) points.push(rot([x,y,z]));
const m=mesh(points), xf=Orient.pca(m);
check(xf);
const [lo,hi]=bounds(m,xf);
near(lo[2],0); near(hi[2],8); near(hi[0],52); near(hi[1],18);
const dp=[rot([0,0,0]),rot([30,0,0]),rot([-2,8,0])];
for(const s of [1,-1]) {
  const picked=dp.slice();
  picked[2]=rot([-2,s*8,0]);
  const frame=Orient.datum(picked);
  check(frame);
  near(frame.rms,0);
  const expected=[[0,0,0],[30,0,0],[-2,8,0]];
  picked.forEach((p,i)=>apply(frame,p).forEach((v,d)=>near(v,expected[i][d])));
  near(apply(frame,rot([5,2,3]))[2],s*3);
}
const noisy=dp.concat([rot([13,7,.15]),rot([24,18,-.11])]);
const nf=Orient.datum(noisy);
check(nf);
assert.ok(nf.rms>0 && nf.rms<.1);
near(apply(nf,noisy[0])[0],0);near(apply(nf,noisy[0])[1],0);near(apply(nf,noisy[1])[1],0);
near(noisy.reduce((sum,p)=>sum+apply(nf,p)[2],0),0);
let seed=248;
const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296)-.5;
points=[];
for(let i=0;i<20000;i++) points.push(rot([rnd()*180,rnd()*67,rnd()*.08]));
for(let i=0;i<7500;i++) points.push(rot([rnd()*100,rnd()*65,rnd()*20+14]));
for(let i=0;i<2500;i++) points.push(rot([rnd()*100,rnd()*65,rnd()*20-14]));
const plate=mesh(points);
const f=Orient.plane(plate,.1);
check(f);
assert.equal(f.count,20000);
near(f.fraction,2/3);
assert.ok(f.rms<.03 && f.rms>.017);
near(dot(f.R.slice(6,9),Z),1);
near(Math.abs(dot(f.R.slice(0,3),X)),1,.0005);
near(apply(f,rot([0,0,21]))[2],21,.005);
const [pl]=bounds(plate,f);
assert.ok(pl[2]<-23);
assert.equal(JSON.stringify(f),JSON.stringify(Orient.plane(plate,.1)));
check(Orient.plane(mesh(dp),.1));
check(Orient.pca(mesh(dp)));
const line=[[1,2,4],[3,6,4],[5,10,4]];
for(const a of [[],[[1,2,3]],line,[[2,0,0],[2,0,0],[2,0,0]]]) {
  assert.throws(()=>Orient.pca(mesh(a)));
  assert.throws(()=>Orient.plane(mesh(a),.1));
  assert.throws(()=>Orient.datum(a));
}
assert.throws(()=>Orient.datum([...line,[1,1,1],[0,1,2]]));
assert.throws(()=>Orient.plane(m,0));
assert.throws(()=>Orient.plane(m,NaN));
assert.throws(()=>Orient.pca(mesh([...dp,[1,NaN,2]])));
console.log('Orientation tests passed for PCA, plane, datum, noise, right-handedness and invalid input.');
if(process.argv.includes('--benchmark')) {
  const big={p:new Float32Array(540000*3),f:new Uint32Array()};
  for(let i=0;i<18;i++) big.p.set(plate.p,i*plate.p.length);
  for(const name of ['plane','pca']){
    const start=performance.now(), result=Orient[name](big,.1);
    check(result);
    if(name==='plane') assert.equal(result.count,360000);
    console.log(name,'540,000 points',Math.round(performance.now()-start)+' ms');
  }
}
