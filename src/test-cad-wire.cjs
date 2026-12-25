'use strict';
// Exercise the same depth-tested samples as the CAD and Refine views.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createCanvas}=require('@napi-rs/canvas');
const source=fs.readFileSync(path.join(__dirname,'view.js'),'utf8');
const {Viewer,extent}=new Function('document','window',source+'\nreturn {Viewer,extent};')(
  {createElement:()=>createCanvas(1,1)},{devicePixelRatio:3});
const canvas=Object.assign(createCanvas(390,385),{clientWidth:390,clientHeight:385});
const view=new Viewer(canvas);
view.cam('Top');

function grid(n,rgb){
  const p=new Float32Array(3*(n+1)**2),f=new Uint32Array(6*n*n);
  for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
    const i=y*(n+1)+x;
    p[3*i]=x;p[3*i+1]=y;
    if(x<n&&y<n)f.set([i,i+1,i+n+2,i,i+n+2,i+n+1],6*(y*n+x));
  }
  return {p,f,box:{lo:[0,0,0],hi:[n,n,0]},mat:new Uint32Array(f.length/3),materials:[{rgb}]};
}
function render(mesh,wire,mask){
  view.fit([mesh]);
  view.render({items:[{mesh,mask}],wire},extent([mesh]),false);
  return view.image.data.slice();
}
function contrast(a,b,i){
  return Math.abs(.2126*(a[i]-b[i])+.7152*(a[i+1]-b[i+1])+.0722*(a[i+2]-b[i+2]));
}

// Removing the shared diagonal must leave a clear interior and four outer edges.
const square=grid(1,[.7,.7,.7]),plain=render(square,false),depth=view.zbuf.slice();
const tri=render(square,true);
assert.deepEqual(view.zbuf,depth);
const quad=render(square,true,new Uint8Array([1,1,0,0,1,1]));
assert.deepEqual(view.zbuf,depth);
let diagonal=0;
const edges=[0,0,0,0];
for(let i=0;i<plain.length;i+=4){
  if(!plain[i+3])continue;
  const x=(i/4)%view.off.width-view.off.width/2,y=Math.floor(i/4/view.off.width)-view.off.height/2;
  if(Math.max(Math.abs(x),Math.abs(y))<view.scale*view.ss*.4){
    assert.equal(contrast(plain,quad,i),0,'wire leaked through a merged face');
    if(contrast(plain,tri,i)>12)diagonal++;
  }else if(contrast(plain,quad,i)>12){
    const side=Math.abs(x)>Math.abs(y)?(x<0?0:1):(y<0?2:3);
    edges[side]++;
  }
}
assert.ok(diagonal>100,'triangle wireframe must show the diagonal');
assert.ok(edges.every(n=>n>100),'quad wireframe must keep the four perimeter edges');

// Sparse rounding changes are not a visible preview. Check a minimum luma
// change over a meaningful fraction of the visible surface, excluding the grid.
for(const n of [48,350])for(const rgb of [[0,0,0],[.025,.075,.15],[1,1,1]]){
  const mesh=grid(n,rgb),shaded=render(mesh,false),z=view.zbuf.slice();
  const wire=render(mesh,true);
  assert.deepEqual(view.zbuf,z);
  let total=0,visible=0;
  for(let i=0;i<shaded.length;i+=4)if(shaded[i+3]){
    total++;
    if(contrast(shaded,wire,i)>12)visible++;
  }
  assert.ok(total>0&&visible/total>.05,
    n+'×'+n+' grid, RGB '+rgb+' only '+visible+'/'+total+' samples changed by more than 12/255');
}
console.log('PASS • Visible wire on light, dark and dense surfaces, masked quad diagonal and unchanged depth.');
