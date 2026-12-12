// node test-surface.cjs [reference.stl query.stl]
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const load=name=>Function(fs.readFileSync(__dirname+'/'+name+'.js','utf8')+';return '+name[0].toUpperCase()+name.slice(1)+';')();
const Surface=load('surface');
const approx=(x,y,tol=1e-10)=>assert.ok(Math.abs(x-y)<=tol*Math.max(1,Math.abs(y)),x+' vs '+y);
const mesh=(points,faces=[])=>({p:Float64Array.from(points.flat()),f:Uint32Array.from(faces.flat())});
const tri=mesh([[0,0,0],[4,0,0],[0,4,0]],[[0,1,2]]),tree=Surface.build(tri);
assert.equal(tree.kind,'triangles');
assert.deepEqual(tree.nearest(1,1,3),{x:1,y:1,z:0,d2:9,face:0});
assert.deepEqual(tree.nearest(3,3,0,2),{x:2,y:2,z:0,d2:2,face:0});
assert.deepEqual(tree.nearest(0,4,0,0),{x:0,y:4,z:0,d2:0,face:0});
assert.deepEqual(tree.nearest(-3,-4,0),{x:0,y:0,z:0,d2:25,face:0});
assert.deepEqual(tree.nearest(3,3,0,1.99),null);
assert.equal(tree.nearest(1,1,0,0).d2,0);
const result=Surface.compare(mesh([[1,1,1],[1,1,0],[1,1,-3],[1,1,2]]),tri,{tol:1});
assert.deepEqual(result.values,Float32Array.of(1,0,3,2));
assert.equal(result.info.kind,'triangles');
assert.equal(result.info.n,4);assert.equal(result.info.max,3);
approx(result.info.mean,1.5);approx(result.info.rms,Math.sqrt(3.5));
approx(result.info.p50,1.5);approx(result.info.p95,2.85);approx(result.info.within,.5);
assert.equal(result.info.vertices,4);assert.equal(result.info.centroids,0);
assert.equal(result.centers,undefined);
// A cap with exactly matching corner vertices but no matching interior.
const cap=mesh([[0,0,0],[3,0,0],[0,3,0]],[[0,1,2]]);
const report=Surface.compare(cap,{p:cap.p},{centroids:true,tol:1});
assert.deepEqual(report.values,new Float32Array(3));
assert.deepEqual(report.centers,Float32Array.of(Math.SQRT2));
assert.equal(report.info.vertices,3);assert.equal(report.info.centroids,1);
assert.equal(report.info.n,4);assert.equal(report.info.kind,'points');
approx(report.info.max,Math.SQRT2);approx(report.info.within,.75);
approx(report.info.p50,0);approx(report.info.p95,Math.fround(Math.SQRT2)*.85);
approx(report.info.rms,Math.SQRT1_2);approx(report.info.mean,Math.SQRT2/4);
assert.equal(Surface.compare(cap,tri,{centroids:true}).info.max,0);
assert.equal(Surface.compare({p:cap.p},tri,{centroids:true}).centers.length,0);
assert.throws(()=>Surface.compare({p:cap.p,f:[1,2,99]},tri,{centroids:true}));
const line=mesh([[0,0,0],[3,0,0],[1,0,0]],[[0,1,2],[1,1,1]]);
assert.deepEqual(Surface.build(line).nearest(2,2,0),{x:2,y:0,z:0,d2:4,face:0});
const thin=mesh([[0,0,0],[1000,0,0],[1000,1e-11,0]],[[0,1,2]]);
assert.equal(Surface.build(thin).nearest(500,2e-12,0).d2,0);
const cloud=Surface.build({p:tri.p});
assert.equal(cloud.kind,'points');
assert.deepEqual(cloud.nearest(1,1,3),{x:0,y:0,z:0,d2:11,face:-1});
assert.equal(Surface.compare(mesh([[1,1,0]]),{p:tri.p}).info.kind,'points');
assert.throws(()=>Surface.build({p:[NaN,0,0]}));
assert.throws(()=>Surface.build({p:[0,0,0],f:[0,1,2]}));
assert.throws(()=>Surface.build({p:[0,0,0],f:[.25,0,0]}));
assert.throws(()=>Surface.build({p:[0,0,0],f:[0,0]}));
assert.throws(()=>Surface.compare({p:[]},tri));
assert.throws(()=>Surface.compare(tri,tri,{tol:-1}));
assert.throws(()=>tree.nearest(1,1,Infinity));
assert.throws(()=>tree.nearest(1,1,0,NaN));
console.log('PASS • optional center samples, analytic face, edge, vertex, degenerate, bounded queries, points, statistics and invalid inputs.');

// Independent brute-force test. Build an orthonormal frame for each face,
// then use 2D containment and nearest projected points on the three edges.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,s)=>a.map(x=>x*s);
const unit=a=>scale(a,1/Math.hypot(...a));
function brute([a,b,c]) {
  const x=unit(sub(b,a)),dz=sub(c,a),y=unit(sub(dz,scale(x,dot(x,dz))));
  const width=Math.hypot(...sub(b,a)),offset=dot(x,dz),height=dot(y,dz);
  const edges=[[a,b],[b,c],[c,a]].map(([start,end])=>{
    const d=sub(end,start),length=Math.hypot(...d),direction=unit(d);
    return pt=>{
      const v=sub(pt,start),t=Math.min(length,Math.max(0,dot(v,direction)));
      const r=sub(v,scale(direction,t));return dot(r,r);
    };
  });
  return q=>{
    const t=sub(q,a),u=dot(t,x),v=dot(t,y);
    const left=offset*v/height,right=left+width*(1-v/height);
    if (v>=0 && v<=height && u>=left && u<=right) {
      const r=sub(sub(t,scale(x,u)),scale(y,v));return dot(r,r);
    }
    return Math.min(...edges.map(edge=>edge(q)));
  };
}
let seed=103;
function point(){return Array.from({length:3},()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296-.5)*70);}
for (const n of [1,8,9,16,17,32,33,257]) {
  const tris=Array.from({length:n},()=>[point(),point(),point()]);
  const ref=mesh(tris.flat(),Array.from({length:n*3},(_,j)=>j));
  const original={p:ref.p.slice(),f:ref.f.slice()},search=Surface.build(ref),all=tris.map(brute);
  const points=tris.flat(),cloudTree=Surface.build(mesh(points));
  for (let j=0;j<200;j++) {
    const q=point(),hit=search.nearest(...q),truth=Math.min(...all.map(fn=>fn(q)));
    approx(hit.d2,truth);approx(all[hit.face](q),truth);
    const v=[hit.x,hit.y,hit.z];
    approx(all[hit.face](v),0);approx(dot(sub(q,v),sub(q,v)),truth);
    const d=Math.min(...points.map(p=>dot(sub(q,p),sub(q,p))));
    approx(cloudTree.nearest(...q).d2,d);
    assert.equal(search.nearest(...q,hit.d2).d2,hit.d2);
    assert.equal(search.nearest(...q,hit.d2*.999),null);
  }
  assert.deepEqual(ref,original);
}
const same=mesh(Array.from({length:10000},()=>[1,2,3]));
assert.equal(Surface.build(same).nearest(1,2,3,0).d2,0);
console.log('PASS • 1,600 random triangle and 1,600 random cloud queries vs brute force, reference immutability and 10k coincident points.');

if (process.argv[2] && process.argv[3]) {
  const formats=load('formats');
  const [a,b]=process.argv.slice(2,4).map(name=>formats.parse(fs.readFileSync(name),name));
  for (const [label,q,r] of [['Query to reference',b,a],['Reference to query',a,b],['Self',a,a]]) {
    console.time(label);
    const {info,values,centers}=Surface.compare(q,r,{tol:.25,centroids:true});
    console.timeEnd(label);console.log(info);
    assert.equal(values.length,q.p.length/3);
    assert.ok(values.every(Number.isFinite));
    assert.equal(centers.length,q.f.length/3);
    assert.equal(info.n,values.length+centers.length);
    assert.ok(centers.every(Number.isFinite));
    if (q===r) assert.ok(info.max<1e-7);
  }
}
