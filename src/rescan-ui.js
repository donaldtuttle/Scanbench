// The example removes geometry before scanning. No labels or source indices
// reach the detector. Keep the published two-patch generator byte-identical.
function wallDemo(){
  const {p,f}=repairDemo(),kept=[];
  for(let i=0;i<f.length;i+=3){
    const points=[f[i],f[i+1],f[i+2]].map(v=>p.subarray(v*3,v*3+3));
    const left=points.every(([x,y])=>Math.hypot(x+28,y-17.5)<2.55001);
    const right=points.every(([x,y])=>Math.hypot(x-47,y-14)<5.40001);
    // Leave both chamfers on the small bore and a partial wall in the large one.
    const x=points.reduce((s,a)=>s+a[0]-47,0),y=points.reduce((s,a)=>s+a[1]-14,0);
    if(!left&&!(right&&Math.abs(Math.atan2(y,x))<Math.PI/3))kept.push(f[i],f[i+1],f[i+2]);
  }
  return {p,f:new Uint32Array(kept)};
}

// One entry per inspection site, even when two separate rims need attention.
function rescanSites(info){
  const sites=[];
  for(const l of info.loops){
    const flag=l.rescan;
    if(!flag||(flag.mate!==undefined&&flag.mate<l.id))continue;
    const ends=flag.mate===undefined?[l]:[l,info.loops[flag.mate]];
    const center=ends[0].rescan.at.map((x,k)=>(x+ends.at(-1).rescan.at[k])/2);
    const span=Math.max(...ends.map(e=>e.span))+(flag.separation||0);
    for(const e of ends)e.site=sites.length;
    sites.push({...flag,ends,center,span});
  }
  for(const region of info.junctions||[])sites.push({...region,ends:[],center:region.at});
  return sites;
}
function rescanHTML(){
  const {sites,site}=repair;
  if(!sites.length)return '';
  const current=sites[site],n=sites.length;
  const loc=v=>v.map(x=>x.toFixed(2)).join('  ');
  const coordinates=current.ends.length?current.ends.map(l=>'<div><b>#'+(l.id+1)+'</b> '+loc(l.rescan.at)+'</div>').join(''):'<div>'+loc(current.at)+'</div>';
  return `<section class="rescan">
    <div class="row end"><h3>Rescan first</h3><span class="label">Area ${site+1} of ${count(n)}</span></div>
    <div class="target" aria-live="polite">
      <b>${current.label}</b>
      <p>${current.why}</p>
      <p>${current.how}</p>
      <div class="siteCoords">X / Y / Z · mm${coordinates}</div>
    </div>
    <div class="row fill">
      ${n>1?act('areaPrev','Previous','','mini',site===0):''}
      ${act('areaFocus','Focus','fit','mini')}
      ${n>1?act('areaNext','Next','','mini',site+1===n):''}
    </div>
    ${act('areaCSV','Save rescan list','save','mini wide')}
  </section>`;
}
function focusSite(i){
  const site=repair?.sites[i];
  if(!site||preview)return;
  repair.site=i;
  const first=site.ends[0];
  repair.focus=first?.id??-1;
  if(first)repair.page=Math.floor(repair.order.indexOf(first)/rimPageSize);
  view.cx=site.center.slice();
  // Separate paired ends in screen space even if a user had looked down the axis.
  if(site.ends.length===2){
    const d=add(site.ends[1].rescan.at,first.rescan.at,-1);
    const n=d.map(v=>v/site.separation);
    const tangent=Math.abs(n[2])>.8?[1,0,0]:[0,0,1];
    const u=add(tangent,n,-dot(tangent,n)),v=add(n,u,.90/Math.hypot(...u));
    view.az=Math.atan2(v[0],-v[1]);view.alt=Math.atan2(v[2],Math.hypot(v[0],v[1]));
    view.name='Orbit';
  }
  view.scale=Math.min(1e6,Math.min(view.w,view.h)*.58/Math.max(site.span,.001));
  refresh(false,true);
}
function rescanCSV(){
  const lines=[['area','layer','rim','x_mm','y_mm','z_mm','span_mm','type','evidence','next_view','mesh_check']];
  for(const [i,site] of repair.sites.entries()){
    for(const end of (site.ends.length?site.ends:[null])){
      const flag=end?.rescan||site;
      lines.push([i+1,which?'moving':'fixed',end?end.id+1:'',...flag.at.map(v=>v.toFixed(4)),
                  (end?.span??site.span).toFixed(4),flag.label,flag.why,flag.how,flag.check||'']);
    }
  }
  // No user-supplied file names or other free text in spreadsheet cells.
  return lines.map(line=>line.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}
function drawJunctions(viewer,p,tag){
  const current=repair.sites[repair.site];
  if(!current?.segments)return;
  const c=viewer.ctx,ids=current.segments;
  c.save();c.beginPath();c.setLineDash([6,3]);
  for(let j=0;j<ids.length;j++){
    const i=3*ids[j],q=viewer.project([p[i],p[i+1],p[i+2]]);
    if(j%2)c.lineTo(q[0],q[1]);else c.moveTo(q[0],q[1]);
  }
  c.strokeStyle='#ffffff';c.lineWidth=5;c.stroke();
  c.strokeStyle='#aa275f';c.lineWidth=3;c.stroke();c.restore();
  const t=viewer.project(current.center);
  tag(t[0],t[1]-14,'Rescan '+(repair.site+1),'#9c2056');
}
