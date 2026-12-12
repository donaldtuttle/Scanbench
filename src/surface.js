// Directed unsigned deviation. Every sampled vertex and optional triangle
// centroid gets equal weight. Neither an area integral nor a Hausdorff bound.
// Distances are to the reference triangles, or to points for a bare cloud.
const Surface = (() => {
  'use strict';
  // The application keeps meshes at single precision. The calculations
  // below use double precision, including products of several coordinates.
  function vertices(m) {
    const p=m && m.p;
    if (!p || !Number.isInteger(p.length) || !p.length || p.length%3)
      throw Error('Surface comparison needs a nonempty set of XYZ vertices.');
    for (let i=0;i<p.length;i++)
      if (!Number.isFinite(p[i]) || Math.abs(p[i])>3.403e38)
        throw Error('Surface comparison needs finite scan coordinates in range.');
    return p;
  }

  function checkFaces(p,f) {
    if (!f) return false;
    if (!Number.isInteger(f.length) || f.length<0 || f.length%3) throw Error('Expected triangular faces.');
    for (let j=0;j<f.length;j++) {
      if (!Number.isInteger(f[j]) || f[j]<0 || 3*f[j]>=p.length)
        throw Error('Face references a missing vertex.');
    }
    return f.length>0;
  }
  function build(mesh) {
    const p=vertices(mesh),f=mesh.f;
    const triangles=checkFaces(p,f);
    const n=(triangles?f.length:p.length)/3;
    const kind=triangles?'triangles':'points';
    // Balanced median tree with implicit child ranges. Only one ID per
    // primitive and one tight box per node remain after construction.
    const leaf=triangles?8:16, cap=2**Math.ceil(Math.log2(Math.ceil(n/leaf)));
    const ids=new Uint32Array(n), Type=p instanceof Float32Array ? Float32Array : Float64Array;
    const boxes=new Type(12*cap);
    let centers=triangles ? new Type(n*3) : p;
    for (let j=0;j<n;j++) {
      ids[j]=j;
      if (triangles) {
        const a=3*f[3*j],b=3*f[3*j+1],c=3*f[3*j+2];
        for (let s=0;s<3;s++) centers[3*j+s]=(p[a+s]+p[b+s]+p[c+s])/3;
      }
    }
    function swap(i,j) { const tmp=ids[i];ids[i]=ids[j];ids[j]=tmp; }
    function split(lo,hi,mid,s) {
      // Three-way partition handles duplicate scan points and coplanar faces.
      for (let k=0;hi-lo>1;k++) {
        if (k>=48) {
          ids.subarray(lo,hi).sort((u,v)=>centers[3*u+s]-centers[3*v+s]);
          return;
        }
        const a=centers[3*ids[lo]+s],b=centers[3*ids[(lo+hi)>>>1]+s],c=centers[3*ids[hi-1]+s];
        const pivot=Math.max(Math.min(a,b),Math.min(Math.max(a,b),c));
        let i=lo,j=lo,r=hi;
        while (j<r) {
          const x=centers[3*ids[j]+s];
          if (x<pivot) swap(i++,j++);
          else if (x>pivot) swap(j,--r);
          else j++;
        }
        if (mid<i) hi=i;
        else if (mid>=r) lo=r;
        else return;
      }
    }
    function node(index,lo,hi) {
      const o=index*6;
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
      const inner=hi-lo>leaf;
      const xyz=inner ? centers : p, full=!inner && triangles;
      for (let j=lo;j<hi;j++) {
        const a=3*ids[j];
        for (let s=0;s<(full?3:1);s++) {
          const i=full?3*f[a+s]:a,x=xyz[i],y=xyz[i+1],z=xyz[i+2];
          x0=Math.min(x0,x);y0=Math.min(y0,y);z0=Math.min(z0,z);
          x1=Math.max(x1,x);y1=Math.max(y1,y);z1=Math.max(z1,z);
        }
      }
      if (inner) {
        const mid=(lo+hi)>>>1,x=x1-x0,y=y1-y0,z=z1-z0;
        split(lo,hi,mid,x>=y && x>=z ? 0 : y>=z ? 1 : 2);
        node(index*2,lo,mid);node(index*2+1,mid,hi);
        const l=2*o,r=l+6;
        for (let j=0;j<3;j++) {
          boxes[o+j]=Math.min(boxes[l+j],boxes[r+j]);
          boxes[o+j+3]=Math.max(boxes[l+j+3],boxes[r+j+3]);
        }
      } else {
        boxes[o]=x0;boxes[o+1]=y0;boxes[o+2]=z0;
        boxes[o+3]=x1;boxes[o+4]=y1;boxes[o+5]=z1;
      }
    }
    node(1,0,n);
    centers=null;

    // Query scratch stays in the tree closure. No temporary objects for
    // individual nodes or triangles in this hot loop.
    let x,y,z,best,bx,by,bz,face,winner;
    function offer(a,b,c,id) {
      const dx=x-a,dy=y-b,dz=z-c,d2=dx*dx+dy*dy+dz*dz;
      if (d2<best || (d2===best && !winner)) {
        bx=a;by=b;bz=c;best=d2;face=id;winner=true;
      }
    }
    function edge(ax,ay,az,bx,by,bz,id) {
      const u=bx-ax,v=by-ay,w=bz-az;
      const t=(x-ax)*u+(y-ay)*v+(z-az)*w;
      if (t<=0) return offer(ax,ay,az,id);
      const len=u*u+v*v+w*w;
      if (t>=len) return offer(bx,by,bz,id);
      const s=t/len;
      offer(ax+s*u,ay+s*v,az+s*w,id);
    }
    function triangle(id) {
      const ai=f[3*id]*3,bi=f[3*id+1]*3,ci=f[3*id+2]*3;
      const ax=p[ai],ay=p[ai+1],az=p[ai+2],bx=p[bi],by=p[bi+1],bz=p[bi+2],cx=p[ci],cy=p[ci+1],cz=p[ci+2];
      if ((x===ax&&y===ay&&z===az)||(x===bx&&y===by&&z===bz)||(x===cx&&y===cy&&z===cz))
        return offer(x,y,z,id);
      const u=bx-ax,v=by-ay,w=bz-az,d=cx-ax,e=cy-ay,g=cz-az;
      const nx=v*g-w*e,ny=w*d-u*g,nz=u*e-v*d;
      const area2=nx*nx+ny*ny+nz*nz;
      const rx=x-ax,ry=y-ay,rz=z-az;
      // Cross products avoid subtracting two similar squared lengths
      // when a triangle is long and thin. Work in barycentric numerators.
      if (area2>0) {
        const s=(ry*g-rz*e)*nx+(rz*d-rx*g)*ny+(rx*e-ry*d)*nz;
        const t=(v*rz-w*ry)*nx+(w*rx-u*rz)*ny+(u*ry-v*rx)*nz;
        if (s>=0 && t>=0 && s+t<=area2) {
          const h=(rx*nx+ry*ny+rz*nz)/area2;
          return offer(x-h*nx,y-h*ny,z-h*nz,id);
        }
      }
      // Includes zero-area triangles, line segments and collapsed vertices.
      edge(ax,ay,az,bx,by,bz,id);
      edge(ax,ay,az,cx,cy,cz,id);
      edge(bx,by,bz,cx,cy,cz,id);
    }
    function box(index) {
      const o=6*index;
      const dx=Math.max(boxes[o]-x,0,x-boxes[o+3]),
            dy=Math.max(boxes[o+1]-y,0,y-boxes[o+4]),
            dz=Math.max(boxes[o+2]-z,0,z-boxes[o+5]);
      return dx*dx+dy*dy+dz*dz;
    }
    function visit(index,lo,hi) {
      if (hi-lo<=leaf) {
        for (let j=lo;j<hi;j++) {
          const id=ids[j];
          if (triangles) triangle(id);
          else offer(p[3*id],p[3*id+1],p[3*id+2],-1);
          if (best===0 && winner) return;
        }
      } else {
        const l=index*2,r=l+1,mid=(lo+hi)>>>1;
        const dl=box(l),dr=box(r);
        if (dl<=dr) {
          if (dl<=best) visit(l,lo,mid);
          if (dr<=best && (best>0 || !winner)) visit(r,mid,hi);
        } else {
          if (dr<=best) visit(r,mid,hi);
          if (dl<=best && (best>0 || !winner)) visit(l,lo,mid);
        }
      }
    }
    // Optional fourth argument is an inclusive squared distance in mm².
    function nearest(a,b,c,maxD2=Infinity) {
      if (!Number.isFinite(a)||!Number.isFinite(b)||!Number.isFinite(c)||
          Math.max(Math.abs(a),Math.abs(b),Math.abs(c))>3.403e38)
        throw Error('Expected a finite query point in scan coordinates.');
      if (!(typeof maxD2==='number' && maxD2>=0)) throw Error('Invalid squared search distance.');
      x=a;y=b;z=c;best=maxD2;winner=false;
      if (box(1)<=best) visit(1,0,n);
      return winner?{x:bx,y:by,z:bz,d2:best,face}:null;
    }
    return {kind,nearest};
  }

  // Type 7 sample quantiles, interpolating between sorted observations.
  function compare(query,reference,{tol=.25,centroids=false}={}) {
    if (!Number.isFinite(tol) || tol<0) throw Error('Enter a nonnegative deviation tolerance in mm.');
    const p=vertices(query),f=query.f,nv=p.length/3;
    const nc=centroids && checkFaces(p,f) ? f.length/3 : 0,n=nv+nc;
    const {kind,nearest}=build(reference);
    const values=new Float32Array(nv),centers=centroids ? new Float32Array(nc) : null;
    let sum=0,sum2=0,ok=0,max=0;
    function sample(arr,j,x,y,z) {
      const q=nearest(x,y,z),d=Math.sqrt(q.d2);
      arr[j]=d;
      if (!Number.isFinite(arr[j])) throw Error('Distance outside display range. Check units.');
      // Match tolerance classification to the exact values available for CSV.
      if (arr[j]<=tol) ok++;
      sum+=d;sum2+=q.d2;max=Math.max(max,d);
    }
    for (let j=0;j<nv;j++) sample(values,j,p[3*j],p[3*j+1],p[3*j+2]);
    // A cap triangulated from the old perimeter may have all its vertices
    // on the original surface. Include independent interior samples if asked.
    for (let j=0;j<nc;j++) {
      const a=3*f[3*j],b=3*f[3*j+1],c=3*f[3*j+2];
      sample(centers,j,(p[a]+p[b]+p[c])/3,(p[a+1]+p[b+1]+p[c+1])/3,(p[a+2]+p[b+2]+p[c+2])/3);
    }
    const sorted=new Float32Array(n);sorted.set(values);
    if (nc) sorted.set(centers,nv);
    sorted.sort();
    function quantile(fraction) {
      const t=(n-1)*fraction,k=Math.floor(t);
      return sorted[k]+(sorted[Math.min(n-1,k+1)]-sorted[k])*(t-k);
    }
    const info={rms:Math.sqrt(sum2/n),mean:sum/n,p50:quantile(.5),p95:quantile(.95),max,within:ok/n,
      n,kind,vertices:nv,centroids:nc};
    return centroids ? {values,centers,info} : {values,info};
  }
  return {build,compare};
})();
