// Adapter for occt-import-js 0.0.23. ReadStepFile returns positions already
// placed in assembly space. Keep the geometry of every occurrence separate.
const CadStep=(()=>{
  'use strict';
  const MAX_BYTES=64*1024*1024, MAX_PARTS=4096, MAX_MESH=2000000;
  const fail=message=>{throw Error('STEP import. '+message)};
  function label(s){
    if(s==null)return '';
    if(typeof s!=='string'||s.length>2048)fail('Invalid or oversized part name.');
    return s.replace(/[\x00-\x1f\x7f]/g,' ').trim();
  }
  const array=a=>Array.isArray(a)||ArrayBuffer.isView(a)&&Number.isSafeInteger(a.length);

  // Quantity_Color channels in this binding are linear. Return display sRGB.
  function srgb(x){
    if(!Number.isFinite(x)||x<0||x>1)fail('Invalid surface colour.');
    return x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055;
  }
  function finishes(mesh,name,count){
    const ranges=mesh.brep_faces;
    if(!Array.isArray(ranges)||!ranges.length||ranges.length>count)
      fail('Missing or incomplete CAD face ranges.');
    const mat=new Uint32Array(count),patch=new Uint32Array(count);
    const materials=[],ids=new Map();
    let cursor=0;
    for(let j=0;j<ranges.length;j++){
      const face=ranges[j];
      if(face?.first!==cursor||!Number.isSafeInteger(face.last)||face.last<cursor||face.last>=count)
        fail('Incomplete CAD face tessellation. Try a different tolerance.');
      const c=face.color??mesh.color;
      if(c!=null&&(!array(c)||c.length!==3))fail('Invalid surface colour.');
      const rgb=c==null?[.72,.74,.77]:[srgb(c[0]),srgb(c[1]),srgb(c[2])];
      const key=rgb.join(',');
      if(!ids.has(key)){
        if(materials.length>=4096)fail('More than 4,096 colours on one part.');
        ids.set(key,materials.length);
        materials.push({name:name+' finish '+(materials.length+1),rgb});
      }
      const end=face.last+1;
      mat.fill(ids.get(key),cursor,end);
      patch.fill(j,cursor,end);
      cursor=end;
    }
    if(cursor!==count)fail('Incomplete CAD face ranges.');
    return {materials,mat,patch};
  }

  // A face has its own vertex and normal arrays. Index equal positions only
  // within this mesh, keeping each original corner normal across a crease.
  // Use an open-addressed integer table to avoid a string per input vertex.
  function indexed(xyz,idx,ns){
    const count=xyz.length/3;
    let size=8;
    while(size<2*count)size*=2;
    const slots=new Uint32Array(size),map=new Uint32Array(count),mask=size-1;
    const p=new Float32Array(xyz.length),bits=new Uint32Array(p.buffer);
    const f=new Uint32Array(idx.length),normals=new Float32Array(3*idx.length);
    let used=0;
    for(let k=0;k<idx.length;k++){
      const v=idx[k];
      if(!Number.isSafeInteger(v)||v<0||v>=count)fail('Invalid triangle index.');
      const i=3*v;
      if(!map[v]){
        const t=3*used;
        for(let d=0;d<3;d++){
          const x=xyz[i+d];
          if(!Number.isFinite(x)||!Number.isFinite(Math.fround(x)))fail('Invalid coordinate.');
          p[t+d]=x||0;
        }
        let h=Math.imul(bits[t],73856093)^Math.imul(bits[t+1],19349663)^Math.imul(bits[t+2],83492791);
        h=Math.imul(h^(h>>>16),0x7feb352d);
        let s=(h^(h>>>15))&mask,probes=0;
        while(slots[s]){
          if(++probes>512)fail('Too many nearly coincident positions. Recenter or simplify the model.');
          const j=slots[s]-1,o=3*j;
          if(xyz[i]===xyz[o]&&xyz[i+1]===xyz[o+1]&&xyz[i+2]===xyz[o+2]){
            map[v]=map[j];break;
          }
          s=(s+1)&mask;
        }
        if(!map[v]){slots[s]=v+1;map[v]=++used;}
      }
      f[k]=map[v]-1;
    }
    for(let i=0;i<f.length;i+=3){
      const a=3*f[i],b=3*f[i+1],c=3*f[i+2];
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
      const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,len=Math.hypot(nx,ny,nz);
      if(!len)fail('A triangle collapsed at scan precision. Recenter the part or use a coarser mesh.');
      for(let k=i;k<i+3;k++){
        const q=3*idx[k],o=3*k;
        let dx=nx,dy=ny,dz=nz,s=len;
        if(ns){
          const m=Math.hypot(ns[q],ns[q+1],ns[q+2]);
          if(!Number.isFinite(ns[q])||!Number.isFinite(ns[q+1])||!Number.isFinite(ns[q+2])||!Number.isFinite(m))
            fail('Invalid corner normal.');
          if(m){dx=ns[q];dy=ns[q+1];dz=ns[q+2];s=m;}
        }
        normals[o]=dx/s;normals[o+1]=dy/s;normals[o+2]=dz/s;
      }
    }
    return {p:p.slice(0,3*used),f,normals};
  }

  function read(occt,bytes,{deflection=.02,angle=11.25}={}){
    if(typeof occt?.ReadStepFile!=='function')fail('The CAD engine is unavailable.');
    if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_BYTES)
      fail('Choose a nonempty STEP file up to 64 MiB.');
    const text=new TextDecoder();
    if(!/^\s*ISO-10303-21\s*;/i.test(text.decode(bytes.subarray(0,1024)))||
       !/END-ISO-10303-21\s*;/i.test(text.decode(bytes.subarray(-4096))))
      fail('Expected a complete, uncompressed STEP Part 21 file.');
    if(!Number.isFinite(deflection)||deflection<.0001||!Number.isFinite(angle)||angle<.1||angle>=180)
      fail('Use a deflection of at least 0.0001 mm and an angle from 0.1° to below 180°.');
    let result;
    try{
      result=occt.ReadStepFile(bytes,{linearUnit:'millimeter',linearDeflectionType:'absolute_value',
        linearDeflection:deflection,angularDeflection:angle*Math.PI/180});
    }catch{fail('The CAD engine could not tessellate this file. Try a smaller model or coarser mesh.');}
    if(!result?.success||!Array.isArray(result.meshes)||!result.meshes.length)
      fail('No supported tessellated surfaces were found.');
    const {meshes}=result,parts=[],seen=new Set();
    if(meshes.length>MAX_PARTS)fail('More than 4,096 parts.');
    let vertices=0,triangles=0,nodes=0;
    function visit(node,path,depth){
      if(depth>64||++nodes>65536)fail('Assembly hierarchy too large or deeply nested.');
      if(!Array.isArray(node?.children)||!Array.isArray(node.meshes))fail('Invalid assembly hierarchy.');
      const local=label(node.name),branch=local?[...path,local]:path;
      for(const id of node.meshes){
        if(!Number.isSafeInteger(id)||!meshes[id]||seen.has(id))fail('Invalid assembly mesh reference.');
        seen.add(id);
        const mesh=meshes[id],name=label(mesh.name)||local||'Part '+(id+1);
        const xyz=mesh.attributes?.position?.array,idx=mesh.index?.array,ns=mesh.attributes?.normal?.array;
        if(!array(xyz)||!array(idx)||!idx.length||idx.length%3||!xyz.length||xyz.length%3||
           (ns!=null&&(!array(ns)||ns.length!==xyz.length)))fail('Invalid CAD mesh arrays.');
        vertices+=xyz.length/3;triangles+=idx.length/3;
        if(vertices>MAX_MESH||triangles>MAX_MESH)fail('Over 2,000,000 source vertices or triangles. Use a coarser mesh.');
        const ancestors=local&&local!==name?branch:path;
        parts.push({name,path:ancestors.slice(),...finishes(mesh,name,idx.length/3),...indexed(xyz,idx,ns)});
      }
      for(const child of node.children)visit(child,branch,depth+1);
    }
    visit(result.root,[],0);
    if(seen.size!==meshes.length)fail('Incomplete assembly hierarchy.');
    return parts;
  }
  return {read};
})();
