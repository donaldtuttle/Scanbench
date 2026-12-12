"use strict";
const fs = require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const Surgery=Function(fs.readFileSync(path.join(__dirname,"surgery.js"),"utf8")+"\nreturn Surgery;")();
const {mirror,largest,audit,clean}=Surgery;
function mesh(p,f=[]) {return {p:new Float32Array(p), f:new Uint32Array(f)};}
const closed={boundary:0,nonmanifold:0,degenerate:0,components:1,inconsistent:0};
const box=mesh([-1,-1,-1,1,-1,-1,1,1,-1,-1,1,-1, -1,-1,1,1,-1,1,1,1,1,-1,1,1],
  [0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7]);
function volume({p,f}) {
  let sum=0;
  for(let i=0; i<f.length; i+=3) {
    const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3;
    sum+=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]);
  }
  return sum/6;
}
assert.equal(volume(box),8);
assert.deepEqual(audit(box),closed);
const source=mesh(box.p,box.f);
for (const axis of [0,1,2]) for(const side of [1,-1]) for(const pos of [0,-0.25,0.1,0.8,-side]) {
  const result=mirror(box,axis,pos,side);
  assert.deepEqual(audit(result),closed);
  assert.ok(Math.abs(volume(result) - 8*(1-pos*side))<0.00001);
}
assert.deepEqual(box,source);
const octa=mesh([1,0,0,0,1,0,-1,0,0,0,-1,0,0,0,1,0,0,-1],[0,1,4,1,2,4,2,3,4,3,0,4,1,0,5,2,1,5,3,2,5,0,3,5]);
for(const axis of [0,1,2]) {
  const sliced=mirror(octa,axis,0,1);
  assert.deepEqual(audit(sliced),closed);
  assert.equal(sliced.p.length,18);
}
const cloud=mesh([0,1,1, 1,2,3, -1,3,4]);
assert.deepEqual(mirror(cloud,0,0,1),mesh([0,1,1,1,2,3,-1,2,3]));
assert.deepEqual(audit(cloud),{...closed,components:0});
assert.throws(()=>largest(cloud));
assert.throws(()=>mirror(box,0,-2,1));
assert.throws(()=>mirror(box,2,-1,-1));
assert.throws(()=>mirror(box,1,NaN,1));
assert.throws(()=>mirror(box,1,0,0));
assert.throws(()=>audit(mesh([1,2,3],[1,2,3])));
const noisy=mesh([...box.p,3,4,8,7,4,9,1,4,0],[...box.f,8,9,10,0,0,1]);
assert.deepEqual(audit(noisy),{...closed,boundary:3,components:2,degenerate:1});
assert.deepEqual(largest(noisy),box);
const conflict=mesh(box.p,[0,1,2,0,1,3]);
assert.deepEqual(audit(conflict),{...closed,boundary:4,inconsistent:1});
const nonmanifold=mesh(box.p,[0,1,2,0,1,3,1,0,4]);
assert.deepEqual(audit(nonmanifold),{...closed,boundary:6,nonmanifold:1});
const touching=mesh(box.p,[0,1,2,0,4,7]);
assert.deepEqual(audit(touching),{...closed,boundary:6,components:2});
const spike=mesh([...box.p,100,100,100],[...box.f,1,0,8]);
assert.deepEqual(clean(spike,2),box);
let seed=17;
function random() {seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; }
for(const n of [10,200,300,500]) for (const dims of [0,1,2,3]) {
  const points=mesh(Array.from({length:n*3},(_,i)=>i%3<dims?Math.floor(random()*30):0));
  const p=points.p, dist=[];
  for (let i=0;i<n;i++) {
    let sq=[];
    for(let j=0; j<n; j++) if (i!==j) {
      let d=0;
      for(let a=0;a<3;a++) d+=(p[3*i+a]-p[3*j+a])**2;
      sq.push(d);
    }
    const near=sq.sort((a,b)=>a-b).slice(0,Math.min(8,(n-1)>>>1));
    dist.push(near.reduce((a,b)=>a+Math.sqrt(b),0)/near.length);
  }
  const mean=dist.reduce((a,b)=>a+b,0)/n;
  const std=Math.sqrt(dist.reduce((a,b)=>a+(b-mean)**2,0)/(n-1));
  const cut=mean+1.65*std;
  assert.deepEqual(clean(points,1.65).p,p.filter((_,i)=>dist[Math.floor(i/3)]<=cut));
}
console.log("Surgery tests passed.");
if(process.argv.includes("--bench")) {
  const nx=1001, ny=501;
  const p=new Float32Array(nx*ny*3), f=new Uint32Array((nx-1)*(ny-1)*6);
  let b=0;
  for(let i=0;i<ny;i++) for(let j=0;j<nx;j++) {
    const a=i*nx+j;
    p[3*a]=j; p[3*a+1]=i; p[3*a+2]=5*Math.sin(j/20)+random()/10;
    if (i<ny-1 && j<nx-1) {
      f[b++]=a; f[b++]=a+1; f[b++]=a+nx;
      f[b++]=a+1; f[b++]=a+nx+1; f[b++]=a+nx;
    }
  }
  const large={p,f};
  console.log(nx*ny,"vertices,",f.length/3,"faces.");
  for (const op of [audit,largest,m=>mirror(m,0,500.5,1),m=>clean(m,2)]) {
    const start=performance.now();
    const result=op(large);
    console.log(op.name||op.toString(),(performance.now()-start).toFixed(1),"ms",result.f?result.f.length/3:result);
  }
}
