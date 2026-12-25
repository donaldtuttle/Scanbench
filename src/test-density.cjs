// Synthetic closed ring and OBJ import checks.
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const worker=fs.readFileSync('Scanbench.html','utf8').split('id="worker">')[1].split('</script>')[0];
const {work,Cap,CadObj}=new Function(worker+'\nreturn {work,Cap,CadObj};')();
const data=[];
for(let j=0;j<1000;j++){
 const t=j*2*Math.PI/1000;
 for(const z of [-.007,0,.007])data.push(Math.cos(t),Math.sin(t),z);
}
const a={p:new Float64Array(data),f:new Uint32Array()};
const copy=a.p.slice();
const wrap=(a,opt)=>work({op:'densityCloud',a,opt});
for(const [detail,threshold] of [[80,25],[112,40],[144,30]]){
 const {m,info}=wrap(a,{detail,threshold});
 assert.deepEqual(info.now,{boundary:0,nonmanifold:0,degenerate:0,inconsistent:0,crossings:0,components:1});
 assert.deepEqual(copy,a.p);
 assert.equal(info.input,3000);
 assert.equal(m.p.length/3-m.f.length/6,0,'Expected one tunnel');
 assert.equal(info.density,true);
}
assert.throws(()=>wrap(a,{detail:2}));
for(const threshold of [NaN,-1,0,4,96,Infinity])assert.throws(()=>wrap(a,{threshold}));
assert.throws(()=>wrap({...a,f:[0,1,2]}));
assert.throws(()=>wrap({p:new Float32Array(15),f:[]}));
const quad=[0,0,0, 1,0,0, 1,1,0, 0,1,.43];
assert.throws(()=>Cap.triangulate(quad,[0,1,2,3]),/bends/);
const obj=z=>'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 '+z+'\nf 1 2 3 4';
assert.equal(CadObj.read(obj(.43))[0].f.length,6);
assert.throws(()=>CadObj.read(obj(2)));
console.log('PASS • closed ring, tunnel, invalid density inputs, shallow OBJ warp and strict hole guard');

// Keep the oriented grid faces until connectivity changes. Never assume
// an arbitrary triangle pair is a quad.
let seed=701;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const pinch=Array.from({length:50},()=>[.2*(2*random()-1),.2*(2*random()-1),2*random()-1]);
assert.throws(()=>wrap({p:new Float64Array(pinch.flat()),f:[]},{detail:80,threshold:25}),/single grid point/);
const save=m=>work({op:'save',a:m,opt:{type:'quads'}}).blob;
(async()=>{
 const {m}=wrap(a,{detail:112,threshold:25}),q=m.quads;
 assert.equal(q.length*3,m.f.length*2);
 const blob=save(m),text=await blob.text();
 const faces=text.split('\n').filter(l=>l.startsWith('f '));
 assert.equal(faces.length,q.length/4);
 for(let i=0;i<faces.length;i++){
   const corners=faces[i].split(' ').slice(1).map(v=>Number(v)-1);
   assert.deepEqual(corners,Array.from(q.subarray(i*4,i*4+4)));
   const [a,b,c,d]=corners;
   assert.deepEqual([a,b,c,a,c,d],Array.from(m.f.subarray(i*6,i*6+6)));
 }
 const imported=CadObj.read(text);
 assert.equal(imported.length,1);
 assert.deepEqual(work({op:'audit',a:imported[0]}).info,work({op:'audit',a:m}).info);
 const moved=work({op:'transform',a:m,opt:{t:[1,2,3]}}).m;
 assert.deepEqual(moved.quads,q);
 assert.notEqual(moved.quads,q);
 assert.throws(()=>save({p:m.p,f:m.f}),/Density/);
 moved.f[0]=moved.f[1];
 assert.throws(()=>save(moved),/no longer match/);
 console.log('PASS • native quads, saved winding, translated mesh, stale connectivity rejection and CAD reimport');
})().catch(e=>{console.error(e);process.exitCode=1});
