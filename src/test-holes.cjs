const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const files=['formats','surgery','crossings','cap','holes','preflight','ops'];
const source=files.map(x=>fs.readFileSync(path.join(__dirname,x+'.js'),'utf8')).join('\n');
const {Holes,Surgery,stlPreflight}=new Function(source+'\nreturn {Holes,Surgery,stlPreflight};')();
const mesh=(p,f)=>({p:Float32Array.from(p),f:Uint32Array.from(f)});
const add=(m,p,f)=>mesh([...m.p,...p],[...m.f,...f]);
const good={boundary:0,nonmanifold:0,degenerate:0,components:1,inconsistent:0,crossings:0};
function band(outer,inner){
  const f=[],n=outer.length;
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    f.push(i,j,j+n, i,j+n,i+n);
  }
  return mesh([...outer,...inner].flat(),f);
}
const sq=(r,z)=>[[-r,-r,z],[r,-r,z],[r,r,z],[-r,r,z]];
const tube=band(sq(2,0),sq(2,2));
const scan=Holes.scan(tube);
assert.equal(scan.boundary,8);
assert.equal(scan.blocked,0);
assert.equal(scan.loops.length,2);
for(const [i,l] of scan.loops.entries()){
  assert.equal(l.id,i);
  assert.equal(l.ids.length,4);
  assert.equal(l.reason,'');
  assert.equal(l.perimeter,16);
  assert.equal(l.span,Math.hypot(4,4));
  assert.deepEqual(l.center,[0,0,2*i]);
}
const orig=structuredClone(tube);
const first=Holes.fill(tube,{ids:[1]});
assert.deepEqual(tube,orig);
assert.deepEqual(first.m.p,orig.p);
assert.notEqual(first.m.p.buffer,orig.p.buffer);
assert.deepEqual(first.m.f.slice(0,orig.f.length),orig.f);
assert.deepEqual(first.info,{before:{...good,boundary:8},after:{...good,boundary:4},filled:1,added:2});
assert.deepEqual(Holes.scan(first.m).loops,[scan.loops[0]]);
const bulk=Holes.fill(tube,{ids:[1,0]});
assert.deepEqual(bulk.info,{before:first.info.before,after:good,filled:2,added:4});
assert.deepEqual(Holes.fill(first.m,{ids:[0]}).m,bulk.m);
assert.deepEqual(Holes.scan(bulk.m),{loops:[],boundary:0,blocked:0});
assert.throws(()=>Holes.fill(bulk.m,{ids:[0]}));
for(const ids of [[],null,["0"],[0,0],[0,-1],[1,2],[.1]])assert.throws(()=>Holes.fill(tube,{ids}));
assert.throws(()=>Holes.scan(mesh([0,0,0],[])));
assert.throws(()=>Holes.scan(mesh([0,0,0],[0,1,2])));
assert.throws(()=>Holes.scan(mesh([0,0,NaN],[0,0,0])));

// Concave rim with collinear samples and a small depth variation.
const lShape=[[0,0,0],[1,0,0],[2,0,0],[2,1,0],[1,1,0],[1,2,0],[0,2,0]];
const bent=band(lShape,lShape.map(([x,y],i)=>[x,y,i===4?1.05:1]));
const concave=Holes.fill(bent,{ids:[0,1]});
assert.deepEqual(concave.info.after,good);
assert.equal(concave.info.added,10);

// A flat washer has an interior void and an exterior boundary. Attempting
// to cap the exterior would double the skin and must fail atomically.
const washer=band(sq(3,0),sq(1,0));
const rings=Holes.scan(washer).loops;
assert.match(rings[0].reason,/overlap/i);
assert.equal(rings[1].reason,'');
assert.throws(()=>Holes.fill(washer,{ids:[1,0]}),/overlap/i);
assert.equal(Holes.fill(washer,{ids:[1]}).info.after.boundary,4);
assert.equal(Holes.scan(washer).boundary,8);
const disk=mesh(sq(1,0).flat(),[0,1,2,0,2,3]);
assert.match(Holes.scan(disk).loops[0].reason,/overlap/i);
const isolated=mesh(sq(1,0).flat(),[0,1,2]);
assert.throws(()=>Holes.fill(isolated,{ids:[0]}),/overlap/i);
const noisy=mesh([...sq(1,0).flat(),0,0,.02],[0,1,4,1,2,4,2,3,4,3,0,4]);
assert.throws(()=>Holes.fill(noisy,{ids:[0]}),/folds/i);

// The general crossing check excludes shared indices, coplanar overlap and
// point contact. Every one of these contacts must block the affected cap.
for(const patch of [
  [-.2,0,-1, .3,0,.3, 0,.2,.2],
  [-.2,0,0, .3,0,0, 0,.2,0],
  [-.2,0,0, .3,0,.1, 0,.2,.3],
  [-.2,0,0, .3,0,0, 0,.2,.3],
]){
  const conflict=add(tube,patch,[8,9,10]);
  const loops=Holes.scan(conflict).loops;
  assert.match(loops[0].reason,/overlap/i);
  assert.equal(loops[1].reason,'');
  assert.throws(()=>Holes.fill(conflict,{ids:[0]}),/overlap/i);
  assert.equal(Holes.fill(conflict,{ids:[1]}).info.after.boundary,7);
}

// A malformed fan, a bow-tie junction, invalid winding or a flat face at
// the edge must never turn into an apparently repaired surface.
const split=add(tube,[-3,-2,-1,-2,-3,-1,-3,-3,0],[0,8,9,0,9,10,0,10,8,8,10,9]);
assert.match(Holes.scan(split).loops[0].reason,/split/i);
const branch=add(tube,[-3,-2,-1,-2,-3,-1],[0,8,9]);
assert.equal(Holes.scan(branch).blocked,7);
assert.equal(Holes.scan(branch).loops.length,1);
const torn=structuredClone(tube);
[torn.f[0],torn.f[1]]=[torn.f[1],torn.f[0]];
assert.ok(Holes.scan(torn).blocked>=4);
const flat=add(tube,[],[0,0,1]);
assert.match(Holes.scan(flat).loops[0].reason,/invalid/i);
const hook=[];
assert.deepEqual(Surgery.audit(flat,(e,s)=>hook.push(s)),Surgery.audit(flat));
assert.equal(hook.filter(s=>s===1).length,8);
assert.equal(hook.filter(s=>s===0).length,1);
(async()=>{
  for(const m of [bulk.m,concave.m]){
    const result=await stlPreflight(m);
    assert.deepEqual(result.info.audit,good);
  }
  console.log('PASS • selective and batch closure, concave rims, invalid fans, overlap guards and STL round trip');
})().catch(e=>{console.error(e);process.exitCode=1});
