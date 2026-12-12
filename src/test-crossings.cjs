const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Crossings=Function(fs.readFileSync(path.join(__dirname,'crossings.js'),'utf8')+';return Crossings')();
const tri=[[0,0,0],[2,0,0],[0,2,0]];
const cut=[[.5,-1,-1],[.5,2,-1],[.5,0,1]];
const mesh=(points,faces=[0,1,2,3,4,5])=>({p:Float32Array.from(points.flat()),f:Uint32Array.from(faces)});
const cases=[
 [cut,1],
 [[[.5,0,0],[.5,2,-1],[.5,0,1]],1],
 [[[.5,.5,0],[.5,1,0],[1,.5,0]],0],
 [[[.5,.5,0],[.5,.5,-1],[1,.5,-2]],0],
 [[[.5,.5,0],[.5,1,0],[1,.5,1]],0],
 [[[.5,.5,-1e-10],[.5,.5,1e-10],[.5,1,1e-10]],0],
 [[[1.75,1,-1],[1.75,1,1],[1.75,1.25,1]],0],
 [[[1,1,-1],[1,1,1],[1,2,1]],0],
 [[[.5,.5,-1],[.5,.5,1],[.5,.5,4]],0],
];
for(const [q,n] of cases){
 for(let k=0;k<3;k++)for(let rev=0;rev<2;rev++){
  const t=q.map((_,i)=>q[(i+k)%3]);if(rev)t.reverse();
  for(const pair of [[tri,t],[t,tri]]){
   const m=mesh(pair.flat()),marks=new Uint8Array(6);
   const r=Crossings.check(m,marks);
   assert.equal(r.crossings,n,JSON.stringify(pair));
   assert.equal(marks.reduce((x,y)=>x+y),n*6);
   assert.deepEqual(Crossings.check(m),r);
  }
 }
}
assert.deepEqual(Crossings.check(mesh([...tri,...cut],[0,1,2,2,3,5])),{crossings:0,tests:0});
assert.throws(()=>Crossings.check(mesh([...tri,...cut]),new Uint8Array(5)));
const pts=[],faces=[];
for(let i=0;i<127;i++){
 const base=pts.length;
 for(let j=0;j<6;j++){
   const [x,y,z]=[...tri,...cut][j];
   pts.push([x+4*i,y,z]);faces.push(base+j);
 }
}
assert.deepEqual(Crossings.check(mesh(pts,faces)),{crossings:127,tests:127});
console.log('PASS • proper crossings, index sharing, point/edge contact, degeneracy, coplanar overlap, isolated pairs and markings');
