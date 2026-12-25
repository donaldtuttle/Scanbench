// Session-only display preferences. Assembly geometry and the selection live in
// the undoable document. The verified reader never sees data from an online URL.
let cadMode=2,cadSplit=false,cadWire=false,cadSolo=false,cadReview=null;
let cadAngle=11.25,cadDeflection=.02;
const cadModes=['triangles','quads','polygons'];
const cadEsc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const cadColor=rgb=>'rgb('+rgb.map(x=>Math.round(x*255)).join(',')+')';
const cadSafeTabs=['CAD','Refine','Repair','Inspect','Compare'];
function cadReset(){
 cadReview=null;cadSolo=false;cadWire=false;cadMode=2;cadSplit=false;
 cadDeflection=.02;cadAngle=11.25;
}
function cadValid(){
 return cadReview&&cadReview.id===(doc.cad?.parts||fixed())&&cadReview.mode===cadMode&&cadReview.split===cadSplit?cadReview:null;
}
function cadScene(){
 const a=doc.cad,review=cadValid();
 const items=(a?.parts||[fixed()]).map((mesh,i)=>({mesh,mask:review?.wires[i]}));
 return {items:a&&cadSolo?[items[a.selected]]:items,wire:cadWire,markers:[]};
}
function cadCount(){
 return doc.cad?doc.cad.parts.reduce((n,m)=>n+m.f.length/3,0):fixed().f.length/3;
}
function cadWireLabel(){
 return cadValid()?'Output wireframe':'Triangle wireframe';
}
function cadViewControls(){
 const label=cadWireLabel();
 const caption=(cadWire?'Hide ':'Show ')+label.toLowerCase();
 return `<div class="cadViewControls">
   <button data-action="cadWire" class="cadWire" aria-label="${label}" aria-pressed="${cadWire}">${caption}</button>
   <button data-action="cadZoom-0" aria-label="Zoom out" title="Zoom out">−</button>
   <button data-action="cadZoom-1" aria-label="Zoom in" title="Zoom in">+</button>
 </div>`;
}
function cadAssemblyPanel(){
 const a=doc.cad;
 if(!a)return '';
 let prev=null;
 const rows=a.parts.map((p,i)=>{
   const path=p.path.join(' / ');
   const heading=path&&path!==prev?'<div class="cadPath">'+cadEsc(path)+'</div>':'';
   prev=path;
   return heading+'<button class="cadPart '+(i===a.selected?'active':'')+'" data-action="cadPart-'+i+
    '" aria-pressed="'+(i===a.selected)+'"><span class="cadChip" style="background:'+cadColor(p.materials[0].rgb)+'"></span>'+
    '<span>'+cadEsc(p.name)+'</span><small>'+count(p.f.length/3)+' tris</small></button>';
 }).join('');
 const m=doc.a;
 const chips=m.materials.slice(0,12).map(e=>'<span><i class="cadChip" style="background:'+cadColor(e.rgb)+'"></i>'+cadEsc(e.name)+'</span>').join('');
 return `<section>
  <div class="row end"><h3>Parts · ${count(a.parts.length)}</h3><span class="label">${a.source?'STEP':'OBJ'} · mm</span></div>
  <div class="cadTree" aria-label="Assembly parts">${rows}</div>
  ${a.parts.length>1?seg('cadSolo',['Assembly','Isolate selection'],+cadSolo):''}
  <div class="cadChips">${chips}${m.materials.length>12?' +'+count(m.materials.length-12):''}</div>
  <div class="row fill">${act('cadRepair','Repair part','Repair','mini')}${act('cadRefine','Refine part','Refine','mini')}</div>
  </section>`;
}
function cadPanel(){
 const a=doc.cad,r=cadValid(),n=cadCount(),c=r?.counts;
 const total=c?c.quads+c.ngons+c.triangles:0;
 const step=a?.source;
 return `<section>
  <div class="row end"><h2>CAD &amp; polygons</h2>${a?act('cadOpen','Open','open','mini'):''}</div>
  ${a?'<p class="cadLabel">'+cadEsc(a.filename)+'</p>':
    '<p>Open an OBJ with its MTL, or open the OBJ first and choose Load MTL for colors.</p>'+
    act('cadOpen','Open STEP or OBJ','open','primary wide')+
    '<div class="row fill">'+act('cadDemo','Try STEP assembly','','mini')+act('cadColors','Try finishes','','mini')+'</div>'}
  ${a&&!step?`<div class="row end"><span class="cadLabel">${a.mtlName?cadEsc(a.mtlName):'Optional material colors'}</span>${act('cadMtl','Load MTL','open','mini')}</div>
   ${a.mtlName?'':'<p>If the MTL is dimmed, add .txt to a copy of its name and select the copy.</p>'}`:''}
  </section>${cadAssemblyPanel()}
  ${a?'':densityExportCard(fixed())}
  ${step?`<section><h3>STEP tessellation</h3>
   ${ctl('Linear deflection','cadDeflection',cadDeflection,'mm',.005)}
   ${ctl('Angular deflection','cadAngle',cadAngle,'°',.25)}
   ${act('cadRetess','Retessellate from STEP','CAD','wide')}
   <p>Lower values add detail. Rebuilding all parts replaces mesh edits. Check mating surfaces after changes.</p>
  </section>`:''}
  <section><div class="row end"><h3>Polygon output</h3><span class="label">${count(n)} input tris</span></div>
   ${seg('cadMode',['Triangles','Quads + tris','N-gons'],cadMode)}
   ${seg('cadGroup',['By part','Part + material'],+cadSplit)}
   ${cadSplit?note('Each finish becomes a separate mesh for rendering. Its seams will be open. Repair the whole part first.','warn'):''}
   ${cadMode?'<p>Keep triangles where a merge would cross a seam, crease or opening.'+(cadMode===2?' N-gons include quads and triangles.':'')+'</p>':''}
   ${c?`<div class="cadCounts"><div><b>${count(c.triangles)}</b>Triangles</div><div><b>${count(c.quads)}</b>Quads</div><div><b>${count(c.ngons)}</b>N-gons</div></div>
   <div class="row end small"><b>${count(total)} faces</b><span>${count(c.objects)} ${c.objects===1?'object':'objects'} · ${count(n)} input tris</span></div>`:''}
   ${r?.crossings?note(count(r.crossings)+' crossing triangle pairs in the assembly. Check fit and tessellation before using the output.','warn'):''}
   ${n?cadViewControls():''}
   ${!n?note('Mesh this point cloud in Prepare to preview polygons.')+cloudLink():
   n>(cadMode?250000:1000000)?note(cadMode?'Switch to Triangles or reduce the input to 250,000 triangles.':'Use coarser settings to stay below 1,000,000 triangles.','warn'):
   c?act('cadSave',r.crossings?'Save ZIP with crossings':'Save OBJ + MTL · ZIP','save','primary wide'):act('cadPreview','Preview polygon output','eye','primary wide')}
   ${a?'<p>Preview counts and ZIP include all parts, even when isolated.</p>':'<p>Preview the current '+(doc.b?'scan layer':'mesh')+' without changing its triangles.</p>'}
  </section>
  <section>
   ${a?act('cadDemo','Try STEP assembly','CAD','wide')+act('cadColors','Try two parts with three finishes','','wide'):''}
   ${act('cadReader',StepReader.engine?'STEP reader ready · Save offline copy':'Set up STEP reader','box','wide')}
   <p>Files stay on this device. STEP needs the optional local reader from occt-import-js and Open CASCADE.</p>
  </section>`;
}
function cadTab(t,fit=true){
 if(preview)throw Error('Apply or discard the preview before switching tools.');
 clearTools();tab=t;refresh(fit,true);
}
function cadSelect(i){
 const a=doc.cad;
 if(!a?.parts[i])return;
 const m=a.parts[i];
 doc={...doc,cad:{...a,selected:i},a:m,pinA:a.pins[i]||null,name:m.name};
 clearTools();resetPlane();refresh(cadSolo);
}
// Preserve part identity and per-face information. Unrecognized topology
// changes fail before modifying the assembly or adding anything to history.
function cadEdit(a,obj){
 const src=doc.a,i=a.selected,parts=a.parts.slice(),pins=a.pins.slice();
 if('pinA'in obj)pins[i]=obj.pinA;
 if(obj.a){
   const m={...obj.a,name:src.name,path:src.path,materials:src.materials};
   if(!m.mat){
     if(m.f.length<src.f.length||!src.f.every((v,j)=>m.f[j]===v))
       throw Error('This edit cannot preserve material assignments. Open the part as a scan first.');
     const n=m.f.length/3,old=src.f.length/3;
     m.mat=src.mat;
     if(src.patch)m.patch=src.patch;
     if(n>old){
       // A fill has no source CAD face. Mark it as a separate finish.
       m.mat=new Uint32Array(n);m.mat.set(src.mat);m.mat.fill(src.materials.length,old);
       m.materials=[...src.materials,{name:'Repair',rgb:[.1,.69,.57]}];
       if(src.patch){m.patch=new Uint32Array(n);m.patch.set(src.patch);m.patch.fill(0xffffffff,old)}
     }
     if(src.normals&&m.normals?.length!==m.f.length*3)
       throw Error('Missing corner normals. No edit applied.');
   }
   if(m.mat.length!==m.f.length/3||src.patch&&m.patch?.length!==m.mat.length)
     throw Error('Incomplete CAD face attributes. No edit applied.');
   obj.a=parts[i]=m;
 }
 return {...a,parts,pins,edited:a.edited||!!obj.a};
}
function cadEnter(parts,filename,source,preferences,replace=false){
 const index=replace?doc.cad.selected:0;
 const selected=replace&&parts[index]?.name===doc.a.name&&
   JSON.stringify(parts[index].path)===JSON.stringify(doc.a.path)?index:0;
 const a=parts[selected],cad={parts,filename,selected,pins:[],source,edited:false,...preferences};
 const state={cad,a,b:null,name:a.name,pinA:null,pinB:null,other:'',demo:false,history:replace?'Retessellated from STEP':'Opened '+count(parts.length)+(parts.length===1?' part':' parts')};
 if(replace){undo.push(doc);if(undo.length>10)undo.shift()}else{newProject();undo=[]}
 redo=[];clearTools();doc=state;which=0;axis=0;show=2;side=-1;tab='CAD';cadSolo=false;cadReview=null;
 if(source){cadDeflection=cad.deflection;cadAngle=cad.angle}
 resetPlane();view.cam('Iso');refresh(true,true);
}
async function cadOutput(save=false){
 if(preview)throw Error('Apply or discard the current preview first.');
 if(!cadValid()){
   if(cadCount()>(cadMode?250000:1000000))
     throw Error('Use a coarser mesh or choose Triangles for up to 1,000,000 input triangles.');
   const parts=doc.cad?.parts||[{...fixed(),name:which?doc.other:doc.name,path:[]}];
   const result=await execute('Building polygon output…','cadOutput',parts,null,{mode:cadModes[cadMode],split:cadSplit});
   if(result.crossings)save=false;
   cadReview={...result,id:doc.cad?.parts||fixed(),mode:cadMode,split:cadSplit};
 }
 if(save)downloadGeometry(cadReview.blob,'Scanbench-OBJ.zip');
 else {cadWire=true;refresh();$('panel').querySelector('.cadCounts')?.scrollIntoView({block:'nearest'})}
}
// A new reader is only obtained on an explicit button press. Closing the
// dialog cancels the pending import without touching the open document.
function cadReaderDialog(){
 if(StepReader.engine){
   downloadGeometry(StepReader.engine.archive,StepReader.file);return Promise.resolve(true);
 }
 const modal=$('modal');
 return new Promise(resolve=>{
   dialog('Enable STEP import',`<p>Use the occt-import-js 0.0.23 reader powered by Open CASCADE. Scanbench checks the package before using it locally. No model is sent.</p>
    <button id="readerGet" class="primary wide">Load from npm · 4.2 MiB</button>
    <button id="readerDisk" class="wide">Choose a saved .tgz</button>
    <input hidden id="readerFile" type="file" accept=".tgz,.gz">
    <p>Reader by the occt-import-js contributors. The npm package includes its LGPL 2.1 and Open CASCADE notices.</p>
    <p>To work offline later, save a copy from the CAD panel. Keep the package compressed.</p>
    <p id="readerStatus" role="status"></p>`);
   const status=$('readerStatus'),get=$('readerGet'),disk=$('readerDisk'),file=$('readerFile');
   const controller=new AbortController();
   modal.addEventListener('close',()=>{controller.abort();resolve(!!StepReader.engine)},{once:true});
   async function load(local){
     get.disabled=disk.disabled=true;status.textContent='Loading and verifying the STEP reader…';
     try{await StepReader.enable(local,controller.signal);modal.close()}
     catch(e){status.textContent=local?e.message:'Could not load the reader. Check the connection or choose '+StepReader.file+'. '+e.message}
     finally{get.disabled=disk.disabled=false}
   }
   get.onclick=()=>load();disk.onclick=()=>{file.value='';file.click()};
   file.onchange=()=>{if(file.files[0])load(file.files[0])};
 });
}
async function cadStepImport(source,filename,replace=false){
 const params=replace?{deflection:num('cadDeflection',0),angle:num('cadAngle',0)}:{deflection:.02,angle:11.25};
 if(!StepReader.engine&&!await cadReaderDialog())return;
 if(replace&&doc.cad.edited&&!confirm('Rebuild all parts from the STEP file? This replaces mesh edits. Undo restores them.'))return;
 const {parts}=await execute('Tessellating STEP in millimeters…','cadStep',null,null,{...params,buf:source,wasm:StepReader.engine.wasm});
 cadEnter(parts,filename,source,params,replace);
}
// Match names on the current meshes. Reimporting the original OBJ here would
// silently discard edits, selections and per-face material assignments.
async function cadLoadMtl(file){
 const session=doc,a=session.cad;
 if(!a||a.source)throw Error('Open an OBJ first, then choose Load MTL in CAD.');
 if(preview)throw Error('Apply or discard the current preview first.');
 if(file.size>16*1024**2)throw Error('Choose an MTL up to 16 MiB.');
 const mtl=await file.text();
 if(doc!==session||preview)throw Error('The model changed. Choose Load MTL again.');
 const {colors}=await execute('Reading material colors…','cadMtl',null,null,{mtl});
 if(doc!==session)throw Error('The model changed. Choose Load MTL again.');
 const used=new Set(),matched=new Set();
 const parts=a.parts.map(part=>{
   const materials=part.materials.map(material=>{
     used.add(material.name);
     const rgb=colors.get(material.name);
     if(!rgb)return material;
     matched.add(material.name);
     return {...material,rgb};
   });
   return {...part,materials};
 });
 if(!matched.size)throw Error('No matching diffuse colors. Check the OBJ material names and MTL Kd values.');
 const history='Loaded '+count(matched.size)+' of '+count(used.size)+' material colors';
 commit({a:parts[a.selected],cad:{...a,parts,mtlName:file.name}},history);
 refresh();tell(history+'.'+(matched.size<used.size?' Other colors are unchanged.':''));
}
async function cadFiles(files,what){
 const input=Array.from(files);
 if(!input.length||pending)return;
 if(what==='mtl'){
   if(input.length!==1||!/\.(mtl|txt)$/i.test(input[0].name))throw Error('Choose one .mtl file or its .txt copy.');
   return cadLoadMtl(input[0]);
 }
 const mtls=input.filter(f=>/\.mtl(?:\.txt)?$/i.test(f.name)),models=input.filter(f=>!mtls.includes(f));
 if(what!=='moving'&&input.length===1&&mtls.length)return cadLoadMtl(mtls[0]);
 if(models.length!==1||mtls.length>1||mtls.length&&!/\.obj$/i.test(models[0].name))
   throw Error('Choose one model. For OBJ you can include one matching MTL file.');
 const file=models[0],name=file.name;
 const step=/\.(stp|step)$/i.test(name);
 if(what==='moving'){
   if(step||mtls.length)throw Error('Register uses single geometry layers. Open assemblies in CAD.');
   return loadScan(file,what);
 }
 if(!step&&!/\.obj$/i.test(name))return loadScan(file,'base');
 if(!doc.demo||undo.length||redo.length||preview||doc.b){
   if(!confirm('Open a new model and clear this session? Export unsaved work first.'))return;
 }
 if(file.size>(step?64:256)*1024**2||mtls[0]?.size>16*1024**2)
   throw Error('Choose a STEP up to 64 MiB or OBJ up to 256 MiB with MTL up to 16 MiB.');
 const buf=await file.arrayBuffer();
 if(step)return cadStepImport(buf,name);
 const mtl=mtls[0]?await mtls[0].text():'';
 const {parts,m}=await execute('Indexing OBJ parts and materials…','cadObj',null,null,{buf,name,mtl,force:what==='cad'});
 if(parts){
   cadEnter(parts,name,null,{mtlName:mtl?mtls[0].name:''});
   if(!mtl)tell('Using default colors. Choose Load MTL to add material colors.');
 }else openGeometry(m,name);
}
async function cadAction(key,i){
 const a=doc.cad;
 switch(key){
   case 'cadOpen':chooseFile('cad');return;
   case 'cadMtl':chooseFile('mtl');return;
   case 'cadReader':await cadReaderDialog();refresh();return;
   case 'cadDemo':case 'cadColors':{
     const bytes=s=>new TextEncoder().encode(s).buffer;
     const sample=(name,s)=>({name,size:s.length,arrayBuffer:async()=>bytes(s),text:async()=>s});
     return cadFiles(key==='cadDemo'?[sample('Plate and bushing.step',cadExamples.step)]:
      [sample('Two parts.obj',cadExamples.obj),sample('parts.mtl',cadExamples.mtl)],'cad');
   }
   case 'cadRetess':return cadStepImport(a.source,a.filename,true);
   case 'cadGroup':cadSplit=!!i;break;
   case 'cadMode':cadMode=i;break;
   case 'cadWire':{
     // Toggle in place so touch users keep the same scroll position.
     if(!cadCount())return;
     cadWire=!cadWire;
     const button=$('panel').querySelector('[data-action="cadWire"]');
     if(button){
       button.setAttribute('aria-pressed',String(cadWire));
       button.textContent=(cadWire?'Hide ':'Show ')+cadWireLabel().toLowerCase();
     }
     updateStatus();paint();return;
   }
   case 'cadZoom':view.zoom(view.w/2,view.h/2,i?1.5:1/1.5);paint();return;
   case 'cadSolo':cadSolo=!!i;refresh(true);return;
   case 'cadPart':return cadSelect(i);
   case 'cadRefine':return cadTab('Refine');
   case 'cadRepair':return cadTab('Repair');
   case 'cadBack':return cadTab('CAD');
   case 'cadPreview':return cadOutput();
   case 'cadSave':return cadOutput(true);
   case 'cadExport':$('modal').close();return cadTab('CAD');
   case 'cadDetach':{
     const {p,f,box}=doc.a;
     commit({a:{p,f,box},cad:null,pinA:null},'Working on one part as a scan');
     cadReview=null;refresh(true,true);return;
   }
 }
 refresh();
}
