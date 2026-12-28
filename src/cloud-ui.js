// Keep the input available at the same camera pose until Apply.
let cloudPreview=null,cloudDiag=null;
const cloudLimits=new WeakMap();
function cloudLink(){
 return act('cloudPrepare','Mesh point cloud','Prepare','wide');
}
const cloudChoices=new WeakMap();
const densityDetail=[80,112,144];
const cloudSettings=source=>cloudChoices.get(source)??{method:0,index:1,threshold:25};
const validThreshold=value=>Number.isFinite(value)&&value>=5&&value<=95;
// Keep manual limits when switching methods or opening the analysis panel.
function rememberCloudInputs(source){
 const saved=cloudSettings(source),density=saved.method===1;
 const value=$(density?'cloudThreshold':'cloudMaxEdge')?.valueAsNumber;
 if(density&&validThreshold(value))cloudChoices.set(source,{...saved,threshold:value});
 if(!density&&Number.isFinite(value)&&value>=0)cloudLimits.set(source,value);
}
const sparseSurface=info=>!info.density&&info.used<info.samples*.65;
function densityExportCard(m){
 if(!m.quads?.length)return '';
 return `<section><h3>Density mesh</h3>
   ${act('cloudExport','Export '+count(m.quads.length/4)+' quads · OBJ','save','primary wide')}
   <p>Save the original grid faces before editing the mesh. Edits can replace the grid with triangles.</p></section>`;
}
function densityWire(m){
 if(!m.quads)return;
 const mask=new Uint8Array(m.f.length).fill(1);
 for(let i=0;i<mask.length;i+=6)mask[i+2]=mask[i+3]=0;
 return mask;
}
function cloudControls(layer){
 const source=fixed(),settings=cloudSettings(source),density=settings.method===1,advanced=settings.method===2;
 const controls=density?`
   <p>Wrap a solid around dense groups of points. Thickness is inferred. This may close small gaps or thicken a sheet.</p>
   <h3>Grid detail</h3>${seg('cloudDetail',['Low','Medium','High'],settings.index)}
   ${ctl('Threshold','cloudThreshold',settings.threshold,'%','any')}
   <p>5–95% of average density at the points. Raise it for thinner shapes. Lower it for a thicker wrap.</p>
 `:`
   ${ctl('Maximum edge','cloudMaxEdge',cloudLimits.get(source)??0,'mm','any')}
   ${advanced?'<p>Advanced Surface at 0 (Auto) allows longer edges in sparse areas to reduce gaps. A positive value uses standard Surface with that hard limit.</p>':
     '<p>0 = Auto from point spacing. Use a smaller limit to avoid bridging narrow gaps.</p>'}
 `;
 return `<section><h2>Mesh point cloud</h2>${layer}
   ${act('cloudAnalyze','Analyze & recommend','Inspect','wide')}
   <p>Check sampling, normal axes and isolated points. Scanbench suggests a meshing method.</p>
   ${seg('cloudMethod',['Surface','Density','Advanced'],settings.method)}
   ${controls}
   ${act('cloudPreview','Preview mesh','eye','primary wide')}
   ${density?'<p>All points contribute. Crop the scan bed and remove outliers before previewing.</p>':
     advanced?'':'<p>Use Surface for points on a skin. Try Density for wires or volumes, or Advanced for uneven surface scans.</p>'}
   ${!density&&source.p.length>65536*3?note('Surface uses up to 65,536 samples. Crop to a smaller area to keep fine detail.'):''}
 </section>`;
}
// A diagnostic preview never changes the document. The source reference
// remains current until Apply outliers or Apply mesh explicitly commits.
function cloudDiagRefreshMask(){
 const d=cloudDiag;
 d.mask=CloudAnalysis.flags(d.scores,d.cutoff);
 d.removed=d.mask.reduce((n,x)=>n+x,0);
 d.keptView=false;d.filtered=null;
}
function cloudDiagHeat(){
 const d=cloudDiag;
 return d?.view===1?{values:d.spacings,cap:Math.max(d.info.spacingP95,Number.MIN_VALUE),label:'Local spacing'}:null;
}
function cloudDiagScene(){
 const d=cloudDiag,source=d.source;
 return {items:[{mesh:d.view===3&&d.keptView?d.filtered:source,moving:!!(doc.b&&which)}],
   heat:cloudDiagHeat(),normalAxes:d.view===2?d.normals:null,
   pointFlags:d.view===3&&!d.keptView?d.mask:null,markers:[]};
}
function cloudDiagReview(){
 const d=cloudDiag,{info}=d,pct1=x=>(100*x).toFixed(1)+'%',mm=x=>+x.toPrecision(4)+' mm';
 const recommendation=info.recommendation,known=recommendation!=='uncertain';
 const label=known?(recommendation==='surface'?'Surface':'Density'):'Compare methods';
 const explanation=recommendation==='surface'?'Most sampled neighborhoods lie on a local plane.':recommendation==='density'?'Most neighborhoods are line-like or distributed in 3D. Density estimates thickness.':'The neighborhoods are mixed or insufficient. Compare both meshers and inspect openings.';
 const advice=note('<b>'+label+(known?' recommended':'')+'</b><div>'+explanation+'</div>',''+(known?'good':'warn'));
 const actions=known?act('cloudUseAdvice','Preview '+label,'eye','primary wide'):'';
 const details=d.view===1?`
   ${dat('Median spacing',mm(info.spacingMedian))}${dat('95th percentile',mm(info.spacingP95))}
   <p>Distance to the fourth nearest distinct point. Blue = closely spaced, warm = sparse. The display saturates at the 95th percentile. Sparse coverage can also be intentional.</p>`:
   d.view===2?`
   ${dat('Usable normal axes',count(info.reliable)+' / '+count(info.input))}
   <p>Teal ticks show a local plane normal only where the neighborhood is sufficiently planar. Axes have no inside/outside orientation. Unreliable neighborhoods have no ticks.</p>`:
   d.view===3?`
   <h3>Outlier cutoff</h3>${seg('cloudDiagLevel',['More (2)','Balanced (4)','Less (6)'],[2,4,6].indexOf(d.cutoff))}
   ${dat('Flagged points',count(d.removed))}${dat('Retained points',count(info.input-d.removed))}
   <p>Red marks isolated candidates. Local and global spacing must both indicate isolation. Connected clutter and sparse features can still be ambiguous.</p>
   <div class="row fill">${act('cloudDiagKept',d.keptView?'Show flagged':'Show retained','','',!d.removed||info.input-d.removed<12)}
   ${act('cloudDiagApply','Apply removal','check','primary',!d.removed||info.input-d.removed<12)}</div>`:
   `${dat('Input points',count(info.input))}${dat('Distinct points',count(info.unique))}`;
 return `<section class="cloudDiagnostic"><div class="row end"><h2>Cloud analysis</h2>${act('cloudDiagClose','Back','close')}</div>
   ${seg('cloudDiagView',['Points','Density','Normals','Outliers'],d.view)}
   ${advice}
   ${details}
   ${actions}
 </section><section><h3>Neighborhood evidence</h3>
   ${dat('Surface-like',pct1(info.planar))}${dat('Line / volume-like',pct1(info.distributed))}${dat('Ambiguous',pct1(info.mixed))}
   ${dat('Distinct isolated candidates',count(info.unique-info.eligible))}
   <p>Measured at 16 nearest distinct neighbors (or fewer for small clouds), excluding default isolation candidates. A 70% majority suggests a method. These are geometric cues, not probabilities or a guarantee of correct reconstruction.</p>
 </section>`;
}
function cloudCanApply(){
 const q=cloudPreview.info.now;
 return preview.f.length>0&&(!cloudPreview.info.density||!q.boundary)&&q.nonmanifold===0&&q.degenerate===0&&q.inconsistent===0&&q.crossings===0;
}
function cloudReview(){
 const {info,view}=cloudPreview,{input,samples,used,spacing,maxEdge,now}=info;
 const ok=cloudCanApply(),mm=x=>+x.toPrecision(4)+' mm',density=info.density,advanced=info.advanced;
 const sparse=sparseSurface(info);
 const sampling=density?`
   ${dat('Density threshold',info.threshold+'%')}${dat('Grid step',mm(info.step))}
   ${dat('Gaussian blur (σ)',mm(info.blur))}
   ${info.edits?note('Adjusted '+count(info.edits)+' ambiguous grid values. Review nearby gaps.','warn'):''}
   <p>Inferred envelope. Compare the thickness and openings against Points. A closed mesh can still bridge a gap.</p>`:`
   ${dat('Point spacing',mm(spacing))}${dat('Maximum edge',mm(maxEdge))}
   ${advanced?dat('Edge limit',info.autoEdge?'Automatic':'Manual · standard Surface'):''}
   ${samples<input?note('Reduced to '+count(samples)+' samples before meshing. Check small details against Points.') : ''}
   ${info.omitted?note('Removed '+count(info.omitted)+' crossing triangles. Inspect the resulting gaps.','warn'):''}
   ${used<samples?note(count(samples-used)+' samples did not form triangles and will be omitted.'+(sparse?' For surface scans, rescan missing areas.':''),'warn'):''}`;

 return `<section><div class="row end"><h2>${density?'Density':advanced?'Advanced Surface':'Mesh'} preview</h2>
   <div class="row">
     <button data-action="cloudZoom-0" aria-label="Zoom out" title="Zoom out">−</button>
     <button data-action="cloudZoom-1" aria-label="Zoom in" title="Zoom in">+</button>
   </div></div>
   ${seg('cloudView',['Points','Shaded',density?'Quad wire':'Wireframe'],view)}
   ${sparse?note(`<span><b>Sparse mesh.</b> Density estimates thickness from all points.</span>
     ${act('cloudTryDensity','Try Density','','primary')}`,'warn row cloudRetry'):''}
   ${density?dat('Input points',count(input)):dat('Used / input points',count(used)+' / '+count(input))}
   ${dat('Triangles',count(preview.f.length/3))}
   ${advanced?dat('Extra triangles',count(info.recovered))+dat('Components',count(now.components)):''}
   ${density?dat('OBJ quads',count(preview.quads.length/4)):''}
   ${dat('Open edges',count(now.boundary))}
   ${ok?'<p>'+(advanced?'Compare with Points. Check openings and thin walls for unwanted bridges. ':'Inspect gaps and thin walls for unwanted bridges. ')+(!advanced&&now.components>1?'There are '+count(now.components)+' separate surfaces. ':'')+(now.boundary?'This mesh is open.':'')+'</p>':
     note('Cannot apply this mesh. Discard and adjust '+(density?'detail or threshold':'the edge limit')+' or crop the scan.','warn')}
   <div class="row fill">${act('cloudApply','Apply mesh','check','primary',!ok)}${act('cloudDiscard','Discard','close')}</div>
 </section><section><h3>Sampling</h3>
   ${sampling}
 </section><section><h3>Mesh checks</h3>${auditHTML(now)}</section>`;
}
async function cloudAction(key,i){
 if(key==='cloudExport'&&fixed().quads&&!preview){
   return saveQuads(fixed(),which&&doc.b?doc.other:doc.name);
 }
 if(key==='cloudDemo'||key==='cloudUneven'){
   const uneven=key==='cloudUneven';
   if((!doc.demo||undo.length||redo.length||preview||doc.b)&&!confirm('Open a sample point cloud and clear this session? Export unsaved work first.'))return;
   newProject();undo=[];redo=[];clearTools();which=0;show=2;axis=0;side=-1;offset=0;
   doc={a:uneven?unevenCloudDemo():cloudDemo(),b:null,name:uneven?'Unevenly sampled plate':'Curved plate with an opening',other:'',demo:true,history:'Point cloud example'};
   if(uneven)cloudChoices.set(doc.a,{...cloudSettings(doc.a),method:2});
   tab='Prepare';view.cam(uneven?'Top':'Iso');refresh(true,true);return;
 }
 if(key==='cloudPrepare'){
   if(preview)return;
   clearTools();tab='Prepare';refresh(false,true);return;
 }
 if(tab!=='Prepare')return;
 if(key==='cloudAnalyze'||key==='cloudAnalyzeOutliers'){
   const source=fixed();if(source.f.length||preview)return;
   rememberCloudInputs(source);
   const result=await execute('Analyzing point neighborhoods…','analyzeCloud',source);
   if(tab!=='Prepare'||fixed()!==source||preview)return;
   clearTools();preview=source;cloudDiag={...result,source,view:key==='cloudAnalyzeOutliers'?3:0,cutoff:4};
   cloudDiagRefreshMask();refresh(false,true);return;
 }
 if(cloudDiag){
   const d=cloudDiag;
   if(key==='cloudDiagClose'||key==='cloudDiscard'||fixed()!==d.source){clearTools();refresh(false,true);return}
   if(key==='cloudDiagView'){if(i>=0&&i<=3){d.view=i;d.keptView=false;refresh(false,true)}return}
   if(key==='cloudDiagLevel'){if(i>=0&&i<=2){d.cutoff=[2,4,6][i];cloudDiagRefreshMask();refresh()}return}
   if(key==='cloudDiagKept'){
     if(!d.removed||d.info.input-d.removed<12)return;
     d.filtered??=CloudAnalysis.filter(d.source,d.mask);d.keptView=!d.keptView;refresh();return;
   }
   if(key==='cloudDiagApply'){
     if(!d.removed||d.info.input-d.removed<12)return;
     const m=d.filtered??CloudAnalysis.filter(d.source,d.mask);
     commit(editShape(m),'Removed '+count(d.removed)+' isolated points');refresh(false,true);return;
   }
   if(key!=='cloudUseAdvice')return;
 }

 if(!preview&&(key==='cloudMethod'||key==='cloudDetail')){
   const source=fixed();
   rememberCloudInputs(source);
   cloudChoices.set(source,{...cloudSettings(source),[key==='cloudMethod'?'method':'index']:i});
   refresh();return;
 }
 if(key==='cloudPreview'||key==='cloudTryDensity'||key==='cloudUseAdvice'){
   const source=fixed(),previous=cloudPreview,retry=key==='cloudTryDensity',diagnostic=cloudDiag,advice=key==='cloudUseAdvice';
   if(source.f.length)return;
   if(retry){
     if(!preview||previous?.source!==source||!sparseSurface(previous.info))return;
    }else if(advice){
     if(!diagnostic||diagnostic.source!==source||diagnostic.info.recommendation==='uncertain')return;
   }else if(preview)return;
   const settings=cloudSettings(source);
   // Recommendations always run the named method. Advanced is explicitly opt-in.
   const method=advice?Number(diagnostic.info.recommendation==='density'):retry?1:settings.method;
   const density=method===1,advanced=method===2;
   let options;
   if(density){
     const threshold=(retry||advice)?(validThreshold(settings.threshold)?settings.threshold:25):$('cloudThreshold').valueAsNumber;
     if(!validThreshold(threshold))throw Error('Enter a density threshold from 5 to 95 percent.');
     options={threshold,detail:densityDetail[settings.index]};
   }else{
     const maxEdge=advice?(cloudLimits.get(source)??0):$('cloudMaxEdge').valueAsNumber;
     if(!Number.isFinite(maxEdge)||maxEdge<0)throw Error('Enter a positive maximum edge in mm or 0 for Auto.');
     cloudLimits.set(source,maxEdge);
     options=advanced?{maxEdge,advanced:true}:{maxEdge};
   }
   clearTimeout(noticeTimer);$('notice').hidden=true;
   // Keep the Surface preview intact until the full source cloud has been remeshed.
   const {m,info}=await execute(density?'Building Density preview…':advanced?'Building Advanced Surface preview…':'Meshing point cloud…',density?'densityCloud':'meshCloud',source,null,options);
   if(tab!=='Prepare'||fixed()!==source||cloudPreview!==previous||cloudDiag!==diagnostic)return;
   if(density||advice)cloudChoices.set(source,{...settings,method,threshold:density?options.threshold:settings.threshold});
   clearTools();preview=m;cloudPreview={info,source,mask:densityWire(m),view:density?1:2};refresh(false,true);return;
 }
 if(!cloudPreview||!preview)return;
 if(key==='cloudDiscard'||fixed()!==cloudPreview.source){clearTools();refresh(false,true);return}
 if(key==='cloudView'){cloudPreview.view=i;refresh();return}
 if(key==='cloudZoom'){view.zoom(view.w/2,view.h/2,i?1.5:1/1.5);paint();return}
 if(key==='cloudApply'&&cloudCanApply()){
   commit(editShape(preview),'Meshed point cloud');refresh(true,true);
   tell(fixed().quads?'Mesh applied. Export the original quads now or Undo to restore the points.':'Mesh applied. Use Inspect to check topology or Undo to restore the points.');
 }
}
