'use strict';
// Exercise both opt-in and manual modes, the new demo and the pre-existing
// suite including the 100,000 sample check under opt.advanced=true.
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('Scanbench.html','utf8');
const worker=html.split('id="worker">')[1].split('</script>')[0];
const {work,demo}=new Function(worker+'\n'+fs.readFileSync('cloud-demo.js','utf8')+'\nreturn {work,demo:unevenCloudDemo}')();
const a=demo(),copy=a.p.slice(),mesh=(a,advanced,maxEdge=0)=>work({op:'meshCloud',a,opt:{advanced,maxEdge}});
const legacy=mesh(a,false),adv=mesh(a,true);
assert.equal(legacy.m.f.length/3,1087);
assert.equal(adv.info.recovered,288);
assert.equal(adv.info.now.components,1);
assert.equal(adv.info.input,752);
assert.equal(adv.info.used,752);
assert.equal(adv.info.now.boundary,137);
assert.equal(adv.info.autoEdge,true);
assert.equal(adv.m.f.length,legacy.m.f.length+3*adv.info.recovered);
function keys({p,f}){
 const s=new Set();
 for(let i=0;i<f.length;i+=3)s.add([0,1,2].map(k=>p.subarray(3*f[i+k],3*f[i+k]+3).join(',')).sort().join('|'));
 return s;
}
const kept=keys(adv.m);
for(const k of keys(legacy.m))assert(kept.has(k),'Lost standard triangle');
for(const limit of [1.6,2.4,3.2]){
 const capped=mesh(a,true,limit);
 assert.equal(capped.info.recovered,0);
 assert.equal(capped.info.autoEdge,false);
 assert.equal(capped.info.maxEdge,limit);
 assert.deepEqual(capped.m,mesh(a,false,limit).m);
}
const rows=[];
for(let i=0;i<a.p.length;i+=3)rows.push([...a.p.slice(i,i+3)]);
const reversed={p:new Float32Array([...rows.reverse(),...rows.slice(0,100)].flat()),f:new Uint32Array()};
assert.deepEqual(mesh(reversed,true).m,adv.m,'unstable under duplicate/shuffle');
assert.deepEqual(a.p,copy);assert.equal(a.f.length,0);
const original=fs.readFileSync('test-cloud-mesh.cjs','utf8'),needle="op:'meshCloud',a,opt:{maxEdge}";
assert.equal(original.split(needle).length,2);
new Function('require',original.replace(needle,"op:'meshCloud',a,opt:{maxEdge,advanced:true}"))(require);
console.log('PASS Advanced Surface preserves standard triangles on the demo, stable with reordering/duplicates, exact manual parity and all original cloud tests.');
