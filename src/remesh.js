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

  function split({p:src,f:tri,mat,patch,normals:corner},normal,{mid,added,faces}){
    // Do not round new assembly midpoints back to float32. A separately
    // refined contact cylinder can otherwise cut into the untouched part.
    const Positions=mat||patch||src instanceof Float64Array?Float64Array:Float32Array;
    const p=new Positions(src.length+3*added),f=new Uint32Array(3*faces);
    const out={p,f};
    if(mat)out.mat=new Uint32Array(faces);
    if(patch)out.patch=new Uint32Array(faces);
    if(corner)out.normals=new Float32Array(3*f.length);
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
    // Midpoints share a position across faces but may have different shading
    // on each side. Interpolate the source triangle's own corner normals.
    function shade(id,offset){
      let i=source;
      while(i<source+3&&tri[i]!==id&&mid[i]!==id)i++;
      if(i===source+3)throw Error('Missing parent corner.');
      const a=3*i,b=3*next(i),dest=out.normals;
      if(tri[i]===id){
        for(let k=0;k<3;k++)dest[offset+k]=corner[a+k];
      }else{
        const x=corner[a]+corner[b],y=corner[a+1]+corner[b+1],z=corner[a+2]+corner[b+2];
        const len=Math.hypot(x,y,z);
        if(len>1e-10){
          dest[offset]=x/len;dest[offset+1]=y/len;dest[offset+2]=z/len;
        }else for(let k=0;k<3;k++)dest[offset+k]=normal[source+k];
      }
    }
    function emit(a,b,c){
      const size=vector(p,a,b,c,v);
      if(!size||dot(v,0,normal,source)<.99999*size)
        throw Error('A split would distort a triangle at this coordinate precision. Center the scan or use a coarser mesh.');
      if(mat)out.mat[write/3]=mat[source/3];
      if(patch)out.patch[write/3]=patch[source/3];
      if(corner){shade(a,3*write);shade(b,3*write+3);shade(c,3*write+6)}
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
    return out;
  }

  // Consider disjoint pairs only. A new diagonal must lie in a convex,
  // coplanar quad and improve the worse triangle's normalized area. Neither
  // the common edge of a crease nor any boundary is a candidate.
  function improve(m,oldVertices){
    const {p,f,mat,patch,normals:corner}=m,{twin}=links(m),n=normals(m);
    const used=new Uint8Array(f.length/3),v=new Float64Array(3);
    const scratch=corner?new Float32Array(18):null;
    function match(a,b){
      for(let k=0;k<3;k++)if(corner[3*a+k]!==corner[3*b+k])return false;
      return true;
    }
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
      // Flipping between different labels moves their border. Never move
      // the material, CAD face or hard normal seam even on a flat region.
      if((mat&&mat[i/3]!==mat[j/3])||(patch&&patch[i/3]!==patch[j/3]))continue;
      if(corner&&(!match(e,next(t))||!match(next(e),t)))continue;
      const a=f[e],b=f[next(e)],c=f[next(next(e))],d=f[next(next(t))];
      if(c<oldVertices&&d<oldVertices)continue;
      const before=Math.min(score(a,b,c,i),score(b,a,d,i));
      const after=Math.min(score(c,d,b,i),score(d,c,a,i));
      if(after<=before*1.01)continue;
      if(corner){
        const C=next(next(e)),D=next(next(t));
        let k=0;
        for(const id of [C,D,next(e),D,C,e]){
          scratch[k++]=corner[3*id];scratch[k++]=corner[3*id+1];scratch[k++]=corner[3*id+2];
        }
        corner.set(scratch.subarray(0,9),3*i);corner.set(scratch.subarray(9),3*j);
      }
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
    for(const key of ['mat','patch']){
      if(a[key]!=null&&(!(a[key] instanceof Uint32Array)||a[key].length*3!==a.f.length))
        throw Error('Expected one '+key+' ID per triangle.');
    }
    if(a.normals!=null){
      const n=a.normals;
      if(!(n instanceof Float32Array)||n.length!==3*a.f.length)
        throw Error('Expected one XYZ normal per corner.');
      for(let i=0;i<n.length;i+=3){
        const len=Math.hypot(n[i],n[i+1],n[i+2]);
        if(!Number.isFinite(len)||!len)throw Error('Invalid corner normal.');
      }
    }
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
