// Rigid point registration, in millimeters. No scale or reflection is fitted.
// R is row-major; apply R*p + t to the moving scan, leaving the fixed scan alone.
const Registration = (() => {
  'use strict';
  const I = [1,0,0,0,1,0,0,0,1];
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const mul = (R,[x,y,z]) => [
    R[0]*x+R[1]*y+R[2]*z, R[3]*x+R[4]*y+R[5]*z, R[6]*x+R[7]*y+R[8]*z
  ];
  const det = m => m[0]*(m[4]*m[8]-m[5]*m[7])-m[1]*(m[3]*m[8]-m[5]*m[6])+m[2]*(m[3]*m[7]-m[4]*m[6]);

  // Jacobi diagonalization for small symmetric 3x3 and 4x4 matrices.
  function eigen(a,n) {
    const v = new Array(n*n).fill(0);
    for (let i=0;i<n;i++) v[i*n+i]=1;
    const tolerance = Math.max(...a.map(Math.abs))*1e-15;
    for (let it=0;it<80;it++) {
      let m=0,p=0,q=1;
      for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) {
        const b = Math.abs(a[i*n+j]);
        if (b>m) { m=b;p=i;q=j; }
      }
      if (m<=tolerance) break;
      const u=a[p*n+p],w=a[q*n+q],h=a[p*n+q];
      const theta = Math.atan2(2*h,w-u)/2, c=Math.cos(theta),s=Math.sin(theta);
      for (let i=0;i<n;i++) {
        if (i!==p && i!==q) {
          const x=a[i*n+p],y=a[i*n+q];
          a[i*n+p]=a[p*n+i]=c*x-s*y;
          a[i*n+q]=a[q*n+i]=s*x+c*y;
        }
        const x=v[i*n+p],y=v[i*n+q];
        v[i*n+p]=c*x-s*y;
        v[i*n+q]=s*x+c*y;
      }
      a[p*n+p] = c*c*u-2*c*s*h+s*s*w;
      a[q*n+q] = s*s*u+2*c*s*h+c*c*w;
      a[p*n+q]=a[q*n+p]=0;
    }
    return Array.from({length:n},(_,i)=>({
      value:a[i*n+i], axis:Array.from({length:n},(_,j)=>v[j*n+i])
    })).sort((x,y)=>y.value-x.value);
  }

  // Horn absolute orientation. Exclude matches above the trimming threshold.
  function fit(a,b,n,d2=null,limit=Infinity) {
    let ax=0,ay=0,az=0,bx=0,by=0,bz=0,k=0;
    for (let j=0,i=0;j<n;j++,i+=3) {
      if (d2 && d2[j]>limit) continue;
      ax+=a[i];ay+=a[i+1];az+=a[i+2];bx+=b[i];by+=b[i+1];bz+=b[i+2];k++;
    }
    if (k<3) return null;
    ax/=k;ay/=k;az/=k;bx/=k;by/=k;bz/=k;
    let xx=0,xy=0,xz=0,yx=0,yy=0,yz=0,zx=0,zy=0,zz=0;
    for (let j=0,i=0;j<n;j++,i+=3) {
      if (d2 && d2[j]>limit) continue;
      const x=a[i]-ax,y=a[i+1]-ay,z=a[i+2]-az,u=b[i]-bx,v=b[i+1]-by,w=b[i+2]-bz;
      xx+=x*u;xy+=x*v;xz+=x*w;yx+=y*u;yy+=y*v;yz+=y*w;zx+=z*u;zy+=z*v;zz+=z*w;
    }
    const eig=eigen([
      xx+yy+zz, yz-zy, zx-xz, xy-yx,
      yz-zy, xx-yy-zz, xy+yx, xz+zx,
      zx-xz, xy+yx, yy-xx-zz, yz+zy,
      xy-yx, xz+zx, yz+zy, zz-xx-yy
    ],4);
    // A collinear point set does not determine rotation around its line.
    if (!(eig[0].value-eig[1].value>1e-10*Math.abs(eig[0].value))) return null;
    const [w,x,y,z]=eig[0].axis;
    const R=[
      1-2*(y*y+z*z), 2*(x*y-w*z), 2*(x*z+w*y),
      2*(x*y+w*z), 1-2*(x*x+z*z), 2*(y*z-w*x),
      2*(x*z-w*y), 2*(y*z+w*x), 1-2*(x*x+y*y)
    ];
    return {R,t:sub([bx,by,bz],mul(R,[ax,ay,az]))};
  }

  function pairs(movingPts,fixedPts) {
    if (!Array.isArray(movingPts) || !Array.isArray(fixedPts) ||
        movingPts.length!==fixedPts.length || movingPts.length<3)
      throw Error('Pick at least three matching pairs in the same order on both scans.');
    function flatten(pts) {
      const flat=new Float64Array(pts.length*3);
      pts.forEach((v,i)=>{
        if (!v || v.length!==3 || !Number.isFinite(v[0]) || !Number.isFinite(v[1]) || !Number.isFinite(v[2]))
          throw Error('Each landmark needs three finite coordinates.');
        flat.set(v,i*3);
      });
      return flat;
    }
    const result=fit(flatten(movingPts),flatten(fixedPts),movingPts.length);
    if (!result) throw Error('Pick distinct landmarks spread across the part, away from a straight line.');
    let error=0;
    for (let i=0;i<movingPts.length;i++) {
      const d=sub(mul(result.R,movingPts[i]),sub(fixedPts[i],result.t));
      error+=dot(d,d);
    }
    return {...result,rms:Math.sqrt(error/movingPts.length)};
  }

  // Stratify across the whole file. Repeatable, even when scans are ordered by frame.
  function sample(p,cap) {
    const n=p.length/3;
    if (n<=cap) return p;
    const a=new Float64Array(3*cap);
    let seed=0x1bd11bda;
    for (let j=0,i=0;j<cap;j++,i+=3) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const k=3*Math.floor((j+seed/4294967296)*n/cap);
      a[i]=p[k];a[i+1]=p[k+1];a[i+2]=p[k+2];
    }
    return a;
  }

  // PCA frame. One additional pass rejects very distant scan debris in the initializer.
  function frame(p,initial=null) {
    const q=initial?initial.center:[0,0,0],cut=initial?16*initial.r2:Infinity;
    let x=0,y=0,z=0,n=0;
    for (let i=0;i<p.length;i+=3) {
      const a=p[i],b=p[i+1],c=p[i+2];
      if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c))
        throw Error('Remove invalid XYZ values before registration.');
      if (initial && (a-q[0])**2+(b-q[1])**2+(c-q[2])**2>cut) continue;
      x+=a;y+=b;z+=c;n++;
    }
    if (n<3) throw Error('Each scan needs at least three points.');
    x/=n;y/=n;z/=n;
    let xx=0,yy=0,zz=0,xy=0,xz=0,yz=0,maxRadiusSquared=0;
    for (let i=0;i<p.length;i+=3) {
      if (initial && (p[i]-q[0])**2+(p[i+1]-q[1])**2+(p[i+2]-q[2])**2>cut) continue;
      const a=p[i]-x,b=p[i+1]-y,c=p[i+2]-z;
      xx+=a*a;yy+=b*b;zz+=c*c;xy+=a*b;xz+=a*c;yz+=b*c;
      maxRadiusSquared=Math.max(maxRadiusSquared,a*a+b*b+c*c);
    }
    const r2=(xx+yy+zz)/n,center=[x,y,z];
    if (!initial && maxRadiusSquared>16*r2) return frame(p,{center,r2});
    const e=eigen([xx,xy,xz,xy,yy,yz,xz,yz,zz],3);
    if (!(e[1].value>e[0].value*1e-10)) throw Error('Registration needs points distributed over a surface, not a single line.');
    return {center,radius:Math.sqrt(r2),axes:e.map(v=>v.axis)};
  }

  function starts(a,b) {
    const out=[{R:I,t:[0,0,0]}];
    function centered(R) { out.push({R,t:sub(b.center,mul(R,a.center))}); }
    centered(I);
    // PCA signs are arbitrary. Also test permutations for scans with swapped axes.
    for (const perm of [[0,1,2],[1,2,0],[2,0,1],[0,2,1],[1,0,2],[2,1,0]]) {
      for (let mask=0;mask<8;mask++) {
        const R=new Array(9).fill(0);
        for (let k=0;k<3;k++) for (let i=0;i<3;i++) for (let j=0;j<3;j++)
          R[i*3+j]+=((mask>>k)&1?-1:1)*b.axes[perm[k]][i]*a.axes[k][j];
        if (det(R)>0) centered(R);
      }
    }
    return out;
  }

  // Balanced kd tree over fixed vertices. Exact nearest neighbor on this sample.
  function makeSearch(p,collect=null) {
    const indices=new Uint32Array(p.length/3);
    for (let i=0;i<indices.length;i++) indices[i]=3*i;
    function swap(i,j) { const x=indices[i];indices[i]=indices[j];indices[j]=x; }
    function select(l,h,k,d) {
      let steps=0;
      while (h-l>1) {
        if (++steps>64) { indices.subarray(l,h).sort((a,b)=>p[a+d]-p[b+d]); return; }
        const a=p[indices[l]+d],b=p[indices[(l+h)>>1]+d],c=p[indices[h-1]+d];
        const pivot=Math.max(Math.min(a,b),Math.min(Math.max(a,b),c));
        let i=l,j=l,end=h;
        while (j<end) {
          const v=p[indices[j]+d];
          if (v<pivot) swap(i++,j++);
          else if (v>pivot) swap(j,--end);
          else j++;
        }
        if (k<i) h=i;
        else if (k>=end) l=end;
        else break;
      }
    }
    function build(lo,hi) {
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
      for (let i=lo;i<hi;i++) {
        const j=indices[i],x=p[j],y=p[j+1],z=p[j+2];
        x0=Math.min(x0,x);y0=Math.min(y0,y);z0=Math.min(z0,z);
        x1=Math.max(x1,x);y1=Math.max(y1,y);z1=Math.max(z1,z);
      }
      const n={lo,hi,x0,y0,z0,x1,y1,z1,left:null,right:null,axis:0,split:0};
      const dx=x1-x0,dy=y1-y0,dz=z1-z0,w=Math.max(dx,dy,dz);
      if (hi-lo>16 && w>0) {
        const mid=(lo+hi)>>1;
        n.axis=dx===w?0:dy===w?1:2;
        select(lo,hi,mid,n.axis);
        n.split=p[indices[mid]+n.axis];
        n.left=build(lo,mid);n.right=build(mid,hi);
      }
      return n;
    }
    const root=build(0,indices.length);
    let best,id;
    function visit(n,x,y,z) {
      const dx=Math.max(n.x0-x,0,x-n.x1),dy=Math.max(n.y0-y,0,y-n.y1),dz=Math.max(n.z0-z,0,z-n.z1);
      if (dx*dx+dy*dy+dz*dz>best || best===0) return;
      if (n.left) {
        const leftFirst=(n.axis===0?x:n.axis===1?y:z)<n.split;
        visit(leftFirst?n.left:n.right,x,y,z);
        visit(leftFirst?n.right:n.left,x,y,z);
      } else {
        for (let i=n.lo;i<n.hi;i++) {
          const k=indices[i],a=p[k]-x,b=p[k+1]-y,c=p[k+2]-z,d=a*a+b*b+c*c;
          if (d<=best) {
            if(collect)best=collect(k/3,d);
            else{best=d;id=k}
          }
        }
      }
    }
    return function nearest(x,y,z,boundSquared) {
      id=-1;best=boundSquared;
      visit(root,x,y,z);
      return id;
    };
  }

  function icp(movingMesh,fixedMesh,{distance=3,iterations=30,auto=false}={}) {
    if (!Number.isFinite(distance) || distance<=0) throw Error('Enter a positive matching distance in millimeters.');
    if (!Number.isInteger(iterations) || iterations<1 || iterations>500) throw Error('Use between 1 and 500 ICP iterations.');
    for (const mesh of [movingMesh,fixedMesh])
      if (!mesh || !mesh.p || mesh.p.length<9 || mesh.p.length%3!==0)
        throw Error('Each scan needs at least three XYZ vertices.');
    const a=frame(movingMesh.p), b=frame(fixedMesh.p);
    const p=sample(movingMesh.p,12000), q=sample(fixedMesh.p,750000);
    const nearest=makeSearch(q),scale=Math.min(a.radius,b.radius);
    const matchA=new Float64Array(p.length),matchB=new Float64Array(p.length);
    const d2=new Float64Array(p.length/3),sorted=new Float64Array(d2.length);
    const eps2=(1e-8*scale)**2;

    // Score missing matches as full losses and saturate large residuals, so a small
    // accidental contact cannot win on RMS alone. Keep the best pose at each scale.
    function refine(start,src,gate,steps) {
      const n=src.length/3, gate2=gate*gate;
      const minCount=Math.min(n,Math.max(3,Math.ceil(n*0.05)));
      const sigma2=Math.min(0.18*scale,Math.max(0.02*scale,0.35*distance))**2;
      let pose=start,best=null,it=0;
      for (;it<=steps;it++) {
        const {R,t}=pose;
        let count=0,error=0,quality=0;
        for (let i=0;i<src.length;i+=3) {
          const u=src[i],v=src[i+1],w=src[i+2];
          const x=R[0]*u+R[1]*v+R[2]*w+t[0];
          const y=R[3]*u+R[4]*v+R[5]*w+t[1];
          const z=R[6]*u+R[7]*v+R[8]*w+t[2];
          const h=nearest(x,y,z,gate2);
          if (h<0) continue;
          const j=3*count;
          matchA[j]=u;matchA[j+1]=v;matchA[j+2]=w;
          matchB[j]=q[h];matchB[j+1]=q[h+1];matchB[j+2]=q[h+2];
          const r=(x-q[h])**2+(y-q[h+1])**2+(z-q[h+2])**2;
          error+=r;quality+=sigma2/(r+sigma2);
          sorted[count]=d2[count]=r;count++;
        }
        if (count<minCount) break;
        const residuals=sorted.subarray(0,count).sort();
        // Trim the longest 15% of accepted correspondences and extreme outliers.
        const limit=Math.max(residuals[Math.min(count-1,2)], Math.min(
          residuals[Math.ceil(0.85*count)-1], 9*residuals[count>>1]+eps2
        ));
        const next=fit(matchA,matchB,count,d2,limit);
        if (!next) break;
        if (!best || quality>best.quality) best={R,t,quality,count,fraction:count/n,rms:Math.sqrt(error/count)};
        if (it===steps) break;
        const shift=sub(sub(mul(next.R,a.center),mul(R,a.center)),sub(t,next.t));
        let movement=dot(shift,shift);
        for (let i=0;i<9;i++) movement+=((R[i]-next.R[i])*scale)**2;
        if (movement<=eps2) break;
        pose=next;
      }
      if (best) best.iterations=it;
      return best;
    }
    const identity={R:I,t:[0,0,0]};
    let candidates=[identity];
    if (auto) {
      const coarse=sample(p,540),medium=sample(p,2100);
      const rank=(list,src,gate,steps)=>list.map(s=>refine(s,src,gate,steps))
        .filter(Boolean).sort((x,y)=>y.quality-x.quality);
      const rough=rank(starts(a,b),coarse,Math.max(distance,0.65*scale),7);
      const fine=rank([identity,...rough.slice(0,5)],medium,Math.max(distance,0.22*scale),12);
      candidates=[identity,...fine.slice(0,3)];
    }
    let winner=null;
    for (const candidate of candidates) {
      const result=refine(candidate,p,distance,iterations);
      if (result && (!winner || result.quality>winner.quality)) winner=result;
      if (winner && winner.rms<scale*1e-8 && winner.fraction===1) break;
    }
    if (!winner) throw Error('Too few usable matches. Pick landmarks first, check scan overlap or increase the matching distance.');
    const {R,t,rms,count,fraction,iterations:used}=winner;
    return {R,t,rms,count,fraction,iterations:used};
  }
  return {pairs,icp,makeSearch,eigen};
})();
