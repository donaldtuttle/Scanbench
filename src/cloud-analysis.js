// Point diagnostics for measured, unoriented XYZ data.
// Uses CloudMesh's neighborhood search and Registration's Jacobi eigensolver.
// The recommendation is a geometric heuristic, not a scanner-confidence score.
const CloudAnalysis=(()=>{
 const LIMIT=250000,K=16,DEFAULT=4;
 const median=a=>quantile(a,.5);
 const quantile=(a,q)=>{const x=(a.length-1)*q,i=Math.floor(x);return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(x-i)};
 const sorted=a=>Float64Array.from(a).sort();
 function analyze(source){
  const p=source?.p,n=p?.length/3;
  if(!Number.isInteger(n)||n<12||source.f?.length)throw Error('Analyze a point cloud with at least 12 distinct points.');
  if(n>LIMIT)throw Error('Analysis supports up to 250,000 points per pass. Crop to a region first. Meshing limits are unchanged.');
  // Exact duplicates are mapped back to the source only after analysis.
  // Stable XYZ order also keeps neighborhood ties independent of file order.
  const order=Uint32Array.from({length:n},(_,i)=>i),map=new Uint32Array(n);
  const cmp=(a,b)=>p[3*a]-p[3*b]||p[3*a+1]-p[3*b+1]||p[3*a+2]-p[3*b+2];
  for(const x of p)if(!Number.isFinite(x))throw Error('Invalid point coordinates.');
  order.sort(cmp);
  const unique=[];
  for(const i of order){
   if(!unique.length||cmp(i,unique.at(-1)))unique.push(i);
   map[i]=unique.length-1;
  }
  const m=unique.length;
  if(m<12)throw Error('Analysis needs at least 12 distinct points.');
  const xyz=new Float64Array(3*m);
  for(let i=0;i<m;i++)xyz.set(p.subarray(unique[i]*3,unique[i]*3+3),i*3);
  const nn=CloudMesh.neighbors(xyz,K),{ids,k,local}=nn;
  const distances=new Float64Array(m),nearest=new Float64Array(m),type=new Uint8Array(m),norm=new Float32Array(3*m);
  // Center the neighborhood (including the measured point). Eigenvalues
  // lambda1 >= lambda2 >= lambda3 describe local line, plane or volume.
  for(let i=0;i<m;i++){
   const o=3*i;let sx=0,sy=0,sz=0,xx=0,yy=0,zz=0,xy=0,xz=0,yz=0,s=0;
   for(let j=0;j<k;j++){
    const h=3*ids[i*k+j],x=xyz[h]-xyz[o],y=xyz[h+1]-xyz[o+1],z=xyz[h+2]-xyz[o+2];
    if(j===0)nearest[i]=Math.hypot(x,y,z);
    if(j<8)s+=Math.hypot(x,y,z);
    sx+=x;sy+=y;sz+=z;xx+=x*x;yy+=y*y;zz+=z*z;xy+=x*y;xz+=x*z;yz+=y*z;
   }
   distances[i]=s/Math.min(8,k);
   const t=1/(k+1),v=Registration.eigen([xx-sx*sx*t,xy-sx*sy*t,xz-sx*sz*t,xy-sx*sy*t,yy-sy*sy*t,yz-sy*sz*t,xz-sx*sz*t,yz-sy*sz*t,zz-sz*sz*t],3);
   const [a,b,c]=v.map(e=>Math.max(0,e.value));
   if(!(a>0)||!(local[i]>0))continue;
   const linear=b/a,scatter=b?c/b:1;
   if(linear>=.15&&scatter<=.18){
    type[i]=1;
    // PCA has no absolute sign. Store an axis with deterministic sign,
    // draw a centered segment, and do not claim inside/outside orientation.
    let normal=v[2].axis,major=normal.reduce((a,x,i)=>Math.abs(x)>Math.abs(normal[a])?i:a,0);
    if(normal[major]<0)normal=normal.map(x=>-x);
    norm.set(normal,o);
   }else if(linear<.12||(scatter>.35&&c/a>.05))type[i]=2;
  }
  const d=sorted(distances),med=median(d),scale=Math.max(1.4826*median(sorted(distances.map(x=>Math.abs(x-med)))),.15*med);
  const uscores=new Float32Array(m);
  let skin=0,volume=0,mixed=0,isolated=0;
  for(let i=0;i<m;i++){
   // A global robust 8-neighbor score alone deletes legitimate sparse
   // surfaces. Require independent local isolation against the nearest
   // point's fourth-neighbor spacing. Dense disconnected clusters remain.
   const reference=local[ids[i*k]];
   const ratio=reference>0?nearest[i]/reference:0;
   uscores[i]=Math.max(0,Math.min((distances[i]-med)/scale,2*(ratio-1)));
   if(uscores[i]>DEFAULT){isolated++;continue}
   if(type[i]===1)skin++;else if(type[i]===2)volume++;else mixed++;
  }
  const eligible=m-isolated,planar=eligible?skin/eligible:0,distributed=eligible?volume/eligible:0;
  const recommendation=eligible<32?'uncertain':planar>=.70?'surface':distributed>=.70?'density':'uncertain';
  const spacings=new Float32Array(n),normals=new Float32Array(3*n),scores=new Float32Array(n);
  let reliable=0,flagged=0;
  for(let i=0;i<n;i++){
   const j=map[i];spacings[i]=local[j];scores[i]=uscores[j];
   if(uscores[j]>DEFAULT)flagged++;
   if(type[j]===1&&uscores[j]<=DEFAULT){normals.set(norm.subarray(3*j,3*j+3),3*i);reliable++}
  }
  const stats=sorted(local);
  return {spacings,normals,scores,info:{input:n,unique:m,eligible,planar,distributed,mixed:eligible?mixed/eligible:0,
    recommendation,reliable,flagged,spacingMedian:median(stats),spacingP95:quantile(stats,.95),
    distanceMedian:med,threshold:DEFAULT}};
 }
 function flags(scores,threshold=DEFAULT){
  if(!Number.isFinite(threshold)||threshold<2||threshold>8)throw Error('Sensitivity must be between 2 and 8.');
  return Uint8Array.from(scores,s=>s>threshold?1:0);
 }
 function filter(source,mask){
  const n=source.p.length/3;
  if(source.f.length||mask.length!==n)throw Error('Outlier preview no longer matches the source.');
  let kept=0;for(const x of mask)if(!x)kept++;
  if(kept<12)throw Error('Too few points would remain. Choose a higher cutoff.');
  const p=new source.p.constructor(3*kept);
  for(let i=0,j=0;i<n;i++)if(!mask[i]){p.set(source.p.subarray(i*3,i*3+3),j);j+=3}
  const m={p,f:new Uint32Array(0)};m.box=bounds(m);return m;
 }
 return {analyze,flags,filter,LIMIT};
})();
