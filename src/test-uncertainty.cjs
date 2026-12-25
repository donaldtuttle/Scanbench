'use strict';
// Exercise both discovery and the direct fill command in the downloadable worker.
// Generate observations locally. The worker receives only indexed triangle meshes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const code=read('../Scanbench.html').match(/<script type="text\/plain" id="worker">([\s\S]*?)<\/script>/)[1];
const work=new Function(code+'\nreturn work;')();
const {demoMesh,repairDemo}=new Function(read('demo.js')+'\n'+read('repairDemo.js')+
                                       '\nreturn {demoMesh,repairDemo};')();
const scan=a=>work({op:'holes',a}).info;
const fill=(a,ids)=>work({op:'fillHoles',a,opt:{ids}});
const mesh=(p,f)=>({p:Float32Array.from(p),f:Uint32Array.from(f)});

// All masks are applied in demo.js coordinates (mm), before changing pose.
// Drop orphan vertices too. A hidden pocket floor must leave no clues in p.
function remove({p,f},predicate,count) {
  const keep=[];
  for(let i=0;i<f.length;i+=3){
    const tri=[f[i],f[i+1],f[i+2]];
    if(!predicate(tri.map(v=>p.subarray(3*v,3*v+3))))keep.push(...tri);
  }
  assert.equal((f.length-keep.length)/3,count,'unexpected number of missing triangles');
  const ids=[...new Set(keep)].sort((a,b)=>a-b);
  const index=new Map(ids.map((v,i)=>[v,i]));
  return mesh(ids.flatMap(v=>[p[3*v],p[3*v+1],p[3*v+2]]),keep.map(v=>index.get(v)));
}

// Left small bore has a 2.55 mm throat, with chamfers outside this radius.
const inside=tri=>tri.every(([x,y])=>Math.hypot(x+28,y-17.5)<2.55001);
function sector(m,n){
  // n of 48 equal angular intervals, centered on +X. Both triangles in each quad.
  return remove(m,tri=>{
    if(!inside(tri))return false;
    const x=tri.reduce((s,v)=>s+v[0]+28,0),y=tri.reduce((s,v)=>s+v[1]-17.5,0);
    return Math.abs(Math.atan2(y,x))<n*Math.PI/48;
  },2*n);
}
function slot(m){
  // Include both chamfers and the straight band of the center capsule.
  return remove(m,tri=>tri.every(([x,y])=>Math.hypot(Math.max(0,Math.abs(x)-14.5),y-17.5)<5.15001)
                    && tri.some(v=>v[2]!==tri[0][2]),3*52*2);
}
function pose(m,noisy){
  // Two proper rotations, then translation. Optional seeded +/-0.035 mm jitter.
  const out=work({op:'transform',a:m,opt:{R:[.8,-.48,.36,.6,.64,-.48,0,.6,.8],t:[17,-39,12]}}).m;
  let seed=727;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  if(noisy)for(let i=0;i<out.p.length;i++)out.p[i]+=.07*(rnd()-.5);
  return mesh(out.p,out.f);
}

// Make a second, closed original. Two opposing blind pockets end 2 mm apart.
// Extrude the two observed rims inward, then close the new ends with fans.
function blind(open){
  const p=Array.from(open.p),f=Array.from(open.f),copies=new Map();
  for(const loop of scan(open).loops){
    const ids=loop.ids;
    const z=p[3*ids[0]+2]<7?6:8;
    const center=p.push(-28,17.5,z)/3-1;
    for(const i of ids)copies.set(i,p.push(p[3*i],p[3*i+1],z)/3-1);
    ids.forEach((a,i)=>{
      const b=ids[(i+1)%ids.length],u=copies.get(a),v=copies.get(b);
      f.push(a,b,v, a,v,u, u,v,center);
    });
  }
  return mesh(p,f);
}

function pair(m,n,patches=false){
  const {loops,boundary}=scan(m);
  assert.equal(boundary,2*n+(patches?30:0));
  const rims=loops.filter(l=>l.ids.length===n);
  assert.equal(rims.length,2);
  for(const [i,l] of rims.entries()){
    assert.equal(l.rescan?.kind,'paired','opposing passage rims need a rescan');
    assert.equal(l.rescan.mate,rims[1-i].id);
    assert.throws(()=>fill(m,[l.id]),/rescan/i);
  }
  if(patches){
    const gaps=loops.filter(l=>!rims.includes(l));
    assert.deepEqual(gaps.map(l=>l.ids.length).sort((a,b)=>a-b),[12,18]);
    assert.ok(gaps.every(l=>!l.rescan && !l.reason));
    const ids=gaps.map(l=>l.id);
    assert.throws(()=>fill(m,[...ids,rims[0].id]),/rescan/i);
    const fixed=fill(m,ids);
    assert.equal(fixed.info.added,26);
    pair(fixed.m,n);  // Filling the safe subset must preserve the warning.
  }
}

const original=demoMesh(false),practice=repairDemo();
const closed={boundary:0,nonmanifold:0,degenerate:0,components:1,inconsistent:0,crossings:0};
assert.deepEqual(work({op:'audit',a:original}).info,closed);
const normal=scan(practice);
assert.equal(normal.loops.length,2);
assert.ok(normal.loops.every(l=>!l.rescan && !l.reason));
assert.deepEqual(fill(practice,normal.loops.map(l=>l.id)).info.after,closed);

const bare=remove(original,inside,96),pockets=blind(bare);
assert.deepEqual(work({op:'audit',a:pockets}).info,closed);
assert.deepEqual(remove(pockets,inside,288),bare,'different interiors must leave identical observations');
pair(bare,48);
const throat=remove(practice,inside,96);
pair(throat,48,true);
pair(pose(throat,false),48,true);
pair(pose(throat,true),48,true);
pair(slot(practice),52,true);

for(const n of [12,16]){
  const m=sector(original,n);
  for(const a of [m,pose(m,true)]){
    const {loops,boundary}=scan(a);
    assert.equal(boundary,2*n+2);
    assert.equal(loops.length,1);
    assert.ok(['wall','review'].includes(loops[0].rescan?.kind),'partial bore wall needs review');
    assert.throws(()=>fill(a,[loops[0].id]),/rescan/i);
  }
}
// A round mouth needs review even if no corresponding rim was observed.
// A stack of coaxial rims must never pick an arbitrary pair.
function disks(heights){
  const p=[],f=[];
  for(const z of heights){
    const center=p.push(0,0,z)/3-1;
    for(let i=0;i<16;i++){
      const t=Math.PI*i/8;
      p.push(3*Math.cos(t),3*Math.sin(t),z);
      f.push(center,center+i+1,center+(i+1)%16+1);
    }
  }
  return mesh(p,f);
}
for(const [layers,kind] of [[[0],'round'],[[0,3,6],'multiple']]){
  const m=disks(layers),data=scan(m);
  assert.equal(data.loops.length,layers.length);
  for(const rim of data.loops){
    assert.equal(rim.rescan.kind,kind);
    assert.equal(rim.rescan.mate,undefined);
    assert.throws(()=>fill(m,[rim.id]),/rescan/i);
  }
}

// Open triangles touching at a single point cannot be traced as isolated rims.
const torn=mesh([0,0,0,1,0,0,0,1,0,-1,0,0,0,-1,0],[0,1,2,0,3,4]);
const t=scan(torn);
assert.equal(t.blocked,6);
assert.equal(t.loops.length,0);
assert.equal(t.junctions.length,1);
assert.equal(t.junctions[0].segments.length,12);
assert.equal(t.junctions[0].kind,'junction');
assert.deepEqual(t.junctions[0].at,[0,0,0]);
console.log('PASS • bore, slot, blind pockets, partial wall, multiple candidates, round rim, junction, pose, noise and selective fill');
