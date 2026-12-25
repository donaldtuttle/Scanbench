'use strict';
// Verify geometry, wireframe masks and appearance using both OBJ readers.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const src=['formats','cap','cad-obj','cad-export','cad-step','demo'].map(n=>read(n+'.js')).join('\n');
const {Formats,CadObj,CadExport,CadStep,demoMesh}=
  new Function(src+'\nreturn {Formats,CadObj,CadExport,CadStep,demoMesh};')();
const {prepare}=CadExport;
const F=Float32Array,U=Uint32Array;
const colors=[{name:'Red oxide',rgb:[.8,.2,.1]},{name:'Red_oxide',rgb:[.2,.1,.8]}];
function panel(){
  return {name:'Panel',path:['Example','Frame'],materials:colors,
    p:new F([0,0,0, 1,0,0, 1,1,0, 0,1,0]),f:new U([0,1,2, 0,2,3]),
    mat:new U([0,0]),patch:new U([8,8]),normals:new F(Array(6).fill([0,0,1]).flat())};
}
const plain=prepare([panel()]);
assert.deepEqual(plain.counts,{triangles:0,quads:1,ngons:0,objects:1});
assert.deepEqual(plain.wires,[new Uint8Array([1,1,0,0,1,1])]);
assert.match(plain.obj,/^mtllib Scanbench\.mtl$/m);
assert.match(plain.obj,/^o Example\/Frame\/Panel$/m);
const [parsed]=CadObj.read(plain.obj,plain.mtl);
assert.deepEqual(parsed.path,['Example','Frame']);
assert.equal(parsed.name,'Panel');
assert.deepEqual(parsed.materials[0].rgb,colors[0].rgb);
assert.deepEqual(parsed.normals,panel().normals);

// Disallow merges across material, CAD face, corner normal, fold, concavity
// or an inconsistently oriented seam. Also reject third use of an edge.
for(const alter of [
  x=>x.mat[1]=1,x=>x.patch[1]=9,x=>x.normals.set([0,1,0],9),
  x=>x.normals.set([0,1,0],12),x=>x.p[11]=.001,
  x=>x.p.set([.3,.3,0],6),x=>x.f.set([2,0,3],3)
]){
  const m=panel();alter(m);
  assert.equal(prepare([m]).counts.triangles,2,'invalid merge '+alter);
}
const third={p:new F([...panel().p,0,1,1]),f:new U([...panel().f,0,2,4])};
assert.equal(prepare([third]).counts.triangles,3);
const multi=panel();multi.mat[1]=1;
multi.normals.set([0,.6,.8],9);
const joined=prepare([multi]);
const [one]=CadObj.read(joined.obj,joined.mtl);
assert.equal(one.p.length/3,4);
assert.equal(one.materials.length,2);
assert.deepEqual(one.normals,multi.normals);
const separated=prepare([multi,multi],{split:true});
assert.equal(separated.counts.objects,4);
const objects=CadObj.read(separated.obj,separated.mtl);
assert.equal(new Set(objects.map(o=>o.name)).size,4);
objects.forEach((o,i)=>{
  assert.equal(o.p.length/3,3);
  assert.deepEqual(o.materials[0].rgb,colors[i%2].rgb);
  assert.deepEqual(o.normals,multi.normals.slice((i%2)*9,(i%2+1)*9));
});
const indices=separated.obj.match(/^f .+$/gm).flatMap(line=>line.split(' ').slice(1));
for(const k of [0,1])assert.equal(new Set(indices.map(s=>s.split('//')[k])).size,12);
const bad='../../unsafe\nmtllib surprise.mtl #';
const sanitized=prepare([{...panel(),name:bad,materials:[{name:bad,rgb:[1,0,1]}]}]);
assert.equal(sanitized.obj.match(/^mtllib /gm).length,1);
assert.doesNotMatch(sanitized.obj+sanitized.mtl,/\.\.\/|^mtllib surprise/m);
assert.throws(()=>prepare([panel()],{mode:'arbitrary'}));
assert.throws(()=>prepare([{...panel(),p:new F([NaN,0,0])}]));
assert.throws(()=>prepare([{...panel(),normals:new F(18)}]));
assert.throws(()=>prepare([{...panel(),mat:new U([0,3])}]));
assert.throws(()=>prepare([{p:panel().p,f:new U(250001*3)}]),/limit/);

function fan(sides){
  const p=[],f=[];
  for(let j=0;j<sides;j++){
    p.push(Math.cos(2*Math.PI*j/sides),Math.sin(2*Math.PI*j/sides),0);
    if(j>=2)f.push(0,j-1,j);
  }
  return {p:new F(p),f:new U(f)};
}
assert.equal(prepare([fan(8)]).counts.ngons,1);
assert.equal(prepare([fan(8)],{mode:'quads'}).counts.ngons,0);
for(const line of prepare([fan(16)]).obj.match(/^f .+$/gm))assert.ok(line.split(' ').length<=9);

// Scanbench's geometry reader uses a triangle fan. Require exact position IDs
// and all original oriented triangles, independent of cyclic vertex order.
function oriented(f){
  const keys=[];
  for(let i=0;i<f.length;i+=3){
    const a=f[i],b=f[i+1],c=f[i+2];
    keys.push((a<b&&a<c?[a,b,c]:b<c?[b,c,a]:[c,a,b]).join(','));
  }
  return keys.sort();
}
function roundTrip(parts,mode){
  const {obj,mtl,wires,counts}=prepare(parts,{mode});
  const {p,f}=Formats.parse(new TextEncoder().encode(obj),'test.obj');
  assert.equal(counts.objects,parts.length);
  assert.equal(counts.triangles+counts.quads+counts.ngons,obj.match(/^f /gm).length);
  const result=CadObj.read(obj,mtl);
  assert.equal(result.length,parts.length);
  let off=0,j=0;
  const visible=[];
  for(const [i,m] of parts.entries()){
    assert.deepEqual(p.slice(3*off,3*off+m.p.length),m.p);
    assert.deepEqual(oriented(f.slice(j,j+m.f.length).map(v=>v-off)),oriented(m.f));
    assert.equal(result[i].f.length,m.f.length);
    if(m.materials)assert.deepEqual(result[i].materials[0].rgb,m.materials[0].rgb);
    assert.equal(wires[i].length,m.f.length);
    for(let k=0;k<m.f.length;k++)if(wires[i][k]){
      const l=k%3===2?k-2:k+1;
      visible.push([off+m.f[k]+1,off+m.f[l]+1].join('-'));
    }
    off+=m.p.length/3;j+=m.f.length;
  }
  const saved=[];
  for(const line of obj.match(/^f .+$/gm)){
    const ids=line.split(' ').slice(1).map(pair=>Number(pair.split('//')[0]));
    ids.forEach((v,i)=>saved.push([v,ids[(i+1)%ids.length]].join('-')));
  }
  assert.deepEqual(visible.sort(),saved.sort(),'viewport disagrees with OBJ');
  assert.equal(j,f.length);
  assert.equal(off*3,p.length);
  return counts;
}
const bracket=demoMesh(false);
for(const mode of ['triangles','quads','polygons']){
  const h=roundTrip([bracket],mode);
  if(mode==='triangles')assert.equal(h.triangles,6860);
  else assert.ok(h.quads>3000);
  if(mode==='polygons')assert.ok(h.ngons>0);else assert.equal(h.ngons,0);
  console.log('Bracket',mode,h);
}
console.log('PASS • CAD OBJ fan round trips, masks, normals, seams, hierarchy, split indices and MTL colors.');
if(process.env.SCANBENCH_OCCT){
  require(process.env.SCANBENCH_OCCT)().then(api=>{
    const parts=CadStep.read(api,fs.readFileSync(path.join(__dirname,'../examples/cad/fixture.step')));
    for(const mode of ['triangles','quads','polygons']){
      const h=roundTrip(parts,mode);
      assert.equal(h.objects,2);
      if(mode==='triangles')assert.equal(h.triangles,1568);
      else assert.ok(h.quads>600);
      if(mode==='polygons')assert.ok(h.ngons>0);
      console.log('STEP fixture',mode,h);
    }
  }).catch(e=>{console.error(e);process.exitCode=1});
}
