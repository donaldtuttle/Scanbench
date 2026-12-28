"use strict";
function bounds(m) {
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  const p=m.p;
  for(let i=0;i<p.length;i+=3)for(let j=0;j<3;j++){
    const x=p[i+j]; if(x<lo[j])lo[j]=x;if(x>hi[j])hi[j]=x;
  }
  if(!lo.concat(hi).every(Number.isFinite)) throw Error("No finite points found.");
  const size=hi.map((x,i)=>x-lo[i]),c=lo.map((x,i)=>(x+hi[i])/2);
  return {lo,hi,c,size,d:Math.max(...size,0.001)};
}
function transform(m,{R=[1,0,0,0,1,0,0,0,1],t=[0,0,0],flip=false}){
  const p=new Float32Array(m.p.length),f=m.f.slice();
  for(let i=0;i<p.length;i+=3){
    let x=m.p[i],y=m.p[i+1],z=m.p[i+2];
    for(let k=0;k<3;k++){
      p[i+k]=R[3*k]*x+R[3*k+1]*y+R[3*k+2]*z+t[k];
      if(!Number.isFinite(p[i+k])) throw Error("Transform outside numeric limits.");
    }
  }
  if(flip) for(let i=0;i<f.length;i+=3){let a=f[i]; f[i]=f[i+1];f[i+1]=a}
  return m.quads&&!flip?{p,f,quads:m.quads.slice()}:{p,f};
}
function crop(m,{u,v,c,rect,inside}){
  const p=m.p, f=m.f,n=p.length/3, index=new Int32Array(n).fill(-1),dest=new Float32Array(p.length),F=new Uint32Array(f.length);
  const [x0,y0,x1,y1]=rect;
  for(let i=0;i<n;i++){
    let x=p[i*3]-c[0],y=p[i*3+1]-c[1],z=p[i*3+2]-c[2];
    let a=x*u[0]+y*u[1]+z*u[2], b=x*v[0]+y*v[1]+z*v[2];
    if((a>=x0&&a<=x1&&b>=y0&&b<=y1)===inside)index[i]=-2;
  }
  let j=0,q=0;
  function use(i){if(index[i]===-2){index[i]=q/3;dest[q++]=p[i*3];dest[q++]=p[i*3+1];dest[q++]=p[i*3+2]}return index[i]}
  for(let i=0;i<f.length;i+=3)if(index[f[i]]!==-1&&index[f[i+1]]!==-1&&index[f[i+2]]!==-1){
    F[j++]=use(f[i]);F[j++]=use(f[i+1]);F[j++]=use(f[i+2]);
  }
  if(!f.length)for(let i=0;i<n;i++)use(i);
  if(!q)throw Error("No geometry would remain. Try another selection.");
  if(q===p.length)throw Error("Selection did not change this scan.");
  return {p:dest.slice(0,q),f:F.slice(0,j)};
}
function join(a,b,voxel){
  const na=a.p.length,nb=b.p.length,p=new Float32Array(na+nb);
  p.set(a.p);p.set(b.p,na);
  if(!voxel){
    if(!a.f.length || !b.f.length)throw Error("Joining surfaces requires two meshes. Merge as points instead.");
    const f=new Uint32Array(a.f.length+b.f.length); f.set(a.f);
    for(let i=0;i<b.f.length;i++)f[i+a.f.length]=b.f[i]+na/3;
    return {p,f};
  }
  if(!(voxel>0))throw Error("Enter a positive cell size.");
  const {lo,size}=bounds({p}),[nx,ny,nz]=size.map(x=>Math.floor(x/voxel)+1), numeric=nx*ny*nz<2**52;
  const cells=new Map(),sums=new Float64Array(p.length),counts=new Uint32Array(p.length/3);
  let n=0;
  for(let i=0;i<p.length;i+=3){
    const x=Math.floor((p[i]-lo[0])/voxel),y=Math.floor((p[i+1]-lo[1])/voxel),z=Math.floor((p[i+2]-lo[2])/voxel);
    let key=numeric?x+nx*(y+ny*z):[x,y,z].join("/");
    let j=cells.get(key); if(j===undefined){j=n++;cells.set(key,j)}
    counts[j]++; for(let k=0;k<3;k++) sums[3*j+k]+=p[i+k];
  }
  for(let j=0;j<n;j++)for(let k=0;k<3;k++)p[3*j+k]=sums[3*j+k]/counts[j];
  return {p:p.slice(0,3*n),f:new Uint32Array(0)};
}
function work({op,a,b,opt}){
  let m,info;
  switch(op){
    case 'precision':info=Precision.fit(a,b,opt);m=transform(a,info);break;
    case 'section':{
      info=Sections.line(a,opt);
      if(b?.f?.length)info.ref=Sections.line(b,opt);
      return {info};
    }
    case 'subdivide':case 'adaptive':return Remesh.run(a,op,opt);
    case 'denoise':case 'smooth':return Quality.check(a,Smooth.run(a,opt));
    case 'reconstruct':return Quality.check(a,Reconstruct.run(a,opt));
    case 'symmetry':return {info:Symmetry.find(a,opt)};
    case 'compare':return Surface.compare(a,b,opt);
    case 'csv':return Quality.csv(a,opt);
    case 'cadObj':return CadWorker.obj(opt);
    case 'meshCloud':return CloudMesh.run(a,opt);
    case 'analyzeCloud':return CloudAnalysis.analyze(a);
    case 'densityCloud':return Density.run(a,opt);
    case 'cadMtl':return {colors:CadObj.readColors(opt.mtl)};
    case 'cadOutput':return CadWorker.output(a,opt);
    case 'load':m=Formats.parse(opt.buf,opt.name);break;
    case 'save':return {blob:Formats.exportFile(a,opt.type)};
    case 'mirror':m=Surgery.mirror(a,opt.axis,opt.offset,opt.side);break;
    case 'holes':return {info:Holes.scan(a,Rescan)};
    case 'fillHoles':({m,info}=Holes.fill(a,opt,Rescan));break;
    case 'audit':return {info:{...Surgery.audit(a),crossings:Crossings.check(a).crossings}};
    case 'relax':({m,info}=relaxFolds(a));break;
    case 'clean':m=Surgery.clean(a,opt.k);break;
    case 'largest':m=Surgery.largest(a);break;
    case 'crop':m=crop(a,opt);break;
    case 'combine':m=join(a,b,opt.voxel);break;
    case 'transform':m=transform(a,opt);break;
    case 'datum':info=Orient.datum(opt.points);m=transform(a,info);break;
    case 'plane':info=Orient.plane(a,opt.tol);m=transform(a,info);break;
    case 'square':info=Orient.square(a);m=transform(a,info);break;
    case 'pca':info=Orient.pca(a);m=transform(a,info);break;
    case 'pairs':info=Registration.pairs(opt.from,opt.to);m=transform(a,info);break;
    case 'icp':info=Registration.icp(a,b,opt);m=transform(a,info);break;
    default:throw Error("Unknown operation.");
  }
  m.box=bounds(m);
  return {m,info};
}
if(typeof document==="undefined" && typeof self!=="undefined"){
 self.onmessage=async e=>{
  try{
   let out;
   if(e.data.op==='cadStep')out=await CadWorker.step(e.data.opt);
   else if(e.data.op==='preflight')out=await stlPreflight(e.data.a);
   else if(e.data.op==='load' && /\.3mf$/i.test(e.data.opt.name)){
     const m=await ThreeMF.parse(e.data.opt.buf);
     m.box=bounds(m);out={m};
   }else out=work(e.data);
   if(out.m&&e.data.a?.mat&&e.data.a.normals&&['denoise','smooth','reconstruct','relax','fillHoles'].includes(e.data.op))
     CadWorker.updateNormals(e.data.a,out.m);
   const buffers=out.m?[out.m.p.buffer,out.m.f.buffer]:[];
   for(const key of ['mat','patch','normals','quads'])if(out.m?.[key])buffers.push(out.m[key].buffer);
   for(const part of out.parts||[])for(const key of ['p','f','mat','patch','normals']){
     if(part[key])buffers.push(part[key].buffer);
   }
   for(const mask of out.wires||[])buffers.push(mask.buffer);
   if(out.values)buffers.push(out.values.buffer);
   for(const key of ['spacings','normals','scores'])if(out[key])buffers.push(out[key].buffer);
   if(out.centers)buffers.push(out.centers.buffer);
   self.postMessage(out,buffers)}
  catch(err){self.postMessage({error:err.message||String(err)})}
 };
}
