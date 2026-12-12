// R is a row-major orthonormal frame. Coordinates in that frame are R * point + t.
const Orient = (() => {
  'use strict';
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const scale = (v,s) => [v[0]*s,v[1]*s,v[2]*s];
  const length = v => Math.hypot(v[0],v[1],v[2]);
  function unit(v) {
    const n=length(v);
    if (!(n>0)) throw new Error('Choose points farther apart to define the axes.');
    return scale(v,1/n);
  }
  function signed(v) {
    let i=0;
    for(let j=1;j<3;j++) if(Math.abs(v[j])>Math.abs(v[i])) i=j;
    return v[i]<0 ? scale(v,-1) : v;
  }
  const pos = (a,i) => [a[i*3],a[i*3+1],a[i*3+2]];
  function checked(mesh) {
    const a=mesh?.p;
    if (!a || a.length<9 || a.length%3) throw new Error('Need at least three 3D points.');
    for(let i=0;i<a.length;i++) if(!Number.isFinite(a[i])) throw new Error('Invalid XYZ coordinates.');
    return a;
  }

  // Diagonalize a symmetric 3x3 matrix by Jacobi rotations.
  function axes(A) {
    const V=[[1,0,0],[0,1,0],[0,0,1]];
    for(let pass=0;pass<32;pass++) {
      let i=0,j=1;
      if(Math.abs(A[0][2])>Math.abs(A[i][j])) j=2;
      if(Math.abs(A[1][2])>Math.abs(A[i][j])) {i=1;j=2;}
      const a=A[i][i],b=A[j][j],h=A[i][j];
      if(Math.abs(h)<=1e-15*(A[0][0]+A[1][1]+A[2][2])) break;
      const r=(b-a)/(2*h), t=(r>=0?1:-1)/(Math.abs(r)+Math.hypot(1,r));
      const c=1/Math.hypot(t,1),s=t*c,k=3-i-j;
      const u=A[k][i],v=A[k][j];
      A[k][i]=A[i][k]=c*u-s*v;
      A[k][j]=A[j][k]=s*u+c*v;
      A[i][i]=a-t*h; A[j][j]=b+t*h;
      A[i][j]=A[j][i]=0;
      for(let d=0;d<3;d++) {
        const x=V[i][d],y=V[j][d];
        V[i][d]=c*x-s*y; V[j][d]=s*x+c*y;
      }
    }
    const order=[0,1,2].sort((i,j)=>A[j][j]-A[i][i]);
    const [i,j,k]=order;
    if(!(A[j][j]>A[i][i]*1e-12)) throw new Error('Points are coincident or collinear. Choose a wider triangle.');
    const z=signed(unit(V[k])), y=unit(cross(z,signed(V[i]))), x=unit(cross(y,z));
    return {x,y,z};
  }

  // Welford covariance. A test plane restricts the fit to its current inliers.
  function fit(a,plane,tol) {
    let mx=0,my=0,mz=0,xx=0,yy=0,zz=0,xy=0,xz=0,yz=0,n=0;
    for(let i=0;i<a.length;i+=3) {
      const x=a[i],y=a[i+1],z=a[i+2];
      if(plane && Math.abs(x*plane.z[0]+y*plane.z[1]+z*plane.z[2]-plane.d)>tol) continue;
      n++;
      const u=x-mx,v=y-my,w=z-mz;
      mx+=u/n; my+=v/n; mz+=w/n;
      xx+=u*(x-mx); yy+=v*(y-my); zz+=w*(z-mz);
      xy+=u*(y-my); xz+=u*(z-mz); yz+=v*(z-mz);
    }
    if(n<3) throw new Error('Too few points to fit a plane.');
    const frame=axes([[xx,xy,xz],[xy,yy,yz],[xz,yz,zz]]);
    return {...frame,d:dot(frame.z,[mx,my,mz]),n};
  }
  function center(a,{x,y,z,d},ground) {
    let xl=Infinity,xh=-Infinity,yl=Infinity,yh=-Infinity,zl=Infinity;
    for(let i=0;i<a.length;i+=3) {
      const u=a[i],v=a[i+1],w=a[i+2];
      const X=x[0]*u+x[1]*v+x[2]*w, Y=y[0]*u+y[1]*v+y[2]*w;
      xl=Math.min(xl,X); xh=Math.max(xh,X); yl=Math.min(yl,Y); yh=Math.max(yh,Y);
      if(ground) zl=Math.min(zl,z[0]*u+z[1]*v+z[2]*w);
    }
    return {R:[...x,...y,...z],t:[-(xl+xh)/2,-(yl+yh)/2,ground?-zl:-d]};
  }
  function pca(mesh) {
    const a=checked(mesh);
    return center(a,fit(a),true);
  }
  function datum(points) {
    if(!points || points.length<3) throw new Error('Pick the origin, +X and a point on the +Y side.');
    const a=new Float64Array(3*points.length);
    for(let i=0;i<points.length;i++) {
      const p=points[i];
      if(p?.length!==3 || !p.every(Number.isFinite)) throw new Error('Invalid datum point.');
      a.set(p,3*i);
    }
    let {z,d}=fit(a);
    const p=points[0], u=sub(points[1],p), v=sub(points[2],p);
    const xp=sub(u,scale(z,dot(u,z)));
    if(!(length(xp)>1e-7*length(u))) throw new Error('Use two different points along the desired X direction.');
    const x=unit(xp);
    let y=unit(cross(z,x));
    if(!(Math.abs(dot(y,v))>1e-7*length(v))) throw new Error('Choose a third point farther from the X line.');
    if(dot(y,v)<0) { y=scale(y,-1); z=scale(z,-1); d=-d; }
    let error=0;
    for(const q of points) error+=(dot(z,q)-d)**2;
    return {R:[...x,...y,...z],t:[-dot(x,p),-dot(y,p),-d],rms:Math.sqrt(error/points.length)};
  }

  // Deterministic RANSAC. Fit samples first, then refine with all available points.
  function plane(mesh,tol) {
    if(!Number.isFinite(tol) || !(tol>0)) throw new Error('Use a positive plane tolerance in millimeters.');
    const a=checked(mesh), total=a.length/3;
    let state=0x6ed9eba1;
    function rand(n) {
      state^=state<<13; state^=state>>>17; state^=state<<5;
      return Math.floor((state>>>0)*n/4294967296);
    }
    const m=Math.min(4096,total);
    let sample=a;
    if(m<total) {
      sample=new Float64Array(3*m);
      const ids=new Set();
      // Floyd sampling without replacement, independent of triangle storage order.
      for(let j=total-m;j<total;j++) {
        const i=rand(j+1);
        ids.add(ids.has(i)?j:i);
      }
      let k=0;
      for(const i of ids) {sample[k++]=a[3*i];sample[k++]=a[3*i+1];sample[k++]=a[3*i+2];}
    }
    let best=null, score=-Infinity, runs=2048;
    for(let it=0;it<runs;it++) {
      const i=rand(m), j=(i+1+rand(m-1))%m;
      let l=rand(m-2);
      if(l>=Math.min(i,j)) l++;
      if(l>=Math.max(i,j)) l++;
      const p=pos(sample,i), u=sub(pos(sample,j),p), v=sub(pos(sample,l),p);
      const h=cross(u,v), mag=length(h);
      if(!(mag>1e-8*length(u)*length(v))) continue;
      const z=scale(h,1/mag), d=dot(z,p);
      let amount=0, loss=0, plus=0, minus=0;
      for(let k=0;k<sample.length;k+=3) {
        const r=z[0]*sample[k]+z[1]*sample[k+1]+z[2]*sample[k+2]-d;
        if(r>tol) {plus++;continue;}
        if(r< -tol) {minus++;continue;}
        amount++; loss+=(r/tol)**2;
      }
      // Reward support, with a small preference for tight fits on outer faces.
      const value=amount-0.15*loss-0.002*Math.min(plus,minus);
      if(value>score) {
        best={z,d}; score=value;
        const fraction=amount/m;
        runs=Math.min(runs,Math.max(100,Math.ceil(Math.log(.001)/Math.log1p(-(fraction**3)))));
      }
    }
    if(!best) throw new Error('Could not identify a plane. Pick three noncollinear datum points.');
    for(let i=0;i<3;i++) best=fit(sample,best,tol);
    for(let i=0;i<4;i++) {
      const result=fit(a,best,tol);
      const converged=result.n===best.n && length(sub(result.z,best.z))<1e-10 && Math.abs(result.d-best.d)<tol*1e-8;
      best=result;
      if(converged) break;
    }
    let count=0, error=0, balance=0;
    const {z,d}=best;
    for(let i=0;i<a.length;i+=3) {
      const r=z[0]*a[i]+z[1]*a[i+1]+z[2]*a[i+2]-d;
      if(Math.abs(r)<=tol) {count++;error+=r*r;}
      else balance+=Math.sign(r);
    }
    if(count<Math.max(3,0.05*total)) throw new Error('No dominant plane found. Adjust tolerance or pick datum points.');
    if(balance<0) {
      best.z=scale(z,-1); best.d=-d; best.y=scale(best.y,-1);
    }
    return {...center(a,best,false),count,fraction:count/total,rms:Math.sqrt(error/count)};
  }
  // Recover mutually perpendicular directions from the surface of machined or
  // printed parts. Initial PCA fixes the order and signs, not the final angles.
  // Assign each triangle to the closest unsigned world axis. Use its area to
  // avoid overweighting dense tessellation. Robust iterations reject fillets.
  function square(mesh) {
    const p=checked(mesh),f=mesh.f;
    if(!f || !f.length) throw Error('Flat-face alignment requires mesh triangles.');
    let {x,y,z}=fit(p),R=[x,y,z];
    const count=Math.min(240000,f.length/3),stride=f.length/(3*count);
    let normals=new Float64Array(count*4),total=0,n=0;
    for(let i=0;i<count;i++){
      let j=3*Math.floor(i*stride),a=f[j]*3,b=f[j+1]*3,c=f[j+2]*3;
      let ax=p[b]-p[a],ay=p[b+1]-p[a+1],az=p[b+2]-p[a+2],bx=p[c]-p[a],by=p[c+1]-p[a+1],bz=p[c+2]-p[a+2];
      let u=ay*bz-az*by,v=az*bx-ax*bz,w=ax*by-ay*bx,L=Math.hypot(u,v,w);
      if(!(L>0))continue;
      normals[n++]=u/L;normals[n++]=v/L;normals[n++]=w/L;normals[n++]=L;total+=L;
    }
    if(!total)throw Error('No valid triangle areas.');
    let support;
    for(const gate of [38,29,20,14,9,6]){
      const cs=Math.cos(gate*Math.PI/180);
      for(let iter=0;iter<9;iter++){
        let A=[0,0,0,0,0,0,0,0,0],s=0;
        support=[0,0,0];
        const [X,Y,Z]=R;
        for(let i=0;i<n;i+=4){
          let a=normals[i],b=normals[i+1],c=normals[i+2],area=normals[i+3];
          let u=X[0]*a+X[1]*b+X[2]*c,v=Y[0]*a+Y[1]*b+Y[2]*c,w=Z[0]*a+Z[1]*b+Z[2]*c;
          let k=0,d=u;
          if(Math.abs(v)>Math.abs(d)){k=1;d=v}
          if(Math.abs(w)>Math.abs(d)){k=2;d=w}
          if(Math.abs(d)<cs)continue;
          support[k]+=area;
          let wt=(Math.abs(d)-cs)**2*area*d;
          A[3*k]+=wt*u;A[3*k+1]+=wt*v;A[3*k+2]+=wt*w;
        }
        // Solve the 3D proper-rotation Procrustes step by coordinate ascent.
        for(let k=0;k<6;k++)for(let [i,j] of [[0,1],[0,2],[1,2]]){
          let a=Math.atan2(A[3*i+j]-A[3*j+i],A[3*i+i]+A[3*j+j]);
          if(Math.abs(a)<1e-12)continue;
          s+=Math.abs(a);
          let C=Math.cos(a),S=Math.sin(a);
          for(let k=0;k<3;k++){
            let d=A[3*k+i],e=A[3*k+j];
            A[3*k+i]=C*d+S*e;A[3*k+j]=C*e-S*d;
            d=R[i][k];e=R[j][k];R[i][k]=C*d+S*e;R[j][k]=C*e-S*d;
          }
        }
        if(s<1e-7)break;
      }
    }
    let share=support.map(v=>v/total),fraction=share[0]+share[1]+share[2];
    if(fraction<.15||share.filter(x=>x>.025).length<2)throw Error('Too few flat, perpendicular faces. Pick datum points instead.');
    return {...center(p,{x:R[0],y:R[1],z:R[2]},true),fraction,share};
  }

  return {pca,plane,datum,square};
})();
