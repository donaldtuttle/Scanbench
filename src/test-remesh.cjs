'use strict';
// Verify the packed worker on open, flat, curved and invalid inputs.
const fs=require('node:fs'),assert=require('node:assert/strict');
const page=fs.readFileSync(__dirname+'/../Scanbench.html','utf8');
const [engine]=[...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const work=new Function(engine+';return work;')();
const demoCode=['demo','repairDemo','rescan-ui'].map(n=>fs.readFileSync(__dirname+'/'+n+'.js','utf8')).join('\n');
const {wallDemo,repairDemo}=new Function(demoCode+';return {wallDemo,repairDemo};')();
const mesh=(p,f)=>({p:new Float32Array(p),f:new Uint32Array(f)});
const uniform=(a,opt)=>work({op:'subdivide',a,opt});
const adaptive=(a,opt)=>work({op:'adaptive',a,opt});
const scan=a=>work({op:'holes',a}).info;
const square=mesh([0,0,0,2,0,0,2,2,0,0,2,0],[0,1,2,0,2,3]);
const simple=uniform(square);
assert.equal(simple.m.p.length/3,9,'one shared midpoint');
assert.equal(simple.m.f.length/3,8);
assert.equal(simple.info.now.boundary,8);
assert.deepEqual(scan(simple.m).loops.map(l=>l.ids.length),[8]);
assert.equal(adaptive(square).info.added,0);
const fold=mesh([0,0,0,2,0,0,0,2,0,0,0,2],[0,1,2,1,0,3]);
const folded=adaptive(fold);
assert.equal(folded.info.added,1);
assert.equal(folded.info.now.boundary,4);
assert.equal(folded.m.f.length/3,4);
assert.equal(adaptive(fold,{angle:100}).info.added,0);
assert.equal(adaptive(fold,{minEdge:2.1}).info.added,0);
assert.deepEqual(adaptive(fold),folded);
assert.deepEqual(folded.m.p.subarray(0,fold.p.length),fold.p);
assert.deepEqual([...folded.m.p.slice(-3)],[1,0,0]);
const bad=[
  [mesh([0,0,0],[]),/mesh/i],
  [mesh([0,0,0,1,0,0,2,0,0],[0,1,2]),/degenerate/],
  [mesh(square.p,[0,1,2,2,0,3]),/winding/],
  [mesh(fold.p,[0,1,2,1,0,3,0,1,3]),/nonmanifold/],
  [mesh(square.p,[0,1,9]),/index/],
  [mesh([-2,-2,0,2,-2,0,0,2,0,0,0,-1,0,0,1,1,0,0],[0,1,2,3,4,5]),/crossing/]
];
for(const [m,re] of bad)for(const fn of [uniform,adaptive])assert.throws(()=>fn(m),re);
for(const opt of [{angle:0},{angle:180},{minEdge:-1},{minEdge:Infinity}])assert.throws(()=>adaptive(square,opt));
assert.throws(()=>uniform({p:square.p,f:new Uint32Array(3*500001)}),/2,000,000/);
const rounded=mesh([16777216,0,0,16777218,0,0,16777216,2,0],[0,1,2]);
assert.throws(()=>uniform(rounded),/precision/);
const skew=mesh([16777216,0,0,16777218,2,0,16777200,4,0],[0,1,2]);
assert.throws(()=>uniform(skew),/precision/);

// Each output must still expose both top patches for repair. Any missing wall
// must stay open and its original boundary geometry must remain in place.
for(const gaps of [false,true]){
  const a=gaps?wallDemo():repairDemo(),before=scan(a);
  for(const op of ['denoise','subdivide','adaptive']){
    const {m}=work({op,a}),after=scan(m),factor=op==='subdivide'?2:1;
    assert.equal(after.boundary,before.boundary*factor);
    for(const rim of before.loops)for(const i of rim.ids)
      assert.deepEqual(m.p.subarray(3*i,3*i+3),a.p.subarray(3*i,3*i+3));
    assert.equal(after.loops.length,gaps?5:2);
    const held=after.loops.filter(l=>l.rescan);
    assert.deepEqual(held.map(l=>l.rescan.kind).sort(),gaps?['paired','paired','wall']:[]);
    const ids=after.loops.filter(l=>!l.reason).map(l=>l.id);
    assert.equal(ids.length,2);
    if(gaps)assert.throws(()=>work({op:'fillHoles',a:m,opt:{ids:[...ids,held[0].id]}}),/rescan/i);
    const filled=work({op:'fillHoles',a:m,opt:{ids}});
    assert.equal(filled.info.after.boundary,gaps?130*factor:0);
  }
}
// Two passes turn the long sides of a small missing section into four
// collinear segments each. They should still trigger a wall warning.
const arc=Array.from({length:7},(_,i)=>[5*Math.cos(i*.13),5*Math.sin(i*.13)]);
const positions=[0,9].flatMap(z=>arc.flatMap(([x,y])=>[x,y,z]));
const faces=[];
for(let i=0;i<6;i++)faces.push(i,i+1,i+8,i,i+8,i+7);
let strip=mesh(positions,faces);
for(let level=0;level<3;level++){
  const rim=scan(strip).loops[0];
  assert.equal(rim.rescan.kind,'wall');
  if(level<2)strip=uniform(strip).m;
}
// An almost round bore must stay protected even when the new midpoints
// on its polygonal chords increase the measured spread of the radii.
const ring=[],band=[];
for(let i=0;i<8;i++){
  const t=i*Math.PI/4,j=2*i,k=(j+2)%16;
  for(const r of [5,10])ring.push(1.11*r*Math.cos(t),r*Math.sin(t),0);
  band.push(j,j+1,k+1,j,k+1,k);
}
let annulus=mesh(ring,band);
for(let level=0;level<3;level++){
  const inner=scan(annulus).loops.find(l=>l.ids.includes(0));
  assert.equal(inner.rescan?.kind,'round');
  assert.throws(()=>work({op:'fillHoles',a:annulus,opt:{ids:[inner.id]}}),/rescan/i);
  if(level<2)annulus=uniform(annulus).m;
}
console.log('PASS • conforming splits, thresholds, open surfaces, invalid inputs, precision, rescan and fill after refinement.');
