'use strict';
// From the repository root: python3 build.py && node tests/cloud-bracket.cjs
// Test the packaged worker. Only shuffled XYZ samples enter the mesher.
// All dimensions are in mm. No scanner data or external dependencies are used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const engine = read('Scanbench.html').match(/<script type="text\/plain" id="worker">([\s\S]*?)<\/script>/);
assert.ok(engine,'Build Scanbench.html before testing');
const work = new Function(engine[1]+'\nreturn work;')();
const ref = new Function(read('src/demo.js')+'\nreturn demoMesh(false);')();

const point = (m,i) => [m.p[3*i],m.p[3*i+1],m.p[3*i+2]];
const points = m => Array.from({length:m.p.length/3},(_,i)=>point(m,i));
const cloud = a => ({p:new Float64Array(a.flat()),f:new Uint32Array()});
const rng = seed => () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const rnd = n => +n.toFixed(4);
const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

function shuffled(xyz) {
  const r=rng(701),a=xyz.slice();
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(r()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

// Choose faces by area, then sample uniformly inside each selected triangle.
function areas(m) {
  const cum=[];
  let total=0;
  for(let i=0;i<m.f.length;i+=3){
    const a=point(m,m.f[i]),b=point(m,m.f[i+1]),c=point(m,m.f[i+2]);
    const [x,y,z]=b.map((v,k)=>v-a[k]),[u,v,w]=c.map((q,k)=>q-a[k]);
    total+=.5*Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u);
    cum.push(total);
  }
  function sample(r){
    let lo=0,hi=cum.length-1;
    const k=r()*total;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(cum[mid]<k)lo=mid+1;
      else hi=mid;
    }
    let u=r(),v=r();
    if(u+v>1){u=1-u;v=1-v}
    const a=point(m,m.f[3*lo]),b=point(m,m.f[3*lo+1]),c=point(m,m.f[3*lo+2]);
    return a.map((x,i)=>x*(1-u-v)+b[i]*u+c[i]*v);
  }
  return {total,sample};
}

const truth=areas(ref),rc=rng(13032);
const holdout=cloud(Array.from({length:25000},()=>truth.sample(rc)));

// Rejection sampling with 1 mm minimum separation across the entire bracket.
function sampleBracket(){
  const r=rng(99),cells=new Map(),pts=[],key=(x,y,z)=>(x*65536+y)*65536+z;
  next:for(let t=0;t<12*truth.total;t++){
    const p=truth.sample(r),[x,y,z]=p.map(Math.floor);
    for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=z-1;k<=z+1;k++)
      for(const q of cells.get(key(i,j,k))||[])if(dist(p,q)<1)continue next;
    const h=key(x,y,z);
    if(!cells.has(h))cells.set(h,[]);
    cells.get(h).push(p);
    pts.push(p);
  }
  return pts;
}

// Probe the central 75% of each passage radius with vertical rays. This
// detects a cap but cannot establish exact bore diameter or wall coverage.
const gauges=[[-47,14,5.4],[-26,-16,4.5],[-28,17.5,2.55],[28,17.5,2.55],
              [26,-16,4.5],[47,14,5.4],[0,17.5,4,14.5]];
function rays(m,gs){
  const tri=[];
  for(let i=0;i<m.f.length;i+=3){
    const [x,y]=point(m,m.f[i]),[u,v]=point(m,m.f[i+1]),[a,b]=point(m,m.f[i+2]);
    const det=(u-x)*(b-y)-(a-x)*(v-y);
    if(Math.abs(det)<1e-12)continue;
    tri.push([Math.min(x,a,u),Math.max(x,a,u),Math.min(y,v,b),Math.max(y,v,b),x,y,u-x,v-y,a-x,b-y,det]);
  }
  function hit(X,Y){
    for(const t of tri){
      if(X<t[0]||X>t[1]||Y<t[2]||Y>t[3])continue;
      const dx=X-t[4],dy=Y-t[5],l=(dx*t[9]-dy*t[8])/t[10],r=(dy*t[6]-dx*t[7])/t[10];
      if(l>=-1e-9&&r>=-1e-9&&l+r<=1+1e-9)return true;
    }
    return false;
  }
  let n=0,blocked=0,clear=0;
  for(const [x,y,r,h=0] of gs){
    let contact=false;
    for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
      const dx=(h+.75*r)*i/6,dy=.75*r*j/6;
      if(Math.hypot(Math.max(0,Math.abs(dx)-h),dy)>.75*r+1e-8)continue;
      n++;
      if(hit(x+dx,y+dy)){blocked++;contact=true}
    }
    if(!contact)clear++;
  }
  return {gaugesClear:clear,rays:n,blocked};
}

function deviation(samples,m){
  const {info:d}=work({op:'compare',a:samples,b:m,opt:{tol:.25}});
  return {within_025_pct:rnd(d.within*100),p95_mm:rnd(d.p95),max_mm:rnd(d.max)};
}

function bracket(m){
  const out=areas(m),r=rng(151),sample=cloud(Array.from({length:10000},()=>out.sample(r)));
  const walls=[];
  // Probe six bore walls and the straight slot walls at three heights.
  for(const [x,y,r,h] of gauges)for(const z of [3,5,7])for(let i=0;i<48;i++){
    const t=i*Math.PI/24;
    walls.push(h?[h*(2*(i%24)/23-1),y+(i<24?-r:r),z]:[x+r*Math.cos(t),y+r*Math.sin(t),z]);
  }
  return {...rays(m,gauges),area_pct:rnd(100*out.total/truth.total),
    referenceToOutput:deviation(holdout,m),wallToOutput:deviation(cloud(walls),m),
    outputToReference:deviation(sample,ref)};
}

function summary(m){
  assert(m.f.length&&m.f.length%3===0&&m.p.length%3===0&&m.p.every(Number.isFinite));
  const n=m.p.length/3;
  assert(m.f.every(i=>Number.isInteger(i)&&i>=0&&i<n));
  const links=new Map();
  let max=0;
  for(let i=0;i<m.f.length;i++){
    const a=m.f[i],b=m.f[i%3===2?i-2:i+1],k=Math.min(a,b)*n+Math.max(a,b);
    links.set(k,1+(links.get(k)||0));
    max=Math.max(max,dist(point(m,a),point(m,b)));
  }
  const boundary=[...links.values()].filter(c=>c===1).length;
  const audit=work({op:'audit',a:m,opt:{}}).info;
  assert.equal(boundary,audit.boundary);
  assert.equal(new Set(m.f).size,n,'Unreferenced vertex in output');
  return {vertices:n,triangles:m.f.length/3,...audit,euler:n-links.size+m.f.length/3,maxEdge:rnd(max)};
}

function plane(drop=0){
  const a=[];
  for(let i=-16;i<=16;i++)for(let j=-14;j<=14;j++)if(Math.hypot(i,j)>=drop)a.push([i,j,0]);
  return a;
}
function sheet(m){
  let bridges=0;
  for(let i=0;i<m.f.length;i+=3){
    const z=[0,1,2].map(k=>m.p[3*m.f[i+k]+2]);
    if(Math.max(...z)-Math.min(...z)>.1)bridges++;
  }
  return {bridges,area_pct:rnd(100*areas(m).total/(2*32*28))};
}

function run(name,xyz,evaluate,check){
  const input=cloud(shuffled(xyz)),copy=input.p.slice();
  const {m,info}=work({op:'meshCloud',a:input,opt:{maxEdge:0}});
  assert.deepEqual(input.p,copy);
  assert.equal(input.f.length,0);
  const result={name,n:xyz.length,...summary(m),...evaluate(m)};
  console.log(JSON.stringify(result));
  for(const key of ['nonmanifold','degenerate','inconsistent','crossings','blocked']){
    if(key in result)assert.equal(result[key],0,name+' '+key);
  }
  assert(result.maxEdge<=info.maxEdge+.0001,name+' exceeded the edge limit');
  check(result);
}

// Sanity checks on the original geometry and a deliberately blocked opening.
const control={name:'reference',...summary(ref),...bracket(ref)};
assert.equal(control.gaugesClear,7);
assert.equal(control.rays,819);
assert.equal(control.referenceToOutput.within_025_pct,100);
assert.equal(rays({p:[-9,-9,0,9,-9,0,0,10,0],f:[0,1,2]},[[0,0,1]]).gaugesClear,0);
console.log(JSON.stringify(control));

run('hole',plane(5),m=>rays(m,[[0,0,5]]),d=>{
  assert.equal(d.components,1);
  assert.equal(d.euler,0);
  assert.equal(d.gaugesClear,1);
});
for(const gap of [2.6,1.1,.6]){
  run('sheets'+gap,[...plane(),...plane().map(([x,y])=>[x,y,gap])],sheet,d=>{
    assert.equal(d.bridges,0,'A triangle joined separate layers');
    assert.equal(d.components,2);
    assert.equal(d.euler,2);
    assert(Math.abs(d.area_pct-100)<1);
  });
}

const cyl=[];
for(let i=0;i<64;i++)for(let j=0;j<=20;j++){
  const t=2*Math.PI*(i+.5*(j%2))/64;
  cyl.push([10*Math.cos(t),10*Math.sin(t),j]);
}
run('cylinder',cyl,m=>({...rays(m,[[0,0,10]]),area_pct:rnd(100*areas(m).total/(400*Math.PI))}),d=>{
  assert.equal(d.gaugesClear,1);
  assert.equal(d.boundary,128); // Two rims of 64 edges each.
  assert.equal(d.components,1);
  assert.equal(d.euler,0);
  assert(Math.abs(d.area_pct-100)<1);
});

const sphere=Array.from({length:1600},(_,i)=>{
  const c=(i+.5)/800-1,a=10*Math.sqrt(1-c*c),t=i*Math.PI*(3-Math.sqrt(5));
  return [a*Math.sin(t),a*Math.cos(t),10*c];
});
run('sphere',sphere,m=>({area_pct:rnd(100*areas(m).total/(400*Math.PI))}),d=>{
  assert.equal(d.boundary,0);
  assert.equal(d.components,1);
  assert.equal(d.euler,2);
  assert(Math.abs(d.area_pct-100)<1);
});

// The raw CAD vertices cluster at edges. Dropping the triangles alone leaves
// broad regions unsupported. Clear rays alone would give a misleading pass.
run('raw',points(ref),bracket,d=>{
  assert.equal(d.gaugesClear,7);
  assert(d.boundary>0);
  assert(d.referenceToOutput.within_025_pct<50,'Sparse CAD control unexpectedly covered the reference');
});

function checkDense(d){
  assert.equal(d.gaugesClear,7);
  assert.equal(d.rays,819);
  assert(d.referenceToOutput.within_025_pct>90,d.name+' lost reference surface coverage');
  assert(d.wallToOutput.within_025_pct>90,d.name+' lost passage walls');
  assert(d.outputToReference.within_025_pct>90,d.name+' created unsupported surfaces');
}
const dense=sampleBracket();
function diagnostic(name,rows){
  const {info}=work({op:'analyzeCloud',a:cloud(shuffled(rows)),opt:{}});
  console.log(JSON.stringify({diagnostic:name,...info}));
  assert.equal(info.recommendation,'surface');
}
diagnostic('even',dense);
run('even',dense,bracket,checkDense);
const noise=rng(765);
// Delete an 8 mm disk on the upper surface and add ±0.03 mm noise per axis.
const noisy=dense.filter(([x,y,z])=>z<13.5||Math.hypot(x+35,y-7)>4).map(q=>q.map(x=>x+(noise()-.5)*.06));
diagnostic('dropout',noisy);
run('dropout',noisy,m=>({
  ...bracket(m),gap_mm:rnd(work({op:'compare',a:cloud([[-35,7,14]]),b:m,opt:{}}).values[0])
}),d=>{
  checkDense(d);
  assert(d.gap_mm>2,'Missing patch center was covered');
});
