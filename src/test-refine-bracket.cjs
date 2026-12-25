'use strict';
// Measure the downloadable worker's output independently of its preview metadata.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const code=read('../Scanbench.html').match(/<script type="text\/plain" id="worker">([\s\S]*?)<\/script>/)[1];
const work=new Function(code+'\nreturn work;')();
const demoMesh=new Function(read('demo.js')+'\nreturn demoMesh;')();
const mm=1e-5, crease=40;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>a.map((x,k)=>x-b[k]);

function inspect(m,passages){
  assert.deepEqual(work({op:'audit',a:m}).info,
    {boundary:0,nonmanifold:0,degenerate:0,components:1,inconsistent:0,crossings:0});
  const {p,f}=m,n=p.length/3;
  const pts=Array.from({length:n},(_,i)=>[p[3*i],p[3*i+1],p[3*i+2]]);
  const byPoint=new Map(pts.map((v,i)=>[v.join(','),i]));
  assert.equal(byPoint.size,n,'coincident vertices');
  const edges=new Map(),sharp=[],adj=pts.map(()=>[]);
  const turn=new Uint32Array(f.length),next=i=>i%3===2?i-2:i+1;
  for(let j=0;j<f.length;j+=3){
    const [a,b,c]=[f[j],f[j+1],f[j+2]];
    const [x,y,z]=sub(pts[b],pts[a]),[u,v,w]=sub(pts[c],pts[a]);
    const raw=[y*w-z*v,z*u-x*w,x*v-y*u],len=Math.hypot(...raw);
    assert.ok(len>0 && Number.isFinite(len));
    const normal=raw.map(q=>q/len);
    for(let h=j;h<j+3;h++){
      const i=f[h],k=f[next(h)];
      const key=Math.min(i,k)*n+Math.max(i,k);
      if(!edges.has(key)){edges.set(key,{h,normal});continue;}
      const prev=edges.get(key);
      assert.ok(prev && f[prev.h]===k,'third face or inconsistent winding');
      turn[h]=next(prev.h);turn[prev.h]=next(h);
      edges.set(key,null);
      const angle=Math.acos(Math.max(-1,Math.min(1,dot(prev.normal,normal))))*180/Math.PI;
      if(angle>=crease){
        sharp.push([i,k,angle]);
        adj[i].push([k,angle]);adj[k].push([i,angle]);
      }
    }
  }
  assert.equal(edges.size*2,f.length,'open edge');
  // Every used vertex must have exactly one closed fan of incident faces.
  const visited=new Uint8Array(f.length),vertices=new Set();
  for(let h=0;h<f.length;h++)if(!visited[h]){
    assert.ok(!vertices.has(f[h]),'disconnected face fans');
    vertices.add(f[h]);
    let i=h;
    do{visited[i]=1;i=turn[i];}while(!visited[i]);
    assert.equal(i,h,'open face fan');
  }
  assert.equal(vertices.size,n,'unused vertices');
  assert.equal(n-edges.size+f.length/3,2-2*passages,'Euler characteristic');
  return {pts,byPoint,sharp,adj};
}

// A subdivision may replace one original crease with several sharp edges.
// Require the same endpoints and a connected, forward path along the segment.
function verifyCreases(src,dst){
  let maxAngleDelta=0,maxOffset=0;
  for(const [a,b,angle] of src.sharp){
    const A=src.pts[a],B=src.pts[b],axis=sub(B,A),len2=dot(axis,axis);
    const start=dst.byPoint.get(A.join(',')),end=dst.byPoint.get(B.join(','));
    assert.ok(start!==undefined && end!==undefined,'sharp endpoint moved');
    const todo=[[start,0]],seen=new Set([start]);
    while(todo.length && !seen.has(end)){
      const [v,from]=todo.pop();
      for(const [w,theta] of dst.adj[v]){
        if(seen.has(w))continue;
        const d=sub(dst.pts[w],A),t=dot(axis,d)/len2;
        if(t<=from || t>1)continue;
        const offset=Math.hypot(...d.map((x,k)=>x-axis[k]*t));
        if(offset>mm)continue;
        maxOffset=Math.max(maxOffset,offset);
        maxAngleDelta=Math.max(maxAngleDelta,Math.abs(theta-angle));
        seen.add(w);todo.push([w,t]);
      }
    }
    assert.ok(seen.has(end),'broken or blunted crease '+a+'–'+b);
  }
  return {maxAngleDelta,maxOffset};
}

// Minimum XY distance from a point (bore) or line segment (slot) to all
// projected triangles. This tests a swept volume through the full thickness.
function clearance({p,f},[lo,hi,y]){
  let best=Infinity;
  for(let j=0;j<f.length;j+=3){
    let left=0,right=0;
    for(let k=0;k<3;k++){
      const i=3*f[j+k],b=3*f[j+(k+1)%3],x=p[i],h=p[i+1]-y;
      const u=p[b]-x,v=p[b+1]-p[i+1],d2=u*u+v*v;
      // Endpoint containment catches a cap with no edges near the center.
      left+=Math.sign(-h*u-(lo-x)*v);right+=Math.sign(-h*u-(hi-x)*v);
      if((h>0)!==(p[b+1]>y)){
        const cross=x-u*h/v;
        if(cross>=lo && cross<=hi)return 0;
      }
      const dx=x-Math.max(lo,Math.min(x,hi));
      best=Math.min(best,dx*dx+h*h);
      if(d2)for(const target of [lo,hi]){
        const t=Math.max(0,Math.min(1,((target-x)*u-h*v)/d2));
        best=Math.min(best,(x+t*u-target)**2+(h+t*v)**2);
      }
    }
    if(Math.abs(left)===3||Math.abs(right)===3)return 0;
  }
  return Math.sqrt(best);
}

// Negative controls for a filled opening and a thin web crossing a slot.
assert.equal(clearance({p:[-4,-4,0,4,-4,0,0,4,0],f:[0,1,2]},[0,0,0]),0);
assert.equal(clearance({p:[0,-4,0,0,4,0,0,4,1],f:[0,1,2]},[-3,3,0]),0);

for(const broken of [false,true]){
  const label=broken?'startup':'intact',original=demoMesh(broken);
  const gauges=[[-14.5,14.5,17.5,4],[-28,-28,17.5,2.55],[28,28,17.5,2.55],
                [-47,-47,14,5.4],[-26,-26,-16,4.5]];
  if(!broken)gauges.push([47,47,14,5.4],[26,26,-16,4.5]);
  const src=inspect(original,gauges.length);
  assert.equal(src.sharp.length,broken?1343:1744);
  const radii=gauges.map(g=>clearance(original,g));
  // The original bores have 48 sides and the slot ends use half that many.
  radii.forEach((r,i)=>assert.ok(Math.abs(r-gauges[i][3]*Math.cos(Math.PI/48))<mm));
  for(const op of ['denoise','subdivide','adaptive']){
    const a=demoMesh(broken),{m}=work({op,a,opt:{}});
    assert.deepEqual(a,original,'input mutated');
    if(op==='denoise'){
      assert.deepEqual(m.f,a.f);
      assert.equal(m.p.length,a.p.length);
      assert.notDeepEqual(m.p,a.p);
    }
    if(op==='subdivide')assert.equal(m.f.length,4*a.f.length);
    if(op==='adaptive')assert.ok(m.f.length>a.f.length && m.f.length<4*a.f.length);
    const dst=inspect(m,gauges.length),{maxAngleDelta,maxOffset}=verifyCreases(src,dst);
    const delta=Math.max(...gauges.map((g,i)=>Math.abs(clearance(m,g)-radii[i])));
    assert.ok(delta<mm,'changed passage clearance by '+delta+' mm');
    console.log('PASS',label,op,'vertices',a.p.length/3,'→',m.p.length/3,'triangles',a.f.length/3,'→',m.f.length/3,
      '| creases',src.sharp.length,'max offset mm',maxOffset.toPrecision(3),'max angle change °',maxAngleDelta.toPrecision(3),
      '| clear passages',gauges.length,'max radius change mm',delta.toPrecision(3));
  }
}

// Denoise needs actual noise to evaluate. Subdivide once to sample the flat
// top face, then perturb only vertices whose entire fan was flat at Z=14 mm.
// Measure vertical error at those same IDs, including any locked samples.
const dense=work({op:'subdivide',a:demoMesh(false)}).m;
const interior=new Set(dense.f);
for(let i=0;i<dense.f.length;i+=3){
  const tri=dense.f.subarray(i,i+3);
  if(tri.some(v=>dense.p[v*3+2]!==14))for(const v of tri)interior.delete(v);
}
assert.equal(interior.size,544);
function heightRms(p){
  let sum=0;
  for(const v of interior)sum+=(p[3*v+2]-14)**2;
  return Math.sqrt(sum/interior.size);
}
let noisy=0,cleaned=0;
for(let seed=2026;seed<2038;seed++){
  let state=seed;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32);
  const a={p:dense.p.slice(),f:dense.f};
  for(const v of interior)a.p[3*v+2]+=.1*(random()-.5);
  const {m,info}=work({op:'denoise',a});
  assert.deepEqual(m.f,a.f);
  assert.equal(info.worse,false);
  assert.ok(info.max<=.08 && heightRms(m.p)<heightRms(a.p));
  noisy+=heightRms(a.p);cleaned+=heightRms(m.p);
}
console.log('PASS mean top-face RMS over 12 noisy inputs (mm)',noisy/12,'→',cleaned/12);
