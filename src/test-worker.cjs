// Exercise the exact worker embedded in the download, with real transfers.
const {Worker}=require('node:worker_threads');
const fs=require('node:fs'),assert=require('node:assert/strict');
const page=fs.readFileSync('Scanbench.html','utf8');
const code=page.match(/<script type="text\/plain" id="worker">([\s\S]*?)<\/script>/)[1];
const demo=new Function(fs.readFileSync('demo.js','utf8')+';return demoMesh')();
const workerCode="const {parentPort}=require('node:worker_threads'); const self={postMessage:(...args)=>parentPort.postMessage(...args)};"+code+";parentPort.on('message',data=>self.onmessage({data}));";
async function run(op,a,b,opt) {
 const w=new Worker(workerCode,{eval:true});
 try{return await new Promise((resolve,reject)=>{
  w.on('error',reject);
  w.once('message',d=>d.error?reject(Error(d.error)):resolve(d));
  w.postMessage({op,a,b,opt},op==='load'?[opt.buf]:[]);
 })}finally{await w.terminate()}
}
(async()=>{
 const broken=demo(),whole=demo(false);
 const {m:res}=await run('mirror',broken,null,{axis:0,side:-1,offset:0});
 function pts(g){return Array.from({length:g.p.length/3},(_,i)=>g.p.slice(i*3,3*i+3).join(',')).sort()}
 assert.deepEqual(pts(res),pts(whole));
 const closed={boundary:0,nonmanifold:0,degenerate:0,inconsistent:0,components:1,crossings:0};
 assert.deepEqual((await run('audit',res)).info,closed);
 for(let type of ['stl','ply','obj']){
   let {blob}=await run('save',res,null,{type}),buf=await blob.arrayBuffer();
   let {m}=await run('load',null,null,{buf,name:'test.'+type});
   assert.equal(buf.byteLength,0);assert.deepEqual(pts(m),pts(whole));
   assert.deepEqual((await run('audit',m)).info,closed);
 }
 const m={p:res.p,f:new Uint32Array(0)};
 const {m:cloud}=await run('combine',m,m,{voxel:.01});
 assert.ok(!cloud.f.length);assert.equal(cloud.p.length,res.p.length);
 await assert.rejects(()=>run('save',cloud,null,{type:'stl'}));
 const {blob}=await run('save',cloud,null,{type:'ply'});
 const {m:cloud2}=await run('load',null,null,{buf:await blob.arrayBuffer(),name:'test.ply'});
 assert.deepEqual(cloud.p,cloud2.p);
 console.log('PASS. Packed worker restored reference geometry, transferred buffers and retained topology across STL/PLY/OBJ. Point cloud merge and PLY round-trip passed.');
})().catch(e=>{console.error(e);process.exitCode=1})
