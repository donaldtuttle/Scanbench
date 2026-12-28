"use strict";
const $=id=>document.getElementById(id);
const icons={
 CAD:'M3 7 12 2 21 7V17L12 22 3 17ZM3 7 12 12 21 7M12 12V22M7.5 4.5 16.5 9.5V15',
 Repair:'M8 4 3 9l2 9 9 3 7-7-3-9Z M8 4l6 17M3 9l18 5M5 18 18 5',
 Refine:'M4 17Q8 6 12 12T20 5M4 21H20M4 6V2M2 4H6M14 4V1M12.5 2.5H15.5',
 Compare:'M4 5L12 2L20 5V15L12 21L4 15ZM4 5L12 10L20 5M12 10V21M8 8V18M16 8V18',
 undo:'M8 4 3 9l5 5M3 9h11a6 6 0 1 1 0 12h-2',redo:'M16 4l5 5-5 5M21 9H10a6 6 0 1 0 0 12h2',
 open:'M3 18V5h6l2 3h10v3M3 19l2-8h17l-3 8H3Z',save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 close:'M6 6l12 12M6 18 18 6',box:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10',
 grid:'M3 8h18M3 16h18M8 3v18M16 3v18',fit:'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5M9 9h6v6H9Z',
 Prepare:'M6 2v15a1 1 0 0 0 1 1h15M2 6h15a1 1 0 0 1 1 1v15M10 14l4-4',Register:'M3 6h11v11H3zM10 3h11v11H10zM7 21h12',
 Align:'M5 3v16h16M5 19 18 6m-6 0h6v6M2 6l3-3 3 3m10 10 3 3-3 3',
 Mirror:'M12 2v2m0 3v3m0 4v3m0 3v2M9 5 2 18h7ZM15 5l7 13h-7Z',
 Inspect:'M3 16 16 3l5 5L8 21Zm6-6 3 3m0-6 2 2m-8 4 2 2',
 Guide:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 3c-1 .3-1 1-1 2m0 3h.01',
 pick:'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0Z',
 eye:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
 check:'M4 11l5 5L20 5',add:'M4 12h16M12 4v16',clear:'M4 6h16m-13 1 1 13h8l1-13m-7-4h4'
};
const ico=k=>k?`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>`:'';
const act=(id,label,ic='',cls='',disabled=false)=>`<button data-action="${id}" class="${cls}" ${disabled?'disabled':''}>${ico(ic)}${label}</button>`;
const seg=(id,labels,sel)=>`<div class="segments">${labels.map((l,i)=>act(id+'-'+i,l,'',i===sel?'active':'')).join('')}</div>`;
const field=(id,v,unit='mm',step='any')=>`<div class="unit"><input aria-label="${id} in ${unit}" id="${id}" type="number" value="${v}" step="${step}"><span>${unit}</span></div>`;
const num=(id,min=-Infinity)=>{const x=$(id).valueAsNumber;if(!Number.isFinite(x)||x<=min)throw Error("Enter a valid "+id+(min===0?" greater than zero.":"."));return x};
const fmt=(x,d=2)=>Number(x).toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d});
const count=x=>x.toLocaleString('en-US'), pct=x=>fmt(x*100,1)+'%';
const note=(s,cl='')=>`<div class="note ${cl}">${s}</div>`;
const initDemo=()=>{const m=demoMesh();m.box=bounds(m);return {a:m,b:null,name:'Broken bracket',other:'',demo:true,history:'Demo opened'}};
const view=new Viewer($('world'));
let doc=initDemo(),tab='Mirror',which=0,show=2,undo=[],redo=[],pending=false,preview=null,audit=null,regResult='',metrics='',points=[],pairList=[[],[]],mode='',distance=2,tol=.3,voxel=.25,kStd=2,axis=0,side=-1,offset=0,rot=0,angle=90,sceneFrame=0,noticeTimer,drag=null,actionFile='base';
const fixed=()=>which&&doc.b?doc.b:doc.a, shown=()=>preview||fixed();
function tell(s,err=false){
 clearTimeout(noticeTimer);$('notice').hidden=false;$('notice').textContent=s;$('notice').className=err?'error':'';
 noticeTimer=setTimeout(()=>$('notice').hidden=true,err?7000:3400);
}
const guard=fn=>async(...args)=>{try{await fn(...args)}catch(e){if(e.message!=='Canceled')tell(e.message||String(e),true)}};
function execute(job,op,a,b,opt={}){
 if(pending)throw Error("A task is still running.");
 pending=true;
 for(const region of document.querySelectorAll('header,main'))region.inert=true;
 $('busy').hidden=false;$('job').textContent=job;
 let url,w;
 return new Promise((resolve,reject)=>{
  const source=op==='cadStep'?[StepReader.engine.js,'\n', $('worker').textContent]:[$('worker').textContent];
  url=URL.createObjectURL(new Blob(source,{type:'text/javascript'}));
  w=new Worker(url);
  $('cancel').onclick=()=>reject(Error("Canceled"));
  w.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
  w.onerror=e=>reject(Error(e.message||'Worker unavailable. Open the downloaded HTML in a current desktop browser.'));
  w.postMessage({op,a,b,opt},op==='load'?[opt.buf]:[]);
 }).finally(()=>{w?.terminate();if(url)URL.revokeObjectURL(url);$('busy').hidden=true;pending=false;for(const region of document.querySelectorAll('header,main'))region.inert=false});
}
function clearTools(){
 studioReset();clearRepair();cloudPreview=null;cloudDiag=null;mode='';points=[];pairList=[[],[]];preview=null;regResult='';audit=null;metrics='';drag=null;$('selectbox').hidden=true;
}
function resetPlane(){const b=fixed().box;offset=doc.demo&&b.lo[axis]<=0&&b.hi[axis]>=0?0:b.c[axis]}
function commit(obj,history){
 if(doc.cad&&!('cad' in obj))obj.cad=cadEdit(doc.cad,obj);
 if(obj.a)cadReview=null;
 undo.push(doc);if(undo.length>10)undo.shift();redo=[];doc={...doc,...obj,history};
 if(!doc.b)which=0;
 clearTools();resetPlane();
}
function historyStep(back){
 if(pending)return;
 if(cloudPreview||cloudDiag)return cloudAction('cloudDiscard');
 if(preview&&tab==='Repair')return cancelFill();
 if(preview){preview=null;proposal=null;refresh(false);return}
 let from=back?undo:redo,to=back?redo:undo;
 if(!from.length)return;
 const old=doc.cad;
 to.push(doc);doc=from.pop();clearTools();cadReview=null;
 if(doc.cad?.source){cadDeflection=doc.cad.deflection;cadAngle=doc.cad.angle}
 if(!!old!==!!doc.cad){cadSolo=false;tab=doc.cad?'CAD':'Prepare'}
 if(!doc.b)which=0;show=2;resetPlane();refresh(true);
}
function scene(){
 if(tab==='CAD')return cadScene();
 if(cloudDiag)return cloudDiagScene();
 if(cloudPreview)return {items:[{mesh:cloudPreview.view?preview:fixed(),mask:cloudPreview.mask,moving:!!(doc.b&&which)}],wire:cloudPreview.view===2,markers:[]};
 const items=tab==='Register'&&doc.b?
 [show!==1&&{mesh:doc.a,moving:false},show!==0&&{mesh:doc.b,moving:true}].filter(Boolean):
 [{mesh:shown(),moving:!!(doc.b&&which)}];
 if(tab==='Repair'&&preview&&repairBefore)items[0].mesh=fixed();
 if(tab==='Refine'&&proposal&&refDisplay===0)items[0].mesh=fixed();
 if(tab==='Compare'&&mapResult){items[0].mesh=mapResult.query;items[0].moving=false}
 const plane=tab==='Mirror'&&!doc.cad?{axis,offset,side}:null;
 const rims=tab==='Repair'&&repair?drawRims:null;
 const patchStart=rims&&preview&&!repairBefore?fixed().f.length:Infinity;
 return {items,plane,rims,patchStart,wire:tab==='Refine'&&!!proposal&&refTool>=4&&refWire,heat:displayHeat(),section:tab==='Inspect'?lineResult:null,tint:preview?plane:null,markers:mapResult?.peak?[mapResult.peak]:mode==='pairs'?pairList[show]||[]:points,connect:mode==='measure'||mode==='datum'||mode==='mid',measure:mode==='measure'&&points.length===2?fmt(measured(),3)+' mm':''};
}
function fitView(){view.fit(scene().items.map(o=>o.mesh))}
function paint(fast=false){
 hideProbe();
 cancelAnimationFrame(sceneFrame);sceneFrame=requestAnimationFrame(()=>view.draw(scene(),fast));
}
function measured(){return Math.hypot(...add(points[1],points[0],-1))}
function updateStatus(){
 drawLegend();
 const both=tab==='Register'&&doc.b&&show===2;
 let title=doc.b&&(tab==='Register'?show===1:which===1)?doc.other:doc.name;
 if(doc.cad&&tab==='CAD'&&!cadSolo)title=doc.cad.filename;
 if(mapResult&&!comparePair&&reverseMap)title='Pinned · '+title;
 $('title').textContent=title;$('title').title=title;$('badge').hidden=!doc.demo;
 $('undo').disabled=!undo.length&&!preview;$('redo').disabled=!redo.length||!!preview;
 const items=scene().items,box=extent(items.map(o=>o.mesh));
 const tot=key=>items.reduce((s,i)=>s+i.mesh[key].length/3,0);
 $('verts').textContent=count(tot('p'))+' vertices';$('faces').textContent=tot('f')?count(tot('f'))+(tab==='CAD'?' input tris':' triangles'):'Point cloud';
 $('stat').textContent=mapResult?'Deviation · '+count(mapResult.info.n)+' samples':preview?'Preview only':doc.history;
 $('dims').innerHTML=`<div class="row end"><span>${preview?'Preview bounds':both?'Combined bounds':'Bounding box'}</span><span>mm</span></div><div class="row fill">${axes.map((a,i)=>`<span><b style="color:${axcolors[i]}">${a}</b>${fmt(box.size[i])}</span>`).join('')}</div>`;
 const tips={fitPick:guidedPick(),linePick:'Pick a position for the section line',mid:'Pick two matching features on opposite sides',datum:'Pick origin, +X, then a point on the +Y side',measure:points.length<2?'Pick two points on the surface':'Click to start another measurement',pairs:show===0?'Pick landmarks on the fixed scan':'Repeat the same order on the moving scan',inside:'Drag a rectangle to keep • through all depths',outside:'Drag a rectangle to erase • through all depths'};
 const selection=$('cadSelection');
 selection.hidden=tab!=='CAD'||!tot('f');
 if(!selection.hidden){
   const display=cadWire?cadWireLabel():'Shaded';
   selection.textContent=display+(doc.cad?' · '+(cadSolo?'Isolated':'Selected')+' · '+doc.a.name:'');
   selection.title=selection.textContent;
 }
 $('tip').className=mode?'guided':'';
 $('tip').textContent=(tab==='Repair'&&repairTip())||tips[mode]||(displayHeat()?'Hover for local values   ·   Drag to orbit':proposal?(refTool>=4?'Switch between Before and After   ·   Scroll to zoom':'Switch between Before, After and Motion'):(preview?'Blue = retained    •    Teal = reflected':'Drag to orbit    ·    Shift + drag to pan    ·    Scroll to zoom'));
 if(cloudDiag)$('tip').textContent='Analysis preview · Drag to orbit';
 if(cloudPreview)$('tip').textContent='Compare the original points with the mesh    ·    Drag to orbit';
 if(tab==='CAD'&&doc.cad&&!cadSolo)$('tip').textContent='Select a part    ·    Drag to orbit    ·    Scroll or use + and − to zoom';
 $('world').classList.toggle('pick',!!mode||!!(repair?.loops.length&&!preview));
 for(let el of document.querySelectorAll('[data-cam]'))el.classList.toggle('active',view.name===el.dataset.cam);
 for(let el of document.querySelectorAll('[data-tab]'))el.classList.toggle('active',tab===el.dataset.tab);
 if(tab==='CAD'&&cadValid()&&!cadSolo){
   const c=cadReview.counts;
   $('stat').textContent=count(c.triangles+c.quads+c.ngons)+' output faces';
 }
 for(let name of ['grid','box'])$(name).classList.toggle('active',view[name]);
}
function refresh(fit=false,scroll=false){
 if(fit)fitView();panel();updateStatus();paint();if(scroll)$('panel').scrollTop=0;
}
const pickButtons=()=>`<div class="row fill">${act('backPoint','Last point','undo','mini',!(mode==='pairs'?pairList[show].length:points.length))}${act('stop','Cancel','close','mini')}</div>`;
function panel(){
 if(cloudDiag){$('panel').innerHTML=cloudDiagReview();return}
 if(cloudPreview){$('panel').innerHTML=cloudReview();return}
 if(tab==='CAD'){
   $('panel').innerHTML=cadPanel();
   const item=$('panel').querySelector('.cadPart.active');
   if(item)item.parentNode.scrollTop=Math.max(0,item.offsetTop-30);
   return;
 }
 let m=fixed(),b=m.box,pts=points.length,content='';
 const titles={Repair:'Fill holes / Close mesh',Refine:'Refine surfaces',Compare:'Deviation map',Mirror:'Mirror repair',Align:'Align to XYZ',Prepare:'Prepare scan',Register:'Register scans',Inspect:'Inspect & measure'};
 const help={Repair:'Check suspicious openings before filling gaps.',Refine:'Reduce noise, add triangles or fit a surface.',Compare:'Check the effect of a repair or compare two scans.',Mirror:'Rebuild a missing side from the intact half.',Align:'Set the part’s world orientation and origin.',Prepare:'Isolate your part before aligning it.',Register:'Align a moving scan to a fixed reference.',Inspect:'Verify scale and check the mesh before export.'};
 const layer=doc.b&&tab!=='Register'&&!preview&&!(tab==='Compare'&&comparePair)?seg('layer',['Fixed','Moving'],which):'';
 let top=`<section><h2>${titles[tab]}</h2><p>${help[tab]}</p>${layer}</section>`;
 if(doc.cad){
   top+='<section><h3 class="cadLabel">'+cadEsc(doc.a.name)+'</h3>'+act('cadBack','Back to assembly','CAD','wide')+'</section>';
   if(!cadSafeTabs.includes(tab)){
     $('panel').innerHTML=top+'<section><p>This scan tool needs a standalone mesh. Working on a copy removes material labels and the rest of the assembly. Undo restores the project.</p>'+act('cadDetach','Open this part as a scan','','wide')+'</section>';
     return;
   }
 }
 if(tab==='Mirror'){
   const a=axes[axis],planes=['YZ','XZ','XY'];
   content=`<section><div class="row end"><h3>Mirror axis</h3><span class="label" style="color:#9b4f1b">${planes[axis]} plane</span></div>
     ${seg('axis',axes,axis)}
     <div class="row end"><label for="offset" class="label">Plane position</label><div style="width:136px">${field('offset',+offset.toPrecision(9),'mm',.1)}</div></div>
     <input aria-label="Move mirror plane" id="slider" type="range" min="${b.lo[axis]}" max="${b.hi[axis]}" step="any" value="${offset}">
     <div class="row fill">${act('center','Box center','','mini') }${act('mid','Pick midpoint','pick','mini'+(mode==='mid'?' active':''))}</div>
     ${mode==='mid'?note('Click one matched feature per side. Only their '+a+' coordinates set the midpoint. '+pts+' of 2.')+pickButtons():''}
   </section>
   ${!preview?symHTML():''}
   <section><h3>Keep side</h3>${seg('keep',['−'+a+' side','+'+a+' side'],side<0?0:1)}
    <p>Keep <b>${a} ${side<0?'≤':'≥'} <span id="keepValue">${fmt(offset,3)}</span> mm</b> and replace the opposite side.</p>
   </section><section>
   ${preview?note('Preview only. Check the seam and the dimensions below. The teal side is new.','good')+act('commitMirror','Apply repair','check','primary wide')+act('stop','Discard preview','','wide'):
     act('preview','Preview repair','eye','primary wide')+act('flip','Reflect entire part','Mirror','wide')}
   ${doc.demo&&m.f.length&&!preview&&!undo.length?note('<b>Practice part</b> &nbsp; The break shifts the box center. Keep −X at 0 mm to restore both mounting ears.'):''}
   </section>`;
 }
 if(tab==='Prepare'){
   if(!m.f.length)top=cloudControls(layer);
   else if(m.quads)top+=densityExportCard(m);
   const crop=mode==='inside'||mode==='outside';
   content=`${m.f.length?act('cloudDemo','Try point cloud','Prepare','wide')+act('cloudUneven','Try uneven scan','Prepare','wide'):''}<section><h3>Crop in view</h3><p>Use Top or Front first. A rectangle selects through the entire model and can leave open edges.</p>
     <div class="row fill">${act('inside','Keep inside','','mini'+(mode==='inside'?' active':''))}${act('outside','Erase inside','','mini'+(mode==='outside'?' active':''))}</div>
     ${crop?act('stop','Cancel selection','close','mini'):''}
   </section><section><h3>Trim the scan bed</h3>
     <p>First fit the table to XY in Align. Check in Front view that the part sits above it. Keep only geometry above the chosen Z height.</p>
     <div class="row">${field('height',0.3,'mm',.05)}${act('trim','Keep above Z')}</div>
     <p>This can remove contact surfaces and leave holes. Use Undo if the trim cuts into the part.</p>
   </section><section><h3>Remove noise</h3><p>Filter isolated vertices by local spacing. Lower values remove more. Check thin tabs for damage.</p>
     ${m.f.length?`<div class="row end"><label class="label" for="cutoff">Cutoff</label><div style="width:130px">${field('cutoff',kStd,'σ',.1)}</div></div>
     ${act('clean','Filter outliers','','wide')}`:act('cloudAnalyzeOutliers','Preview outliers','eye','wide')}
     ${act('largest','Keep largest surface','','wide',!m.f.length)}
     <p>Largest uses connected triangle count. Crop away the table first.</p>
   </section><section><h3>Set scale</h3><div class="row">${field('scale',1,'×') }${act('scale','Scale XYZ')}</div><p>Coordinates are read as mm. Use 25.4 for source inches or 1,000 for meters.</p></section>`;
 }
 if(tab==='Align'){
   content=`<section><h3>Automatic orientation</h3>
   ${act('square','Align flat faces to XYZ','box','primary wide',!m.f.length)}
   ${doc.b?act('squarePair','Align both to fixed axes','Align','wide',!doc.a.f.length)+'<p>Align both preserves registration. Other alignment controls affect only the selected scan.</p>':''}
   <p>For parts with perpendicular faces. Confirm the result in Top and Front. Curved parts may need datum points.</p><p>PCA places the longest direction along X and the shortest along Z. Check symmetric parts manually.</p>
   ${act('pca','Align principal axes','Align','wide')}
   <div class="row end"><label class="label" for="tolerance">Plane tolerance</label><div style="width:122px">${field('tolerance',tol,'mm',.05)}</div></div>
   ${act('plane','Fit dominant face to XY','','wide')}
   ${metrics?note(metrics,'good'):''}</section>
   <section><h3>Reference face & edge</h3><p>Pick three points on one flat face in order. Choose an origin, a point along +X, then one toward +Y. Add more points to refine the plane.</p>
   ${mode!=='datum'?act('datum','Pick datum points','pick','wide'):act('applyDatum','Align using '+pts+' points','check','primary wide',pts<3)+pickButtons()}
   </section><section><h3>Fine adjustment</h3>${seg('rot',axes,rot)}
   <div class="row">${field('angle',angle,'°',1)}${act('rotate','Rotate')}</div>
   <p>Rotates about the selected world axis through the origin.</p>
   ${act('ground','Center XY & ground Z','box','wide')}
   </section>`;
 }
 if(tab==='Inspect'){
    content=`${!m.f.length?cloudLink():''}<section><h3>Point to point</h3>
     ${mode!=='measure'?act('measure','Measure distance','pick','wide'):pts===2?note('<b>'+fmt(measured(),3)+' mm</b><br>'+add(points[1],points[0],-1).map((n,i)=>'Δ'+axes[i]+' '+fmt(n)).join(' &nbsp; '),'good')+pickButtons()+`<label class="label" for="known">Known length for scale calibration</label><div class="row">${field('known',+measured().toFixed(3))}${act('calibrate','Rescale')}</div>`:note('Select two visible surface points. '+pts+' of 2.')+pickButtons()}
     <p>Surface picks depend on zoom and scan quality. Verify a critical span with calipers.</p>
    </section>${sectionHTML()}<section><h3>Mesh checks</h3>
      ${!m.f.length?note('Mesh the point cloud in Prepare to check its triangles.'):act('audit','Check topology','','wide')}
      ${m.f.length?act('findHoles','Fill holes / Close mesh','Repair','wide'):''}
      ${audit?auditHTML(audit):''}
      ${audit?.crossings>0&&audit?.components===1&&!audit.boundary&&!audit.nonmanifold&&!audit.degenerate&&!audit.inconsistent?
        '<p>For small scan folds only. Local smoothing moves nearby points. Check the dimensions after using it.</p>'+act('relax','Relax local crossings','','wide'):''}
      ${metrics?note(metrics):''}</section>
    <section><h3>Coordinate limits · mm</h3>${axes.map((a,i)=>`<div class="row end"><b style="color:${axcolors[i]}">${a}</b><span class="mono">${fmt(b.lo[i],3)} … ${fmt(b.hi[i],3)}</span></div>`).join('')}</section>`;
 }
 if(tab==='Repair')content=repairHTML();
 if(tab==='Refine')content=refHTML();
 if(tab==='Compare')content=compareHTML();
 if(tab==='Register') content=registrationHTML();
 $('panel').innerHTML=top+content;
 if($('otherName'))$('otherName').textContent=doc.other;
}
function auditHTML(q){
 const labels={components:'Connected surfaces',boundary:'Open edges',nonmanifold:'Nonmanifold edges',inconsistent:'Winding conflicts',degenerate:'Degenerate faces',crossings:'Crossing triangle pairs'};
 let bad=q.components!==1||q.boundary||q.nonmanifold||q.inconsistent||q.degenerate||q.crossings;
 return Object.keys(labels).map(k=>`<div class="row end small"><span>${labels[k]}</span><b>${count(q[k])}</b></div>`).join('')+note(bad?'Check flagged geometry before printing. Open edges and intersecting shells may need repair.':'Edge and crossing checks passed. Shared vertices, coplanar overlap, wall thickness and fit still need inspection.',bad?'warn':'good');
}
function registrationHTML(){
 if(!doc.b)return `<section><h3>Fixed scan</h3><p>Open your first pass with <b>Open</b>. Add a second pass of the same object here. Use captures with shared features and matching scale.</p>
 ${act('addFile','Add moving scan','add','primary wide',doc.demo)}
 ${doc.demo?act('testPair','Try demo alignment','Register','wide')+note('The demo adds a rotated and shifted copy. Use Auto align to match the two.'):''}</section>`;
 return `<section>
  <p style="overflow-wrap:anywhere"><span class="dot" style="background:#dc802a"></span> &nbsp; <span id="otherName"></span></p>
  ${seg('show',['Fixed','Moving','Both'],show)}
  <div class="row fill">${act('removeB','Remove moving','clear','mini') }${act('saveB','Save moving','save','mini')}</div></section>
  <section><h3>Matching landmarks</h3>
  <p>Pick at least three widely spaced points on Fixed. Switch to Moving and repeat in the same order.</p>
  ${mode==='pairs'?note('Fixed '+pairList[0].length+' &nbsp; · &nbsp; Moving '+pairList[1].length)+act('solve','Fit pairs','check','primary wide',pairList[0].length<3||pairList[0].length!==pairList[1].length)+pickButtons():act('pairs','Pick matching points','pick','wide')}
  </section><section><h3>ICP registration</h3>
  <div class="row end"><label for="distance" class="label">Match distance</label><div style="width:121px">${field('distance',distance,'mm',.1)}</div></div>
  <div class="row fill">${act('auto','Auto align','','mini') }${act('icp','Refine in place','','primary mini')}</div>
  ${act('precision','Fine surface fit','Refine','wide',!doc.a.f.length)}
  <p>Fine fit uses point-to-plane matching after rough alignment. A fixed triangle mesh is required.</p>
  ${regResult?note(regResult,'good'):''}
  ${act('regMap','View deviation map','Compare','wide')}
  <p>Auto tries different orientations. Refine uses the current pose. Inspect from several angles before merging.</p>
  </section><section><h3>Combine geometry</h3>
   <div class="row end"><label for="voxel" class="label">Voxel size</label><div style="width:121px">${field('voxel',voxel,'mm',.05)}</div></div>
   ${act('merge','Merge as point cloud','','wide')}
   <p>Averages points within each cell and discards triangles. Use Prepare to mesh the merged cloud.</p>
   ${act('join','Join triangle sets','','wide',!doc.a.f.length||!doc.b.f.length)}
   <p>Preserves separate surfaces and overlap. This operation does not create a solid union.</p>
  </section>`;
}
function dialog(title,html){
 $('modalTitle').textContent=title;$('dialogContent').innerHTML=html;$('modal').showModal();
}
function guide(){
 dialog('Scanbench guide',`<p>Work locally with geometry in millimeters. Drag a scan onto the viewport or choose Open. Save results before closing the tab. Each export creates a new file.</p>
 <h3>CAD and polygon output</h3>
 <p>Choose CAD to try the STEP assembly or the two-part OBJ. Load the verified STEP reader from npm or select its saved package for offline work. Only the reader downloads. Model data stays local.</p>
 <p>Select a part to inspect, repair or refine. Return to CAD to preview a polygon layout and export the complete assembly. Keep finishes on the part for repair. Choose Part + material for separate render meshes.</p>
 <p>Extract the ZIP first. Open the OBJ and MTL together, or open the OBJ and choose Load MTL. If Files dims the MTL, add .txt to a copy of its name and select that copy with Load MTL. Matching material names receive diffuse colors across all parts. Undo restores the previous colors.</p>
 <h3>1 &nbsp; Prepare the scan</h3>
 <p>In Revo Scan, remove frames with double images before fusion. Export a point cloud in OBJ or PLY, or a mesh in STL, PLY or OBJ. Simple single-mesh millimeter 3MF files from Revo Scan also work. 3MF assemblies, printer projects and transformed builds are unsupported. Use a mesh for a repaired STL. CAD supports STEP colors and OBJ diffuse materials. Texture maps and raw Revo projects are unsupported.</p>
 <p>For points without faces, crop stray geometry and check the scale. In Prepare, choose Preview mesh. Compare Points and Wireframe for bridges across openings and thin walls. Discard and lower the maximum edge if needed. Apply mesh enables surface repair and STL export. Use Undo to recover the original points.</p>
 <h3>Density preview</h3>
 <p>Choose Density for points scattered around wires or through a volume. Start at Medium and 25%. The app smooths a 3D grid of point counts and wraps a surface at the chosen density. The threshold is relative to the mean density sampled at the input points. Higher values usually give thinner shapes. Changing detail also changes the smoothing distance.</p>
 <p>Density estimates thickness. It can merge close parts, close gaps and create a second skin on sheet scans. Compare Points, Shaded and Quad wire. After Apply mesh, use Export → OBJ · Quads to save the grid faces before other edits. Use Surface for measured skins.</p>
 <p>Background on surface nets &middot; S. Frisken Gibson, Mitsubishi Electric Research Laboratories, TR99-24. Independent Scanbench implementation with OpenAI Codex assistance.</p>
 <h3>2 &nbsp; Register additional passes if needed</h3>
 <p>Use the same scale for both scans. Crop the surroundings from each first. Pick corresponding landmarks in the same order, fit the pairs, then refine in place. Check for double edges from multiple views. A low RMS only describes matched samples.</p>
 <h3>3 &nbsp; Establish the datums</h3>
 <p>On parts with flat perpendicular faces, try Align flat faces to XYZ. For manual alignment, click Pick datum points, then select three points on a known face, starting at the intended origin. Use the second point to set X and the third to set the positive side of Y. Z follows the right-hand rule. Use Top and Front to check the result.</p>
 <h3>4 &nbsp; Replace the damaged half</h3>
 <p>Choose the axis perpendicular to the intended mirror plane. Use matching features on the intact center section to pick a midpoint, or type a known coordinate. Pick the side to keep, preview, then apply. A broken part’s box center can be misleading.</p>
 <p>Reflect entire part creates an opposite-handed copy and replaces the current geometry. It leaves the break intact. Undo restores the original.</p>
 <h3>5 &nbsp; Fill holes or close a mesh</h3>
 <p>Choose Repair → Find holes. Click an orange rim or its row, or select small gaps by the diagonal of their bounding boxes. The focus button zooms to one rim. Outlines are visible through the part. On scans with many openings, page through the list to draw different groups of rims.</p>
 <p>Dashed magenta rims need review. Choose Focus for a close view and use Next to move between areas. Paired rims can hide a passage or a divider. Scan into both ends and check for steps or blind floors. Save rescan list records XYZ locations in the active layer’s current coordinates. After rescanning, remesh and run Find holes again.</p>
 <p>Use Select eligible to try every suitable rim together. Preview the result and check both sides. Teal shows the new triangles. Each cap spans a simple rim using the original vertices. Inspect slots, vents and mounting faces before applying. A cap cannot recover the original contour of a missing curved surface. Re-scan complex gaps.</p>
 ${act('wallDemo','Try missing walls','Repair','wide')}
 ${act('holeDemo','Try the two-hole example','Repair','wide')}
 ${extraGuide()}<h3>Verify the mesh</h3>
 <p>Inspect the topology and measure the actual mounting gap, hook depth and wall thickness against the part. Mirroring can copy defects. Export checks the encoded STL in memory and shows the result before saving. STL lacks vertex indices. The reader joins coincident positions, which can expose nonmanifold edges. The crossing screen looks for triangle interiors passing through one another. It skips shared indices, tangencies and coplanar overlap. Relax local crossings smooths small folds on a single closed shell. Check dimensions afterward and undo if needed. Check the slicer layers and test fit off the crate before use.</p>
 <p class="mono">F fits the view · Esc cancels picks or preview<br>Ctrl+Z / Ctrl+Y undo / redo · 10 edits retained</p>
 ${act('demo','Reload practice bracket','Mirror','wide')}`);
}
function chooseFile(what){
 // Leave accept unset. iOS Files can disable an unfamiliar extension even
 // when it is explicitly listed. Validate after selection in cadFiles.
 const input=$('files');
 input.multiple=what!=='moving'&&what!=='mtl';
 actionFile=what;input.value='';input.click();
}
async function loadScan(file,whichFile){
 if(!file||pending)return;
 if(!/\.(ply|obj|stl|3mf)$/i.test(file.name))throw Error('Choose PLY, STL, OBJ or a single-mesh Revo 3MF. Raw BIN needs its companion data.');
 if(file.size>1024**3)throw Error('File exceeds 1 GiB. Crop the scan first.');
 if(whichFile==='base'&&(!doc.demo||undo.length||redo.length||preview||doc.b)&&!confirm('Open a new scan and clear this session? Export unsaved work first.'))return;
 const buf=await file.arrayBuffer();
 const {m}=await execute('Reading geometry…','load',null,null,{buf,name:file.name});
 if(whichFile==='base')return openGeometry(m,file.name);
 if(addOther(m,file.name)===false)return;
 refresh(true,true);tell('Loaded geometry in mm. Verify one known dimension.');
}
function openGeometry(m,name){
 newProject();undo=[];redo=[];doc={a:m,b:null,name,other:'',demo:false,history:'Opened scan'};tab='Prepare';which=0;clearTools();
 side=-1;axis=0;show=2;resetPlane();view.cam('Iso');
 refresh(true,true);tell('Loaded geometry in mm. Verify one known dimension.');
}
function addOther(m,name){
 if(!doc.demo && m.p.length===doc.a.p.length && m.f.length===doc.a.f.length){
  let same=true;
  for(let i=0;i<m.f.length&&same;i++)if(m.f[i]!==doc.a.f[i])same=false;
  for(let i=0;i<m.p.length&&same;i+=3){
    let u=m.p[i]-doc.a.p[i],v=m.p[i+1]-doc.a.p[i+1],w=m.p[i+2]-doc.a.p[i+2];
    if(u*u+v*v+w*w>0.000004)same=false;
  }
  if(same&&!confirm('These files have the same triangle order and corresponding vertices within 0.002 mm. They may be exports of the same scan. Load the second file anyway?'))return false;
 }
 commit({b:m,other:name,pinB:null},'Added second scan');show=2;tab='Register';which=0;
}
function downloadGeometry(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);tell('Requested download of '+a.download);
}
function reviewSTL(data,name){
 const {audit:q,box,triangles,sourceVertices,stlVertices,source}=data.info;
 const dz=box.lo[2],merged=sourceVertices-stlVertices;
 const issue=q.components!==1||q.boundary||q.nonmanifold||q.inconsistent||q.degenerate||q.crossings;
 const changed=q.nonmanifold!==source.nonmanifold || q.boundary!==source.boundary || q.components!==source.components;
 const warning=changed?note('Connectivity changed on STL reimport. Open edges '+count(source.boundary)+' → '+count(q.boundary)+', nonmanifold edges '+count(source.nonmanifold)+' → '+count(q.nonmanifold)+', surfaces '+count(source.components)+' → '+count(q.components)+'.','warn'):'';
 const height=Math.abs(dz)>.0005?note('Minimum Z is '+fmt(dz,3)+' mm. If the bottom should sit at zero, use Align → Center XY & ground Z after your last edit.','warn'):'';
 dialog('STL export check',
  (data.info.maxRounding?note('STL uses 32-bit positions. Maximum rounding was '+data.info.maxRounding.toPrecision(3)+' mm. Use OBJ for higher precision and check contacting parts.','warn'):
  '<p>Reopened the binary STL in memory. All '+count(triangles)+' triangles retained their positions and winding.</p>')+
  '<div class="note"><b>XYZ bounds</b> &nbsp; '+box.size.map(n=>fmt(n)).join(' × ')+' mm<br><b>Minimum Z</b> &nbsp; '+fmt(dz,3)+' mm</div>'+
  (merged?'<p>Vertex count changed from '+count(sourceVertices)+' to '+count(stlVertices)+'. STL omits vertex IDs and unused points. Scanbench joins identical positions on import.</p>':'')+
  warning+height+auditHTML(q)+
  '<div class="row fill">'+act('returnToPart','Back to model','','')+act('acceptSTL',issue?'Save STL anyway':'Save STL','save','primary')+'</div>');
 const target=$('dialogContent');
 target.querySelector('[data-action="returnToPart"]').onclick=()=>$('modal').close();
 target.querySelector('[data-action="acceptSTL"]').onclick=()=>{$('modal').close();downloadGeometry(data.blob,name)};
 $('modal').addEventListener('close',()=>{if(! $('modal').open)target.replaceChildren()},{once:true});
}

const exportStem=target=>target.replace(/\.[^.]+$/,'').replace(/[^A-Za-z0-9_\-.]+/g,'-').slice(0,95)||'scan';
async function saveQuads(m,target){
 const {blob}=await execute('Encoding OBJ quads…','save',m,null,{type:'quads'});
 downloadGeometry(blob,exportStem(target)+'-quads.obj');
}
function chooseExport(m,label){
 if(preview)throw Error('Apply or discard the preview before exporting.');
 if(tab==='Compare'&&mapResult&&mapResult.query!==m)throw Error('The map is showing a reference. Hide the map or switch direction before exporting.');
 const target=label==='moving'?doc.other:doc.name,source=exportStem(target);
 dialog('Export '+label,`<p>${count(m.p.length/3)} vertices · ${count(m.f.length/3)} triangles · mm</p>
 ${doc.b?note('Only the '+label+' will be exported. Combine scans first to save them together.','warn'):''}
 ${m===fixed()&&(repair?.sites.length||repairResult?.held)?note('Some boundaries need a rescan. Export keeps them open. Use Repair → Find holes to review or save the list.','warn'):''}
 ${doc.demo?note('This practice model has no product dimensions.','warn'):''}
 ${doc.cad?act('cadExport','Export all parts · OBJ + MTL','CAD','primary wide')+'<p>Individual geometry formats below use only the selected part.</p>':''}
 <p>Geometry only. PLY and STL use binary encoding. Colors and material files are omitted.</p>
 ${m.quads?act('download-quads','OBJ · Quads ('+count(m.quads.length/4)+')','save','primary wide'):''}
 ${m.f.length?act('download-stl','STL  ·  Check before saving','save',m.quads?'wide':'primary wide'):''}
 ${act('download-ply','PLY  ·  '+(m.f.length?'Mesh':'Points'),'save',m.f.length?'wide':'primary wide')}
 ${act('download-obj','OBJ  ·  '+(m.quads?'Triangles':m.f.length?'Mesh':'Vertices'),'save','wide')}
 ${!m.f.length?note('STL requires faces. Choose Prepare → Preview mesh, then Apply mesh.'):''}`);
 $('dialogContent').querySelectorAll('[data-action^="download-"]').forEach(btn=>btn.onclick=guard(async()=>{
   const type=btn.dataset.action.split('-')[1];$('modal').close();
   if(type==='quads')return saveQuads(m,target);
   const filename=source+'-scanbench.'+type;
   if(type==='stl'){
     const data=await execute('Checking the exported STL…','preflight',m);
     reviewSTL(data,filename);return;
   }
   const {blob}=await execute('Encoding '+type.toUpperCase()+'…','save',m,null,{type});
   downloadGeometry(blob,filename);
 }));
}
function rotate(a,deg){
 const R=[1,0,0,0,1,0,0,0,1],k=(a+1)%3,l=(a+2)%3,z=deg*Math.PI/180;
 R[3*k+k]=R[3*l+l]=Math.cos(z);R[3*k+l]=-Math.sin(z);R[3*l+k]=Math.sin(z);return R;
}
async function edit(op,opt,label,fit=true){
 let m=fixed();
 let {m:result,info}=await execute(label+'…',op,m,null,opt);
 const obj=which?{b:result}:{a:result};
 if(reference()&&['transform','datum','square','pca','plane'].includes(op))obj[pinKey()]=refTransform(reference(),op==='transform'?opt:info);
 commit(obj,label);
 if(op==='square')metrics=orientStats(info);
 if(op==='plane')metrics='Plane support '+pct(info.fraction)+' · RMS '+fmt(info.rms,3)+' mm';
 if(op==='datum')metrics='Plane RMS '+fmt(info.rms,3)+' mm';
 if(op==='clean'||op==='largest')tell(count((m.p.length-result.p.length)/3)+' vertices removed.');
 refresh(fit);
}
function updateOffset(v){
 if(!Number.isFinite(v))throw Error('Enter a valid plane coordinate.');
 suggestion=null;offset=v;preview=null;mode='';points=[];refresh();
}
function applyScale(v){
 if(!(v>0)||!Number.isFinite(v))throw Error('Enter a positive scale.');
 return edit('transform',{R:[v,0,0,0,v,0,0,0,v]},'Scaled uniformly');
}
async function doAction(id){
 if(pending||!id||id.startsWith('download-'))return;
 if(id.startsWith('cad')){
   const [action,arg]=id.split('-');
   return cadAction(action,+arg);
 }
 if(id==='preview'||id==='flip')offset=num('offset');
 const [key,token]=id.split('-'),i=+token,m=fixed(),b=m.box;
 if(key.startsWith('cloud'))return cloudAction(key,i);
 switch(key){
  case 'demo':
   if((!doc.demo||undo.length)&&!confirm('Clear this session and load the practice bracket?'))return;
   $('modal').close();newProject();doc=initDemo();undo=[];redo=[];clearTools();which=0;axis=0;offset=0;side=-1;tab='Mirror';view.cam('Iso');refresh(true,true);return;
  case 'addFile':chooseFile('moving');return;
  case 'testPair':{
    const r=await execute('Preparing demo pair…','transform',doc.a,null,{R:rotate(2,65),t:[31,12,8]});
    addOther(r.m,'Rotated bracket');refresh(true);return;
  }
  case 'removeB':commit({b:null,other:'',pinB:null},'Removed second scan');which=0;show=2;refresh(true);return;
  case 'saveB':chooseExport(doc.b,'moving');return;
  case 'layer':which=i;clearTools();resetPlane();refresh(true);return;
  case 'axis':axis=i;clearTools();resetPlane();break;
  case 'keep':side=i?1:-1;preview=null;mode='';points=[];break;
  case 'rot':rot=i;break;
  case 'center':updateOffset(b.c[axis]);return;
  case 'measure':case 'mid':case 'inside':case 'outside':case 'datum':
    if(key==='measure')lineResult=null;
    points=[];mode=mode===key?'':key;preview=null;break;
  case 'backPoint':(mode==='pairs'?pairList[show]:points).pop();break;
  case 'stop':{
   if(cloudPreview||cloudDiag)return cloudAction('cloudDiscard');
   if(tab==='Repair'&&preview)return cancelFill();
   const prev=!!preview||!!mapResult;preview=null;proposal=null;lineResult=null;mapResult=null;mode='';points=[];pairList=[[],[]];drag=null;$('selectbox').hidden=true;refresh(prev);return;
  }
  case 'preview':{
    const result=await execute('Clipping and reflecting…','mirror',m,null,{axis,offset,side});
    preview=result.m;mode='';points=[];refresh(true);return;
  }
  case 'commitMirror':{
    if(!preview)return;
    const mesh=preview,saved=offset;commit(editShape(mesh),'Mirror repair applied');offset=saved;
    tab='Inspect';refresh(true,true);
    if(mesh.f.length){audit=(await execute('Checking edges…','audit',mesh)).info;refresh()}
    return;
  }
  case 'flip':{
   const R=rotate(0,0),t=[0,0,0];R[axis*4]=-1;t[axis]=offset*2;
   const old=offset;
   await edit('transform',{R,t,flip:true},'Reflected entire part');
   offset=old;refresh();return;
  }
  case 'trim':{
    let h=num('height');
    return edit('crop',{u:[0,0,1],v:[1,0,0],c:[0,0,0],rect:[-Infinity,-Infinity,h,Infinity],inside:false},'Trimmed scan bed');
  }
  case 'square':return edit('square',{},'Aligned flat faces');
  case 'pca':return edit('pca',{},'Aligned principal axes');
  case 'plane':tol=num('tolerance',0);return edit('plane',{tol},'Fitted dominant plane');
  case 'applyDatum':return edit('datum',{points},'Aligned datum');
  case 'rotate':angle=num('angle');return edit('transform',{R:rotate(rot,angle)},'Rotated about '+axes[rot]);
  case 'ground':return edit('transform',{t:[-b.c[0],-b.c[1],-b.lo[2]]},'Centered XY and grounded Z');
  case 'scale':return applyScale(num('scale',0));
  case 'calibrate':return applyScale(num('known',0)/measured());
  case 'clean':kStd=num('cutoff',0);return edit('clean',{k:kStd},'Filtered outliers');
  case 'largest':return edit('largest',{},'Kept largest surface');
  case 'relax':{
    const {m:r,info}=await execute('Relaxing local folds…','relax',m);
    commit(editShape(r),'Relaxed local crossings');audit=info.audit;
    metrics='Moved '+count(info.changed)+' vertices, up to '+fmt(info.maximum,3)+' mm. Check contact surfaces. Undo to restore.';
    refresh();return;
  }
  case 'audit':audit=(await execute('Checking topology…','audit',m)).info;break;
  case 'show':
   show=i;if(i===2&&mode==='pairs'){mode='';points=[]}
   if(i!==2&&mode!=='pairs'&&(pairList[0].length||pairList[1].length))mode='pairs';
   refresh(true);return;
  case 'pairs':
   mode='pairs';show=0;points=[];refresh(true);return;
  case 'solve':case 'auto':case 'icp':{
    const manual=key==='solve';
    distance=num('distance',0);
    const opt=manual?{from:pairList[1],to:pairList[0]}:{auto:key==='auto',distance,iterations:30};
    const {m:r,info}=await execute('Registering moving scan…',manual?'pairs':'icp',doc.b,doc.a,opt);
    commit({b:r,pinB:refTransform(doc.pinB,info)},manual?'Landmark fit':'ICP alignment');show=2;
    regResult=(manual?'Pair RMS ':'In-range RMS ')+fmt(info.rms,3)+' mm'+(manual?'':'<br>'+pct(info.fraction)+' of samples matched within '+fmt(distance)+' mm.');
    refresh(true);return;
  }
  case 'merge':case 'join':{
    if(key==='merge')voxel=num('voxel',0);
    const {m:r}=await execute('Combining passes…','combine',doc.a,doc.b,{voxel:key==='join'?0:voxel});
    commit({a:r,b:null,other:'',pinA:null,pinB:null},key==='join'?'Joined triangle sets':'Merged point cloud');tab='Inspect';show=2;refresh(true,true);return;
  }
  default:return repairAction(key,i);
 }
 refresh();
}
function pick(x,y){
 if(tab==='CAD'&&doc.cad&&!cadSolo){
   const index=view.pick(x,y,true);
   if(index!=null&&view.cloudMeshes?.[index]===doc.cad.parts[index])cadSelect(index);
   return;
 }
 if(tab==='Repair'&&repair?.loops.length&&!preview)return pickRim(x,y);
 if(!mode||['inside','outside'].includes(mode))return;
 const hit=view.pick(x,y);if(!hit){tell('Click on a visible surface.',true);return}
 if(mode==='linePick'){lineAt=hit.slice();return guard(readLine)()}
 if(mode==='fitPick'&&points.length>=refTool)points=[];
 const list=mode==='pairs'?pairList[show]:points;
 if(mode==='measure'&&list.length===2)list.length=0;
 list.push(hit);
 if(mode==='mid'&&points.length===2){updateOffset((points[0][axis]+points[1][axis])/2);return}
 refresh();
}
function setup(){
 document.querySelectorAll('[data-icon]').forEach(e=>{e.innerHTML=ico(e.dataset.icon)+e.innerHTML;e.setAttribute('aria-label',e.title||e.innerText)});
 $('nav').innerHTML=['CAD','Prepare','Register','Align','Mirror','Repair','Refine','Compare','Inspect','Guide'].map(k=>(k==='Guide'?'<div class="grow"></div>':'')+`<button class="flat" data-tab="${k}">${ico(k)}${k}</button>`).join('');
 $('cams').innerHTML=['Iso','Top','Front','Right'].map(n=>`<button class="flat" data-cam="${n}">${n}</button>`).join('');
 $('nav').onclick=e=>{
   if(pending)return;
   const next=e.target.closest('button')?.dataset.tab;if(!next||tab===next)return;
   if(next==='Guide'){guide();return}
   if(preview){tell('Apply or discard the preview before switching tools.');return}
   const fit=tab==='CAD'||next==='CAD'||!!mapResult||!!doc.b&&(tab==='Register'||next==='Register');
   if(tab==='Register'&&doc.b)which=show===1?1:0;
   tab=next;show=2;clearTools();if(tab==='Mirror')resetPlane();refresh(fit,true);
 };
 $('cams').onclick=e=>{let cam=e.target.closest('button')?.dataset.cam;if(!cam)return;view.cam(cam);fitView();paint();updateStatus()};
 $('fit').onclick=()=>{fitView();paint()};
 for(let n of ['grid','box'])$(n).onclick=()=>{view[n]=!view[n];updateStatus();paint()};
 $('undo').onclick=()=>historyStep(true);$('redo').onclick=()=>historyStep(false);
 $('close').onclick=()=>$('modal').close();
 $('open').onclick=()=>{if(!pending)chooseFile('base')};
 $('files').onchange=guard(e=>cadFiles(e.target.files,actionFile));
 $('export').onclick=guard(()=>{if(pending)return;if(tab==='CAD'&&fixed().f.length)return cadOutput(true);const moving=!!doc.b&&(tab==='Register'?show===1:which===1);chooseExport(moving?doc.b:doc.a,moving?'moving':doc.b?'fixed scan':'scan')});
 for(let id of ['panel','dialogContent'])$(id).onclick=guard(e=>doAction(e.target.closest('[data-action]')?.dataset.action));
 $('panel').oninput=e=>{
    let el=e.target,x=el.valueAsNumber;
    if(!Number.isFinite(x)){
      if(['mapTol','symTol','coord0','coord1','coord2'].includes(el.id))studioInput(el.id,x);
      return;
    }
    if(el.id==='cadAngle')cadAngle=x;
    if(el.id==='cadDeflection')cadDeflection=x;
    if(el.id==='rimLimit'&&repair&&x>0)repair.limit=x;
    studioInput(el.id,x);
    if(el.id==='slider'||el.id==='offset'){
      suggestion=null;offset=x;
      if(el.id==='slider')$('offset').value=+x.toPrecision(9);else $('slider').value=x;
      $('keepValue').textContent=fmt(x,3);if(preview){preview=null;updateStatus()}
      paint(true);
    }
    if(el.id==='distance')distance=x;if(el.id==='voxel')voxel=x;if(el.id==='angle')angle=x;
    if(el.id==='tolerance')tol=x;if(el.id==='cutoff')kStd=x;
 };
 $('panel').onchange=guard(e=>{
    const el=e.target;
    if(el.id==='offset'||el.id==='slider'){
      if(!Number.isFinite(el.valueAsNumber)){el.value=offset;throw Error('Invalid plane coordinate.')}
      paint();if(!$('panel').querySelector('[data-action="preview"]'))refresh();
    }
 });
 document.onkeydown=guard(async e=>{
  if(pending){if(e.key==='Escape')$('cancel').click();return}
  if($('modal').open||e.target.tagName==='INPUT')return;
  const k=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&(k==='z'||k==='y')){e.preventDefault();historyStep(k==='z'&&!e.shiftKey)}
  else if(k==='f'&&!e.metaKey&&!e.ctrlKey)$('fit').click();
  else if(k==='escape')await doAction('stop');
 });
 window.addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('drop')});
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drop')});
 window.addEventListener('drop',guard(e=>{
   e.preventDefault();document.body.classList.remove('drop');if($('modal').open)return;
   return cadFiles(e.dataTransfer.files,tab==='CAD'?'cad':tab==='Register'&&!doc.b&&!doc.demo&&!doc.cad?'moving':'base');
 }));
 const el=$('world'),sel=$('selectbox');
 const xy=e=>{const r=el.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
 el.onpointerleave=hideProbe;
 el.oncontextmenu=e=>e.preventDefault();
 el.onpointerdown=e=>{
    if(pending||drag)return;
    el.setPointerCapture(e.pointerId);let [x,y]=xy(e);
    drag={id:e.pointerId,x,y,X:x,Y:y,pan:e.shiftKey||e.button!==0,crop:(mode==='inside'||mode==='outside')&&!e.shiftKey&&!e.button,moved:false};
 };
 el.onpointermove=e=>{
   if(!drag){probe(e,...xy(e));return}if(drag.id!==e.pointerId)return;
   let [x,y]=xy(e),dx=x-drag.X,dy=y-drag.Y;
   if(!drag.moved&&Math.hypot(x-drag.x,y-drag.y)<3)return;
   drag.moved=true;drag.X=x;drag.Y=y;
   if(drag.crop){
    sel.hidden=false;Object.assign(sel.style,{left:Math.min(x,drag.x)+'px',top:Math.min(y,drag.y)+'px',width:Math.abs(x-drag.x)+'px',height:Math.abs(y-drag.y)+'px'});return;
   }
   if(drag.pan)view.pan(dx,dy);
   else{view.az-=dx*.008;view.alt=Math.max(-Math.PI/2,Math.min(Math.PI/2,view.alt+dy*.008));view.name='Orbit'}
   paint(true);
 };
 el.onpointerup=guard(async e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const d=drag;drag=null;sel.hidden=true;
   if(d.crop&&d.moved){
     if(Math.abs(d.X-d.x)<4||Math.abs(d.Y-d.y)<4)throw Error('Drag a larger rectangle.');
     const a=(d.x-view.w/2)/view.scale,b=(d.X-view.w/2)/view.scale,g=(view.h/2-d.y)/view.scale,h=(view.h/2-d.Y)/view.scale;
     await edit('crop',{u:view.u,v:view.v,c:view.cx,inside:mode==='inside',rect:[Math.min(a,b),Math.min(g,h),Math.max(a,b),Math.max(g,h)]},'Cropped scan');
   }else if(!d.moved&&!d.pan){if(displayHeat())probe(e,...xy(e));else await pick(...xy(e))}
   else{paint();updateStatus()}
 });
 el.onpointercancel=()=>{drag=null;sel.hidden=true;paint()};
 let timer;
 el.addEventListener('wheel',e=>{
   e.preventDefault();if(drag)return;view.zoom(...xy(e),Math.exp(-Math.max(-200,Math.min(200,e.deltaY*(e.deltaMode?14:1)))*.0012));
   paint(true);clearTimeout(timer);timer=setTimeout(()=>paint(),115);
 },{passive:false});
 new ResizeObserver(()=>paint()).observe($('viewport'));
 refresh(true);
}
setup();
