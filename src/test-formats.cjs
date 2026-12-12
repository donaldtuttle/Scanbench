// node test-formats.cjs [--large]     (requires Node 18+)
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const Formats = new Function(fs.readFileSync(path.join(__dirname,'formats.js'),'utf8')+'\nreturn Formats;')();
const parse = (source,ext) => Formats.parse(typeof source==='string'?Buffer.from(source):source, 'Test File.'+ext);
const simple = {p:Float32Array.of(0,0,0, 2,0,0, 2,3,0, 0,3,0), f:Uint32Array.of(0,1,2,0,2,3)};
const cloud = {p:simple.p,f:new Uint32Array()};
const lines = ['v 0 0 0 0 0 0','v 2 0 0','v 2e0 3 0','v 0 3 0'].join('\r\n');
const plyHeader=['ply','format ascii 1.0','comment scan test','element vertex 4','property uchar red','property float32 y','property double z','property int x','property list uchar float values','element face 1','property uchar blue','property list uchar int vertex_indices','property list ushort float texcoord','end_header',''].join('\r\n');
const plyBody='240 0 0 0 1 0.2\n248 0 0 2 0\n20 3 0 2 0\n200 3 0 0 0\n200 4 0 1 2 3 2 0.1 0.9';
const asciiStl = 'solid fixture\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 2 0 0\nvertex 2 3 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex -0 0 0\nvertex 2 3 0\nvertex 0 3 0\nendloop\nendfacet\nendsolid fixture';
async function basic() {
  assert.deepEqual(parse(lines,'obj'),cloud);
  assert.deepEqual(parse(lines+'\nvt 0 0\nf -4/1 -3/1 -2/1 \\\r\n -1/1 # foo','obj'),simple);
  assert.deepEqual(parse(plyHeader+plyBody,'PLY'),simple);
  assert.deepEqual(parse(asciiStl,'stl'),simple);
  for (const little of [false,true]) {
    const buf=Buffer.alloc(4*(1+4+8+4+1) + 1+1+4*4+2);
    const dv=new DataView(buf.buffer); let k=0;
    for(let i=0;i<4;i++) {
      dv.setUint8(k++,128); dv.setFloat32(k,simple.p[i*3+1],little); k+=4;
      dv.setFloat64(k,simple.p[i*3+2],little); k+=8;
      dv.setInt32(k,simple.p[i*3],little); k+=4; dv.setUint8(k++,0);
    }
    dv.setUint8(k++,180); dv.setUint8(k++,4);
    for(let j=0;j<4;j++) { dv.setInt32(k,j,little); k+=4; }
    dv.setUint16(k,0,little);
    const bytes=Buffer.concat([Buffer.from(plyHeader.replace('ascii','binary_'+(little?'little':'big')+'_endian')),buf]);
    assert.deepEqual(parse(bytes,'ply'),simple);
    assert.throws(()=>parse(bytes.subarray(0,-3),'ply'));
  }
  for (const fmt of ['ply','stl','obj']) {
    const out=Formats.exportFile(simple,fmt);
    assert.ok(out instanceof Blob);
    const buffer=await out.arrayBuffer();
    assert.deepEqual(parse(buffer,fmt),simple);
    if (fmt==='stl') {
      assert.equal(new DataView(buffer).getFloat32(92,true),1);
      new Uint8Array(buffer).set(Buffer.from('solid binary header'));
      assert.deepEqual(parse(buffer,fmt),simple);
      assert.throws(()=>parse(buffer.slice(0,-1),fmt));
      assert.throws(()=>Formats.exportFile(cloud,fmt));
    } else assert.deepEqual(parse(await Formats.exportFile(cloud,fmt).arrayBuffer(),fmt),cloud);
  }
  assert.throws(()=>parse('','ply'));
  assert.throws(()=>parse('abc','3mf'));
  assert.throws(()=>parse(plyHeader.replace('vertex 4','vertex 4000000000')+plyBody,'ply'));
  assert.throws(()=>parse(plyHeader+plyBody.replace('0 1 2 3','0 1 2 4'),'ply'));
  assert.throws(()=>parse(plyHeader+plyBody.replace('0 1 2 3','0 1 2 -1'),'ply'));
  assert.throws(()=>parse(plyHeader+plyBody.replace('0 1 2 3','0 1 2 NaN'),'ply'));
  assert.throws(()=>parse(asciiStl.replace('vertex 2 3 0','vertex 2 3'),'stl'));
  assert.throws(()=>parse(asciiStl.replace('vertex 2 3 0','vertex 2 3 Inf'),'stl'));
  assert.throws(()=>parse(lines+'\nf 1 2 5','obj'));
  assert.throws(()=>parse(lines+'\nf 1 2 -5','obj'));
  assert.throws(()=>parse(lines+'\nf 1 2 0','obj'));
  assert.throws(()=>parse(lines+'\nv 4 1 1e39','obj'));
  assert.throws(()=>Formats.exportFile({p:simple.p,f:Uint32Array.of(1,2,10)},'ply'));
  console.log('Passed codec, welding, triangulation and malformed-input checks.');
}
async function large() {
  const nx=720, ny=720;
  const p=new Float32Array(3*(nx+1)*(ny+1)), f=new Uint32Array(6*nx*ny);
  let k=0;
  for(let y=0;y<=ny;y++) for(let x=0;x<=nx;x++) {
    const i=y*(nx+1)+x;
    p[3*i]=x/10; p[3*i+1]=y/10; p[3*i+2]=Math.sin(x/50)+Math.cos(y/10);
    if(x<nx&&y<ny) {f.set([i,i+1,i+nx+2, i,i+nx+2,i+nx+1],k); k+=6;}
  }
  for (const fmt of ['stl','ply','obj']) {
    const start=performance.now(), bytes=await Formats.exportFile({p,f},fmt).arrayBuffer(), mid=performance.now();
    const g=parse(bytes,fmt);
    const end=performance.now();
    assert.equal(g.p.length,p.length);
    assert.equal(g.f.length,f.length);
    for(let j=0;j<f.length;j++)
      for(let d=0;d<3;d++) if(g.p[g.f[j]*3+d]!==p[f[j]*3+d]) throw Error('Geometry mismatch');
    console.log(fmt,(bytes.byteLength/1e6).toFixed(1)+' MB',g.p.length/3,'points',g.f.length/3,'triangles',Math.round(mid-start)+'ms export',Math.round(end-mid)+'ms import');
  }
}
(async()=>{await basic(); if(process.argv.includes('--large')) await large()})().catch(e=>{ console.error(e); process.exitCode=1; });
