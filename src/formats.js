// Geometry-only codecs. Coordinates are kept in source units (assumed mm).
const Formats = (() => {
  'use strict';
  const MAX_VERTS = 12000000, MAX_FACES = 20000000;
  const limit = () => { throw Error('Scan too large. Crop or simplify it in Revo Scan before import.'); };
  function check(g) {
    const {p,f} = g, count = p.length/3;
    if (!count || count%1 || f.length%3) throw Error('Expected XYZ points and triangular faces.');
    if (count > MAX_VERTS || f.length/3 > MAX_FACES) limit();
    for (let i=0; i<p.length; i++) if (!Number.isFinite(p[i])) throw Error('Invalid vertex coordinate.');
    for (let i=0; i<f.length; i++) {
      const j = f[i];
      if (!Number.isInteger(j) || j<0 || j>=count) throw Error('Face references a missing vertex.');
    }
    return g;
  }
  function triples(Type, max, initial=4096) {
    let a = new Type(3*Math.min(max,initial)), n=0;
    return {
      push(x,y,z) {
        if (n===a.length) {
          if (n>=max*3) limit();
          const next = new Type(Math.min(max*3,Math.max(12,2*n)));
          next.set(a); a=next;
        }
        a[n++]=x; a[n++]=y; a[n++]=z;
      },
      preservePrecision() {
        if(Type===Float64Array)return;
        Type=Float64Array;
        a=new Type(a);
      },
      get count() { return n/3; },
      get data() { return a; },
      finish() { return n===a.length ? a : a.slice(0,n); }
    };
  }
  function asciiNumber(s) {
    if (!s || !Number.isFinite(+s)) throw Error('Invalid numeric data in scan.');
    return +s;
  }
  function eachLine(bytes, visit) {
    // Decode in blocks to bound peak memory for million-face text meshes.
    const decoder = new TextDecoder();
    let tail = '';
    for (let i=0; i<bytes.length; i+=1048576) {
      const end = Math.min(i+1048576, bytes.length);
      const rows = (tail + decoder.decode(bytes.subarray(i,end),{stream:end<bytes.length})).split(/[\r\n]/);
      tail = rows.pop();
      for (const line of rows) visit(line);
      if (tail.length>16*1024*1024) throw Error('Text mesh line too long.');
    }
    if (tail) visit(tail);
  }
  function obj(bytes) {
    const verts = triples(Float32Array,MAX_VERTS), faces = triples(Uint32Array,MAX_FACES);
    let continued = '';
    eachLine(bytes, row => {
      if (!row) return;
      const line = (continued + row.split('#',1)[0]).trim();
      if (line.endsWith('\\')) {
        if (line.length>16*1024*1024) throw Error('OBJ line too long.');
        continued = line.slice(0,-1)+' '; return;
      }
      continued = '';
      if (!/^[vf](?:\s|$)/.test(line)) return;
      const parts = line.split(/\s+/);
      if (parts[0]==='v') {
        const x=asciiNumber(parts[1]),y=asciiNumber(parts[2]),z=asciiNumber(parts[3]);
        if(Math.fround(x)!==x||Math.fround(y)!==y||Math.fround(z)!==z){
          if(!Number.isFinite(Math.fround(x))||!Number.isFinite(Math.fround(y))||!Number.isFinite(Math.fround(z)))
            throw Error('OBJ coordinate outside numeric limits.');
          verts.preservePrecision();
        }
        verts.push(x,y,z);
      } else {
        if (parts.length<4) throw Error('Incomplete OBJ face.');
        let a,b;
        for (let k=1; k<parts.length; k++) {
          const token = parts[k], slash = token.indexOf('/');
          const index = Number(slash<0 ? token : token.slice(0,slash));
          if (!Number.isInteger(index) || !index || index < -verts.count || index>MAX_VERTS)
            throw Error('Invalid OBJ vertex index.');
          const c = index<0 ? verts.count+index : index-1;
          if (k===1) a=c;
          else if (k>=3) faces.push(a,b,c);
          b=c;
        }
      }
    });
    if (continued) throw Error('Truncated OBJ.');
    return {p:verts.finish(),f:faces.finish()};
  }
  // Open addressing with integer keys keeps STL welding exact and memory bounded.
  function weldTable(hint) {
    const verts = triples(Float32Array, MAX_VERTS, hint);
    let slots = new Uint32Array(1 << Math.max(8,Math.ceil(Math.log2(hint*1.6))));
    const xyz = new Float32Array(3), u = new Uint32Array(xyz.buffer);
    function hash(x,y,z) {
      xyz[0]=x||0; xyz[1]=y||0; xyz[2]=z||0;
      let h = Math.imul(u[0],0x9e3779b1)^Math.imul(u[1],0x85ebca77)^Math.imul(u[2],0xc2b2ae3d);
      h = Math.imul(h^(h>>>16),0x7feb352d);
      return (h^(h>>>15))&(slots.length-1);
    }
    function grow() {
      slots = new Uint32Array(2*slots.length);
      const p=verts.data;
      for (let i=0; i<verts.count; i++) {
        let k = hash(p[3*i],p[3*i+1],p[3*i+2]);
        while (slots[k]) k=(k+1)&(slots.length-1);
        slots[k]=i+1;
      }
    }
    function id(x,y,z) {
      x=Math.fround(x); y=Math.fround(y); z=Math.fround(z);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
        throw Error('Invalid STL vertex.');
      if (10*verts.count>=7*slots.length) grow();
      let k=hash(x,y,z);
      const p=verts.data;
      while (slots[k]) {
        const j=slots[k]-1;
        if (p[3*j]===x && p[3*j+1]===y && p[3*j+2]===z) return j;
        k=(k+1)&(slots.length-1);
      }
      verts.push(x,y,z);
      slots[k]=verts.count;
      return verts.count-1;
    }
    return {id,finish:verts.finish};
  }
  function stl(bytes) {
    const dv = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const count = bytes.length>=84 ? dv.getUint32(80,true) : 0;
    const binarySize = 84 + count*50;
    const head=bytes.subarray(0,256);
    if (bytes.length===binarySize || head.includes(0) || !/^\s*solid\b/i.test(new TextDecoder().decode(head))) {
      if (bytes.length<binarySize || !count) throw Error('Empty or truncated binary STL.');
      if (count>MAX_FACES) limit();
      const weld = weldTable(Math.ceil(count/2)+4), f = new Uint32Array(count*3);
      let j=0;
      for (let i=96; i<binarySize; i+=50)
        for (let k=i; k<i+36; k+=12)
          f[j++]=weld.id(dv.getFloat32(k,true),dv.getFloat32(k+4,true),dv.getFloat32(k+8,true));
      return {p:weld.finish(),f};
    }
    const weld=weldTable(4096), faces=triples(Uint32Array,MAX_FACES), ids=[];
    let inFacet=false;
    eachLine(bytes, row => {
      const line = row.trim();
      if (/^facet\b/i.test(line)) {
        if (inFacet) throw Error('Incomplete ASCII STL facet.');
        inFacet=true;
      } else if (/^vertex\b/i.test(line)) {
        if (!inFacet || ids.length>=3) throw Error('Unexpected ASCII STL vertex.');
        const v=line.split(/\s+/);
        ids.push(weld.id(asciiNumber(v[1]),asciiNumber(v[2]),asciiNumber(v[3])));
      } else if (/^endfacet\b/i.test(line)) {
        if (!inFacet || ids.length!==3) throw Error('Incomplete ASCII STL facet.');
        faces.push(ids[0],ids[1],ids[2]); ids.length=0; inFacet=false;
      }
    });
    if (inFacet || !faces.count) throw Error('Empty or truncated ASCII STL.');
    return {p:weld.finish(),f:faces.finish()};
  }

  const plyTypes = new Map();
  for (const [names,method,size,integer] of [
    ['char int8','getInt8',1,true], ['uchar uint8','getUint8',1,true],
    ['short int16','getInt16',2,true], ['ushort uint16','getUint16',2,true],
    ['int int32','getInt32',4,true], ['uint uint32','getUint32',4,true],
    ['float float32','getFloat32',4,false], ['double float64','getFloat64',8,false]
  ]) {
    for (const name of names.split(' ')) plyTypes.set(name,{method,size,integer});
  }
  function plyHeader(bytes) {
    let end = -1;
    const marker = 'end_header';
    for (let i=0; i<Math.min(bytes.length,1048576); i++) {
      if (bytes[i]!==101 || (bytes[i-1]!==10 && bytes[i-1]!==13)) continue;
      let j=0;
      while (j<marker.length && marker.charCodeAt(j)===bytes[i+j]) j++;
      if (j!==marker.length) continue;
      let k=i+j;
      while (bytes[k]===32 || bytes[k]===9) k++;
      if (bytes[k]!==13 && bytes[k]!==10) continue;
      end=k+(bytes[k]===13 && bytes[k+1]===10 ? 2 : 1); break;
    }
    if (end<0) throw Error('Missing or oversized PLY header.');
    const header = new TextDecoder().decode(bytes.subarray(0,end)).trim().split(/[\r\n]+/);
    if (header.shift().trim()!=='ply') throw Error('Invalid PLY signature.');
    const elements=[];
    let format, el;
    for (const line of header) {
      const t=line.trim().split(/\s+/);
      if (t[0]==='format') {
        if (t[2]!=='1.0') throw Error('Only version 1.0 PLY is supported.');
        format=t[1];
      } else if (t[0]==='element') {
        if (!Number.isSafeInteger(+t[2]) || +t[2]<0) throw Error('Invalid PLY element count.');
        if (+t[2]>(t[1]==='vertex' ? MAX_VERTS : MAX_FACES)) limit();
        el={name:t[1], count:+t[2], props:[], min:0};
        elements.push(el);
      } else if (t[0]==='property') {
        const list=t[1]==='list';
        const countType = list ? plyTypes.get(t[2]) : null;
        const type = plyTypes.get(t[list ? 3 : 1]), name=t[list ? 4 : 2];
        if (!el || !name || !type || (list && !countType?.integer)) throw Error('Unsupported PLY property.');
        const axis = el.name==='vertex' && name.length===1 ? 'xyz'.indexOf(name) : -1;
        const indices = el.name==='face' && (name==='vertex_indices' || name==='vertex_index');
        if ((axis>=0 && list) || (indices && (!list || !type.integer))) throw Error('Invalid PLY property type.');
        el.props.push({type,countType,axis,indices});
        el.min+= (countType || type).size;
      }
    }
    if (!['ascii','binary_little_endian','binary_big_endian'].includes(format))
      throw Error('Unsupported PLY encoding.');
    const verts = elements.filter(e=>e.name==='vertex');
    if (verts.length!==1 || !verts[0].count || [0,1,2].some(x=>!verts[0].props.some(p=>p.axis===x)))
      throw Error('Expected one PLY vertex element with XYZ coordinates.');
    const faces = elements.filter(e=>e.name==='face');
    if (faces.length>1 || (faces[0]?.count && faces[0].props.filter(p=>p.indices).length!==1))
      throw Error('Expected PLY face vertex_indices.');
    let min=0;
    for (const e of elements) {
      if (!e.min && e.count) throw Error('Missing PLY properties.');
      min+=(format==='ascii' ? e.props.length : e.min)*e.count;
    }
    if (min>bytes.length-end) throw Error('Truncated PLY body.');
    return {format,elements,end,n:verts[0].count,m:faces[0]?.count || 0};
  }
  function ply(bytes) {
    const {format,elements,end,n,m} = plyHeader(bytes);
    const p=new Float32Array(3*n), faces=triples(Uint32Array,MAX_FACES,m);
    const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const ascii=format==='ascii', little=format==='binary_little_endian';
    let at=end;
    function read(t,skip=false) {
      if (ascii) {
        while (at<bytes.length && bytes[at]<=32) at++;
        const start=at;
        while (at<bytes.length && bytes[at]>32) at++;
        if (start===at || at-start>128) throw Error('Malformed ASCII PLY data.');
        if (skip) return 0;
        let s='';
        for (let j=start;j<at;j++) s+=String.fromCharCode(bytes[j]);
        return asciiNumber(s);
      }
      const offset=at;
      at+=t.size;
      if (at>bytes.length) throw Error('Truncated binary PLY data.');
      return skip ? 0 : dv[t.method](offset,little);
    }
    for (const el of elements) {
      for (let i=0;i<el.count;i++) {
        for (const prop of el.props) {
          const {type,countType,axis,indices}=prop;
          if (!countType) {
            if (axis>=0) p[i*3+axis]=read(type);
            else read(type,true);
            continue;
          }
          const len=read(countType);
          if (!Number.isInteger(len) || len<0 || len>(bytes.length-at)/(ascii ? 1 : type.size))
            throw Error('Invalid PLY list length.');
          if (!indices) {
            if (ascii) for (let j=0;j<len;j++) read(type,true);
            else at+=type.size*len;
            continue;
          }
          if (len<3) throw Error('Incomplete PLY face.');
          let a,b;
          for (let j=0;j<len;j++) {
            const c=read(type);
            if (!Number.isInteger(c) || c<0 || c>=n) throw Error('Invalid PLY vertex index.');
            if (!j) a=c;
            else if (j>=2) faces.push(a,b,c);
            b=c;
          }
        }
      }
    }
    return {p,f:faces.finish()};
  }

  function parse(input,filename) {
    const bytes=ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer,input.byteOffset,input.byteLength) : new Uint8Array(input);
    if (!bytes.length) throw Error('File is empty.');
    if (bytes.length>1024*1024*1024) limit();
    const fmt = String(filename).toLowerCase().split('.').pop();
    if (fmt==='obj') return check(obj(bytes));
    if (fmt==='stl') return check(stl(bytes));
    if (fmt==='ply') return check(ply(bytes));
    throw Error('Import an STL, OBJ or PLY scan.');
  }

  function writeStl({p,f}) {
    if (!f.length) throw Error('STL requires a triangle mesh. Export point clouds as PLY or OBJ.');
    const buf=new ArrayBuffer(84+(f.length/3)*50), dv=new DataView(buf);
    dv.setUint32(80,f.length/3,true);
    for (let i=0, k=84;i<f.length;i+=3,k+=50) {
      const a=3*f[i], b=3*f[i+1], c=3*f[i+2];
      const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
      const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      const len=Math.hypot(nx,ny,nz)||1;
      dv.setFloat32(k,nx/len,true); dv.setFloat32(k+4,ny/len,true); dv.setFloat32(k+8,nz/len,true);
      for (let j=0;j<3;j++) {
        dv.setFloat32(k+12+j*4,p[a+j],true);
        dv.setFloat32(k+24+j*4,p[b+j],true);
        dv.setFloat32(k+36+j*4,p[c+j],true);
      }
    }
    return new Blob([buf],{type:'model/stl'});
  }
  function writePly({p,f}) {
    let header='ply\nformat binary_little_endian 1.0\ncomment units mm\nelement vertex '+p.length/3+
      '\nproperty float x\nproperty float y\nproperty float z\n';
    if (f.length) header+='element face '+f.length/3+'\nproperty list uchar int vertex_indices\n';
    header+='end_header\n';
    const buf=new ArrayBuffer(4*p.length+13*(f.length/3)), dv=new DataView(buf);
    let k=0;
    for (let i=0;i<p.length;i++,k+=4) dv.setFloat32(k,p[i],true);
    for (let i=0;i<f.length;i+=3,k+=13) {
      dv.setUint8(k,3); dv.setInt32(k+1,f[i],true);
      dv.setInt32(k+5,f[i+1],true); dv.setInt32(k+9,f[i+2],true);
    }
    return new Blob([header,buf],{type:'application/octet-stream'});
  }
  function writeObj({p,f,quads},asQuads=false) {
    if(asQuads&&(!quads?.length||quads.length%4||quads.length*3!==f.length*2))
      throw Error('Apply a Density mesh to export its original quads.');
    const chunks=['# Units: mm\n'], lines=[];
    const flush=()=>{ chunks.push(lines.join('')); lines.length=0; };
    for (let i=0;i<p.length;i+=3) {
      lines.push('v '+p[i]+' '+p[i+1]+' '+p[i+2]+'\n');
      if (lines.length>=16384) flush();
    }
    if(asQuads)lines.push('s 1\n');
    for (let i=0;i<f.length;i+=asQuads?6:3) {
      if(asQuads){
        const j=i/6*4,a=quads[j],b=quads[j+1],c=quads[j+2],d=quads[j+3];
        if(f[i]!==a||f[i+1]!==b||f[i+2]!==c||f[i+3]!==a||f[i+4]!==c||f[i+5]!==d||
           a===b||a===c||a===d||b===c||b===d||c===d)
          throw Error('The triangles no longer match the Density quads. Export the current mesh as triangles.');
        lines.push('f '+(a+1)+' '+(b+1)+' '+(c+1)+' '+(d+1)+'\n');
      }else lines.push('f '+(f[i]+1)+' '+(f[i+1]+1)+' '+(f[i+2]+1)+'\n');
      if (lines.length>=16384) flush();
    }
    flush();
    return new Blob(chunks,{type:'model/obj'});
  }
  function exportFile(g,fmt) {
    check(g);
    if (fmt==='stl') return writeStl(g);
    if (fmt==='ply') return writePly(g);
    if (fmt==='obj') return writeObj(g);
    if (fmt==='quads') return writeObj(g,true);
    throw Error('Choose STL, PLY or OBJ.');
  }
  return {parse,exportFile};
})();
