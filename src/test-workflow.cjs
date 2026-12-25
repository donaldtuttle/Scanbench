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
const api=eval('(()=>{'+ui+'\nreturn {view,cadValid,cadFiles,rescanCSV,chooseExport,doAction,loadScan,scene,refresh,pick,historyStep,get:()=>({repair,repairResult,doc,tab,axis,side,offset,mode,preview,which,pairList,points,audit,regResult}),setTab:t=>$(\'nav\').onclick({target:{closest:()=>({dataset:{tab:t}})}}),shot:()=>world.toBuffer("image/png")};})()');
const {view,setTab,get,doAction:go}=api;
const shot=file=>{if(process.argv.includes('--renders'))fs.writeFileSync('tmp/'+file+'.png',api.shot())};
// Optional documentation renders, using the same viewport and preview as the app.
function showExample(file){
 if(!process.argv.includes('--renders'))return;
 const el=createCanvas(880,480);
 Object.assign(el,{clientWidth:880,clientHeight:480});
 const v=new view.constructor(el);
 v.az=.23;v.alt=1.02;v.cx=[0,0,7];v.scale=5.85;
 v.draw(api.scene());
 const ctx=el.getContext('2d');
 ctx.globalCompositeOperation='destination-over';
 ctx.fillStyle='#f2f6f9';ctx.fillRect(0,0,el.width,el.height);
 fs.writeFileSync('tmp/'+file+'.png',el.toBuffer('image/png'));
}
const fit=(m,n,e=1e-4)=>assert.ok(Math.abs(m-n)<e,m+' vs '+n);
const select=(x,y)=>api.pick(...view.project([x,y,14]));
(async()=>{
 const expected={boundary:0, nonmanifold:0, degenerate:0, components:1, inconsistent:0};
 // Check Refine on a fresh copy of the same bracket for each pass.
 setTab('Refine');
 assert.match(h,/Denoise/);assert.match(h,/Adaptive Remesh/);assert.match(h,/Subdivide/);
 await go('intactDemo');
 const intact=get().doc.a;
 assert.equal(intact.f.length/3,6860);
 for(const [tool,name,n] of [[0,'Denoise',6860],[4,'Subdivide',27440],[5,'Adaptive Remesh',21218]]){
   await go('refTool-'+tool);
   assert.ok(h.includes('Preview '+name));
   await go('tryFit');
   const proposed=get().preview;
   assert.equal(proposed.f.length/3,n);
   assert.ok(h.includes('<span>Triangles</span><b>6,860</b><b>'+n.toLocaleString('en-US')+'</b>'));
   assert.equal(api.scene().wire,tool!==0);
   assert.equal(!!api.scene().heat,tool===0);
   assert.throws(()=>api.chooseExport(intact,'scan'),/discard/);
   if(tool===0)showExample('ref-denoise');
   else{
     showExample(tool===4?'ref-subdivide':'ref-adaptive');
     const pixels=view.image.data.slice(),depth=view.zbuf.slice();
     await go('refWire-0');
     assert.equal(api.scene().wire,false);
     assert.notDeepEqual(view.image.data,pixels);
     assert.deepEqual(view.zbuf,depth);
     await go('refWire-1');
   }
   await go('refView-0');
   assert.equal(api.scene().items[0].mesh,intact);
   assert.equal(els.faces.textContent,'6,860 triangles');
   if(tool===4)showExample('ref-original');
   await go('refView-1');
   assert.equal(api.scene().items[0].mesh,proposed);
   assert.equal(els.faces.textContent,n.toLocaleString('en-US')+' triangles');
   await go('applyFit');
   assert.equal(get().doc.a,proposed);assert.equal(get().doc.pinA,intact);
   assert.equal(get().preview,null);assert.equal(api.scene().wire,false);
   api.historyStep(true);assert.equal(get().doc.a,intact);
   api.historyStep(false);assert.equal(get().doc.a,proposed);
   api.historyStep(true);
 }
 await go('refTool-5');els.refSplit.value=1000;
 await go('tryFit');assert.match(h,/No edges met both settings/);
 assert.match(h,/data-action="applyFit"[^>]*disabled/);await go('applyFit');
 assert.equal(get().doc.a,intact);await go('stop');
 await go('refTool-1');assert.equal(get().mode,'fitPick');
 view.cam('Top');api.refresh(true);select(-26,-25);assert.equal(get().points.length,1);
 await go('refTool-4');assert.equal(get().points.length,0);
 await go('tryFit');await go('stop');assert.equal(get().doc.a,intact);
 assert.equal(get().preview,null);assert.equal(api.scene().wire,false);
 await go('demo');
 console.log('PASS • Denoise, Subdivide and Adaptive Remesh with counts, wire visibility, depth, motion, preview, pin, apply, undo, redo and no-op.');
 // Check actual CAD selection and document revisions. The finish example
 // deliberately shares vertex indices between its two touching objects.
 setTab('CAD');await go('cadColors');
 const [left,right]=get().doc.cad.parts;
 assert.equal(api.scene().items.length,2);
 await go('cadPreview');assert.equal(api.cadValid().counts.objects,2);
 await go('cadGroup-1');assert.equal(api.cadValid(),null);
 await go('cadPreview');assert.equal(api.cadValid().counts.objects,6);
 view.cam('Top');api.refresh(true);
 api.pick(...view.project([3,3,6]));assert.equal(get().doc.a,right);
 api.pick(...view.project([-3,3,6]));assert.equal(get().doc.a,left);
 await go('cadPart-1');await go('cadSolo-1');
 assert.equal(api.scene().items[0].mesh,right);assert.equal(api.scene().items.length,1);
 await go('cadRepair');await go('findHoles');assert.equal(get().repair.boundary,0);
 await go('cadBack');
 for(const [tool,n] of [[0,108],[4,432],[5,218]]){
   await go('cadRefine');await go('refTool-'+tool);await go('tryFit');
   await assert.rejects(go('cadBack'),/discard/);
   await go('applyFit');await go('cadBack');
   const state=get().doc;
   assert.equal(state.a.f.length/3,n);assert.equal(state.pinA,right);
   assert.equal(state.cad.parts[0],left);assert.equal(state.cad.parts[1],state.a);
   assert.equal(new Set(state.a.mat).size,3);assert.equal(api.cadValid(),null);
   await go('cadPreview');assert.equal(api.cadValid().counts.objects,6);
   api.historyStep(true);assert.equal(get().doc.a,right);
 }
 await go('cadPart-0');setTab('Mirror');assert.match(h,/standalone mesh/);
 await go('cadDetach');assert.equal(get().doc.cad,null);
 api.historyStep(true);assert.equal(get().doc.cad.parts[1],right);
 // Filling two gaps on a named OBJ should keep all source face assignments
 // and allocate the new faces to the Repair finish. Test hostile labels too.
 const gaps=new Function(fs.readFileSync('demo.js','utf8')+'\n'+fs.readFileSync('repairDemo.js','utf8')+';return repairDemo()')();
 const plain=await run.Formats.exportFile(gaps,'obj').text();
 const file=new Blob(['o <Test>\nusemtl Finish\n',plain,'\no Other\nf 1 2 3\n']);
 file.name='gaps.obj';
 await api.cadFiles([file],'base');
 assert.ok(h.includes('&#60;Test&#62;')&&!h.includes('<Test>'));
 const other=get().doc.cad.parts[1];
 await go('cadRepair');await go('findHoles');await go('rimAll');await go('previewFill');await go('applyFill');
 assert.equal(get().doc.cad.parts[1],other);
 const cap=get().doc.a;assert.equal(cap.materials.at(-1).name,'Repair');
 assert.equal(cap.mat.filter(x=>x===1).length,26);assert.equal(run.Surgery.audit(cap).boundary,0);
 await go('cadBack');await go('cadPreview');
 assert.ok(api.cadValid().blob.size>100);
 // Adding colors to an edited OBJ must not reload geometry or lose caps.
 const painted=get().doc;
 const swatch=(name,text)=>Object.assign(new Blob([text]),{name});
 await assert.rejects(api.cadFiles([swatch('other.MTL','newmtl Unused\nKd 1 0 0')],'base'),/No matching/);
 await assert.rejects(api.cadFiles([swatch('bad.mtl','newmtl Finish\nKd nope')],'mtl'),/Invalid numeric/);
 await assert.rejects(api.cadFiles([{name:'big.mtl',size:16*1024**2+1}],'mtl'),/16 MiB/);
 assert.equal(get().doc,painted);assert.ok(api.cadValid());
 await api.cadFiles([swatch('colors.MTL.txt','newmtl Finish\nKd 0.3 0.1 0.6\nnewmtl Repair\nNs 10')],'mtl');
 assert.equal(api.cadValid(),null);
 const changed=get().doc;
 assert.equal(changed.a,changed.cad.parts[0]);
 assert.deepEqual(changed.a.materials[0].rgb,[.3,.1,.6]);
 assert.deepEqual(changed.a.materials.at(-1),cap.materials.at(-1));
 for(const key of ['p','f','mat','normals'])assert.equal(changed.a[key],cap[key]);
 assert.equal(changed.cad.parts[1].p,other.p);
 assert.equal(changed.cad.pins,painted.cad.pins);
 api.historyStep(true);assert.equal(get().doc,painted);
 api.historyStep(false);assert.equal(get().doc,changed);
 console.log('PASS • Late MTL attachment preserves edits, repair faces, pins and undo. Rejected libraries leave the preview intact.');
 await go('demo');
 console.log('PASS • CAD part isolation, seam handling, preview counts, repair material, all refinement modes and assembly undo.');
 // Interactive repair on the real embedded example, plus both layers of a pair.
 setTab('Repair');assert.match(h,/Fill holes \/ Close mesh/);
 await go('findHoles');assert.match(h,/No open edges/);
 // Same worker and UI as the offline build. A paired opening is one site.
 await go('wallDemo');
 const damaged=get().doc.a, review=get().repair;
 assert.equal(review.boundary,160);
 assert.equal(review.sites.length,2);
 assert.equal(review.eligible,2);
 assert.match(h,/Rescan first/);
 assert.match(h,/Area 1 of 2/);
 assert.match(h,/Select eligible \(2\)/);
 const paired=review.sites.find(s=>s.kind==='paired');
 const partial=review.sites.find(s=>s.kind==='wall');
 assert.equal(paired.ends.length,2);assert.equal(partial.ends.length,1);
 paired.center.forEach((a,i)=>fit(a,[-28,17.5,7][i]));
 const list=api.rescanCSV().trim().split('\r\n');
 assert.equal(list.length,4);
 assert.match(list[0],/x_mm/);
 assert.equal(list.filter(v=>v.includes('Opposing rims')).length,2);
 assert.ok(list.slice(1).every(v=>v.includes('"fixed"')));
 showExample('rescan');
 await go('areaNext');assert.match(h,/Area 2 of 2/);
 await go('areaPrev');assert.match(h,/Area 1 of 2/);
 await go('areaFocus');assert.deepEqual(view.cx,review.sites[0].center);
 await go('rim-'+paired.ends[1].id);
 assert.deepEqual(view.cx,paired.center);assert.equal(review.selected.size,0);
 shot('paired-focus');
 const v=paired.ends[0].ids[0]*3;
 api.pick(...view.project(Array.from(damaged.p.slice(v,v+3))));
 assert.equal(review.selected.size,0);
 await go('rimZoom-'+partial.ends[0].id);assert.deepEqual(view.cx,partial.center);
 shot('wall-focus');
 els.rimLimit.value=500;
 await go('rimSmall');assert.equal(review.selected.size,2);
 await go('rimAll');assert.equal(review.selected.size,2);
 for(const id of review.selected)assert.ok(!review.loops[id].rescan);
 await go('previewFill');assert.match(h,/2 rescan areas remain/);
 assert.equal(get().repairResult.after.boundary,130);
 assert.equal(get().repairResult.added,26);
 await go('discardFill');assert.equal(get().doc.a,damaged);
 await go('previewFill');await go('applyFill');
 api.chooseExport(get().doc.a,'scan');assert.match(els.dialogContent.innerHTML,/need a rescan/);
 await go('findHoles');
 assert.equal(get().repair.sites.length,2);assert.equal(get().repair.eligible,0);
 api.historyStep(true);assert.equal(get().doc.a,damaged);assert.equal(get().repair,null);
 const wallFile=run.Formats.exportFile(damaged,'ply');wallFile.name='walls.ply';
 await api.loadScan(wallFile,'moving');setTab('Repair');await go('layer-1');await go('findHoles');
 assert.equal(get().repair.sites.length,2);assert.match(api.rescanCSV(),/"moving"/);
 await go('layer-0');assert.equal(get().repair,null);
 console.log('PASS • rescan demo, XYZ list, paired and wall focus, picking, size and batch filters, preview, undo, moving PLY and layer resets.');
 await go('holeDemo');
 const initial=get().doc.a, rims=get().repair.loops;
 assert.deepEqual(rims.map(l=>l.ids.length),[12,18]);
 assert.equal(get().repair.selected.size,0);
 assert.match(h,/Preview fill \(0\)/);
 showExample('rims');
 const id=rims[0].ids[0];
 api.pick(...view.project(Array.from(initial.p.slice(3*id,3*id+3))));
 assert.deepEqual([...get().repair.selected],[0]);
 await go('rim-0');assert.equal(get().repair.selected.size,0);
 await go('rimZoom-1');assert.deepEqual(view.cx,rims[1].center);api.refresh(true);
 els.rimLimit.valueAsNumber=5;
 await go('rimSmall');assert.deepEqual([...get().repair.selected],[0]);
 await go('previewFill');assert.equal(get().repairResult.after.boundary,18);
 assert.equal(get().doc.a,initial);
 await go('rimView-0');assert.equal(api.scene().items[0].mesh,initial);
 await go('rimView-1');assert.equal(api.scene().items[0].mesh,get().preview);
 api.historyStep(true);assert.equal(get().preview,null);assert.equal(get().repairResult,null);
 await go('rimAll');assert.match(h,/Preview close mesh/);
 await go('previewFill');await go('stop');assert.equal(get().preview,null);
 await go('previewFill');await go('discardFill');assert.equal(get().repair.selected.size,2);
 await go('previewFill');showExample('caps');
 assert.throws(()=>api.chooseExport(initial,'scan'),/discard/);
 setTab('Align');assert.equal(get().tab,'Repair');
 const proposed=get().preview;
 assert.equal(api.scene().patchStart,initial.f.length);
 assert.deepEqual(get().repairResult.after,{...expected,crossings:0});
 assert.equal(get().repairResult.added,26);
 await go('applyFill');
 assert.equal(get().doc.a,proposed);assert.equal(get().doc.pinA,initial);
 assert.equal(get().preview,null);assert.equal(get().repair,null);
 assert.match(h,/Fill applied/);
 api.historyStep(true);assert.equal(get().doc.a,initial);
 assert.equal(get().repairResult,null);api.historyStep(false);
 assert.equal(get().doc.a,proposed);
 setTab('Inspect');assert.match(h,/Fill holes \/ Close mesh/);
 await go('findHoles');assert.match(h,/No open edges/);
 await go('inspectFill');assert.equal(get().tab,'Inspect');assert.equal(get().audit.boundary,0);
 const moving=run.Formats.exportFile(initial,'stl');moving.name='gaps.stl';
 await api.loadScan(moving,'moving');setTab('Repair');await go('layer-1');
 await go('findHoles');await go('rimAll');await go('previewFill');await go('applyFill');
 assert.equal(get().doc.a,proposed);assert.equal(get().doc.b.f.length,proposed.f.length);
 assert.deepEqual(run.Surgery.audit(get().doc.b),expected);
 console.log('PASS • Repair panel, rim picking, size filter, before/after, cancel, undo, redo, reference, second layer, Inspect and export guard.');
 await go('demo');
 shot('before');
 assert.equal(get().doc.a.box.size[0],99.5);
 assert.equal(get().offset,0);
 await go('preview');
 shot('after');
 const full=get().preview;
 assert.deepEqual(full.box.size,[124,58,14]);
 await go('commitMirror');
 assert.equal(get().tab,'Inspect');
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
