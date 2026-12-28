'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const engine=fs.readFileSync('Scanbench.html','utf8').match(/<script type="text\/plain" id="worker">([\s\S]*?)<\/script>/)[1];
const {CloudAnalysis,Registration,work}=new Function(engine+'\nreturn {CloudAnalysis,Registration,work}')();
const cloud=rows=>({p:new Float64Array(rows.flat()),f:new Uint32Array()});
const rng=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const mid=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
const quant=(a,x)=>[...a].sort((a,b)=>a-b)[Math.floor(x*(a.length-1))];
const tau=2*Math.PI;
function rotated(rows,normals,seed){
 const r=rng(seed),a=1.8*r(),b=.9*r(),c=Math.cos(a),s=Math.sin(a),u=Math.cos(b),v=Math.sin(b),scale=.3+3*r();
 const rot=([x,y,z])=>[c*x-s*y,s*u*x+c*u*y-v*z,s*v*x+c*v*y+u*z];
 return {rows:rows.map(p=>rot(p).map((x,i)=>x*scale+[7,-2,9][i])),normals:normals?.map(rot)};
}
function plate(seed){
 const r=rng(seed),rows=[],normals=[];
 for(let i=0;i<35;i++)for(let j=0;j<35;j++){
  if((i-17)**2+(j-17)**2<25)continue;
  rows.push([i*.2+.03*(r()-.5),j*.2+.03*(r()-.5),.001*(seed%5)*(r()-.5)]);
  normals.push([0,0,1]);
 }
 return {rows,normals};
}
function cylinder(seed){
 const r=rng(seed),rows=[],normals=[];
 for(let i=0;i<70;i++)for(let j=0;j<24;j++){
  const t=tau*(i+(r()-.5)*.18)/70,d=2+.003*(r()-.5);
  rows.push([d*Math.cos(t),d*Math.sin(t),j*.15+.025*(r()-.5)]);normals.push([Math.cos(t),Math.sin(t),0]);
 }
 return {rows,normals};
}
function sphere(seed){
 const r=rng(seed),rows=[],normals=[];
 for(let i=0;i<1800;i++){
  const z=1-2*(i+.5)/1800,t=i*Math.PI*(3-Math.sqrt(5)),s=Math.sqrt(1-z*z),n=[s*Math.cos(t),s*Math.sin(t),z];normals.push(n);rows.push(n.map(x=>x*(4+.004*(r()-.5))));
 }
 return {rows,normals};
}
function ring(seed){
 const r=rng(seed),rows=[];
 for(let i=0;i<1400;i++){
  const t=tau*i/1400;rows.push([3*Math.cos(t),3*Math.sin(t),.00015*(r()-.5)]);
 }
 return {rows};
}
function volume(seed){
 const r=rng(seed),rows=[];
 for(let i=0;i<1700;i++)rows.push([6*r(),6*r(),6*r()]);
 return {rows};
}
function check(src,seed,expect){
 const {rows,normals}=rotated(src.rows,src.normals,seed),m=cloud(rows),before=m.p.slice();
 const out=work({op:'analyzeCloud',a:m,opt:{}}),{info}=out;
 assert.deepEqual(m.p,before);assert.equal(info.input,rows.length);assert.equal(out.spacings.length,rows.length);
 assert.ok(out.spacings.every(s=>s>0&&Number.isFinite(s)));
 let angle=null;
 if(normals){
  const errs=[];
  for(let i=0;i<normals.length;i++){
   const a=Array.from(out.normals.slice(3*i,3*i+3)),b=normals[i],l=Math.hypot(...a);
   if(!l)continue;assert(Math.abs(l-1)<1e-6);
   const d=Math.min(1,Math.abs(a.reduce((v,x,j)=>v+x*b[j],0))/l);
   errs.push(Math.acos(d)*180/Math.PI);
  }
  assert(errs.length/normals.length>.85, 'Insufficient reliable normals');
  angle=mid(errs);assert(angle<5, 'Median unsigned normal error >5 degrees');
 }
 return {expected:expect,actual:info.recommendation,planar:+info.planar.toFixed(3),distributed:+info.distributed.toFixed(3),medianAngle:angle};
}
const cases=[];
for(const [kind,fn,expect] of [['plate',plate,'surface'],['cylinder',cylinder,'surface'],['sphere',sphere,'surface'],['ring',ring,'density'],['volume',volume,'density']]){
 for(const seed of [101,207,309,415,510,611,713,819])cases.push({kind,seed,...check(fn(seed),seed,expect)});
}
const successes=cases.filter(c=>c.expected===c.actual).length;
console.log('Definitive recommendation cases',successes,'/',cases.length,'max median angular error',Math.max(...cases.filter(c=>c.medianAngle!=null).map(c=>c.medianAngle)).toFixed(3));
console.log('Nonmatching cases',JSON.stringify(cases.filter(c=>c.expected!==c.actual)));
assert(successes>=.9*cases.length);
assert(!cases.some(c=>c.expected!==c.actual&&c.actual!=='uncertain'),'Confident incorrect recommendation');
const mixed=plate(101).rows.concat(volume(101).rows.slice(0,1100).map(([x,y,z])=>[x+20,y,z]));
assert.equal(CloudAnalysis.analyze(cloud(mixed)).info.recommendation,'uncertain');

// Uniform sheet with a much more sparsely sampled, valid separate sheet.
// Both interiors and rims are valid samples. Inject known isolated debris.
const valid=[];
for(let x=0;x<45;x++)for(let y=0;y<45;y++)valid.push([x*.2,y*.2,0]);
for(let x=0;x<14;x++)for(let y=0;y<14;y++)valid.push([14+x*.75,y*.75,0]);
// Isolated samples have the measured sheet as their closest neighborhood.
const noise=Array.from({length:30},(_,i)=>[.4+1.6*(i%6),.4+1.6*Math.floor(i/6),1.1]);
// A separate sparse cluster is intentionally ambiguous: there is no evidence
// from local isolation that it is debris rather than a valid separate part.
const remote=Array.from({length:30},(_,i)=>[-10-3*(i%6),-15-3*Math.floor(i/6),10+((i*7)%9)*2.7]);
const remoteResult=CloudAnalysis.analyze(cloud([...valid,...remote]));
const remoteFlags=CloudAnalysis.flags(remoteResult.scores,4).slice(valid.length);
assert.equal(remoteFlags.reduce((a,b)=>a+b,0),0);
console.log('Remote sparse cluster: all 30 retained for manual inspection');
const m=cloud([...valid,...noise]),original=m.p.slice(),result=CloudAnalysis.analyze(m);
const flags=CloudAnalysis.flags(result.scores,4),kept=CloudAnalysis.filter(m,flags);
const good=valid.length-flags.slice(0,valid.length).reduce((a,b)=>a+b,0),bad=flags.slice(valid.length).reduce((a,b)=>a+b,0);
console.log('Isolated debris removed',bad,'/',noise.length,'valid retained',good,'/',valid.length);
assert(bad/noise.length>=.95);assert(good/valid.length>=.99);assert.deepEqual(m.p,original);
assert.equal(kept.p.length/3,good+noise.length-bad);assert.equal(kept.f.length,0);
const dense=mid(result.spacings.slice(0,2025)),sparse=mid(result.spacings.slice(2025,valid.length));
console.log('Known density ratio',sparse/dense);assert(sparse/dense>3.5&&sparse/dense<4);
const duplicate=cloud([...valid,...valid.slice(0,10)]),dup=CloudAnalysis.analyze(duplicate);
assert.equal(dup.info.unique,valid.length);for(let i=0;i<10;i++)assert.equal(dup.spacings[i],dup.spacings[valid.length+i]);
const reversed=CloudAnalysis.analyze(cloud(valid.slice().reverse())),normal=CloudAnalysis.analyze(cloud(valid));
assert.deepEqual([...reversed.spacings].reverse(),[...normal.spacings]);
assert.equal(reversed.info.recommendation,normal.info.recommendation);
assert.throws(()=>CloudAnalysis.analyze(cloud(Array(20).fill([0,0,0]))),/distinct/);
assert.throws(()=>CloudAnalysis.analyze({p:new Float32Array(3*250001),f:new Uint32Array()}),/250,000/);
assert.throws(()=>CloudAnalysis.analyze({...m,f:new Uint32Array([0,1,2])}),/point cloud/);
console.log('PASS cloud diagnostics, mixed abstention, duplicate handling, source retention and density ordering');
