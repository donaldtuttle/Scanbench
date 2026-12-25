// 1.2 surface tools. UI state is transient. Geometry references live in the undo stack.
// A pin follows changes of coordinate system, never shape edits.
let refTool=0,refAxis=0,refPasses=3,refAngle=40,refBand=.3,refLimit=.08,fitLimit=.15,fitAngle=25,reach=0;
let proposal=null,refDisplay=2,comparePair=0,reverseMap=0,mapTol=.25,mapResult=null;
let symTol=.5,suggestion=null,sectionAxis=0,lineAt=null,lineResult=null,probeTimer=0;
let refDetail=5,refSplit=1,refWire=true;
const shapes=['denoise','plane','parallel','fillet','subdivide','adaptive'];
const names=['Denoise','Plane','Parallel','Fillet','Subdivide','Adaptive Remesh'];
const pinKey=()=>which?'pinB':'pinA', reference=()=>doc[pinKey()];
const dat=(name,val)=>`<div class="row end small"><span>${name}</span><b>${val}</b></div>`;
const ctl=(name,id,v,unit='mm',step=.01)=>`<div class="row end"><label for="${id}" class="label">${name}</label><div style="width:126px">${field(id,v,unit,step)}</div></div>`;
const guidedPick=()=>['','Click near the center of one flat face','Pick a point on each of the two flat walls','Pick start, middle and end across the arc'][refTool];
function newProject(){
  cadReset();
  refDetail=5;refSplit=1;refWire=true;
  refTool=0;refAxis=0;refPasses=3;refAngle=40;refBand=.3;refLimit=.08;fitLimit=.15;fitAngle=25;reach=0;
  sectionAxis=0;mapTol=.25;symTol=.5;distance=2;voxel=.25;tol=.3;kStd=2;
}
function studioReset(){
 proposal=mapResult=suggestion=lineAt=lineResult=null;
 refDisplay=2;reverseMap=0;comparePair=0;
 hideProbe();
}
function hideProbe(){ $('probe').hidden=true;clearTimeout(probeTimer) }
function refTransform(mesh,pose){
 if(!mesh)return null;
 const out=transform(mesh,pose);out.box=bounds(out);return out;
}
function editShape(m){
 const obj=which?{b:m}:{a:m};
 obj[pinKey()]=reference()||fixed();
 return obj;
}
function displayHeat(){
 if(tab==='Refine'&&proposal?.values&&refDisplay===2)return {values:proposal.values,cap:proposal.cap,label:'Vertex movement'};
 if(tab==='Compare'&&mapResult)return {values:mapResult.values,centers:mapResult.centers,cap:mapResult.tol*2,label:'Absolute distance'};
 return null;
}
function drawLegend(){
 const heat=displayHeat(),el=$('legend');
 el.hidden=!heat;
 if(!heat)return;
 const t=heat.cap,d=t<.1?4:3;
 el.innerHTML=`<div class="row end"><b>${heat.label}</b><span>mm</span></div><div class="spectrum"></div><div class="row end"><span>0</span><span>${fmt(t/2,d)}</span><span>≥ ${fmt(t,d)}</span></div>`;
}
function probe(e,x,y){
 if(!displayHeat()||drag||pending){hideProbe();return}
 const d=view.probe(x,y);
 if(d==null){hideProbe();return}
 const el=$('probe');el.hidden=false;el.textContent='≈ '+fmt(d,4)+' mm';
 el.style.left=Math.max(6,Math.min(x+12,view.w-128))+'px';
 el.style.top=Math.max(4,y-35)+'px';
 clearTimeout(probeTimer);probeTimer=setTimeout(hideProbe,2200);
}
function symHTML(){
 const r=suggestion;
 return `<div class="inset stack"><h3>Find symmetry</h3>
 ${ctl('Fit tolerance','symTol',symTol,'mm',.05)}
 <div class="row fill">${act('symFind','Find on '+axes[axis],'pick','mini')+act('symAll','Check all axes','','mini')}</div>
 <div id="studioResult" class="stack">${r?dat('Suggested plane',axes[r.axis]+' = '+fmt(r.offset,4)+' mm')+
 dat('Reflected matches',pct(r.score))+
 dat('Matched RMS',fmt(r.rms,4)+' mm')+
 (r.warning?note(r.warning,'warn'):'')+
 (r.alternatives.length?'Other matches '+r.alternatives.map(t=>axes[t.axis]+' '+pct(t.score)).join(' · '):'')+
 '<p>Check the intended side. A broken part may fit better across its thickness.</p>':
 '<p>Align to XYZ first. This sets the plane only. Choose the intact side below.</p>'}</div></div>`;
}
function refineTools(){
 const primary=[0,4,5].map((i,j)=>`<button data-action="refTool-${i}" class="refChoice${refTool===i?' active':''}" aria-label="${names[i]}" aria-pressed="${refTool===i}">
   <span>${names[i]}</span><small>${['Same triangle count','4× triangles','By local bend'][j]}</small></button>`).join('');
 const fits=[1,2,3].map(i=>act('refTool-'+i,names[i],'',refTool===i?'active':'')).join('');
 return `<section><div class="refMenu">${primary}</div>
 <div class="segments" role="group" aria-label="Fit surfaces">${fits}</div>
 ${metrics?note(metrics,'good'):''}</section>`;
}
function refCounts(a,b){
 const row=(label,key)=>`<div><span>${label}</span><b>${count(a[key].length/3)}</b><b>${count(b[key].length/3)}</b></div>`;
 return `<div class="refCounts"><div><span>Mesh</span><span>Before</span><span>After</span></div>
 ${row('Triangles','f')}${row('Vertices','p')}</div>`;
}
function refPreview(m,d){
 const topology=refTool>=4,pick=refTool>0&&!topology;
 const label=names[refTool]+(pick?' fit':'');
 const changed=topology?d.added:d.changed;
 const hasProblems=d.now.crossings||d.now.nonmanifold||d.now.degenerate||d.now.boundary||d.now.inconsistent||d.now.components!==1;
 let caution='';
 if(d.worse)caution=note('A mesh check got worse. Discard and lower the movement limit.','warn');
 else if(!changed)caution=note(topology?
   'No edges met both settings. Try a smaller detail angle or split threshold. Use Subdivide for flat areas.':
   'No vertices changed. The surface may be flat or protected. Check the selection and settings.');
 else if(hasProblems)caution=note('Mesh warnings remain. Check the open edges and inspect the geometry before export.','warn');
 else caution=note('Edge and crossing checks passed. Compare critical dimensions before printing.','good');
 const details=topology?
   dat('Edges split',count(d.added))+(refTool===5?dat('Diagonals flipped',count(d.flips)):'')+
   dat('Open edges',count(d.old.boundary)+' → '+count(d.now.boundary))+
   (d.boundarySplits?'<p>Splitting open edges adds segments along the same rims. The gaps stay open.</p>':'')+
   '<p>Original vertices stay fixed. Zoom in and switch views to compare triangle density.</p>':
   dat('Moved vertices',count(d.changed))+dat('Maximum move',fmt(d.max,5)+' mm')+dat('RMS move · all vertices',fmt(d.globalRms,5)+' mm')+
   (pick?dat('Selected vertices',count(d.selected))+dat('Fit RMS · mm',fmt(d.before,4)+' → '+fmt(d.after,4)):dat('Locked vertices',count(d.locked)))+
   (d.spacing!=null?dat('Target spacing',fmt(d.spacing,4)+' mm')+dat('Original plane angle',fmt(d.angleBefore,2)+'°')+note('Check for intentional taper before making these walls parallel.','warn'):'')+
   (d.radius!=null?dat('Target radius',fmt(d.radius,4)+' mm'):'')+
   '<p>Triangle count stays constant. Motion shows how far the vertices move in this edit.</p>';
 return `<section><h3>${label} preview</h3>
 ${refCounts(m,proposal.m)}
 ${seg('refView',topology?['Before','After']:['Before','After','Motion'],refDisplay)}
 ${topology?seg('refWire',['Shaded','Wireframe'],Number(refWire)):''}
 ${details}
 ${dat('Crossing pairs',count(d.old.crossings)+' → '+count(d.now.crossings))}
 ${caution}
 ${act('applyFit','Apply edit','check','primary wide',!!d.worse||!changed)}
 ${pick?act('adjustFit','Adjust with same picks','','wide'):''}
 ${act('stop','Discard preview','','wide')}</section>`;
}
function refHTML(){
 const m=fixed();
 if(!m.f.length)return '<section>'+note('Surface tools need triangles. Open a meshed OBJ, STL, PLY or simple 3MF. Keep the original point cloud for comparison.')+'</section>';
 if(proposal)return refPreview(m,proposal.info);
 const pick=refTool>0&&refTool<4;
 let settings='';
 if(refTool===0){
   settings=`<p>Reduce surface noise by moving vertices. Sharp edges and open boundaries stay fixed. Triangle count stays the same.</p>
    ${ctl('Passes · 1 to 8','refPasses',refPasses,'×',1)}
    ${ctl('Lock edges above','refAngle',refAngle,'°',1)}
    ${ctl('Max movement','refLimit',refLimit)}
    <p>The movement limit covers all passes combined. A larger angle lets more edges move.</p>`;
 }else if(refTool===4){
   settings=`<p>Split every triangle into four at the edge midpoints. This adds editable vertices and keeps the existing facets and creases.</p>
    ${dat('Triangles this pass',count(m.f.length/3)+' → '+count(m.f.length/3*4))}`;
 }else if(refTool===5){
   settings=`<p>Split edges around bends and creases. Keep original vertices and open rims fixed. Improve triangle shapes on flat patches.</p>
    ${ctl('Detail angle','refDetail',refDetail,'°',1)}
    ${ctl('Split edges ≥','refSplit',refSplit,'mm',.1)}
    <p>Lower either setting to include more detail. The length threshold applies to the original edges.</p>`;
 }else{
   settings=['','<p>Fit one connected patch to a plane.</p>','<p>Fit two walls to a shared normal. Orbit between picks.</p>','<p>Fit a circular fillet along a world axis. Choose its length direction.</p>'][refTool]+
     (refTool===3?'<h3>Fillet axis</h3>'+seg('refAxis',axes,refAxis):'')+
     (mode==='fitPick'?note(guidedPick()+'. &nbsp; <b>'+points.length+' / '+refTool+'</b>')+pickButtons():
      act('fitPick','Pick '+(refTool===1?'a surface':refTool===2?'two walls':'an arc'),'pick','wide'))+
     ctl('Fit band','refBand',refBand,'mm',.05)+ctl('Normal tolerance','fitAngle',fitAngle,'°',1)+
     ctl(refTool===3?'Axial reach':'Local radius','reach',reach,'mm',1)+ctl('Max movement','fitLimit',fitLimit)+
     '<p>Zero reach uses the full connected region. Sharp borders stay fixed.</p>';
 }
 return refineTools()+`<section>${settings}
 ${act('tryFit','Preview '+(pick?'surface fit':names[refTool]),'eye','primary wide',pick&&points.length!==refTool)}
 </section><section>
 ${reference()?act('jumpMap','Compare against reference','','wide'):'<p>Applying an edit pins this mesh for comparison.</p>'}
 ${act('intactDemo','Try intact bracket','Refine','wide')}
 </section>`;
}
function compareInputs(){
 if(comparePair&&!doc.b)comparePair=0;
 const left=comparePair?doc.b:fixed(),right=comparePair?doc.a:reference();
 const labels=comparePair?['Moving','Fixed']:['Current','Pinned'];
 return {a:reverseMap?right:left,b:reverseMap?left:right,available:!!right,labels};
}
function compareHTML(){
 const {available,labels}=compareInputs();
 const r=mapResult?.info;
 return `<section>${doc.b?seg('comparePair',['Pinned reference','Two scans'],comparePair):''}
 ${!comparePair?(available?note('A reference is pinned for this scan. It follows changes of pose and scale.','good'):note('Pin the current geometry before making changes. Refine and mirror repairs automatically pin the first baseline.'))+act('pin',available?'Replace reference':'Pin current geometry','pick','wide'):'<p>Align the scans in Register first. Compare measures their current positions.</p>'}
 ${available?seg('direction',[labels[0]+' → '+labels[1],labels[1]+' → '+labels[0]],reverseMap)+
 ctl('Tolerance','mapTol',mapTol,'mm',.05)+act('map','Measure deviation','Compare','wide primary'):''}
 </section>${r?`<section id="studioResult"><h3>${labels[reverseMap]} → ${labels[1-reverseMap]}</h3>
 <div class="metric"><strong>${r.within<1&&r.within>=.9995?'&gt;99.9%':pct(r.within)}</strong><span>within ${fmt(mapResult.tol,3)} mm</span></div>
 ${dat('Beyond tolerance',count(Math.round(r.n*(1-r.within))))+dat('RMS',fmt(r.rms,4)+' mm')+dat('Median',fmt(r.p50,4)+' mm')+dat('95th percentile',fmt(r.p95,4)+' mm')+dat('Maximum',fmt(r.max,4)+' mm')+dat('Samples',count(r.n))}
 <p>${r.centroids?'Each vertex and triangle center':'Each vertex'} has equal weight. Distances are unsigned to the nearest ${r.kind==='triangles'?'reference triangle':'reference point'}. Colors interpolate between samples.</p>
 ${act('peak',mapResult.peak?'Hide peak marker':'Mark largest distance','pick','wide')}
 ${mapResult.peak?note('Peak sample · mm<br>'+mapResult.peak.map((v,i)=>axes[i]+' '+fmt(v,3)).join(' &nbsp; ')+ '<br>Marker 1 can appear through the part. Orbit to check its position.'):''}
 <div class="row fill">${act('csv','Save CSV','save','mini')+act('clearMap','Hide map','','mini')}</div></section>`:''}
 <section><h3>Read the result</h3><p>Measure both directions to find removed material and new geometry. High values can indicate missing coverage. A close match alone cannot prove physical fit.</p></section>`;
}
function sectionHTML(){
 const mesh=fixed();if(!mesh.f.length)return '';
 if(!lineAt)lineAt=mesh.box.c.slice();
 const result=lineResult,hits=result?.hits||[];
 let selected='';
 if(hits.length>1){
  const list=hits.slice(1).map((x,i)=>act('interval-'+i,'<span>'+fmt(hits[i],3)+' → '+fmt(x,3)+'</span><b>'+fmt(x-hits[i],3)+' mm</b>','','row end mini'+(i===result.idx?' active':''))).join('');
  let change='';
  if(result.ref){
    const r=result.ref,j=result.idx;
    if(result.ambiguous||r.ambiguous||hits.length!==r.hits.length){
      change=note('The pinned section has a different or ambiguous crossing pattern. Compare the faces manually.','warn');
    }else if(j>=0){
      const orig=r.hits[j+1]-r.hits[j],delta=hits[j+1]-hits[j]-orig;
      change=dat('Pinned span '+(j+1),fmt(orig,4)+' mm')+
        dat('Change at same index',(delta>0?'+':'')+fmt(delta,4)+' mm');
    }
  }
  selected='<div class="intervals">'+list+'</div><p>Choose a span to highlight it. Check which intersections bound a gap or a wall.</p>'+change;
 }
 return `<section><h3>Section gauge</h3><p>Measure between surface crossings along a line. Select the direction, then set the other two coordinates.</p>
 ${seg('lineAxis',axes,sectionAxis)}
 ${axes.map((a,i)=>i===sectionAxis?'':ctl(a+' position','coord'+i,+lineAt[i].toFixed(6),'mm',.1)).join('')}
 <div class="row fill">${act('pickLine','Locate line','pick','mini'+(mode==='linePick'?' active':''))}${act('section','Measure '+axes[sectionAxis],'','mini primary')}</div>
 ${mode==='linePick'?pickButtons():''}
 <div id="studioResult" class="stack">${result?dat('Intersections',count(hits.length))+(result.warning?note(result.warning,'warn'):'')+selected:''}</div></section>`;
}

function studioInput(id,x){
 switch(id){
 case 'mapTol':if(Number.isFinite(x))mapTol=x;mapResult=null;break;
 case 'offset':case 'slider':case 'symTol':if(id==='symTol'&&Number.isFinite(x))symTol=x;suggestion=null;break;
 case 'refDetail':refDetail=x;return;
 case 'refSplit':refSplit=x;return;
 case 'refPasses':refPasses=x;return;
 case 'refAngle':refAngle=x;return;
 case 'refLimit':refLimit=x;return;
 case 'fitLimit':fitLimit=x;return;
 case 'fitAngle':fitAngle=x;return;
 case 'reach':reach=x;return;
 case 'refBand':refBand=x;return;
 case 'coord0':case 'coord1':case 'coord2':if(Number.isFinite(x))lineAt[+id.slice(-1)]=x;lineResult=null;break;
 default:return;
 }
 // Remove old readings immediately. Keep the active numeric control and focus.
 const results=$('studioResult');if(results)results.hidden=true;
 updateStatus();paint();
}
async function buildMap(){
 const {a,b}=compareInputs();
 if(!a||!b)throw Error('Set a reference first.');
 mapTol=num('mapTol',0);
 const out=await execute('Measuring distance to reference…','compare',a,b,{tol:mapTol,centroids:true});
 mapResult={...out,tol:mapTol,query:a};
 refresh(true);
}
async function readLine(){
 const {info}=await execute('Finding surface crossings…','section',fixed(),reference(),{axis:sectionAxis,at:lineAt});
 lineResult={...info,idx:!info.ambiguous&&info.hits.length>=2?Math.floor(info.hits.length/2)-1:-1};
 mode='';points=[];refresh();
}
async function studioAction(key,i){
 const m=fixed();
 switch(key){
 case 'symFind':case 'symAll':{
  symTol=num('symTol',0);
  const {info:r}=await execute('Testing reflected surface samples…','symmetry',m,null,{axis:key==='symFind'?axis:-1,prefer:axis,tol:symTol});
  clearTools();suggestion=r;axis=r.axis;offset=r.offset;
  refresh();tell('Suggested '+axes[axis]+' plane at '+fmt(offset,4)+' mm. Verify the side to keep.');return;
 }
 case 'intactDemo':{
   if((!doc.demo||undo.length||redo.length||doc.b)&&!confirm('Open the intact practice bracket and clear this session? Export unsaved work first.'))return;
   const tool=refTool;
   newProject();clearTools();refTool=tool;undo=[];redo=[];which=0;axis=0;show=2;side=-1;offset=0;
   const a=demoMesh(false);a.box=bounds(a);
   doc={a,b:null,name:'Intact bracket',other:'',demo:true,history:'Refine example'};
   if(refTool>0&&refTool<4)mode='fitPick';
   view.cam('Iso');refresh(true,true);return;
 }
 case 'refTool':refTool=i;points=[];mode=i>0&&i<4?'fitPick':'';metrics='';break;
 case 'refAxis':refAxis=i;points=[];mode='fitPick';break;
 case 'refWire':refWire=!!i;break;
 case 'fitPick':points=[];mode='fitPick';break;
 case 'refView':refDisplay=i;break;
 case 'tryFit':{
   if(refTool>=4){
     const opt=refTool===5?{angle:num('refDetail',0),minEdge:num('refSplit',-Number.MIN_VALUE)}:{};
     const out=await execute('Refining triangles and checking edges…',shapes[refTool],m,null,opt);
     proposal=out;preview=out.m;refDisplay=1;points=[];mode='';refresh(false,true);return;
   }
   const local=!!refTool,limit=num(local?'fitLimit':'refLimit',0);
   const params=local?{axis:refAxis,type:shapes[refTool],points,reach:num('reach',-Number.MIN_VALUE),tol:num('refBand',0),angle:num('fitAngle',0),limit}:
        {passes:num('refPasses',0),angle:num('refAngle',0),limit};
   if(local&&points.length!==refTool)throw Error(guidedPick());
   if(local&&params.angle>=90)throw Error('Normal tolerance must be below 90°.');
   const out=await execute(local?'Fitting and checking surface…':'Smoothing and checking mesh…',local?'reconstruct':'denoise',m,null,params);
   proposal={...out,cap:limit,picks:points};points=[];mode='';refDisplay=2;preview=out.m;refresh(false,true);return;
 }
 case 'adjustFit':{
   if(!proposal||!refTool)return;
   points=proposal.picks.slice();mode='fitPick';proposal=null;preview=null;
   refresh(false,true);return;
 }
 case 'applyFit':{
   if(!proposal||proposal.info.worse)return;
   const r=proposal.info,topology=refTool>=4;
   if(!(topology?r.added:r.changed))return;
   const summary=count(m.f.length/3)+' → '+count(proposal.m.f.length/3)+' triangles';
   commit(editShape(proposal.m),names[refTool]+' applied');
   metrics=summary+(topology?'. Original vertices stayed fixed.':'. '+count(r.changed)+' vertices moved by up to '+fmt(r.max,5)+' mm.');
   audit=r.now;refresh(false,true);tell('Edit applied. The reference is available in Compare.');return;
 }
 case 'jumpMap':case 'regMap':{
   const two=key==='regMap';
   clearTools();tab='Compare';comparePair=two?1:0;if(two)which=1;
   refresh(true,true);await buildMap();return;
 }
 case 'pin':{
   if(reference()&&reference()!==fixed()&&!confirm('Replace this scan’s pinned reference with the current geometry?'))return;
   commit({[pinKey()]:m},'Pinned comparison reference');refresh();return;
 }
 case 'direction':{
   const hadMap=!!mapResult;reverseMap=i;if(comparePair)which=i?0:1;mapResult=null;
   refresh(true);if(hadMap)await buildMap();return;
 }
 case 'comparePair':comparePair=i;reverseMap=0;if(i)which=1;mapResult=null;refresh(true);return;
 case 'map':return buildMap();
 case 'clearMap':mapResult=null;refresh(true);return;
 case 'peak':{
    if(!mapResult)return;
    if(mapResult.peak){mapResult.peak=null;break}
    const {values,centers,query}=mapResult;
    let best=-1,idx=0,center=false;
    for(let j=0;j<values.length;j++)if(values[j]>best){best=values[j];idx=j}
    for(let j=0;j<centers.length;j++)if(centers[j]>best){best=centers[j];idx=j;center=true}
    const {p,f}=query;
    mapResult.peak=[0,1,2].map(k=>center?
      (p[3*f[3*idx]+k]+p[3*f[3*idx+1]+k]+p[3*f[3*idx+2]+k])/3:p[3*idx+k]);
    refresh(true);return;
 }
 case 'csv':{
   if(!mapResult)throw Error('Measure deviation first.');
   const {query,values,centers,tol}=mapResult;
   const {blob}=await execute('Building measurement table…','csv',query,null,{values,centers,tol});
   const labels=compareInputs().labels;
   downloadGeometry(blob,'Scanbench-'+labels[reverseMap]+'-to-'+labels[1-reverseMap]+'.csv');return;
 }
 case 'lineAxis':sectionAxis=i;lineResult=null;mode='';points=[];break;
 case 'pickLine':points=[];mode=mode==='linePick'?'':'linePick';lineResult=null;break;
 case 'section':for(let j=0;j<3;j++)if(j!==sectionAxis)lineAt[j]=num('coord'+j);return readLine();
 case 'interval':if(lineResult)lineResult.idx=i;break;
 case 'precision':{
   distance=num('distance',0);
   const {m:r,info:q}=await execute('Refining the moving pass…','precision',doc.b,doc.a,{distance});
   if(q.iterations)commit({b:r,pinB:refTransform(doc.pinB,q)},'Point-to-plane refinement');
   show=2;mode='';points=[];pairList=[[],[]];
   regResult=(q.iterations?'':'No improving step found.<br>')+'Surface RMS '+fmt(q.before,4)+' → '+fmt(q.rms,4)+' mm<br>'+count(q.n)+' initial matches · '+pct(q.overlap)+' now within '+fmt(distance,2)+' mm.<br>Both RMS values use the same initial samples.';
   refresh(true);return;
 }
 case 'squarePair':{
   const {m:r,info}=await execute('Aligning both scans to fixed axes…','square',doc.a);
   const obj={a:r,b:refTransform(doc.b,info),pinA:refTransform(doc.pinA,info),pinB:refTransform(doc.pinB,info)};
   commit(obj,'Aligned pair to XYZ');metrics=orientStats(info);refresh(true);return;
 }
 default:return;
 }
 refresh();
}
function orientStats(info){
 return 'Flat-face support within 6° &nbsp; <b>'+pct(info.fraction)+'</b><br>'+info.share.map((x,i)=>axes[i]+' '+pct(x)).join(' · ')+'<br>Verify the sign and order of the axes in Top and Front.';
}
function extraGuide(){
 return `<h3>Precision and symmetry</h3>
 <p>After matching the scans, use Fine surface fit on a fixed triangle mesh. Check coverage and RMS together. Use Align both for an aligned pair. Find on X estimates a mirror offset by matching reflected samples. Check all axes may favor the thinner direction. Verify the plane and retained side in Top view.</p>
 <h3>Refine a surface</h3>
 <p>Denoise moves vertices while protecting sharp transitions and open edges. Subdivide splits every triangle into four. Adaptive Remesh splits edges near bends, then improves diagonals on flat patches. Neither density tool can infer new curvature. Switch between Before and After with Wireframe enabled. Plane fits a connected patch. Parallel fits two patches with a shared normal. Fillet fits a circular arc along the selected world axis. The three surface fits move existing mesh vertices within a limit per edit. They cannot recover missing material or make a parametric solid. Review Motion, Before and After before applying.</p>
 <h3>Check the result</h3>
 <p>Compare can pin a reference for each scan. The first local fit, relaxation or mirror repair pins a reference automatically. Registration and coordinate changes transform the corresponding pin too. A combined model needs a new pin. Use the arrows to measure both directions. Warm colors show larger distances. Red saturates at twice the tolerance. Save CSV records the sample coordinates and absolute distances in mm.</p>
 <p>In Inspect, choose Section gauge. Locate the line on the surface or enter the two coordinates in mm. Choose an interval between consecutive intersections to highlight it. Check that the endpoints are on the intended faces. Recheck any flagged or grazing section at a small offset.</p>`;
}
