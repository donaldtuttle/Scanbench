// Keep the input available at the same camera pose until Apply.
let cloudPreview=null;
const cloudLimits=new WeakMap();
function cloudLink(){
 return act('cloudPrepare','Mesh point cloud','Prepare','wide');
}
const densityChoices=new WeakMap();
const densityDetail=[80,112,144];
const densitySettings=source=>densityChoices.get(source)??{active:false,index:1,threshold:25};
const validThreshold=value=>Number.isFinite(value)&&value>=5&&value<=95;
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
 const source=fixed(),settings=densitySettings(source);
 const controls=settings.active?`
   <p>Wrap a solid around dense groups of points. Thickness is inferred. This may close small gaps or thicken a sheet.</p>
   <h3>Grid detail</h3>${seg('cloudDetail',['Low','Medium','High'],settings.index)}
   ${ctl('Threshold','cloudThreshold',settings.threshold,'%','any')}
   <p>5–95% of average density at the points. Raise it for thinner shapes. Lower it for a thicker wrap.</p>
 `:`
   ${ctl('Maximum edge','cloudMaxEdge',cloudLimits.get(source)??0,'mm','any')}
   <p>0 = Auto from point spacing. Use a smaller limit to avoid bridging narrow gaps.</p>
 `;
 return `<section><h2>Mesh point cloud</h2>${layer}
   ${seg('cloudMethod',['Surface','Density'],+settings.active)}
   ${controls}
   ${act('cloudPreview','Preview mesh','eye','primary wide')}
   ${settings.active?'<p>All points contribute. Crop the scan bed and remove outliers before previewing.</p>':
     '<p>Use Surface for points on a skin. Try Density for points scattered around wires or through a volume.</p>'}
   ${!settings.active&&source.p.length>65536*3?note('Surface uses up to 65,536 samples. Crop to a smaller area to keep fine detail.'):''}
 </section>`;
}
function cloudCanApply(){
 const q=cloudPreview.info.now;
 return preview.f.length>0&&(!cloudPreview.info.density||!q.boundary)&&q.nonmanifold===0&&q.degenerate===0&&q.inconsistent===0&&q.crossings===0;
}
function cloudReview(){
 const {info,view}=cloudPreview,{input,samples,used,spacing,maxEdge,now}=info;
 const ok=cloudCanApply(),mm=x=>+x.toPrecision(4)+' mm',density=info.density;
 const sparse=sparseSurface(info);
 const sampling=density?`
   ${dat('Density threshold',info.threshold+'%')}${dat('Grid step',mm(info.step))}
   ${dat('Gaussian blur (σ)',mm(info.blur))}
   ${info.edits?note('Adjusted '+count(info.edits)+' ambiguous grid values. Review nearby gaps.','warn'):''}
   <p>Inferred envelope. Compare the thickness and openings against Points. A closed mesh can still bridge a gap.</p>`:`
   ${dat('Point spacing',mm(spacing))}${dat('Maximum edge',mm(maxEdge))}
   ${samples<input?note('Reduced to '+count(samples)+' samples before meshing. Check small details against Points.') : ''}
   ${info.omitted?note('Removed '+count(info.omitted)+' crossing triangles. Inspect the resulting gaps.','warn'):''}
   ${used<samples?note(count(samples-used)+' samples did not form triangles and will be omitted.'+(sparse?' For surface scans, rescan missing areas.':''),'warn'):''}`;

 return `<section><div class="row end"><h2>${density?'Density':'Mesh'} preview</h2>
   <div class="row">
     <button data-action="cloudZoom-0" aria-label="Zoom out" title="Zoom out">−</button>
     <button data-action="cloudZoom-1" aria-label="Zoom in" title="Zoom in">+</button>
   </div></div>
   ${seg('cloudView',['Points','Shaded',density?'Quad wire':'Wireframe'],view)}
   ${sparse?note(`<span><b>Sparse mesh.</b> Density estimates thickness from all points.</span>
     ${act('cloudTryDensity','Try Density','','primary')}`,'warn row cloudRetry'):''}
   ${density?dat('Input points',count(input)):dat('Used / input points',count(used)+' / '+count(input))}
   ${dat('Triangles',count(preview.f.length/3))}
   ${density?dat('OBJ quads',count(preview.quads.length/4)):''}
   ${dat('Open edges',count(now.boundary))}
   ${ok?'<p>Inspect gaps and thin walls for unwanted bridges. '+(now.components>1?'There are '+count(now.components)+' separate surfaces. ':'')+(now.boundary?'This mesh is open.':'')+'</p>':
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
 if(key==='cloudDemo'){
   if((!doc.demo||undo.length||redo.length||preview||doc.b)&&!confirm('Open a sample point cloud and clear this session? Export unsaved work first.'))return;
   newProject();undo=[];redo=[];clearTools();which=0;show=2;axis=0;side=-1;offset=0;
   doc={a:cloudDemo(),b:null,name:'Curved plate with an opening',other:'',demo:true,history:'Point cloud example'};
   tab='Prepare';view.cam('Iso');refresh(true,true);return;
 }
 if(key==='cloudPrepare'){
   if(preview)return;
   clearTools();tab='Prepare';refresh(false,true);return;
 }
 if(tab!=='Prepare')return;
 if(!preview&&(key==='cloudMethod'||key==='cloudDetail')){
   const source=fixed(),old=densitySettings(source);
   const value=$(old.active?'cloudThreshold':'cloudMaxEdge')?.valueAsNumber;
   if(!old.active&&Number.isFinite(value)&&value>=0)cloudLimits.set(source,value);
   densityChoices.set(source,{
     active:key==='cloudMethod'?!!i:old.active,index:key==='cloudDetail'?i:old.index,
     threshold:old.active&&Number.isFinite(value)?value:old.threshold
   });
   refresh();return;
 }
 if(key==='cloudPreview'||key==='cloudTryDensity'){
   const source=fixed(),previous=cloudPreview,retry=key==='cloudTryDensity';
   if(source.f.length)return;
   if(retry){
     if(!preview||previous?.source!==source||!sparseSurface(previous.info))return;
   }else if(preview)return;
   const settings=densitySettings(source),density=retry||settings.active;
   let options;
   if(density){
     const threshold=retry?(validThreshold(settings.threshold)?settings.threshold:25):$('cloudThreshold').valueAsNumber;
     if(!validThreshold(threshold))throw Error('Enter a density threshold from 5 to 95 percent.');
     options={threshold,detail:densityDetail[settings.index]};
   }else{
     const maxEdge=$('cloudMaxEdge').valueAsNumber;
     if(!Number.isFinite(maxEdge)||maxEdge<0)throw Error('Enter a positive maximum edge in mm or 0 for Auto.');
     cloudLimits.set(source,maxEdge);
     options={maxEdge};
   }
   clearTimeout(noticeTimer);$('notice').hidden=true;
   // Keep the Surface preview intact until the full source cloud has been remeshed.
   const {m,info}=await execute(density?'Building Density preview…':'Meshing point cloud…',density?'densityCloud':'meshCloud',source,null,options);
   if(tab!=='Prepare'||fixed()!==source||cloudPreview!==previous)return;
   if(density)densityChoices.set(source,{...settings,active:true,threshold:options.threshold});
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
