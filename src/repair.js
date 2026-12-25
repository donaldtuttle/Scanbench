// Geometry and validation run in the worker. Selection belongs to one unmodified layer.
let repair=null,repairResult=null,repairBefore=false;
const rimPageSize=5;
function clearRepair(){repair=null;repairResult=null;repairBefore=false}
function repairTip(){
 if(preview)return repairBefore?'Original surface · Gaps outlined in orange':'Teal = new triangles    ·    Drag to orbit';
 if(repair?.sites.length)return 'Dashed magenta = rescan   ·   Orange = check before filling';
 return repair?.loops.length?'Click a rim to select    ·    Outlines show through the part':'';
}
function repairHTML(){
 const demo=act('wallDemo','Try missing walls','Repair','wide')+act('holeDemo','Try the two-hole example','Repair','wide');
 if(!fixed().f.length)return `<section>${note('Point clouds have no triangle edges. Open a meshed STL, PLY, OBJ or supported 3MF to fill gaps.','warn')}${demo}</section>`;
 if(repairResult){
   const {before,after,filled,added,held}=repairResult;
   const clean=!after.boundary&&!after.degenerate&&!after.nonmanifold&&!after.inconsistent&&!after.crossings&&after.components===1;
   const comparison=(label,key)=>dat(label,count(before[key])+' → '+count(after[key]));
   return `<section>
    <div class="row end"><h3>${preview?'Review fill':'Fill applied'}</h3><span class="label">+${count(added)} triangles</span></div>
    ${preview?seg('rimView',['Before','After'],repairBefore?0:1):''}
    <div class="patchSummary">
    <b>${count(filled)} ${filled===1?'hole':'holes'} ${preview?'in preview':'filled'}</b>
    <span>Open edges &nbsp; ${count(before.boundary)} → ${count(after.boundary)}</span>
    </div>
    ${held?note(count(held)+' rescan '+(held===1?'area remains':'areas remain')+' open. Return to the list to inspect the marked boundaries.','warn'):''}
    ${held?'':clean?note('Edge and crossing checks passed. Check the cap shape and fit before printing.','good'):
      note(after.boundary?'Open edges remain. Review the unfilled regions.':'No open edges remain. Other mesh checks still need attention.','warn')}
    ${preview?act('applyFill','Apply fill','check','wide primary')+act('discardFill','Back to selection','undo','wide'):
        (after.boundary?act('findHoles','Review remaining holes','Repair','wide primary'):'')+act('inspectFill','Inspect mesh','Inspect','wide')}
   </section>
   <section><h3>Mesh checks</h3>
    ${comparison('Connected surfaces','components')}${comparison('Nonmanifold edges','nonmanifold')}${comparison('Winding conflicts','inconsistent')}${comparison('Degenerate faces','degenerate')}${comparison('Crossing pairs','crossings')}
    <p>Only triangles are added. All original vertex positions stay fixed. Very thin walls and overlapping faces need visual inspection.</p>
   </section>`;
 }
 if(!repair)return `<section>
   ${act('findHoles','Find holes','Repair','primary wide')}
   <p>Scanbench flags opposing rims, possible missing walls and irregular gaps. Check unflagged rims against the part before filling.</p>
   </section><section><h3>Practice on a bracket</h3><p>Find a missing bore wall and a partial sidewall, or practice filling two surface gaps.</p>${demo}</section>`;
 const {loops,boundary,blocked,selected,page,limit,focus,eligible}=repair;
 if(!boundary)return `<section>${note('<b>No open edges found.</b><br>This mesh has no boundary to fill. Run the other mesh checks before export.','good')}
   ${act('inspectFill','Inspect mesh','Inspect','wide')}${demo}</section>`;
 const first=page*rimPageSize,last=Math.min(loops.length,first+rimPageSize);
 const all=selected.size&&selected.size===loops.length&&!blocked;
 const rows=repair.order.slice(first,last).map(l=>{
   const on=selected.has(l.id);
   return `<div class="rimRow${l.rescan?' held':''}${focus===l.id?' focused':''}">
    <button data-action="rim-${l.id}" ${l.rescan?'aria-label="Rescan area '+(l.site+1)+', rim '+(l.id+1)+'"':'aria-pressed="'+on+'"'} class="rimChoice${on?' chosen':''}" ${l.reason&&!l.rescan?'disabled':''}>
    <span class="rimCheck">${on?ico('check'):l.rescan?'!':l.reason?'–':''}</span><b>#${l.id+1}</b>
    <span>${fmt(l.span)} mm</span><small>${count(l.ids.length)} edges</small></button>
    <button data-action="rimZoom-${l.id}" class="mini" title="Focus on rim ${l.id+1}" aria-label="Focus on rim ${l.id+1}">${ico('fit')}</button>
    ${l.rescan?`<p>Rescan ${l.site+1} · ${l.rescan.label}${l.rescan.check?' · '+l.rescan.check:''}</p>`:l.reason?`<p>${l.reason}</p>`:''}
   </div>`;
 }).join('');
 return rescanHTML()+`<section>
    <div class="row end"><h3>${count(loops.length)} ${loops.length===1?'rim':'rims'}</h3><span class="label">${count(boundary)} open edges</span></div>
    ${blocked?note(count(blocked)+' edges do not form isolated rims. These edges will stay open.','warn'):''}
    ${eligible?act('previewFill',all?'Preview close mesh':'Preview fill ('+count(selected.size)+')','Repair','primary wide',!selected.size):note('No suitable rims. Re-scan missing surfaces or clean up the mesh before trying again.','warn')}
    ${eligible?`<div class="row fill">${act('rimAll','Select eligible ('+count(eligible)+')','','mini')}${act('rimNone','Clear','','mini',!selected.size)}</div>`:''}
    ${loops.length?`<div class="rimRows">${rows}</div>`:''}
    ${loops.length>rimPageSize?`<div class="row end">${act('rimPage-'+(page-1),'Previous','','mini',!page)}<span class="label">${first+1}–${last} of ${count(loops.length)}</span>${act('rimPage-'+(page+1),'Next','','mini',last>=loops.length)}</div>`:''}
    <p>Orange rims need inspection. Teal marks your selection. Dashed magenta rims need a rescan and stay open. Outlines show through the part.${loops.length>250?' Page through the list to see each group.':''}</p>
   </section>
   ${eligible?`<section><h3>Select small gaps</h3>
    ${ctl('Maximum span','rimLimit',limit,'mm',.1)}
    ${act('rimSmall','Select within limit','','wide')}
    <p>Span is the diagonal of each rim’s XYZ bounding box. This replaces your selection. Leave intentional openings unchecked.</p>
   </section>`:''}`;
}
async function findHoles(){
 const {info}=await execute('Tracing open boundaries…','holes',fixed());
 const eligible=info.loops.reduce((n,l)=>n+!l.reason,0);
 clearTools();tab='Repair';
 // Present actionable rims first, retaining the worker IDs across previews.
 const order=info.loops.slice().sort((a,b)=>Number(!!a.reason)-Number(!!b.reason));
 const sites=rescanSites(info);
 repair={...info,order,sites,site:0,selected:new Set(),page:0,limit:5,focus:-1,eligible};
 refresh(false,true);
}
function selectRim(i,zoom=false){
 if(!repair||preview||!repair.loops[i])return;
 const l=repair.loops[i];
 if(l.rescan)return focusSite(l.site);
 repair.focus=i;repair.page=Math.floor(repair.order.indexOf(l)/rimPageSize);
 if(zoom){
   view.cx=Array.from(l.center);
   view.scale=Math.min(1e6,Math.min(view.w,view.h)*.52/Math.max(.001,l.span));
 }else if(l.reason)tell(l.reason,true);
 else if(repair.selected.has(i))repair.selected.delete(i);
 else repair.selected.add(i);
 refresh();
}
function cancelFill(){
 preview=null;repairResult=null;repairBefore=false;
 refresh(false,true);
}
async function repairAction(key,i){
 switch(key){
  case 'areaPrev':return focusSite(repair.site-1);
  case 'areaNext':return focusSite(repair.site+1);
  case 'areaFocus':return focusSite(repair.site);
  case 'areaCSV':return downloadGeometry(new Blob([rescanCSV()],{type:'text/csv;charset=utf-8'}),'scanbench-rescan.csv');
  case 'wallDemo':case 'holeDemo':{
   const walls=key==='wallDemo';
   if((!doc.demo||undo.length)&&!confirm('Open the practice bracket and clear this session? Export unsaved work first.'))return;
   $('modal').close();newProject();clearTools();undo=[];redo=[];which=0;show=2;axis=0;side=-1;offset=0;
   const a=walls?wallDemo():repairDemo();a.box=bounds(a);
   doc={a,b:null,name:walls?'Bracket with missing walls':'Bracket with two gaps',other:'',demo:true,history:'Repair example'};
   tab='Repair';view.cam('Iso');refresh(true,true);return findHoles();
  }
  case 'findHoles':return findHoles();
  case 'inspectFill':{
   const q=repairResult?.after||(await execute('Checking topology…','audit',fixed())).info;
   clearTools();tab='Inspect';audit=q;refresh(false,true);return;
  }
  case 'rim':return selectRim(i);
  case 'rimZoom':return selectRim(i,true);
  case 'rimPage':repair.page=Math.max(0,i);break;
  case 'rimAll':case 'rimSmall':case 'rimNone':{
   let limit=key==='rimAll'?Infinity:0;
   if(key==='rimSmall')limit=repair.limit=num('rimLimit',0);
   repair.selected=new Set(repair.loops.filter(l=>!l.reason&&l.span<=limit).map(l=>l.id));
   repair.focus=-1;
   if(key==='rimSmall'){
     if(!repair.selected.size)tell('No eligible rims within this limit.');
     else{
       const index=repair.order.findIndex(l=>repair.selected.has(l.id));
       repair.page=Math.floor(index/rimPageSize);
       refresh(false,true);return;
     }
   }
   break;
  }
  case 'previewFill':{
   if(!repair?.selected.size||preview)return;
   const ids=Array.from(repair.selected).sort((a,b)=>a-b);
   const result=await execute('Filling rims and checking the mesh…','fillHoles',fixed(),null,{ids});
   preview=result.m;repairResult={...result.info,held:repair.sites.length};repairBefore=false;
   refresh(false,true);return;
  }
  case 'rimView':repairBefore=i===0;break;
  case 'discardFill':return cancelFill();
  case 'applyFill':{
    if(!preview||!repairResult)return;
    const report=repairResult;
    commit(editShape(preview),'Filled '+count(report.filled)+(report.filled===1?' hole':' holes'));
    repairResult=report;audit=report.after;
    refresh(false,true);return;
  }
  default:return studioAction(key,i);
 }
 refresh();
}


// Rims are drawn through the model, so the same gap stays visible while orbiting.
// Limit the number of outlines per frame on badly fragmented scans.
function visibleRims(){
 if(!repair||!repair.loops.length)return [];
 const {loops,page,focus}=repair;
 if(loops.length<=250)return loops;
 const ids=new Set([...(repair.sites[repair.site]?.ends||[]).map(l=>l.id),focus,...repair.order.slice(page*rimPageSize,(page+1)*rimPageSize).map(l=>l.id)]);
 for(const id of repair.selected){if(ids.size>=250)break;ids.add(id)}
 return Array.from(ids,id=>loops[id]).filter(Boolean);
}
function drawRims(viewer,model,tag){
 const c=viewer.ctx, {p}=model;
 const rims=visibleRims();
 drawJunctions(viewer,p,tag);
 const labels=[];
 c.save();c.lineJoin='round';
 for(const l of rims){
   const selected=repair.selected.has(l.id),focus=repair.focus===l.id||l.site===repair.site;
   if(preview&&selected&&!repairBefore)continue;
   const color=l.rescan?'#ab245a':l.reason?'#6c405a':(selected&&!preview)?'#00856f':'#ea640b';
   const w=focus?3.6:selected?2.8:2.2;
   c.beginPath();
   let top=null;
   for(const id of l.ids){
     const j=3*id,pt=viewer.project([p[j],p[j+1],p[j+2]]);
     if(!top){c.moveTo(pt[0],pt[1]);top=pt}
     else c.lineTo(pt[0],pt[1]);
     if(pt[1]<top[1])top=pt;
   }
   c.closePath();
   c.setLineDash(l.rescan?[7,4]:l.reason?[4,4]:[]);
   c.strokeStyle='rgba(255,255,255,.9)';c.lineWidth=w+2;c.stroke();
   c.strokeStyle=color;c.lineWidth=w;c.stroke();
   if(top&&(focus||rims.length<=6)&&top[0]>0&&top[0]<viewer.w&&top[1]>=0&&top[1]<viewer.h)
      labels.push({top,l,color});
 }
 c.restore();
 for(const {top:[x,y],l,color} of labels)
   tag(x,y-18,(l.rescan?'Rescan '+(l.site+1)+'  ·  ':'')+'#'+(l.id+1)+(!l.rescan&&repair.focus===l.id?'   '+fmt(l.span)+' mm':''),color==='#ea640b'?'#a44509':color);
}
function pickRim(x,y){
 const {p}=fixed();
 let hit=-1,best=12**2,depth=-Infinity;
 for(const rim of visibleRims()){
   let last=rim.ids[rim.ids.length-1]*3;
   let a=view.project([p[last],p[last+1],p[last+2]]);
   for(const id of rim.ids){
     const i=id*3,b=view.project([p[i],p[i+1],p[i+2]]);
     const dx=b[0]-a[0],dy=b[1]-a[1];
     const t=Math.min(1,Math.max(0,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
     const d=(x-a[0]-t*dx)**2+(y-a[1]-t*dy)**2,z=a[2]+t*(b[2]-a[2]);
     if(d<best-1e-6||(Math.abs(d-best)<1e-6&&z>depth)){hit=rim.id;best=d;depth=z}
     a=b;
   }
 }
 if(hit>=0)selectRim(hit);else tell('Click a rim outline or select a row in Repair.');
}
