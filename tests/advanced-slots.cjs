// Stress check. Put the gap inside the sparse region.
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/../Scanbench.html','utf8');
const work=new Function(html.split('id="worker">')[1].split('</script>')[0]+'\nreturn work')();
let fail=0;
for(const width of [2,2.10,2.15,2.28,2.50]){
 const xyz=[];
 for(let i=0;i<=30;i++)for(let j=0;j<26;j++)xyz.push([i,j,0]);
 for(let i=0;i<=19;i++)for(let j=0;j<=16;j++){
  xyz.push([30+(i+1)*1.5625+(i>=10?width-1.5625:0),j*1.5625,0]);
 }
 for(const advanced of [false,true]){
  const {m,info}=work({op:'meshCloud',a:{p:new Float64Array(xyz.flat()),f:new Uint32Array()},opt:{advanced}});
  let bridges=0;
  for(let i=0;i<m.f.length;i+=3){
   if(new Set([0,1,2].map(j=>m.p[3*m.f[i+j]]>45.625+width/2)).size>1)bridges++;
  }
  console.log(JSON.stringify({width,advanced,bridges,extras:info.recovered||0,components:info.now.components,samplesUsed:info.used,triangles:m.f.length/3}));
  fail+=bridges;
  if(advanced){
   assert.equal(info.now.components,2,'lost sparse part');
   assert.equal(info.used,xyz.length,'incomplete slot sample set');
   for(const key of ['crossings','degenerate','inconsistent','nonmanifold'])assert.equal(info.now[key],0);
  }
 }
}
assert.equal(fail,0,'cross-gap triangles across the sparse region');
