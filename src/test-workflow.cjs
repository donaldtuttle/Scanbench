// Integration harness for the packaged app. For development only. Uses @napi-rs/canvas for pixels.
const fs=require('node:fs'),assert=require('node:assert/strict'),{createCanvas}=require('@napi-rs/canvas');
if(process.argv.includes('--renders'))fs.mkdirSync('tmp',{recursive:true});
const html=fs.readFileSync('Scanbench.html','utf8');
const [engine,uiBlock]=Array.from(html.matchAll(/<script[^>]*>([\s\S]+?)<\/script>/g),x=>x[1]);
new Function(uiBlock);
const ui=uiBlock.replace(/^\s*\(\(\)=>\{/, "").replace(/\}\)\(\);\s*$/, "");
const run=new Function(engine+'\nreturn {work,Formats,Surgery,transform,Orient};')();
const elem=()=>({dataset:{},style:{},innerHTML:'',classList:{toggle(){},add(){},remove(){}},querySelectorAll(){return []},querySelector(){return null},setAttribute(){},addEventListener(){},showModal(){},close(){},get valueAsNumber(){return Number(this.value)}});
const els=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],elem()]));
const world=createCanvas(880,700);
Object.assign(world,elem(),{clientWidth:880,clientHeight:700,setPointerCapture(){},getBoundingClientRect(){return {left:0,top:0}}});
els.world=world;els.worker.textContent=engine;
const document={getElementById(id){return els[id]},querySelectorAll(){return []},createElement(tag){return tag==='canvas'?createCanvas(4,4):elem()}};
let h='';
Object.defineProperty(els.panel,'innerHTML',{get(){return h},set(x){h=x;for(let m of h.matchAll(/id="([^"]+)"[^>]*>/g)){els[m[1]]=elem();els[m[1]].value=m[0].match(/value="([^"]+)"/)?.[1]}}});
const window={devicePixelRatio:1,addEventListener(){}};
const confirm=()=>true;
class Worker{
 postMessage(data){
  const self={postMessage:out=>this.onmessage({data:out})};
  new Function('self',engine)(self); self.onmessage({data});
 }
 terminate(){}
}
const requestAnimationFrame=f=>{f();return 0},cancelAnimationFrame=()=>{},ResizeObserver=class{observe(){}};
const api=eval('(()=>{'+ui+'\nreturn {view,doAction,loadScan,scene,refresh,pick,historyStep,get:()=>({doc,tab,axis,side,offset,mode,preview,which,pairList,points,audit,regResult}),setTab:t=>$(\'nav\').onclick({target:{closest:()=>({dataset:{tab:t}})}}),shot:()=>world.toBuffer("image/png")};})()');
const {view,setTab,get,doAction:go}=api;
const shot=file=>{if(process.argv.includes('--renders'))fs.writeFileSync('tmp/'+file+'.png',api.shot())};
const fit=(m,n,e=1e-4)=>assert.ok(Math.abs(m-n)<e,m+' vs '+n);
const select=(x,y)=>api.pick(...view.project([x,y,14]));
(async()=>{
 shot('before');
 assert.equal(get().doc.a.box.size[0],99.5);
 assert.equal(get().offset,0);
 await go('preview');
 shot('after');
 const full=get().preview;
 assert.deepEqual(full.box.size,[124,58,14]);
 await go('commitMirror');
 assert.equal(get().tab,'Inspect');
 const expected={boundary:0, nonmanifold:0, degenerate:0, components:1, inconsistent:0};
 assert.deepEqual(get().audit,{...expected,crossings:0});
 await go('measure');
 view.cam('Top');api.refresh(true);
 select(-26,-25);select(26,-25);
 assert.equal(get().points.length,2);
 fit(Math.hypot(...get().points[1].map((x,i)=>x-get().points[0][i])),52,.4);
 shot('measure');await go('stop');
 setTab('Align');await go('datum');
 select(-26,-25);select(26,-25);select(-26,0);
 assert.equal(get().points.length,3);
 await go('applyDatum');assert.equal(get().doc.history,'Aligned datum');
 await go('ground');fit(get().doc.a.box.c[0],0);fit(get().doc.a.box.lo[2],0);
 await go('pca');await go('plane');await go('rotate');
 api.historyStep(true);api.historyStep(false);
 setTab('Mirror');await go('axis-1');await go('flip');
 assert.deepEqual(run.Surgery.audit(get().doc.a),expected);
 await go('demo');
 setTab('Register');await go('testPair');shot('register');await go('auto');
 assert.ok(get().regResult.includes('100.0%'));await go('icp');
 await go('join');assert.equal(get().doc.a.f.length,2*4656*3);
 api.historyStep(true);setTab('Register');await go('merge');
 assert.equal(get().doc.a.f.length,0);
 await go('demo');
 for(let type of ['obj','ply','stl']){
   const blob=run.Formats.exportFile(full,type);blob.name='roundtrip.'+type;
   await api.loadScan(blob,'base');
   assert.equal(get().tab,'Prepare');assert.deepEqual(get().doc.a.box.size,[124,58,14]);
   await go('largest');await go('clean');
   setTab('Inspect');await go('audit');api.historyStep(true);await go('audit');
   assert.deepEqual(get().audit,{...expected,crossings:0});
 }
 setTab('Prepare');await go('trim');assert.ok(get().doc.a.box.lo[2]>.3);api.historyStep(true);view.cam('Top');api.refresh(true);await go('inside');
 world.onpointerdown({pointerId:0,button:0,clientX:0,clientY:0});world.onpointermove({pointerId:0,clientX:600,clientY:680});
 await world.onpointerup({pointerId:0});assert.ok(get().doc.a.box.size[0]<124);
 setTab('Mirror');await go('mid');select(-26,-25);select(26,-25);fit(get().offset,0,.18);
 console.log('Packaged UI and engine workflows passed with Node + Canvas. Mirror, measurement, datum, PCA, grounding, registration, joining, voxel merge, import/export, cleanup, cropping, history and edge checks.');
 if(process.argv.includes('--bench')){
  const n=721,p=new Float32Array(n*n*3),f=new Uint32Array((n-1)*(n-1)*6);
  for(let a=0,t=0;a<n;a++)for(let b=0;b<n;b++){
   let j=a*n+b;p[3*j]=b/6-60;p[3*j+1]=a/6-60;p[3*j+2]=5*Math.sin(a*.02)*Math.cos(b*.015);
   if(a<n-1&&b<n-1){f.set([j,j+1,j+n,j+n,j+1+n,j+1],t);t+=6}
  }
  let blob=run.Formats.exportFile({p,f},'ply');blob.name="million.ply";
  console.time('load, render 1036800 faces');await api.loadScan(blob,'base');console.timeEnd('load, render 1036800 faces');
  console.time('orbit draft');view.draw(api.scene(),true);console.timeEnd('orbit draft');
  setTab('Mirror');console.time('full preview');await go('preview');console.timeEnd('full preview');shot('bench');
  assert.equal(get().preview.f.length,f.length);
 }
})().catch(e=>{console.error(e);process.exitCode=1});
