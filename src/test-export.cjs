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
const crypto=require('crypto'),path=require('path'),hash=m=>crypto.createHash('sha256').update(m).digest('hex');
(async()=>{
 const good=await run('preflight',demo(false));
 assert.equal(good.info.audit.nonmanifold,0);
 assert.equal(good.info.audit.crossings,0);
 assert.equal(good.info.audit.boundary,0);
 await assert.rejects(()=>run('preflight',{p:new Float32Array([0,0,0]),f:new Uint32Array()}));
 const x={p:new Float32Array([0,0,0,1,0,0,0,1,0,0,0,0,1,0,0,0,-1,0,0,0,0,1,0,0,0,0,1]),f:new Uint32Array([0,1,2,4,3,5,6,7,8])};
 const folded=await run('preflight',x);
 assert.equal(folded.info.source.nonmanifold,0);
 assert.equal(folded.info.audit.nonmanifold,1);
 assert.equal(folded.info.stlVertices,5);
 console.log('PASS • closed mesh, raw cloud rejection and duplicated indexes.');
})().catch(e=>{console.error(e);process.exitCode=1});
