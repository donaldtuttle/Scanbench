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
const buttons={};const clicks=[];
const getButton=selector=>buttons[selector]??={dataset:{action:selector}};
const modal=els.modal,content=els.dialogContent;
modal.showModal=()=>{modal.open=true};
modal.close=()=>{modal.open=false};
content.replaceChildren=()=>{content.innerHTML=''};
content.querySelector=q=>getButton(q.split('"')[1]);
content.querySelectorAll=()=>['download-stl','download-obj','download-ply'].map(getButton);
document.body={appendChild(){}};
document.createElement=tag=>tag==='canvas'?createCanvas(4,4):{...elem(),click(){clicks.push(this.download)},remove(){}};
(async()=>{
 if(process.argv[2]){
  const file=new Blob([fs.readFileSync(process.argv[2])]);file.name="New.obj";await api.loadScan(file,'base');
 }
 await els.export.onclick();
 await getButton('download-stl').onclick();
 assert.equal(modal.open,true);assert.match(content.innerHTML,/Reopened the binary STL/);
 assert.equal(clicks.length,0);
 if(process.argv[2]){
  assert.match(content.innerHTML,/nonmanifold edges 0 → 6/);
  assert.match(content.innerHTML,/1,230/);
  assert.match(content.innerHTML,/0.333 mm/);
  assert.match(content.innerHTML,/Save STL anyway/);
 }
 getButton('returnToPart').onclick();
 assert.equal(clicks.length,0);
 await els.export.onclick();await getButton('download-stl').onclick();getButton('acceptSTL').onclick();
 assert.equal(clicks.length,1);assert.match(clicks[0],/-scanbench.stl$/);
 console.log('PASS • STL preview, back without download, save once, and preflight results for '+clicks[0]);
 process.exit(0);
})().catch(err=>{console.error(err);process.exit(1)});
