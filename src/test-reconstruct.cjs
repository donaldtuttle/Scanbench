'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const moduleOf=(file,name)=>new Function(fs.readFileSync(__dirname+'/'+file+'.js','utf8')+';return '+name)();
const R=moduleOf('reconstruct','Reconstruct'),audit=moduleOf('surgery','Surgery').audit;
const check=moduleOf('crossings','Crossings').check;
let state=1225;
function noise(){return (((state=Math.imul(state,1664525)+1013904223)>>>0)/4294967296)-.5}
function build(parts){
  const xyz=[],idx=[],edges=new Set();
  for(const {point,reverse=false,nx=40,ny=48} of parts){
    const start=xyz.length/3;
    for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++){
      const a=start+i*(ny+1)+j,b=a+1,c=a+ny+1,d=c+1;
      xyz.push(...point(i/nx,j/ny));
      if(!i||!j||i===nx||j===ny)edges.add(a);
      if(i<nx&&j<ny)idx.push(...(reverse?[a,d,c,a,b,d]:[a,c,d,a,d,b]));
    }
  }
  return {p:new Float32Array(xyz), f:new Uint32Array(idx),edges};
}
function closest(m,q){
  let best=Infinity,id;
  for(let i=0;i<m.p.length;i+=3){
    const d=(m.p[i]-q[0])**2+(m.p[i+1]-q[1])**2+(m.p[i+2]-q[2])**2;
    if(d<best){best=d;id=i}
  }
  return Array.from(m.p.slice(id,id+3));
}
function run(mesh,opts){
  const p=mesh.p.slice(),f=mesh.f.slice();
  const {m,info}=R.run(mesh,opts);
  assert.deepEqual(mesh.p,p);assert.deepEqual(mesh.f,f);
  assert.deepEqual(m.f,mesh.f);assert.notEqual(m.f,mesh.f);
  assert.equal(m.p.length,p.length);assert.notEqual(m.p,mesh.p);
  assert.deepEqual(audit(m),audit(mesh));
  let moved=0,max=0,sum=0;
  for(let i=0;i<p.length;i+=3){
    const d=Math.hypot(m.p[i]-p[i],m.p[i+1]-p[i+1],m.p[i+2]-p[i+2]);
    assert.ok(Number.isFinite(d)&&d<=(opts.limit??.15));
    if(d>0){
      assert.ok(!mesh.edges?.has(i/3),'An open edge moved.');
      moved++;max=Math.max(max,d);sum+=d*d;
      if(opts.reach){
        if(opts.type==='fillet')assert.ok(Math.abs(p[i+opts.axis]-opts.points[1][opts.axis])<=opts.reach);
        else assert.ok(opts.points.some(q=>Math.hypot(p[i]-q[0],p[i+1]-q[1],p[i+2]-q[2])<=opts.reach));
      }
    }
  }
  assert.equal(moved,info.moved);assert.ok(moved>0&&moved<=info.selected);assert.equal(max,info.max);
  assert.ok(Math.abs(Math.sqrt(sum/moved)-info.rms)<1e-10);
  assert.ok(info.after<info.before);
  assert.equal(check(m).crossings,0);
  return {m,info};
}
const oriented=([x,y,z])=>[15+.6*x-.64*y+.48*z,-27+.8*x+.48*y-.36*z,3+.6*y+.8*z];
const wall=(side=1,slant=.001,reverse=false)=>({
  reverse, point:(u,v)=>oriented([20*u-10,24*v-12,side*(3+slant*(u-.5)*20)+noise()*.085])
});
const pair=build([wall(1,.008),wall(-1,.008,true)]), picks=[1,-1].map(side=>oriented([0,0,side*3]));
const plane=run(pair,{type:'plane',points:[picks[0]],tol:.12,limit:.05,reach:6});
assert.ok(plane.info.after<plane.info.before*.7);
assert.ok(plane.info.moved>260);
const firstEnd=(41*49)*3;
assert.deepEqual(plane.m.p.slice(firstEnd),pair.p.slice(firstEnd));
const parallel=run(pair,{type:'parallel',points:picks,tol:.2,angle:30,limit:.14});
assert.ok(Math.abs(parallel.info.spacing-6)<.01);
assert.ok(parallel.info.normal[0]*.48-parallel.info.normal[1]*.36+parallel.info.normal[2]*.8>.99999);
assert.ok(parallel.info.angleBefore>.7&&parallel.info.angleBefore<1.1);
assert.ok(parallel.info.after<parallel.info.before*.6);
console.log('PASS • noisy rotated plane and parallel walls, 6 mm spacing fit',parallel.info.spacing.toFixed(5));
// Two overlapping, disconnected patches in the same tolerance band. Only the
// picked patch may change, even if both would match the fitted plane.
const layers=build([{point:(u,v)=>[10*u,10*v,.04*noise()]},{point:(u,v)=>[10*u,10*v,.08+.04*noise()]}]);
const local=run(layers,{points:[[5,5,0]],limit:.005});assert.ok(local.info.max<=.005);
assert.deepEqual(local.m.p.slice(firstEnd),layers.p.slice(firstEnd));
console.log('PASS • disconnected layer preserved and 5 µm move cap enforced');
// A right-angle return must remain fixed when the horizontal web is edited.
const crease=build([{point:(u,v)=>u<.5?[20*u,12*v,.0075*Math.sin(150*u+83*v)]:[10,12*v,20*(u-.5)]}]);
const horizontal=run(crease,{points:[[5,6,0]],tol:.1});
assert.deepEqual(horizontal.m.p.slice(20*49*3),crease.p.slice(20*49*3));
console.log('PASS • sharp return and crease line preserved');
for(const axis of [0,1,2]){
  const U=(axis+1)%3,V=(axis+2)%3;
  const arc=(u,v,r=4)=>{
    const q=[],t=(150+90*u)*Math.PI/180;q[axis]=v*16-8;
    q[U]=200+r*Math.cos(t);q[V]=-50+r*Math.sin(t);return q;
  };
  const patch=build([{point:(u,v)=>arc(u,v,4+noise()*.035),reverse:axis===1,nx:33,ny:35}]);
  const points=[arc(.01,.36),arc(.5,.5),arc(.99,.61)];
  const fit=run(patch,{type:'fillet',axis,points,tol:.18,reach:5});
  const rev=run(patch,{type:'fillet',axis,points:points.slice().reverse(),tol:.18,reach:5});
  assert.ok(Math.abs(fit.info.radius-4)<.026);
  assert.ok(Math.abs(fit.info.radius-rev.info.radius)<1e-10);
  assert.ok(fit.info.after<.7*fit.info.before);
  for(let i=axis;i<patch.p.length;i+=3)assert.equal(patch.p[i],fit.m.p[i]);
  console.log('PASS • noisy 4 mm roundover, axis','XYZ'[axis],fit.info.radius.toFixed(5),'mm');
}
const perpendicular=build([{point:(u,v)=>[10*u,10*v,noise()*.02]},{point:(u,v)=>[20+noise()*.02,10*u,10*v]}]);
assert.throws(()=>R.run(perpendicular,{type:'parallel',points:[[5,5,0],[20,5,5]]}),/parallel/);
assert.throws(()=>R.run(pair,{type:'parallel',points:[picks[0],oriented([3,4,3])]}),/overlap|different/);
assert.throws(()=>R.run(pair,{type:'fillet',points:[[0,0,0],[1,1,0],[2,2,0]],axis:2}),/line|distinct/);
for(const o of [{limit:0},{angle:90},{tol:0},{reach:-1},{type:'sphere'},{points:[[NaN,0,0]]},{type:'fillet',axis:3,points:[[0,0,0],[1,0,0],[2,2,1]]}]){
  assert.throws(()=>R.run(pair,{points:[picks[0]],...o}));
}
assert.throws(()=>R.run({p:pair.p,f:[]},{points:[picks[0]]}),/mesh/);
console.log('PASS • invalid inputs, overlapping and perpendicular wall picks rejected');
