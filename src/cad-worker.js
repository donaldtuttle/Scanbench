// OBJ, assembly-aware packaging and optional STEP work run off the UI thread.
const CadWorker=(()=>{
  'use strict';
  function assembled(parts){
    if(!parts.length||parts.length>4096)throw Error('Expected 1 to 4,096 mesh parts.');
    for(const m of parts)m.box=bounds(m);
    return {parts};
  }
  async function step({buf,wasm,deflection,angle}){
    // Only the verified, user-enabled package is added to this worker.
    if(typeof occtimportjs!=='function'||!wasm)throw Error('Enable the STEP reader first.');
    const occt=await occtimportjs({wasmBinary:wasm});
    return assembled(CadStep.read(occt,new Uint8Array(buf),{deflection,angle}));
  }
  function obj({buf,name,mtl,force}){
    const text=new TextDecoder().decode(buf);
    if(!/^\s*f[ \t]/m.test(text)||(!force&&!mtl&&!/^[ \t]*(?:(?:o|g|vn|mtllib|usemtl)[ \t]|f(?:[ \t]+[^ \t\r\n#]+){4}|f[ \t]+[^\r\n]*\\[ \t]*$)/m.test(text))){
      const m=Formats.parse(buf,name);m.box=bounds(m);return {m};
    }
    return assembled(CadObj.read(text,mtl));
  }
  // Store two fixed UTF-8 filenames in a ZIP so browsers only need one download.
  function zip(entries){
    const enc=new TextEncoder(),blocks=[],central=[];
    let start=0,size=0;
    for(const [name,text] of entries){
      const id=enc.encode(name),data=enc.encode(text);
      const header=new Uint8Array(30+id.length),index=new Uint8Array(46+id.length);
      const h=new DataView(header.buffer),d=new DataView(index.buffer);
      h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);
      h.setUint16(6,0x800,true);h.setUint16(12,33,true);
      h.setUint32(14,ThreeMF.checksum(data),true);
      h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);
      h.setUint16(26,id.length,true);header.set(id,30);
      d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);
      index.set(header.subarray(4,30),6);d.setUint32(42,start,true);index.set(id,46);
      blocks.push(header,data);central.push(index);
      start+=header.length+data.length;size+=index.length;
    }
    const end=new Uint8Array(22),e=new DataView(end.buffer);
    e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);
    e.setUint32(12,size,true);e.setUint32(16,start,true);
    return new Blob([...blocks,...central,end],{type:'application/zip'});
  }
  function output(parts,opt){
    const {obj,mtl,wires,counts}=CadExport.prepare(parts,opt);
    let crossings=0;
    if(parts.length>1){
      // Reassemble positions without welding. A clean per-part audit can still
      // miss crossings at a mating surface after editing only one occurrence.
      const p=new Float64Array(parts.reduce((n,a)=>n+a.p.length,0));
      const f=new Uint32Array(parts.reduce((n,a)=>n+a.f.length,0));
      let base=0,pos=0;
      for(const part of parts){
        p.set(part.p,base);
        for(const id of part.f)f[pos++]=id+base/3;
        base+=part.p.length;
      }
      crossings=Crossings.check({p,f}).crossings;
    }
    return {wires,counts,crossings,blob:zip([['Scanbench.obj',obj],['Scanbench.mtl',mtl]])};
  }
  // Keep unaffected authored normals. When an edit moves a face, recompute
  // each affected corner group from its incident area vectors. Corners with
  // the same vertex but different source normals stay distinct.
  function updateNormals(src,m){
    const {p,f}=m,n=src.f.length;
    if(f.length<n||!src.f.every((v,k)=>v===f[k]))throw Error('Cannot map normals across this edit.');
    const dst=m.normals=new Float32Array(3*f.length);
    dst.set(src.normals);
    function cross(i){
      const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3;
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
      const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      return [y*w-z*v,z*u-x*w,x*v-y*u];
    }
    if(f.length>n){
      // Hole fill appends triangles without moving any old vertices.
      for(let i=n;i<f.length;i+=3){
        const q=cross(i),s=Math.hypot(...q);
        if(!s)throw Error('A new face has no surface normal.');
        const normal=q.map(x=>x/s);
        for(let k=i;k<i+3;k++)dst.set(normal,3*k);
      }
      return;
    }
    const first=new Int32Array(p.length/3).fill(-1),next=new Int32Array(n);
    const changed=new Uint8Array(n/3);
    for(let j=0;j<n;j++){
      const v=f[j],i=v*3;
      next[j]=first[v];first[v]=j;
      if(p[i]!==src.p[i]||p[i+1]!==src.p[i+1]||p[i+2]!==src.p[i+2])changed[Math.floor(j/3)]=1;
    }
    const groups=new Map();
    for(const start of first){
      let affected=false;
      for(let i=start;i>=0;i=next[i])if(changed[Math.floor(i/3)]){affected=true;break}
      if(!affected)continue;
      groups.clear();
      for(let i=start;i>=0;i=next[i]){
        const k=i*3,key=dst[k]+','+dst[k+1]+','+dst[k+2];
        const g=groups.get(key)||{sum:[0,0,0],ids:[],moved:false};
        const q=cross(i-i%3);
        for(let d=0;d<3;d++)g.sum[d]+=q[d];
        g.ids.push(k);g.moved||=!!changed[Math.floor(i/3)];groups.set(key,g);
      }
      for(const g of groups.values()){
        const len=Math.hypot(...g.sum);
        if(!g.moved||!len)continue;
        const q=g.sum.map(x=>x/len);
        for(const k of g.ids)dst.set(q,k);
      }
    }
  }
  return {obj,step,output,updateNormals};
})();
