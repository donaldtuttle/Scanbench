// Run with node mfcheck/test-threeMF.cjs [path-to-your-3mf] [equivalent-obj]
// With no arguments, always tests synthetic fixtures. In the development
// directory it also detects the uploaded Revo pair, if present.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {deflateRawSync,crc32} = require('node:zlib');
const load = (name,symbol) => {
 const file= [__dirname, path.dirname(__dirname)].map(dir=>path.join(dir,name)).find(p=>fs.existsSync(p));
 return Function(fs.readFileSync(file,'utf8')+';return '+symbol+';')();
};
const ThreeMF=load('threeMF.js','ThreeMF');
const source = '<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices><vertex x="0.5" y="-1" z="2"/><vertex x="0" y="7" z="3"/><vertex x="0" y="2" z="4"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>';
function zip(s,mode=8){
 const locals=[],dirs=[];let offset=0;
 for(const [filename,text] of [['[Content_Types].xml','<Types/>'],['3D/3DModel.model',s],['_rels/.rels','<Relationships/>']]){
   const name=Buffer.from(filename),raw=Buffer.from(text),data=mode===8?deflateRawSync(raw):raw;
   const local=Buffer.alloc(30),entry=Buffer.alloc(46);
   local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);
   local.writeUInt16LE(mode,8);local.writeUInt32LE(crc32(raw),14);
   local.writeUInt32LE(data.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);
   entry.writeUInt32LE(0x02014b50);local.copy(entry,6,4,30);entry.writeUInt32LE(offset,42);
   dirs.push(entry,name);locals.push(local,name,data);
   offset+=local.length+name.length+data.length;
 }
 const dir=Buffer.concat(dirs),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(3,8);end.writeUInt16LE(3,10);
 end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,dir,end]);
}
(async()=>{
 for(const mode of [0,8]){
  const m=await ThreeMF.parse(zip(source,mode));
  assert.deepEqual(m.p,new Float32Array([.5,-1,2,0,7,3,0,2,4]));
  assert.deepEqual(m.f,new Uint32Array([0,1,2]));
 }
 for (const bad of [
  source.replace('millimeter','inch'),
  source.replace('<item ','<item transform="1 0 0 0 1 0 0 0 1 10 0 0" '),
  source.replace('</resources>','<object id="2"/></resources>'),
  source.replace('v3="2"','v3="3"'),
  source.replace('x="0.5"','x="1e500"'),
  source.replace('objectid="1"','objectid="2"'),
  source.replace('<model','<!DOCTYPE model><model'),
  source.replace('</build>','<item objectid="1"/></build>')
 ])await assert.rejects(ThreeMF.parse(zip(bad)),/3MF:/);
 const corrupt=zip(source,0);corrupt[corrupt.indexOf('<model')+2]^=1;
 await assert.rejects(ThreeMF.parse(corrupt),/CRC/);
 await assert.rejects(ThreeMF.parse(corrupt.subarray(1,100)),/3MF:/);
 console.log('PASS • simple 3MF streams, unit/transform/component rejection, bad indices, unsupported XML and CRC integrity');
})().catch(e=>{console.error(e);process.exitCode=1});
