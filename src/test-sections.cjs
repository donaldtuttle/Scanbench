'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const src=name=>fs.readFileSync(path.join(__dirname,name+'.js'),'utf8');
const {line}=Function(src('surgery')+'\n'+src('sections')+'\nreturn Sections;')();
const mesh=(p,f)=>({p:new Float32Array(p),f:new Uint32Array(f)});
const cube=mesh([-1,-1,-1,1,-1,-1,1,1,-1,-1,1,-1,-1,-1,1,1,-1,1,1,1,1,-1,1,1],
  [0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]);
const orig=mesh(cube.p,cube.f);
const octa=mesh([1,0,0,0,1,0,-1,0,0,0,-1,0,0,0,1,0,0,-1],
  [0,1,4,1,2,4,2,3,4,3,0,4,1,0,5,2,1,5,3,2,5,0,3,5]);
function verify(result,targets,eps=1e-9) {
  assert(!result.ambiguous,JSON.stringify(result));
  assert.equal(result.hits.length,targets.length);
  result.hits.forEach((v,i)=>assert.ok(Math.abs(v-targets[i])<eps,JSON.stringify(result.hits)));
}
for(let axis=0;axis<3;axis++) {
  const at=[0,0,0],u=(axis+1)%3,v=(axis+2)%3;
  at[axis]=1e8;
  // Both wall diagonals and two opposing vertices.
  verify(line(cube,{axis,at}),[-1,1]);
  verify(line(octa,{axis,at}),[-1,1]);
  at[u]=0.2;at[v]=0.3;
  verify(line(cube,{axis,at}),[-1,1]);
  verify(line(octa,{axis,at}),[-0.5,0.5]);
  at[u]=0.25;at[v]=0.75;
  const tangent=line(octa,{axis,at});
  assert(tangent.ambiguous);assert.deepEqual(tangent.hits,[0]);
  at[u]=1;
  assert(line(cube,{axis,at}).ambiguous);
  at[v]=1;
  assert(line(cube,{axis,at}).ambiguous);
  at[v]=1.000001;
  const miss=line(cube,{axis,at});assert(miss.warning);verify(miss,[]);
}
// Compare every transverse ray with analytic slab clipping on a rotated box.
for(let i=0;i<100;i++){
  const theta=Math.PI*i/100,c=Math.cos(theta),s=Math.sin(theta);
  const p=cube.p.map((v,k)=>k%3===2?v:k%3===0?c*v-s*cube.p[k+1]:c*v+s*cube.p[k-1]);
  for(let j=1;j<100;j++){
    const y=(j-50)/50;
    let lo=-Infinity,hi=Infinity;
    function clip(v,k){
      if(Math.abs(k)<1e-10)return;
      lo=Math.max(lo,Math.min((-1-v)/k,(1-v)/k));
      hi=Math.min(hi,Math.max((-1-v)/k,(1-v)/k));
    }
    clip(y*s,c);clip(y*c,-s);
    verify(line({p,f:cube.f},{axis:0,at:[0,y,0]}),[lo,hi],1e-5);
  }
}
console.log('PASS  9,900 oblique-box lines versus independent slab intersections.');
assert.deepEqual(cube,orig);
const at=[0,.25,.5],opt={axis:0,at};
const open=line(mesh(cube.p,cube.f.slice(6)),opt);
assert.equal(open.hits.length,2);assert.match(open.warning,/open/);assert(open.ambiguous);
const deg=line(mesh(cube.p,[...cube.f,0,0,1]),opt);
assert.match(deg.warning,/degenerate/);assert(deg.ambiguous);
const one=line(mesh(cube.p,cube.f.slice(18,24)),opt);
assert(one.ambiguous);assert.equal(one.hits.length,1);
function two(dx) {
  return mesh([...cube.p,...Array.from(cube.p,(x,k)=>x+(k%3===0?dx:0))],
              [...cube.f,...Array.from(cube.f,i=>i+8)]);
}
verify(line(two(6),opt),[-1,1,5,7]);
verify(line(two(2.000001),opt),[-1,1,Math.fround(1.000001),Math.fround(3.000001)]);
for(const x of [0,1,2])assert(line(two(x),opt).ambiguous);
assert.throws(()=>line(cube,{axis:3,at}));
assert.throws(()=>line(cube,{axis:0,at:[0,NaN,1]}));
assert.throws(()=>line(mesh(cube.p,[]),opt));
assert.throws(()=>line(mesh(cube.p,[1,2,100]),opt));
console.log('PASS  XYZ, shared diagonals, vertex hits, oblique faces, near and coincident shells, tangencies, invalid and open meshes.');
