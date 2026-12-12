'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {Smooth,Surgery,Crossings}=new Function(['surgery','crossings','smooth'].map(x=>fs.readFileSync(path.join(__dirname,x+'.js'),'utf8')).join('\n')+';return {Smooth,Surgery,Crossings}')();
const mesh=(p,f)=>({p:Float32Array.from(p),f:Uint32Array.from(f)});
const normal=(p,a,b,c)=>{
  a*=3;b*=3;c*=3;
  const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
  const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
  return [y*w-z*v,z*u-x*w,x*v-y*u];
};
function check(a,opt){
  const source=mesh(a.p,a.f);
  const {m:b,info}=Smooth.run(a,opt);
  assert.deepEqual(source,a);
  assert.notEqual(a.f,b.f); assert.notEqual(a.p,b.p);
  assert.deepEqual(a.f,b.f);
  assert.deepEqual(Surgery.audit(a),Surgery.audit(b));
  assert.equal(Crossings.check(a).crossings,info.crossings);
  assert.equal(Crossings.check(b).crossings,info.crossings);
  let max=0,sum=0,moved=0;
  for(let i=0;i<a.p.length;i+=3){
    const d=Math.hypot(a.p[i]-b.p[i],a.p[i+1]-b.p[i+1],a.p[i+2]-b.p[i+2]);
    max=Math.max(max,d);sum+=d*d;moved+=d>0;
  }
  assert.equal(max,info.max);assert.equal(moved,info.moved);
  assert.ok(max<=info.limit);
  assert.ok(Math.abs(Math.sqrt(sum/(a.p.length/3))-info.rms)<1e-12);
  const {f}=a;
  for(let j=0;j<f.length;j+=3){
    const u=normal(a.p,f[j],f[j+1],f[j+2]),v=normal(b.p,f[j],f[j+1],f[j+2]);
    const dot=u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
    assert.ok(dot>=.1*(u[0]**2+u[1]**2+u[2]**2));
  }
  return {b,info};
}
function grid(nx,ny,point,wrap=false) {
  const p=[],f=[];
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    p.push(...point(i,j));
    if(j+1<ny&&(i+1<nx||wrap)){
      let a=j*nx+i,b=j*nx+(i+1)%nx;
      f.push(a,b,a+nx,b,b+nx,a+nx);
    }
  }
  return mesh(p,f);
}
let seed=61;
function noise(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed/4294967296-.5)*.07}
const side=41;
const plane=grid(side,side,(i,j)=>[.34*i,.34*j,noise()]);
const {b:smooth,info}=check(plane);
assert.deepEqual(smooth,Smooth.run(plane).m);
let sumA=0,sumB=0,n=0;
for(let j=0;j<side;j++)for(let i=0;i<side;i++){
  const id=(j*side+i)*3;
  if(j===0||i===0||j===side-1||i===side-1)assert.deepEqual(smooth.p.subarray(id,id+3),plane.p.subarray(id,id+3));
  else{sumA+=plane.p[id+2]**2;sumB+=smooth.p[id+2]**2;n++}
}
assert.ok(sumB/sumA<.5);
console.log('Noisy plane, interior Z RMS (mm)',Math.sqrt(sumA/n),'->',Math.sqrt(sumB/n));
assert.ok(info.max<=.08);
const tiny=check(plane,{passes:8,limit:.001});
assert.ok(tiny.info.limited>0&&tiny.info.max<=.001);
const far=grid(11,11,(i,j)=>[100000+i,100000+j,100000+noise()]);
assert.ok(check(far,{limit:.00001}).info.max<=.00001);
const fold=grid(23,23,(i,j)=>[Math.min(i,11),j,Math.max(0,i-11)+noise()]);
const rolled=check(fold).b;
for(let j=0;j<23;j++) {
  const a=(23*j+11)*3;
  assert.deepEqual(fold.p.subarray(a,a+3),rolled.p.subarray(a,a+3));
}
const cylinder=grid(120,30,(i,j)=>[10*Math.cos(i*Math.PI/60),10*Math.sin(i*Math.PI/60),.5*j],true);
const rb=check(cylinder).b;
let dr=0,ct=0;
for(let i=360*8;i<360*22;i+=3){dr+=Math.hypot(rb.p[i],rb.p[i+1])-10;ct++}
assert.ok(Math.abs(dr/ct)<.0001);
console.log('Radius change at center of 10 mm cylinder (mm)',dr/ct);
const cube=mesh([-1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1],
 [0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]);
assert.deepEqual(check(cube).b,cube);
const damaged=mesh([...plane.p], [...plane.f,700,701,902,22,22,22]);
const dm=check(damaged).b;
for(const i of [22,700,701])assert.deepEqual(dm.p.slice(3*i,3*i+3),damaged.p.slice(3*i,3*i+3));
assert.throws(()=>Smooth.run(mesh([0,0,0],[])));
assert.throws(()=>Smooth.run(mesh([0,0,0],[0,1,2])));
assert.throws(()=>Smooth.run(mesh([NaN,0,0],[0,0,0])));
for(const opt of [{passes:0},{passes:9},{passes:1.5},{angle:0},{angle:180},{limit:NaN},{limit:0},{limit:Infinity}]){
  assert.throws(()=>Smooth.run(cube,opt));
}
console.log('PASS: deterministic noise reduction, cylinder, edge and boundary locks, topology, movement limits and input validation.');
