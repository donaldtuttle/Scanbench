// One conforming refinement pass. Each split is shared by both incident faces.
// The old vertices keep their original coordinates and indices throughout.
const Remesh=(()=>{
  'use strict';
  const MAX_FACES=2000000;
  const next=e=>e%3===2?e-2:e+1;
  const base=e=>e-e%3;
  const len2=(p,a,b)=>{
    a*=3;b*=3;
    return (p[a]-p[b])**2+(p[a+1]-p[b+1])**2+(p[a+2]-p[b+2])**2;
  };
  function vector(p,a,b,c,v,k=0){
    a*=3;b*=3;c*=3;
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
    const u=p[c]-p[a],w=p[c+1]-p[a+1],t=p[c+2]-p[a+2];
    v[k]=y*t-z*w;v[k+1]=z*u-x*t;v[k+2]=x*w-y*u;
    return Math.hypot(v[k],v[k+1],v[k+2]);
  }
  function normals({p,f}){
    const n=new Float64Array(f.length);
    for(let i=0;i<f.length;i+=3){
      const s=vector(p,f[i],f[i+1],f[i+2],n,i);
      if(!s)throw Error('Remove zero-area triangles before remeshing.');
      n[i]/=s;n[i+1]/=s;n[i+2]/=s;
    }
    return n;
  }
  const dot=(n,i,m,j)=>n[i]*m[j]+n[i+1]*m[j+1]+n[i+2]*m[j+2];
  function links(mesh){
    const twin=new Int32Array(mesh.f.length).fill(-1);
    const report=Surgery.audit(mesh,null,(a,b)=>{twin[a]=b;twin[b]=a});
    if(report.nonmanifold||report.inconsistent||report.degenerate)
      throw Error('Resolve nonmanifold edges, winding conflicts or degenerate faces before refining triangles.');
    return {twin,report};
  }
  function budget(n){
    if(n>MAX_FACES)throw Error('This pass would exceed 2,000,000 triangles. Crop the scan or use less detail.');
  }

  // An angle on a shared edge marks both incident triangles. Refine their
  // common edges and leave flat interiors and scan boundaries alone.
  function plan(mesh,twin,n,adaptive,angle,minEdge){
    const {p,f}=mesh,detail=new Uint8Array(f.length/3);
    if(adaptive){
      const threshold=Math.cos(angle*Math.PI/180);
      for(let i=0;i<f.length;i++){
        const j=twin[i];
        if(j>i&&dot(n,base(i),n,base(j))<=threshold)
          detail[Math.floor(i/3)]=detail[Math.floor(j/3)]=1;
      }
    }
    const mid=new Int32Array(f.length).fill(-1);
    let added=0,boundarySplits=0;
    for(let e=0;e<f.length;e++){
      const t=twin[e];
      if(t>=0&&t<e)continue;
      if(adaptive&&(t<0||!detail[Math.floor(e/3)]||!detail[Math.floor(t/3)]||
                    len2(p,f[e],f[next(e)])<minEdge*minEdge))continue;
      mid[e]=p.length/3+added++;
      if(t<0)boundarySplits++;
      else mid[t]=mid[e];
    }
    const faces=f.length/3+2*added-boundarySplits;
    budget(faces);
    return {mid,added,boundarySplits,faces};
  }

  function split({p:src,f:tri},normal,{mid,added,faces}){
    const p=new Float32Array(src.length+3*added),f=new Uint32Array(3*faces);
    p.set(src);
    let cursor=src.length,write=0,source=0;
    for(let e=0;e<tri.length;e++)if(3*mid[e]===cursor){
      const a=3*tri[e],b=3*tri[next(e)];
      let err2=0;
      for(let k=0;k<3;k++){
        const x=(src[a+k]+src[b+k])*.5;
        p[cursor]=x;
        err2+=(p[cursor++]-x)**2;
      }
      // An in-plane rounding error can bend a rim without changing a normal.
      // Cap midpoint error at 0.01% of edge length and at one micron.
      if(err2>Math.min(1e-6,1e-8*len2(src,tri[e],tri[next(e)])))
        throw Error('Not enough coordinate precision for this split. Center the scan near the origin first.');
    }
    const v=new Float64Array(3);
    function emit(a,b,c){
      const size=vector(p,a,b,c,v);
      if(!size||dot(v,0,normal,source)<.99999*size)
        throw Error('A split would distort a triangle at this coordinate precision. Center the scan or use a coarser mesh.');
      f[write++]=a;f[write++]=b;f[write++]=c;
    }
    // A cyclic rotation keeps winding consistent in every split pattern.
    function one(a,b,c,x){emit(a,x,c);emit(x,b,c)}
    function two(a,b,c,x,y){
      emit(x,b,y);
      if(len2(p,a,y)<=len2(p,x,c)){emit(a,x,y);emit(a,y,c)}
      else{emit(a,x,c);emit(x,y,c)}
    }
    for(;source<tri.length;source+=3){
      const i=source,a=tri[i],b=tri[i+1],c=tri[i+2],x=mid[i],y=mid[i+1],z=mid[i+2];
      switch((x>=0)+2*(y>=0)+4*(z>=0)){
        case 0:emit(a,b,c);break;
        case 1:one(a,b,c,x);break;
        case 2:one(b,c,a,y);break;
        case 4:one(c,a,b,z);break;
        case 3:two(a,b,c,x,y);break;
        case 6:two(b,c,a,y,z);break;
        case 5:two(c,a,b,z,x);break;
        case 7:emit(a,x,z);emit(x,b,y);emit(z,y,c);emit(x,y,z);break;
      }
    }
    if(write!==f.length||cursor!==p.length)throw Error('Unexpected split count.');
    return {p,f};
  }

  // Consider disjoint pairs only. A new diagonal must lie in a convex,
  // coplanar quad and improve the worse triangle's normalized area. Neither
  // the common edge of a crease nor any boundary is a candidate.
  function improve(m,oldVertices){
    const {p,f}=m,{twin}=links(m),n=normals(m);
    const used=new Uint8Array(f.length/3),v=new Float64Array(3);
    function score(a,b,c,i){
      const s=vector(p,a,b,c,v);
      if(!s||dot(v,0,n,i)<(1-1e-12)*s)return 0;
      return s/(len2(p,a,b)+len2(p,b,c)+len2(p,c,a));
    }
    let flips=0;
    for(let e=0;e<f.length;e++){
      const t=twin[e];
      if(t<=e)continue;
      const i=base(e),j=base(t);
      if(used[i/3]||used[j/3]||dot(n,i,n,j)<1-1e-13)continue;
      const a=f[e],b=f[next(e)],c=f[next(next(e))],d=f[next(next(t))];
      if(c<oldVertices&&d<oldVertices)continue;
      const before=Math.min(score(a,b,c,i),score(b,a,d,i));
      const after=Math.min(score(c,d,b,i),score(d,c,a,i));
      if(after<=before*1.01)continue;
      f[i]=c;f[i+1]=d;f[i+2]=b;f[j]=d;f[j+1]=c;f[j+2]=a;
      used[i/3]=used[j/3]=1;
      flips++;
    }
    return flips;
  }

  function run(a,op,{angle=5,minEdge=1}={}){
    if(!a.f.length)throw Error('Open a triangle mesh first.');
    const adaptive=op==='adaptive';
    if(adaptive&&(!Number.isFinite(angle)||angle<=0||angle>=180||
       !Number.isFinite(minEdge)||minEdge<0))throw Error('Use a detail angle between 0 and 180° and a nonnegative split threshold.');
    budget(a.f.length/3*(adaptive?1:4));
    const {report:old,twin}=links(a);
    old.crossings=Crossings.check(a).crossings;
    if(old.crossings)throw Error('Resolve existing triangle crossings before subdividing or remeshing.');
    const n=normals(a),planInfo=plan(a,twin,n,adaptive,angle,minEdge);
    const m=split(a,n,planInfo);
    const flips=adaptive&&planInfo.added?improve(m,a.p.length/3):0;
    const now=Surgery.audit(m);
    now.crossings=Crossings.check(m).crossings;
    if(now.boundary!==old.boundary+planInfo.boundarySplits||now.components!==old.components||
       now.nonmanifold||now.inconsistent||now.degenerate||now.crossings)
      throw Error('The refined mesh failed an edge or crossing check. No changes applied.');
    m.box=bounds(m);
    return {m,info:{old,now,added:planInfo.added,boundarySplits:planInfo.boundarySplits,flips}};
  }
  return {run};
})();
