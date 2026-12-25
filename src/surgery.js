// Mesh operations in model coordinates. No input buffers are mutated.
const Surgery = (() => {
  "use strict";

  function validate({p, f}) {
    const n = p.length / 3;
    if (!n || p.length % 3 || f.length % 3) throw Error("Invalid scan buffers.");
    for (let i=0; i<p.length; i++)
      if (!Number.isFinite(p[i])) throw Error("Nonfinite scan coordinate.");
    for (let i=0; i<f.length; i++)
      if (!(f[i] >= 0 && f[i] < n && Number.isInteger(f[i])))
        throw Error("Invalid triangle index.");
    return n;
  }

  function flat(p, a, b, c) {
    a*=3; b*=3; c*=3;
    const x=p[b]-p[a], y=p[b+1]-p[a+1], z=p[b+2]-p[a+2];
    const u=p[c]-p[a], v=p[c+1]-p[a+1], w=p[c+2]-p[a+2];
    return x*v===y*u && y*w===z*v && z*u===x*w;
  }

  function grow(array, needed) {
    if (array.length >= needed) return array;
    const next = new array.constructor(Math.max(needed, Math.ceil(array.length * 1.5)));
    next.set(array);
    return next;
  }

  // Only referenced vertices survive a face edit. Use separate source and output
  // for user buffers. After clipping, the temporary vertex buffer can be reused.
  function pack(p, f, vertexCount, indexCount, reuse) {
    if (!indexCount) throw Error("The edit would leave no triangles.");
    const map = new Uint32Array(vertexCount);
    let count=0;
    for (let i=0; i<indexCount; i++)
      if (!map[f[i]]) { map[f[i]]=1; count++; }
    const out = reuse ? p : new Float32Array(count*3);
    let j=0;
    for (let i=0; i<vertexCount; i++) {
      if (!map[i]) continue;
      map[i]=j;
      out[3*j]=p[3*i]; out[3*j+1]=p[3*i+1]; out[3*j+2]=p[3*i+2];
      j++;
    }
    for (let i=0; i<indexCount; i++) f[i]=map[f[i]];
    return {p:out.length===3*count ? out : out.slice(0,3*count),
            f:f.length===indexCount ? f : f.slice(0,indexCount)};
  }

  function filterFaces({p,f}, keep) {
    const result = new Uint32Array(f.length);
    let j=0;
    for (let i=0; i<f.length; i+=3) {
      if (!keep(i/3,f[i],f[i+1],f[i+2])) continue;
      result[j++]=f[i]; result[j++]=f[i+1]; result[j++]=f[i+2];
    }
    return pack(p,result,p.length/3,j,false);
  }

  function mirror(mesh, axis, offsetMm, side) {
    const n=validate(mesh), {p,f}=mesh;
    if (![0,1,2].includes(axis) || ![1,-1].includes(side))
      throw Error("Choose an axis and the side to keep.");
    // Quantize the plane once to the same precision as the scan and exported seam.
    const plane=Math.fround(offsetMm);
    if (!Number.isFinite(plane)) throw Error("Enter a finite plane position.");
    let low=Infinity, high=-Infinity;
    for(let i=axis; i<p.length; i+=3) {
      if(p[i]<low) low=p[i];
      if(p[i]>high) high=p[i];
    }
    if (f.length && (plane<low || plane>high))
      throw Error("Place the mirror plane within the scan bounds.");
    const u=(axis+1)%3, v=(axis+2)%3;
    let positions = new Float32Array(p.length), indices = new Uint32Array(f.length);
    let nv=0, ni=0;
    const seam=new Map(), original=new Int32Array(n).fill(-1);
    function append(a,b,c) {
      positions=grow(positions,3*nv+3);
      positions[3*nv+axis]=a; positions[3*nv+u]=b; positions[3*nv+v]=c;
      return nv++;
    }
    // Shared endpoints are keyed by the exact exported float coordinates. This
    // also joins seam vertices when a file has separate indices per patch.
    function shared(b,c) {
      b=Math.fround(b); c=Math.fround(c);
      const key=b+"|"+c;
      let j=seam.get(key);
      if (j===undefined) { j=append(plane,b,c); seam.set(key,j); }
      return j;
    }
    function retain(i) {
      if (original[i]!==-1) return original[i];
      const a=p[3*i+axis], b=p[3*i+u], c=p[3*i+v];
      const reflected=Math.fround(plane+(plane-a));
      if (!Number.isFinite(reflected)) throw Error("Reflected coordinate exceeds the supported range.");
      if (a===plane || reflected===plane) return original[i]=shared(b,c);
      // Every retained off-plane vertex is immediately followed by its mirror.
      const j=append(a,b,c);
      append(reflected,b,c);
      return original[i]=j;
    }
    if (!f.length) {
      for(let i=0; i<n; i++) if (side*(p[3*i+axis]-plane)>=0) retain(i);
      if (!nv) throw Error("No points remain on the selected side.");
      return {p:positions.slice(0,3*nv), f:indices};
    }
    function crossing(i,j) {
      // Stable interpolation order for a shared edge traversed in either direction.
      if (i>j) { const tmp=i; i=j; j=tmp; }
      const a=3*i, b=3*j;
      const t=(plane-p[a+axis])/(p[b+axis]-p[a+axis]);
      return shared(p[a+u]+t*(p[b+u]-p[a+u]), p[a+v]+t*(p[b+v]-p[a+v]));
    }
    function mate(j) { return positions[3*j+axis]===plane ? j : j+1; }
    const poly=new Uint32Array(4);
    for (let k=0; k<f.length; k+=3) {
      const a=f[k], b=f[k+1], c=f[k+2];
      // Skip whole faces in the plane, including preexisting cut caps.
      if (side*(p[3*a+axis]-plane)<=0 && side*(p[3*b+axis]-plane)<=0 &&
          side*(p[3*c+axis]-plane)<=0) continue;
      if (flat(p,a,b,c)) continue;
      let len=0, prev=c, before=side*(p[3*c+axis]-plane);
      for (let h=k; h<k+3; h++) {
        const cur=f[h], here=side*(p[3*cur+axis]-plane);
        if ((here<0 && before>0) || (here>0 && before<0))
          poly[len++]=crossing(prev,cur);
        if (here>=0) poly[len++]=retain(cur);
        prev=cur; before=here;
      }
      for (let j=2; j<len; j++) {
        const x=poly[0], y=poly[j-1], z=poly[j];
        const xx=mate(x), yy=mate(y), zz=mate(z);
        if ((x===xx && y===yy && z===zz) ||
            flat(positions,x,y,z) || flat(positions,xx,yy,zz)) continue;
        indices=grow(indices,ni+6);
        indices[ni++]=x; indices[ni++]=y; indices[ni++]=z;
        indices[ni++]=xx; indices[ni++]=zz; indices[ni++]=yy;
      }
    }
    return pack(positions,indices,nv,ni,true);
  }

  // Negative root values encode component size. Nonroots hold parent+1 and
  // zero marks a zero-area face, which does not participate in topology.
  function find(parent,x) {
    let root=x;
    while (parent[root]>0) root=parent[root]-1;
    while (root!==x) {
      const next=parent[x]-1;
      parent[x]=root+1;
      x=next;
    }
    return root;
  }

  function topology(mesh, keepLargest, onEdge, onPair) {
    validate(mesh);
    const {p,f}=mesh, report={boundary:0, nonmanifold:0, degenerate:0, components:0, inconsistent:0};
    if (!f.length) {
      if (keepLargest) throw Error("Keeping the largest shell requires a triangle mesh.");
      return report;
    }
    const parent=new Int32Array(f.length/3);
    // Open-address table. The first incidence points back into the index buffer,
    // so no per-edge objects or long string keys are required for large scans.
    const size=2**Math.ceil(Math.log2(f.length*4/3)), mask=size-1;
    if (size>0x40000000) throw Error("Too many triangles for a topology check.");
    const first=new Uint32Array(size), state=new Uint8Array(size);
    for(let i=0; i<f.length; i+=3) {
      const face=i/3;
      if (flat(p,f[i],f[i+1],f[i+2])) {
        report.degenerate++;
        if(onEdge) onEdge(i,0);
        continue;
      }
      parent[face]=-1;
      report.components++;
      for (let e=i; e<i+3; e++) {
        const a=f[e], b=f[e===i+2 ? i : e+1];
        const lo=Math.min(a,b), hi=Math.max(a,b);
        let hash=Math.imul(lo,0x9e3779b1)^Math.imul(hi,0x85ebca77);
        hash=Math.imul(hash^(hash>>>16),0x7feb352d);
        let slot=(hash^(hash>>>15)) & mask;
        for(;;slot=(slot+1)&mask) {
          const prev=first[slot]-1;
          if (prev<0) {
            first[slot]=e+1;
            state[slot]=1;
            report.boundary++;
            break;
          }
          const u=f[prev], v=f[prev%3===2 ? prev-2 : prev+1];
          if (!((a===u && b===v) || (a===v && b===u))) continue;
          // States 1,2,3 hold saturated incidence counts, 4 is two faces
          // traversing the edge in the same direction (a winding conflict).
          if (state[slot]===1) {
            report.boundary--;
            state[slot]=a===u ? 4 : 2;
            if (a===u) report.inconsistent++;
            // Remeshing uses these oppositely oriented half-edges only after
            // the whole mesh has passed the incidence and winding checks.
            else if(onPair) onPair(prev,e);
          } else if (state[slot]!==3) {
            report.nonmanifold++;
            if (state[slot]===4) report.inconsistent--;
            state[slot]=3;
          }
          let r=find(parent,face), s=find(parent,Math.floor(prev/3));
          if (r!==s) {
            if (parent[r]>parent[s]) { const tmp=r; r=s; s=tmp; }
            parent[r]+=parent[s]; parent[s]=r+1;
            report.components--;
          }
          break;
        }
      }
    }
    // Optional boundary tool hook. Send the first directed edge index for
    // each unusual edge. State 0 above denotes a whole ignored triangle.
    if(onEdge) for(let i=0;i<size;i++)
      if(state[i] && state[i]!==2) onEdge(first[i]-1,state[i]);
    if (!keepLargest) return report;
    let root=-1, best=0;
    for(let i=0; i<parent.length; i++) {
      if (-parent[i]>best) { best=-parent[i]; root=i; }
    }
    if (root<0) throw Error("No nondegenerate triangles were found.");
    return filterFaces(mesh, i => parent[i]!==0 && find(parent,i)===root);
  }

  // Statistical outlier removal using the global mean and standard deviation
  // of each vertex's mean distance to its eight nearest other samples.
  function clean(mesh, k=2) {
    const n=validate(mesh), {p,f}=mesh;
    if (!Number.isFinite(k) || k<0) throw Error("Enter a nonnegative outlier threshold.");
    if (n<=3) return {p:p.slice(), f:f.slice()};
    const ids=new Uint32Array(n), split=new Float32Array(n), axis=new Uint8Array(n);
    for (let i=0; i<n; i++) ids[i]=i;
    const leaf=12;
    // A median split on the longest side keeps flat scans and lines efficient.
    function build(l,h) {
      if (h-l<=leaf) return;
      let minX=Infinity, maxX=-Infinity, minY=Infinity, maxY=-Infinity, minZ=Infinity, maxZ=-Infinity;
      for(let i=l; i<h; i++) {
        const j=ids[i]*3, x=p[j], y=p[j+1], z=p[j+2];
        if (x<minX) minX=x; if(x>maxX) maxX=x;
        if (y<minY) minY=y; if(y>maxY) maxY=y;
        if (z<minZ) minZ=z; if(z>maxZ) maxZ=z;
      }
      const dx=maxX-minX, dy=maxY-minY, dz=maxZ-minZ;
      const a=dx>=dy && dx>=dz ? 0 : dy>=dz ? 1 : 2;
      const m=(l+h)>>>1;
      let left=l, right=h-1;
      while(left<right) {
        const pivot=p[3*ids[(left+right)>>>1]+a];
        let i=left, j=right;
        while (i<=j) {
          while (p[3*ids[i]+a]<pivot) i++;
          while (p[3*ids[j]+a]>pivot) j--;
          if (i<=j) { const tmp=ids[i]; ids[i++]=ids[j]; ids[j--]=tmp; }
        }
        if (m<=j) right=j;
        else if (m>=i) left=i;
        else break;
      }
      split[m]=p[3*ids[m]+a]; axis[m]=a;
      build(l,m); build(m,h);
    }
    build(0,n);
    const count=Math.min(8,(n-1)>>>1);
    const near=new Float64Array(count), distances=new Float64Array(n);
    function visit(l,h,q) {
      if (h-l<=leaf) {
        const x=p[q], y=p[q+1], z=p[q+2];
        for (let i=l; i<h; i++) {
          const j=3*ids[i];
          if (j===q) continue;
          const dx=x-p[j], dy=y-p[j+1], dz=z-p[j+2];
          const ds=dx*dx+dy*dy+dz*dz;
          if (ds>=near[count-1]) continue;
          let pos=count-1;
          while (pos>0 && ds<near[pos-1]) {
            near[pos]=near[pos-1]; pos--;
          }
          near[pos]=ds;
        }
        return;
      }
      const m=(l+h)>>>1, d=p[q+axis[m]]-split[m];
      if (d<0) {
        visit(l,m,q);
        if (d*d<near[count-1]) visit(m,h,q);
      } else {
        visit(m,h,q);
        if (d*d<near[count-1]) visit(l,m,q);
      }
    }
    let mean=0, m2=0;
    for (let i=0; i<n; i++) {
      // Query in leaf order to reuse cache lines.
      const j=ids[i];
      near.fill(Infinity);
      visit(0,n,3*j);
      let sum=0;
      for(let b=0; b<count; b++) sum+=Math.sqrt(near[b]);
      const dist=distances[j]=sum/count, delta=dist-mean;
      mean+=delta/(i+1);
      m2+=delta*(dist-mean);
    }
    const cutoff=mean + k*Math.sqrt(Math.max(0,m2)/(n-1));
    if (f.length)
      return filterFaces(mesh, (_,a,b,c) => distances[a]<=cutoff && distances[b]<=cutoff && distances[c]<=cutoff);
    let kept=0;
    for(let i=0; i<n; i++) if (distances[i]<=cutoff) kept++;
    if (!kept) throw Error("No points would remain after cleaning.");
    const out=new Float32Array(kept*3);
    let j=0;
    for(let i=0; i<n; i++) {
      if (distances[i]>cutoff) continue;
      out[j++]=p[3*i]; out[j++]=p[3*i+1]; out[j++]=p[3*i+2];
    }
    return {p:out, f:new Uint32Array(0)};
  }

  return {mirror, clean, largest:mesh=>topology(mesh,true), audit:(mesh,onEdge,onPair)=>topology(mesh,false,typeof onEdge==='function'?onEdge:null,typeof onPair==='function'?onPair:null)};
})();
