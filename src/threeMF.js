// Narrow import for Revo Scan: one plain mesh, one untransformed build item,
// millimeter coordinates, optional per-vertex colors (geometry only).
// Reject other 3MF dialects explicitly instead of ignoring placement or units.
const ThreeMF = (() => {
  'use strict';
  const LIMIT = 256 * 1024 * 1024;
  const utf8 = bytes => new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  function check(test, why) {
    if (!test) throw Error('3MF: '+why+'. Try exporting a meshed OBJ or STL from Revo Scan.');
  }
  function checksum(bytes) {
    const table = new Uint32Array(256);
    for (let j=0;j<256;j++) {
      let x=j;
      for(let k=0;k<8;k++) x=(x>>>1)^((x&1)?0xedb88320:0);
      table[j]=x;
    }
    let x=-1;
    for(let i=0;i<bytes.length;i++) x=(x>>>8)^table[(x^bytes[i])&255];
    return (~x)>>>0;
  }
  // No file extraction, path traversal, network or general-purpose XML parser.
  // Only the model part is inflated, with a bound on the actual output bytes.
  async function unpack(input) {
    const data=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
    const d=new DataView(data.buffer,data.byteOffset,data.byteLength);
    const u=(i)=>d.getUint32(i,true),s=(i)=>d.getUint16(i,true);
    const end=data.length-22;
    if(end>=0 && u(end)===0x06054b50 && s(end+10)>3)throw Error('3MF: expected a simple three-entry Revo Scan archive. This file may be a printer project with separate cuts. Export one mesh with edits applied as STL or OBJ.');
    check(end>=0 && u(end)===0x06054b50 && s(end+20)===0 && !u(end+4) && s(end+8)===3 && s(end+10)===3,
      'expected a simple three-entry Revo Scan archive');
    let pos=u(end+16);
    const central=pos;
    check(pos+u(end+12)===end,'invalid directory');
    const seen=new Set(),paths=['[content_types].xml','3d/3dmodel.model','_rels/.rels'];
    let model;
    for(let i=0;i<3;i++){
      check(pos+46<=end && u(pos)===0x02014b50,'damaged ZIP directory');
      const n=s(pos+28),flags=s(pos+8),method=s(pos+10),crc=u(pos+16),size=u(pos+20),length=u(pos+24),local=u(pos+42);
      check(pos+46+n<=end && local+30<=central && u(local)===0x04034b50 && !(flags&~0x800) && (method===8||method===0)
        && s(local+6)===flags && s(local+8)===method && s(local+26)===n && !s(pos+34),'unsupported ZIP format');
      const path=utf8(data.subarray(pos+46,pos+46+n)).toLowerCase();
      const start=local+30+n+s(local+28);
      check(paths.includes(path)&&!seen.has(path)&&start+size<=central&&
        utf8(data.subarray(local+30,local+30+n)).toLowerCase()===path,'unexpected archive entry');
      seen.add(path);
      if(path===paths[1]){
        check(length>0 && length<=LIMIT && size<=LIMIT && (method!==0 || size===length),'invalid size or model XML above 256 MiB');
        check(u(local+14)===crc && u(local+18)===size && u(local+22)===length,'ZIP header mismatch');
        model={method,crc,length,src:data.subarray(start,start+size)};
      }
      pos+=46+n+s(pos+30)+s(pos+32);
    }
    check(pos===end && model,'missing model part');
    const {method,crc,length,src}=model;
    let bytes=src;
    if(method===8){
      let stream;
      try {stream=new DecompressionStream('deflate-raw');}
      catch(e){throw Error('3MF requires a browser supporting deflate-raw. Try a current desktop Edge or Chrome.');}
      const reader=new Blob([src]).stream().pipeThrough(stream).getReader();
      bytes=new Uint8Array(length);
      let written=0;
      try{
        for(;;){
          const {done,value}=await reader.read();if(done)break;
          check(written+value.byteLength<=length,'expanded archive exceeds its declared size');
          bytes.set(value,written); written+=value.byteLength;
        }
      }finally{reader.cancel().catch(()=>{});}
      check(written===length,'truncated model');
    }
    check(checksum(bytes)===crc,'model CRC mismatch');
    return utf8(bytes);
  }
  // A strict grammar keeps object/build semantics explicit. These regexes
  // consume the entire model in order. Unknown elements and attributes fail.
  function mesh(text){
    let at=0;
    function accept(re) {
      re.lastIndex=at;
      const x=re.exec(text);
      if(x)at=re.lastIndex;
      return x;
    }
    function need(re,why){
      const m=accept(re);
      check(m,why||'only one untransformed Revo Scan mesh is supported');
      return m;
    }
    accept(/\s*<\?xml\s+version="1\.0"\s+encoding="UTF-8"\s*\?>/iy);
    need(/\s*<model\s+unit="millimeter"(?:\s+xmlns:m="http:\/\/schemas\.microsoft\.com\/3dmanufacturing\/material\/2015\/02")?\s+xmlns="http:\/\/schemas\.microsoft\.com\/3dmanufacturing\/core\/2015\/02"\s*>\s*<resources>/y,
      'expected Revo Scan millimeter geometry');
    const colors=accept(/\s*<m:colorgroup\s+id="([1-9]\d*)">/y);
    if(colors){
      let count=0;
      const color=/\s*<m:color\s+color="#[a-f0-9]{6}(?:[a-f0-9]{2})?"\s*\/>/iy;
      while(accept(color))count++;
      check(count>0,'empty color group');
      need(/\s*<\/m:colorgroup>/y);
    }
    const id=need(/\s*<object\s+id="([1-9]\d*)"(?:\s+type="model")?\s*>\s*<mesh>\s*<vertices>/y)[1];
    const vertex=/\s*<vertex\s+x="([+0-9.eE-]{1,48})"\s+y="([+0-9.eE-]{1,48})"\s+z="([+0-9.eE-]{1,48})"\s*\/>/y;
    const triangle=/\s*<triangle\s+v1="(\d{1,10})"\s+v2="(\d{1,10})"\s+v3="(\d{1,10})"(?:\s+pid="\d+"\s+p1="\d+"\s+p2="\d+"\s+p3="\d+")?\s*\/>/y;
    function read(re,Type,limit,n) {
      let data=new Type(3072),i=0,row;
      while((row=accept(re))){
        check(i<3*limit,'mesh exceeds the vertex or triangle limit');
        if(i===data.length){
          const bigger=new Type(Math.min(3*limit,2*i));bigger.set(data);data=bigger;
        }
        for(let j=1;j<=3;j++){
          const v=Number(row[j]);
          check(n?v<n:Number.isFinite(Math.fround(v)),n?'invalid face index':'invalid vertex coordinate');
          data[i++]=v;
        }
      }
      check(i>0,'missing or invalid vertex or triangle data');
      return data.slice(0,i);
    }
    const p=read(vertex,Float32Array,3000000,0);
    need(/\s*<\/vertices>\s*<triangles>/y);
    const f=read(triangle,Uint32Array,6000000,p.length/3);
    need(/\s*<\/triangles>\s*<\/mesh>\s*<\/object>\s*<\/resources>\s*<build>/y);
    const built=need(/\s*<item\s+objectid="([1-9]\d*)"\s*\/>\s*<\/build>\s*<\/model>\s*$/y)[1];
    check(id===built,'build item does not match the mesh');
    return {p,f};
  }
  return {checksum,async parse(input){return mesh(await unpack(input))}};
})();
