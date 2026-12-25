'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const code=['cap','cad-obj','cad-worker','formats','surgery','crossings','holes','rescan','remesh','ops']
  .map(name=>read(name+'.js')).join('\n');
const {CadObj,work}=new Function(code+'\nreturn {CadObj,work};')();
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' vs '+y);
const obj=read('../examples/cad/parts-source.obj'),mtl=read('../examples/cad/parts.mtl');
const opt={buf:new TextEncoder().encode(obj).buffer,name:'parts-source.obj',mtl};
const {parts}=work({op:'cadObj',opt});
assert.deepEqual(work({op:'cadObj',opt:{...opt,mtl:''}}).parts.map(a=>a.mat),parts.map(a=>a.mat));
assert.deepEqual(parts.map(a=>a.name),['Left','Right']);
assert.notEqual(parts[0].p.buffer,parts[1].p.buffer);
assert.notEqual(parts[0].f.buffer,parts[1].f.buffer);
function contact({p}){
  const result=[];
  for(let i=0;i<p.length;i+=3)if(p[i]===0)result.push(p.slice(i,i+3).join(' '));
  return result.sort();
}
assert.equal(contact(parts[0]).length,16);
assert.deepEqual(contact(parts[0]),contact(parts[1]));

function inspect(a){
  assert.deepEqual(work({op:'audit',a}).info,
    {boundary:0,components:1,nonmanifold:0,inconsistent:0,crossings:0,degenerate:0});
  assert.equal(work({op:'holes',a}).info.boundary,0);
  const {p,f,mat}=a,seen=new Map(),areas=[0,0,0],count=[0,0,0];
  let seams=0;
  assert.ok((p instanceof Float32Array||p instanceof Float64Array)&&f instanceof Uint32Array&&mat instanceof Uint32Array);
  assert.equal(f.length,mat.length*3);
  for(let i=0;i<f.length;i+=3){
    const m=mat[i/3];assert.ok(m<count.length);count[m]++;
    const [v,w,q]=[...f.slice(i,i+3)].map(j=>[...p.slice(3*j,3*j+3)]);
    const [x,y,z]=w.map((t,k)=>t-v[k]),[u,h,g]=q.map((t,k)=>t-v[k]);
    areas[m]+=.5*Math.hypot(y*g-z*h,z*u-x*g,x*h-y*u);
    for(let k=0;k<3;k++){
      const l=f[i+k],b=f[i+(k+1)%3],key=Math.min(l,b)+' '+Math.max(l,b);
      if(!seen.has(key))seen.set(key,m);else if(seen.get(key)!==m)seams++;
    }
  }
  return {areas,count,seams};
}
for(const a of parts){
  assert.equal(a.p.length/3,56);
  assert.deepEqual(Object.fromEntries(a.materials.map(m=>[m.name,m.rgb])),
    {Blue:[.06,.25,.68],Amber:[.9,.35,.06],Steel:[.6,.6,.6]});
  const before=inspect(a);
  assert.deepEqual(before.count,[36,36,36]);
  assert.equal(before.seams,114);
  for(const op of ['subdivide','adaptive']){
    const {m,info}=work({op,a}),after=inspect(m);
    assert.ok(info.added>0);
    after.areas.forEach((area,k)=>close(area,before.areas[k]));
    if(op==='subdivide'){
      assert.deepEqual(after.count,[144,144,144]);
      assert.equal(after.seams,2*before.seams);
    }else{
      // This fixture exercises real cross-material flip candidates.
      const control=work({op,a:{p:a.p,f:a.f}});
      assert.ok(info.flips>0&&info.flips<control.info.flips);
    }
    // Same border encoded by patch IDs only, then by hard shading only.
    const single={...a,mat:new Uint32Array(a.mat.length)};
    const patch=work({op,a:{...single,patch:a.mat}}).m;
    assert.deepEqual(patch.f,m.f);
    assert.deepEqual(patch.patch,m.mat);
    assert.ok(patch.mat.every(v=>v===0));
    const normals=new Float32Array(a.f.length*3);
    for(let i=0;i<a.f.length;i++)normals[3*i+a.mat[Math.floor(i/3)]]=1;
    const shaded=work({op,a:{...single,normals}}).m;
    assert.deepEqual(shaded.f,m.f);
    for(let i=0;i<m.f.length;i++)assert.equal(shaded.normals[3*i+m.mat[Math.floor(i/3)]],1);
  }
}

// Smooth field with different normals at each vertex. Flips must update the
// associated corner references, including the two corners off the diagonal.
const a=parts[0],field=new Float32Array(3*a.f.length),byId=new Map();
for(let i=0;i<a.f.length;i++){
  const v=3*a.f[i],x=a.p[v],y=a.p[v+1],z=a.p[v+2]+10,d=Math.hypot(x,y,z);
  field.set([x/d,y/d,z/d],3*i);
  byId.set(a.f[i],field.slice(3*i,3*i+3));
}
const smooth=work({op:'adaptive',a:{...a,normals:field}});
assert.ok(smooth.info.flips>0);
for(let i=0;i<smooth.m.f.length;i++){
  const id=smooth.m.f[i],n=smooth.m.normals.slice(3*i,3*i+3);
  if(byId.has(id))assert.deepEqual(n,byId.get(id));else byId.set(id,n);
  close(Math.hypot(...n),1);
}

const square='v 0 0 0\nv 2 0 0\nv 2 2 0\nv 0 2 0\n';
const [leaf]=CadObj.read(square+'o Model/Frame/Leaf\ng First\nvt .5 .5\nvn 0 0 1\nvn 0 1 1\nvn 0 -1 1\n'+
  'usemtl Light Blue\nf -4/-1/1 -3/1/1 -2/1/2\ng Second\nusemtl Unspecified\nf 1//-1 3//-1 4//-1\n',
  'newmtl Light Blue\nKd .25 1.1 -1\nmap_Kd ignored.png');
assert.deepEqual(leaf.path,['Model','Frame']);
assert.equal(leaf.name,'Leaf');
assert.deepEqual(leaf.materials[0],{name:'Light Blue',rgb:[.25,1,0]});
assert.equal(leaf.materials[1].name,'Unspecified');
assert.deepEqual([...leaf.f],[0,1,2,0,2,3]);
assert.deepEqual([...leaf.mat],[0,1]);
const sub=work({op:'subdivide',a:leaf}).m;
assert.equal(sub.p.length/3,9);
let checked=0;
for(let i=0;i<sub.f.length;i++){
  const v=3*sub.f[i];
  if(sub.p[v]!==1||sub.p[v+1]!==1)continue;
  const angle=sub.mat[Math.floor(i/3)]?-Math.PI/4:Math.PI/8;
  close(sub.normals[3*i+1],Math.sin(angle));
  close(sub.normals[3*i+2],Math.cos(angle));
  checked++;
}
assert.equal(checked,6);
const groups=CadObj.read(square+'g One\nf 1 2 3\ng Two\nf 1 2 4\ng One\nf 1 3 4\n');
assert.deepEqual(groups.map(a=>[a.name,a.mat.length]),[['One',2],['Two',1]]);
assert.equal(CadObj.read(square+'o Same\nf 1 2 3\no Same\nf 1 3 4').length,2);
const [quad]=CadObj.read(square+'vn 0 0 2\nf 1//1 2 \\\n 3 4 # continued\n');
assert.equal(quad.f.length,6);
for(let i=0;i<6;i++)assert.equal(quad.normals[3*i+2],1);

// A fan from vertex 1 would fill part of the notch. Verify every triangle's
// winding and check the signed area in both directions.
const notch=[[0,0],[3,0],[3,3],[2,3],[2,1],[1,1],[1,3],[0,3]].map(([x,y])=>'v '+x+' '+y+' 0\n').join('');
const bare=notch+'f 1 2 3 4 5 6 7 8\n';
assert.equal(work({op:'cadObj',opt:{buf:new TextEncoder().encode(bare).buffer,name:'notch.obj'}}).parts.length,1);
for(const sign of [1,-1]){
  const [{p,f}]=CadObj.read(notch+'f '+Array.from({length:8},(_,i)=>sign*(i+1)).join(' '));
  assert.equal(f.length,18);
  let area=0;
  for(let i=0;i<f.length;i+=3){
    const x=3*f[i],y=3*f[i+1],z=3*f[i+2];
    const t=((p[y]-p[x])*(p[z+1]-p[x+1])-(p[y+1]-p[x+1])*(p[z]-p[x]))/2;
    assert.ok(sign*t>0);area+=t;
  }
  close(area,7*sign);
}
for(const invalid of ['v NaN 1 0','v 1e100 0 0','vn 0 0 0','f 1 2','f 0 1 2','f 1 2 5',
  'f 1 -5 3','f 1 1 3','f 1 2 3/1','f 1 2 3//1','f 1 2 3/','f 1 2 3//','f 1 3 2 4',
  'f 1 2 3 1','f '+'1 '.repeat(1025)]){
  assert.throws(()=>CadObj.read(square+invalid),/OBJ line 5/);
}
assert.throws(()=>CadObj.read(square),/No polygon faces/);
assert.throws(()=>CadObj.read(square+'v 1 1 0\nf 1 3 5'),/Zero-area/);
assert.throws(()=>CadObj.read(square+'f 1 2 3','newmtl Test\nKd 1 bad 2'),/MTL line 2/);
for(const invalid of [{mat:new Uint32Array(0)},{patch:[1,2]},
  {normals:new Float32Array(3)},{normals:new Float32Array(18)}])
  assert.throws(()=>work({op:'subdivide',a:{...leaf,...invalid}}),/ID|normal/);
console.log('OBJ assemblies, MTL colors, polygon winding, material, patch and normal seams passed.');

// Preserve supplied normals across hole fill. Recompute a moved face without
// averaging an independent hard-normal group on its shared edge.
const cad=new Function(code+'\nreturn CadWorker;')();
const original={p:new Float32Array([0,0,0, 1,0,0, 0,1,0, 0,0,1]),f:new Uint32Array([0,1,2, 0,3,1]),
  normals:new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,1,0, 0,1,0, 0,1,0])};
const fitted={p:original.p.slice(),f:original.f.slice()};
fitted.p[8]=.1;
cad.updateNormals(original,fitted);
assert.ok(fitted.normals[1]<-.09);
assert.deepEqual(fitted.normals.slice(9),original.normals.slice(9));
const filled={p:original.p.slice(),f:new Uint32Array([...original.f,1,3,2])};
cad.updateNormals(original,filled);
assert.deepEqual(filled.normals.slice(0,18),original.normals);
close(Math.hypot(...filled.normals.slice(-3)),1);
