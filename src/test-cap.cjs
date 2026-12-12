'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {triangulate}=Function(fs.readFileSync(path.join(__dirname,'cap.js'),'utf8')+'\nreturn Cap;')();

// Keep the synthetic rim indices sparse so that local polygon indexing cannot
// accidentally pass as the original mesh indexing.
function check(points,normal=[0,0,1]){
  const p=new Float32Array(points.flatMap(q=>[14,15,16,...q]));
  const ids=Uint32Array.from(points,(_,i)=>2*i+1), source=p.slice();
  for(const sign of [1,-1]){
    const rim=sign===1?ids.slice():ids.slice().reverse();
    const f=triangulate(p,rim);
    assert.deepEqual(f,triangulate(p,Array.from(rim)));
    assert.deepEqual(p,source);
    assert.deepEqual(rim,sign===1?ids:ids.slice().reverse());
    assert.equal(f.length,3*(ids.length-2));
    const edges=new Set(), allowed=new Set(rim);
    const edge=(a,b)=>a+','+b;
    for(let i=0;i<f.length;i+=3){
      const [a,b,c]=f.slice(i,i+3);
      for(const [u,v] of [[a,b],[b,c],[c,a]]){
        assert.ok(allowed.has(u));
        assert.ok(!edges.has(edge(u,v)));
        edges.add(edge(u,v));
      }
      const delta=j=>[0,1,2].map(d=>p[3*j+d]-p[3*a+d]);
      const [x,y,z]=delta(b),[s,t,u]=delta(c);
      assert.ok(sign*((y*u-z*t)*normal[0]+(z*s-x*u)*normal[1]+(x*t-y*s)*normal[2])>0);
    }
    for(let i=0;i<rim.length;i++) assert.ok(edges.delete(edge(rim[i],rim[(i+1)%rim.length])));
    for(const e of edges) assert.ok(edges.has(e.split(',').reverse().join(',')));
  }
}
check([[0,0,0],[3,0,0],[0,4,0]]);
check([[0,0,0],[3,0,.03],[3,3,-.02],[0,3,0]]);
const notch=[[0,0],[1,0],[2,0],[3,0],[4,0],[4,3],[3,3],[3,1],[1,1],[1,3],[0,3]];
for(const unit of [1e-6,1,1e6]){
  check(notch.map(([x,y])=>[x*unit,y*unit,0]));
  check(notch.map(([x,y])=>[99,y*unit,-x*unit]),[1,0,0]);
}
check(notch.map(([x,y])=>[10000+x,-5000+y,2600+x+y]),[-1,-1,1]);
check(Array.from({length:512},(_,i)=>[Math.cos(i*Math.PI/256),Math.sin(i*Math.PI/256),0]));
const invalid=points=>assert.throws(()=>triangulate(new Float32Array(points.flat()),points.map((_,i)=>i)));
invalid([[0,0,0],[1,0,0],[2,0,0]]);
invalid([[0,0,0],[3,0,0],[3,3,0],[0,0,0]]);
invalid([[0,0,0],[3,0,0],[1,0,0],[1,3,0],[0,3,0]]);
invalid([[0,0,0],[4,0,0],[4,4,0],[1,0,0],[0,4,0]]);
invalid([[0,0,0],[4,0,0],[0,3,0],[2,3,0]]);
invalid([[0,0,0],[1,0,1],[1,1,0],[0,1,1]]);
invalid([[0,0,0],[1,0,0],[1,1,.02],[1,1,0],[0,1,0]]);
invalid([[0,0,0],[1,0,0],[1,NaN,0]]);
const p=new Float32Array([0,0,0,1,0,0,0,1,0]);
for(const ids of [[],[0,1],[0,1,1],[0,1,2,0],[0,1,3],[0,1,.7],[-1,0,1]]) assert.throws(()=>triangulate(p,ids));
assert.throws(()=>triangulate(p,new Uint32Array(1025)),/1,024/);
console.log('Cap topology, projection, winding and refusal tests passed.');
