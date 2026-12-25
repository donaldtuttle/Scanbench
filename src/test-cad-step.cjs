'use strict';
// The adapter's contract tests need no external dependencies. To exercise
// the real STEP parser too, set SCANBENCH_OCCT to the 0.0.23 module path.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const Step=new Function(read('cad-step.js')+'\nreturn CadStep;')();
const bytes=fs.readFileSync(path.join(__dirname,'../examples/cad/fixture.step'));
const nearly=(x,y,eps=1e-6)=>assert.ok(Math.abs(x-y)<=eps,x+' vs '+y);
const mock=()=>({
  success:true,root:{name:'Assembly',meshes:[],children:[
    {name:'Subassembly',meshes:[],children:[{name:'Corner',meshes:[0],children:[]}]}
  ]},
  meshes:[{
    name:'Corner',color:[.25,0,0],
    attributes:{position:{array:[0,0,0, 1,0,0, 0,1,0, 1,0,0, 0,0,0, 0,0,1]},
                normal:{array:[0,0,1, 0,0,1, 0,0,1, 0,1,0, 0,1,0, 0,1,0]}},
    index:{array:[0,1,2,3,4,5]},brep_faces:[{first:0,last:0,color:null},{first:1,last:1,color:[0,1,0]}]
  }]
});
const stub={ReadStepFile:(b,opts)=>{
  assert.equal(b,bytes);
  assert.deepEqual(opts,{linearUnit:'millimeter',linearDeflectionType:'absolute_value',
    linearDeflection:.025,angularDeflection:Math.PI/6});
  return mock();
}};
const [corner]=Step.read(stub,bytes,{angle:30,deflection:.025});
assert.deepEqual(corner.path,['Assembly','Subassembly']);
assert.equal(corner.name,'Corner');
assert.deepEqual(corner.f,new Uint32Array([0,1,2,1,0,3]));
assert.deepEqual(corner.normals,new Float32Array(mock().meshes[0].attributes.normal.array));
assert.deepEqual(corner.patch,new Uint32Array([0,1]));
assert.deepEqual(corner.mat,new Uint32Array([0,1]));
nearly(corner.materials[0].rgb[0],.53709873);
nearly(corner.materials[1].rgb[1],1);
function run(change){
  const r=mock();
  change(r.meshes[0],r);
  return Step.read({ReadStepFile:()=>r},bytes);
}
assert.deepEqual(run(m=>delete m.attributes.normal)[0].normals,corner.normals);
assert.throws(()=>run(m=>m.index.array[2]=83),/triangle index/);
assert.throws(()=>run(m=>m.attributes.position.array[0]=NaN),/coordinate/);
assert.throws(()=>run(m=>m.attributes.normal.array[0]=Infinity),/normal/);
assert.throws(()=>run(m=>m.brep_faces[0].last=1),/tessellation/);
assert.throws(()=>run(m=>m.index.array[1]=0),/collapsed/);
assert.throws(()=>run(m=>m.color[1]=-1),/colour/);
assert.throws(()=>run((m,r)=>r.root.children.push(r.root)),/reference|nested/);
assert.throws(()=>run((m,r)=>r.root.children=[]),/hierarchy/);
assert.throws(()=>run((m,r)=>r.success=false),/surfaces/);
assert.throws(()=>run(m=>m.index.array=new Uint8Array(6000003)),/2,000,000/);
assert.throws(()=>Step.read(stub,bytes,{angle:0}),/deflection/);
assert.throws(()=>Step.read(stub,bytes,{deflection:NaN}),/deflection/);
assert.throws(()=>Step.read(stub,bytes.subarray(0,200)),/Part 21/);
assert.throws(()=>Step.read({},bytes),/unavailable/);
console.log('PASS • STEP units, nested paths, exact indexing, per-face colors, corner normals and rejected inputs.');

function checkPart(m,name,rgb,nv,nf,patches){
  assert.equal(m.name,name);assert.deepEqual(m.path,['Fixture']);
  assert.ok(m.p instanceof Float32Array && m.f instanceof Uint32Array);
  assert.equal(m.p.length,3*nv);assert.equal(m.f.length,3*nf);
  assert.equal(m.materials.length,1);assert.equal(m.mat.length,nf);
  assert.ok(m.mat.every(id=>id===0));
  m.materials[0].rgb.forEach((x,i)=>nearly(x,rgb[i]));
  assert.equal(m.patch.length,nf);assert.equal(new Set(m.patch).size,patches);
  assert.equal(m.normals.length,m.f.length*3);
  const {p,f,normals}=m,edges=new Map();
  for(let i=0;i<f.length;i+=3){
    const a=3*f[i],b=3*f[i+1],c=3*f[i+2];
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
    const dx=y*w-z*v,dy=z*u-x*w,dz=x*v-y*u;
    for(let j=0;j<3;j++){
      const v=f[i+j],w=f[i+(j+1)%3],key=Math.min(v,w)*nv+Math.max(v,w);
      assert.ok(v<nv && w<nv);
      if(!edges.has(key))edges.set(key,v);
      else{assert.equal(edges.get(key),w,'open, reversed or nonmanifold');edges.set(key,-1);}
      const k=3*(i+j),nx=normals[k],ny=normals[k+1],nz=normals[k+2];
      nearly(Math.hypot(nx,ny,nz),1);
      assert.ok(nx*dx+ny*dy+nz*dz>.99*Math.hypot(dx,dy,dz));
    }
  }
  assert.equal(edges.size*2,f.length,'open edge');
  assert.equal(nv-edges.size+nf,name==='Plate'?-4:0,'wrong number of passages');
}
function ring({p},z){
  const xy=[];
  for(let i=0;i<p.length;i+=3){
    if(Math.abs(p[i+2]-z)<1e-5 && Math.abs(Math.hypot(p[i]+22,p[i+1])-3)<1e-5)
      xy.push([p[i],p[i+1]]);
  }
  return xy;
}
function compareRings(a,b){
  assert.equal(a.length,b.length);
  const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
  const far=(s,t)=>Math.max(...s.map(p=>Math.min(...t.map(q=>distance(p,q)))));
  return Math.max(far(a,b),far(b,a));
}
async function real(moduleName){
  const occt=await require(moduleName)();
  const parts=Step.read(occt,bytes);
  assert.equal(parts.length,2);
  const [plate,bushing]=parts;
  checkPart(plate,'Plate',[.14,.43,.68],524,1056,16);
  checkPart(bushing,'Bushing',[.98,.58,.18],256,512,4);
  assert.notEqual(plate.p.buffer,bushing.p.buffer);
  const base=ring(plate,0);
  assert.equal(base.length,64);
  const max=Math.max(...[ring(plate,6),ring(bushing,0),ring(bushing,9)].map(r=>compareRings(base,r)));
  assert.ok(max<1e-6,'mating profiles differ');
  // Independent refinement of the bushing used to introduce 112 crossing
  // pairs in the assembly, despite both individual meshes testing cleanly.
  const engine=read('../Scanbench.html').match(/<script type="text\/plain" id="worker">([\s\S]*?)<\/script>/)[1];
  const {work,CadExport,CadObj,stlPreflight}=new Function(engine+';return {work,CadExport,CadObj,stlPreflight}')();
  for(const op of ['subdivide','adaptive']){
    const refined={...bushing,...work({op,a:bushing}).m};
    const converted=await stlPreflight(refined);
    assert.ok(converted.info.maxRounding>0&&converted.info.maxRounding<1e-5);
    const bodies=[plate,refined];
    for(const mode of ['triangles','quads','polygons']){
      const {obj,mtl}=CadExport.prepare(bodies,{mode});
      const whole=work({op:'load',opt:{name:'assembly.obj',buf:Buffer.from(obj)}}).m;
      assert.deepEqual(work({op:'audit',a:whole}).info,
        {components:2,boundary:0,nonmanifold:0,inconsistent:0,degenerate:0,crossings:0});
      const reopened=CadObj.read(obj,mtl);
      assert.equal(work({op:'cadOutput',a:reopened,opt:{mode}}).crossings,0);
    }
    const rounded={...refined,p:Float32Array.from(refined.p)};
    assert.ok(work({op:'cadOutput',a:[plate,rounded],opt:{mode:'triangles'}}).crossings>0,
      'the precision control should detect the crossing');
  }
  const coarse=Step.read(occt,bytes,{deflection:.04,angle:22.5});
  assert.equal(ring(coarse[0],0).length,32);
  assert.equal(ring(coarse[1],0).length,32);
  console.log('PASS • STEP fixture. Plate 1,056 triangles, Bushing 512. Both closed. Max mating XY mismatch (mm)',max);
}
if(process.env.SCANBENCH_OCCT)real(process.env.SCANBENCH_OCCT).catch(e=>{console.error(e);process.exitCode=1;});
else console.log('SKIP • Optional real STEP parser. Set SCANBENCH_OCCT to the installed occt-import-js 0.0.23 module.');
