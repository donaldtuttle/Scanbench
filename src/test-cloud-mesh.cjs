'use strict';
// Test the same worker and demo as the standalone download.
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('Scanbench.html','utf8');
const worker=html.split('id="worker">')[1].split('</script>')[0];
const {work,Crossings,demo}=new Function(worker+'\n'+fs.readFileSync('cloud-demo.js','utf8')+
  '\nreturn {work,Crossings,demo:cloudDemo};')();
const cloud=points=>({p:new Float64Array(points.flat()),f:new Uint32Array()});
const mesh=(a,maxEdge=0)=>work({op:'meshCloud',a,opt:{maxEdge}});
const one=cloud([[0,0,0],[1,0,0],[0,1,0]]);
assert.equal(mesh(one).m.f.length,3);
assert.throws(()=>mesh(one,1),/No supported/);
for(const v of [NaN,Infinity,-1])assert.throws(()=>mesh(one,v),/positive/);
assert.throws(()=>mesh(cloud([[0,0,0],[1,0,0]])),/at least three/);
assert.throws(()=>mesh(cloud([[0,0,0],[0,0,0],[1,0,0]])),/distinct/);
assert.throws(()=>mesh(cloud([[0,0,0],[1,0,0],[3,0,0]])),/No supported/);
assert.throws(()=>mesh(cloud([[0,0,0],[1,0,0],[0,1,NaN]])),/coordinates/);
assert.throws(()=>mesh(mesh(one).m),/no faces/);

const plate=demo(),copy=plate.p.slice();
const {m,info}=mesh(plate);
assert.deepEqual(plate.p,copy);
assert.equal(plate.f.length,0);
assert.equal(info.input,1986);
assert.equal(info.used,info.input);
assert.equal(info.now.components,1);
assert(info.now.boundary>0);
assert.equal(work({op:"holes",a:m}).info.loops.length,2,"Expected the outer rim and one circular opening");
for(const metric of ['crossings','inconsistent','nonmanifold','degenerate'])assert.equal(info.now[metric],0);
const center=work({op:'compare',a:cloud([[0,0,7]]),b:m,opt:{tol:1}});
assert(center.values[0]>6,'The demo opening was bridged');

// Check an OBJ without face or point records. Reordering and duplicating
// vertices must leave the geometry and triangle order unchanged.
const grid=Array.from({length:400},(_,i)=>[i%20,Math.floor(i/20),0]);
const text=grid.map(p=>'v '+p.join(' ')).join('\n');
const {m:opened}=work({op:'cadObj',opt:{buf:new TextEncoder().encode(text).buffer,name:'cloud.obj'}});
assert.equal(opened.f.length,0);
const simple=mesh(opened,1.5);
assert.equal(simple.m.f.length/3,722);
const repeat=mesh(cloud([...grid,...grid.slice(0,10)].reverse()),1.5);
assert.deepEqual([...simple.m.p],[...repeat.m.p]);
assert.deepEqual(simple.m.f,repeat.m.f);
assert.equal(repeat.info.samples,400);
assert.equal(repeat.info.input,410);

// Offset the second layer by a fraction of a cell and shake each coordinate
// independently. Test the actual edge endpoints as well as component count.
let seed=32;
const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
for(const gap of [.13,.45,.6,.9,1.1,1.8]){
  const xyz=[...grid,...grid.map(([x,y])=>[x+.2,y+.1,gap])];
  const noisy=cloud(xyz.map(p=>p.map(x=>x+.05*(rand()-.5))));
  const {m,info}=mesh(noisy);
  assert.equal(info.now.components,2);
  assert.equal(info.used,800);
  for(let i=0;i<m.f.length;i+=3){
    const side=j=>m.p[3*m.f[i+j]+2]>gap/2;
    assert(side(0)===side(1)&&side(0)===side(2),'Triangle bridges two noisy layers');
  }
}

// A third face is unrelated to the crossing pair.
const test=cloud([[0,0,0],[2,0,0],[0,2,0],[.5,-1,-1],[.5,2,-1],[.5,0,1],[4,0,0],[4,1,0],[5,1,0]]);
test.f=Uint32Array.from({length:9},(_,i)=>i);
const bad=new Uint8Array(3);
assert.equal(Crossings.check(test,null,bad).crossings,1);
assert.deepEqual([...bad],[1,1,0]);
assert.throws(()=>Crossings.check(test,null,new Uint8Array(2)),/per face/);

// Larger inputs retain actual samples and stay within the worker budget.
const large=cloud(Array.from({length:100000},(_,i)=>[i%500,Math.floor(i/500),0]));
const reduced=mesh(large);
assert(reduced.info.voxel>0&&reduced.info.samples<=65536);
assert.equal(reduced.info.now.components,1);
assert.equal(reduced.info.used,reduced.info.samples);
for(let i=0;i<reduced.m.p.length;i+=3){
  const x=reduced.m.p[i],y=reduced.m.p[i+1],z=reduced.m.p[i+2];
  assert(Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<500&&y>=0&&y<200&&z===0);
}
console.log('PASS • cloud import, spacing, duplicate sites, open plate, six noisy layer pairs, crossings and 100k reduction');
