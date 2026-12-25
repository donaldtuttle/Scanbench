// OBJ assembly reader. Each object has its own position indices. A change of
// material, UV or normal never breaks the shared edges within the object.
// Only caller-supplied text is read. Paths and texture references stay inert.
const CadObj=(()=>{
  'use strict';
  const fallback=[.22,.47,.69],maxPoints=12000000,maxTriangles=4000000;
  function lines(text,format,visit){
    if(typeof text!=='string'||text.length>268435456)throw Error('Expected '+format+' text up to 256 Mi characters.');
    let tail='',row=0;
    for(const match of text.matchAll(/[^\r\n]+|\r\n?|\n/g)){
      const value=match[0];
      if(value[0]==='\n'||value[0]==='\r'){row++;continue}
      if(tail.length+value.length>1048576)throw Error(format+' line too long.');
      const chunk=value.split('#',1)[0].trim();
      if(chunk.endsWith('\\')){tail+=chunk.slice(0,-1)+' ';continue}
      const line=(tail+chunk).trim();
      tail='';
      if(!line)continue;
      const i=line.search(/\s/);
      try{visit(i<0?line:line.slice(0,i),i<0?'':line.slice(i).trim())}
      catch(e){throw Error(format+' line '+(row+1)+'. '+e.message)}
    }
    if(tail)throw Error('Truncated '+format+' continuation.');
  }
  function label(s){
    if(!s||s.length>2048||/[\x00-\x1f\x7f]/.test(s))throw Error('Invalid object, group or material name.');
    return s;
  }
  function numeric(token){
    if(token.length>256||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(token)||
       !Number.isFinite(Math.fround(+token)))throw Error('Invalid numeric value.');
    return Number(token);
  }
  function readColors(text){
    const colors=new Map();
    let name;
    lines(text,'MTL',(key,s)=>{
      if(key==='newmtl'){
        // A newmtl without Kd must not erase a color on a later import.
        name=label(s);colors.set(name,null);
        if(colors.size>65536)throw Error('Too many materials.');
      }else if(key==='Kd'){
        if(!name)throw Error('Kd requires a material.');
        const rgb=s.split(/\s+/);
        if(rgb[0]==='spectral'||rgb[0]==='xyz')return;
        if(rgb.length===1)rgb.push(rgb[0],rgb[0]);
        if(rgb.length!==3)throw Error('Expected diffuse RGB.');
        colors.set(name,rgb.map(v=>Math.min(1,Math.max(0,numeric(v)))));
      }
    });
    return colors;
  }
  function index(s,n,kind){
    if(!/^[+-]?\d+$/.test(s)||!Number.isSafeInteger(+s)||+s===0||Math.abs(+s)>n)
      throw Error('Invalid '+kind+' index.');
    return +s>0?+s-1:n+(+s);
  }
  function object(name){
    const path=name.split('/').map(v=>v.trim()).filter(Boolean);
    return {name:path.pop()||name,path,ids:new Map(),p:[],f:[],mat:[],materials:[],palette:new Map(),vn:null};
  }
  function geometric(p,i,j,k,checkOnly=false){
    const a=3*i,b=3*j,c=3*k;
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
    if(!nx&&!ny&&!nz)throw Error('Zero-area triangle at import precision.');
    if(!checkOnly)return unit(nx,ny,nz);
  }
  function finish({name,path,p,f,mat,materials,vn},normals){
    const Positions=p.some(v=>Math.fround(v)!==v)?Float64Array:Float32Array;
    const part={name,path,p:new Positions(p),f:new Uint32Array(f),mat:new Uint32Array(mat),materials};
    if(!vn)return part;
    // OBJ can mix explicit and absent corner normals. Use only the affected
    // face's geometric normal for missing corners. Never smooth a material seam.
    const out=part.normals=new Float32Array(3*f.length);
    for(let i=0;i<f.length;i+=3){
      let normal;
      for(let j=i;j<i+3;j++){
        const k=3*vn[j];
        if(k>=0){
          out[3*j]=normals[k];out[3*j+1]=normals[k+1];out[3*j+2]=normals[k+2];
        }else{
          if(!normal)normal=geometric(p,f[i],f[i+1],f[i+2]);
          out.set(normal,3*j);
        }
      }
    }
    return part;
  }
  function unit(x,y,z){
    const length=Math.hypot(x,y,z);
    if(!length)throw Error('Zero length normal or degenerate face.');
    return [x/length,y/length,z/length];
  }
  function read(objText,mtlText=''){
    const colors=readColors(mtlText),p=[],normals=[],groups=new Map(),parts=[];
    let tex=0,target,explicit=false,name='Object',material='Default';
    let triangles=0,positions=0,polygonWork=0,materials=0;
    lines(objText,'OBJ',(key,s)=>{
      if(key==='v'||key==='vn'||key==='vt'){
        const args=s.split(/\s+/);
        if(key==='vt'){
          if(args.length>3)throw Error('Invalid texture coordinates.');
          args.forEach(numeric);
          if(++tex>maxPoints)throw Error('Too many texture coordinates.');
          return;
        }
        if(args.length<3||args.length>8||(key==='vn'&&args.length!==3))throw Error('Expected XYZ.');
        const [x,y,z]=args.map(numeric);
        if(key==='v')p.push(x,y,z);
        else normals.push(...unit(x,y,z));
        if(p.length>3*maxPoints||normals.length>3*maxPoints)throw Error('Too many positions or normals.');
      }else if(key==='o'){
        explicit=true;target=null;name=label(s||'Object '+(parts.length+1));
      }else if(key==='g'&&!explicit){
        name=label(s||'Object');target=groups.get(name);
      }else if(key==='usemtl'){
        material=label(s);
      }else if(key==='f'){
        const tokens=s.split(/\s+/);
        if(tokens.length<3||tokens.length>1024)throw Error('A face needs 3 to 1,024 corners.');
        triangles+=tokens.length-2;
        if(tokens.length>3)polygonWork+=tokens.length**2;
        if(triangles>maxTriangles||polygonWork>100000000)throw Error('Too many faces. Split or triangulate the OBJ first.');
        if(!target){
          if(parts.length>=4096)throw Error('Too many objects.');
          target=object(name);parts.push(target);
          if(!explicit)groups.set(name,target);
        }
        const t=target,ids=[],vn=[];
        for(const token of tokens){
          const fields=token.split('/');
          if(fields.length>3||!fields.at(-1))throw Error('Invalid face corner.');
          const i=index(fields[0],p.length/3,'position');
          if(fields[1])index(fields[1],tex,'texture');
          const normal=fields[2]?index(fields[2],normals.length/3,'normal'):-1;
          if(!t.ids.has(i)){
            if(++positions>maxPoints)throw Error('Too many part positions.');
            t.ids.set(i,t.ids.size);t.p.push(p[3*i],p[3*i+1],p[3*i+2]);
          }
          ids.push(t.ids.get(i));vn.push(normal);
        }
        if(!t.palette.has(material)){
          if(++materials>65536)throw Error('Too many part materials.');
          t.palette.set(material,t.materials.length);
          t.materials.push({name:material,rgb:(colors.get(material)||fallback).slice()});
        }
        const mat=t.palette.get(material);
        if(!t.vn&&vn.some(v=>v>=0))t.vn=new Array(t.f.length).fill(-1);
        if(ids.length===3){
          geometric(t.p,ids[0],ids[1],ids[2],true);
          t.f.push(...ids);t.mat.push(mat);
          if(t.vn)t.vn.push(...vn);
        }else{
          // The capper checks crossing edges and projects a simple loop into
          // its own oriented plane before ear clipping. Keep each corner normal.
          const tris=Cap.triangulate(t.p,ids,ids.length===4);
          const lookup=t.vn?new Map(ids.map((v,k)=>[v,vn[k]])):null;
          for(const id of tris){t.f.push(id);if(t.vn)t.vn.push(lookup.get(id))}
          for(let j=0;j<tris.length;j+=3)t.mat.push(mat);
        }
      }
    });
    if(!parts.length)throw Error('No polygon faces in OBJ.');
    return parts.map(part=>finish(part,normals));
  }
  return {read,readColors};
})();
