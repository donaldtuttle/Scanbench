// Local rigid point-to-plane ICP. Requires an approximate pose and a fixed
// triangle surface. Unit rotations and translations only, no scaling.
const Precision = (() => {
  'use strict';
  const mul=(R,x,y,z)=>[R[0]*x+R[1]*y+R[2]*z,R[3]*x+R[4]*y+R[5]*z,R[6]*x+R[7]*y+R[8]*z];
  const I=[1,0,0,0,1,0,0,0,1];
  const shapeError='The overlap does not constrain a rigid pose. Include corners and faces in several directions.';
  const rangeError='Too little overlap for a surface fit. Match landmarks, check scale and adjust the match distance.';

  function normal(p,i,j,k) {
    const a=p[j]-p[i],b=p[j+1]-p[i+1],c=p[j+2]-p[i+2];
    const d=p[k]-p[i],e=p[k+1]-p[i+1],f=p[k+2]-p[i+2];
    return [b*f-c*e,c*d-a*f,a*e-b*d];
  }
  // A repeatable stratified sample by triangle area avoids giving extra
  // leverage to dense remeshed patches. For clouds sample the vertices.
  function sample({p,f},cap=8192) {
    if(!p||p.length<9||p.length%3||f&&f.length%3) throw Error('Invalid moving scan.');
    for(let i=0;i<p.length;i++) if(!Number.isFinite(p[i])) throw Error('Remove invalid scan coordinates.');
    let seed=0x429eb45f;
    const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)+0.5)/4294967296;
    if(!f||!f.length){
      if(p.length<=3*cap) return p;
      const out=new Float64Array(3*cap);
      for(let i=0;i<cap;i++){
        const j=3*Math.floor((i+rand())*p.length/(3*cap));
        for(let k=0;k<3;k++) out[3*i+k]=p[j+k];
      }
      return out;
    }
    const acc=new Float64Array(f.length/3);
    let total=0;
    for(let i=0;i<f.length;i+=3){
      const [x,y,z]=normal(p,3*f[i],3*f[i+1],3*f[i+2]);
      acc[i/3]=total+=Math.sqrt(x*x+y*y+z*z);
    }
    if(!(total>0&&Number.isFinite(total))) throw Error('The moving scan has no valid surface.');
    const out=new Float64Array(3*cap);
    for(let i=0,j=0;i<cap;i++){
      const v=(i+rand())*total/cap;
      while(j<acc.length-1&&acc[j]<=v) j++;
      const a=3*f[3*j],b=3*f[3*j+1],c=3*f[3*j+2],s=Math.sqrt(rand()),r=rand();
      for(let k=0;k<3;k++) out[3*i+k]=(1-s)*p[a+k]+s*((1-r)*p[b+k]+r*p[c+k]);
    }
    return out;
  }

  // Cholesky on a normalized 6x6 system. The norm of the inverse rejects
  // weak modes even if none of the unpivoted diagonal entries is tiny.
  function solve(A,rhs){
    const L=new Float64Array(36);
    let norm=0;
    for(let i=0;i<6;i++){
      let row=0;
      for(let j=0;j<6;j++) row+=Math.abs(A[6*Math.max(i,j)+Math.min(i,j)]);
      norm=Math.max(norm,row);
      for(let j=0;j<=i;j++){
        let v=A[i*6+j];
        for(let k=0;k<j;k++)v-=L[i*6+k]*L[j*6+k];
        if(i===j&&!(v>0)) throw Error(shapeError);
        L[i*6+j]=i===j?Math.sqrt(v):v/L[6*j+j];
      }
    }
    function back(b) {
      for(let i=0;i<6;i++) {
        for(let j=0;j<i;j++) b[i]-=L[6*i+j]*b[j];
        b[i]/=L[6*i+i];
      }
      for(let i=5;i>=0;i--){
        for(let j=i+1;j<6;j++) b[i]-=L[6*j+i]*b[j];
        b[i]/=L[6*i+i];
      }
      return b;
    }
    for(let j=0;j<6;j++){
      const v=new Float64Array(6);v[j]=1;
      const condition=norm*back(v).reduce((s,x)=>s+Math.abs(x),0);
      if(!(condition<1e5)) throw Error(shapeError);
    }
    return back(rhs);
  }
  function step(pose,delta,center,alpha) {
    const [x,y,z,a,b,c]=delta.map(v=>alpha*v),r=Math.hypot(x,y,z);
    const s=r?Math.sin(r)/r:1,h=r?2*(Math.sin(r/2)/r)**2:.5;
    const Q=[1-h*(y*y+z*z),h*x*y-s*z,h*x*z+s*y,
             h*x*y+s*z,1-h*(x*x+z*z),h*y*z-s*x,
             h*x*z-s*y,h*y*z+s*x,1-h*(x*x+y*y)];
    const R=Array(9);
    for(let j=0;j<3;j++) {
      const col=mul(Q,pose.R[j],pose.R[j+3],pose.R[j+6]);
      for(let i=0;i<3;i++) R[3*i+j]=col[i];
    }
    const shift=[a,b,c];
    const t=mul(Q,...pose.t.map((v,j)=>v-center[j])).map((v,j)=>v+center[j]+shift[j]);
    return {R,t};
  }

  function fit(moving,fixed,{distance=2,iterations=20}={}) {
    if(!fixed||!fixed.f||!fixed.f.length) throw Error('Use a triangle mesh for the fixed scan. Ordinary ICP also accepts point clouds.');
    if(!(distance>0&&Number.isFinite(distance*distance))) throw Error('Enter a positive match distance.');
    if(!(Number.isInteger(iterations)&&iterations>0&&iterations<=100)) throw Error('Use 1 to 100 fine iterations.');
    const src=sample(moving),samples=src.length/3,limit=distance*distance;
    const minCount=Math.max(24,Math.ceil(samples*.15));
    if(samples<minCount) throw Error('Fine alignment requires at least 24 moving points.');
    const {p,f}=fixed,tree=Surface.build(fixed);
    const support=new Uint8Array(samples);
    let n=0;
    // Carry all initial in-range samples throughout, even when a sample
    // later exits the gate. Distances are to the nearest bounded triangle.
    function evaluate({R,t},first=false){
      const d2=new Float64Array(samples),rows=new Float64Array(7*samples);
      let count=0,error=0,cx=0,cy=0,cz=0;
      for(let i=0;i<samples;i++){
        const a=src[3*i],b=src[3*i+1],c=src[3*i+2];
        const x=R[0]*a+R[1]*b+R[2]*c+t[0],y=R[3]*a+R[4]*b+R[5]*c+t[1],z=R[6]*a+R[7]*b+R[8]*c+t[2];
        const q=tree.nearest(x,y,z,support[i]?Infinity:limit);
        if(!q){d2[i]=Infinity;continue;}
        d2[i]=q.d2;
        if(support[i]) error+=q.d2;
        if(q.d2>limit||q.face<0) continue;
        const j=q.face*3,[u,v,w]=normal(p,f[j]*3,f[j+1]*3,f[j+2]*3);
        const len=Math.sqrt(u*u+v*v+w*w);
        if(!(len>0)) continue;
        if(first) {support[i]=1;n++;error+=q.d2}
        const k=i*7;rows[k]=x;rows[k+1]=y;rows[k+2]=z;
        rows[k+3]=u/len;rows[k+4]=v/len;rows[k+5]=w/len;
        rows[k+6]=((q.x-x)*u+(q.y-y)*v+(q.z-z)*w)/len;
        count++;cx+=x;cy+=y;cz+=z;
      }
      return {d2,rows,count,rms:n?Math.sqrt(error/n):Infinity,center:[cx/count,cy/count,cz/count]};
    }
    // Cauchy loss, capped outside the gate. A disappearing match is a
    // penalty. The same scale scores all trial steps of this iteration.
    function cost(data,sigma2) {
      let v=0;
      for(let i=0;i<samples;i++) v+=Math.log1p(Math.min(limit,data.d2[i])/sigma2);
      return v;
    }
    function update(data,sigma2){
      const {rows:r,d2,center:[cx,cy,cz],count}=data;
      let variance=0;
      for(let i=0;i<samples;i++){
        const j=7*i;
        if(r[j+3]||r[j+4]||r[j+5])variance+=(r[j]-cx)**2+(r[j+1]-cy)**2+(r[j+2]-cz)**2;
      }
      const radius=Math.sqrt(variance/count);
      if(!(radius>0))throw Error(shapeError);
      const A=new Float64Array(36),rhs=new Float64Array(6);
      for(let i=0;i<samples;i++){
        const j=i*7,u=r[j+3],v=r[j+4],w=r[j+5];
        if(!u&&!v&&!w) continue;
        const x=(r[j]-cx)/radius,y=(r[j+1]-cy)/radius,z=(r[j+2]-cz)/radius;
        const h=[y*w-z*v,z*u-x*w,x*v-y*u,u,v,w],weight=sigma2/(sigma2+d2[i]);
        for(let l=0;l<6;l++){
          const a=h[l]*weight;rhs[l]+=a*r[j+6];
          for(let m=0;m<=l;m++) A[6*l+m]+=a*h[m];
        }
      }
      const delta=solve(A,rhs);
      for(let i=0;i<3;i++)delta[i]/=radius;
      return {delta,radius};
    }
    let pose={R:I.slice(),t:[0,0,0]},current=evaluate(pose,true);
    if(n<minCount) throw Error(rangeError);
    const before=current.rms,origin=current.center;
    let used=0;
    for(let it=0;it<iterations;it++){
      const sorted=current.d2.slice().sort();
      const sigma2=Math.max(.000025*limit,Math.min(.25*limit,2.25*sorted[current.count>>1]));
      const {delta,radius}=update(current,sigma2);
      const turn=Math.hypot(...delta.slice(0,3));
      const motion=Math.hypot(...delta.slice(3))+turn*radius;
      if(motion<Math.max(1e-8,1e-8*radius))break;
      let alpha=Math.min(1,.7*distance/motion,.08/(turn||.08));
      const initialCost=cost(current,sigma2);
      let accepted=false,unsafe=true;
      for(let trial=0;trial<4;trial++,alpha*=.5){
        const candidate=step(pose,delta,current.center,alpha);
        const {R,t}=candidate;
        const shift=Math.hypot(...mul(R,...origin).map((x,k)=>x+t[k]-origin[k]));
        // Reject large cumulative updates. Coarse alignment is a separate tool.
        if(shift>2*distance || R[0]+R[4]+R[8]<1+2*Math.cos(Math.PI/12)) continue;
        unsafe=false;
        const next=evaluate(candidate);
        if(next.count<Math.max(minCount,.98*n)||next.rms>=current.rms)continue;
        if(cost(next,sigma2)>=initialCost)continue;
        pose=candidate;current=next;used++;accepted=true;break;
      }
      if(unsafe)throw Error('Correction too large. Start with Auto align or match landmarks first.');
      if(!accepted)break;
    }
    const count=current.count,overlap=count/samples;
    return {...pose,before,rms:current.rms,n,overlap,count,fraction:overlap,samples,initialOverlap:n/samples,iterations:used};
  }
  return {fit};
})();
