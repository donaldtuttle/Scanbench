// Local regression of planes, parallel planes and circular cylinders.
// Fits use the original positions throughout. Only an interior patch is edited.
const Reconstruct = (() => {
  'use strict';
  const rad=Math.PI/180, tau=2*Math.PI;
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const unit=a=>{
    const n=Math.hypot(...a);
    if(!(n>1e-12))throw Error('Cannot estimate the surface direction. Pick a cleaner patch.');
    return a.map(x=>x/n);
  };
  const pos=(p,i)=>[p[3*i],p[3*i+1],p[3*i+2]];
  const dp=(p,i,n)=>p[3*i]*n[0]+p[3*i+1]*n[1]+p[3*i+2]*n[2];
  const normal=(p,a,b,c,out)=>{
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],
          u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
    out[0]=y*w-z*v; out[1]=z*u-x*w; out[2]=x*v-y*u;
  };

  // Area-weighted vertex normals and a compact corner list for each vertex.
  // Degenerate faces, creases, open and branched edges are frozen at application.
  function topology(p,f){
    const n=p.length/3, start=new Uint32Array(n+1), edges=new Uint32Array(f.length);
    const norms=new Float64Array(3*n), N=[0,0,0];
    for(let j=0;j<f.length;j+=3){
      const a=f[j],b=f[j+1],c=f[j+2];
      if(!(a>=0&&a<n&&b>=0&&b<n&&c>=0&&c<n&&Number.isInteger(a)&&Number.isInteger(b)&&Number.isInteger(c)))
        throw Error('Invalid triangle indices.');
      normal(p,3*a,3*b,3*c,N);
      for(let k=j;k<j+3;k++){
        const u=f[k]; start[u+1]++;
        norms[3*u]+=N[0];norms[3*u+1]+=N[1];norms[3*u+2]+=N[2];
      }
    }
    for(let i=0;i<n;i++){
      start[i+1]+=start[i];
      const l=Math.hypot(norms[3*i],norms[3*i+1],norms[3*i+2]);
      if(l)for(let k=0;k<3;k++)norms[3*i+k]/=l;
    }
    const ptr=start.slice();
    for(let j=0;j<f.length;j++)edges[ptr[f[j]]++]=j;
    const queue=new Uint32Array(n), seen=new Uint32Array(n);
    let generation=0;
    function flood(seed,accept,depth=Infinity){
      let len=0,end=1,ring=0;
      queue[0]=seed;seen[seed]=++generation;
      // Queue both directions so winding errors cannot bias the fit.
      for(let i=0;i<end;){
        const stop=end;
        for(;i<stop;i++){
          const a=queue[i];
          if(!accept(a))continue;
          queue[len++]=a;
          if(ring>=depth)continue;
          for(let j=start[a];j<start[a+1];j++){
            const e=edges[j],k=e%3,b=f[k===2?e-2:e+1],c=f[k===0?e+2:e-1];
            if(seen[b]!==generation){queue[end++]=b;seen[b]=generation}
            if(seen[c]!==generation){queue[end++]=c;seen[c]=generation}
          }
        }
        ring++;
      }
      return queue.slice(0,len);
    }
    return {start,edges,norms,flood};
  }

  // Jacobi rotations on the covariance, returning the least-variance normal.
  function smallest(C,reference){
    const A=[[C[0],C[1],C[2]],[C[1],C[3],C[4]],[C[2],C[4],C[5]]],
          B=[[1,0,0],[0,1,0],[0,0,1]];
    const trace=C[0]+C[3]+C[5];
    for(let i=0;i<24;i++){
      let a=0,b=1;
      if(Math.abs(A[0][2])>Math.abs(A[a][b]))b=2;
      if(Math.abs(A[1][2])>Math.abs(A[a][b])){a=1;b=2}
      if(Math.abs(A[a][b])<=1e-14*trace)break;
      const phi=.5*Math.atan2(2*A[a][b],A[b][b]-A[a][a]),cs=Math.cos(phi),sn=Math.sin(phi);
      for(const m of [A,B]){
        for(let k=0;k<3;k++){
          const x=m[a][k],y=m[b][k];m[a][k]=cs*x-sn*y;m[b][k]=sn*x+cs*y;
        }
      }
      for(let k=0;k<3;k++){
        const x=A[k][a],y=A[k][b];A[k][a]=cs*x-sn*y;A[k][b]=sn*x+cs*y;
      }
    }
    const [i,j]=[0,1,2].sort((a,b)=>A[a][a]-A[b][b]);
    if(!(A[j][j]>trace*1e-10&&A[j][j]>A[i][i]*1.25))throw Error('Surface fit is underconstrained. Pick a wider flat area.');
    const n=unit(B[i]);
    return dot(n,reference)<0?n.map(x=>-x):n;
  }

  function run(mesh,{type='plane',points=[],axis=2,tol=.3,angle=25,limit=.15,reach=0}={}){
    const {p,f}=mesh||{}, cyl=type==='fillet', pair=type==='parallel';
    if(!p?.length||!f?.length||p.length%3||f.length%3)throw Error('Reconstruction needs an indexed triangle mesh.');
    if(!cyl&&!pair&&type!=='plane')throw Error('Unknown reconstruction type.');
    if(![tol,angle,limit,reach].every(Number.isFinite)||!(tol>0&&limit>0&&reach>=0&&angle>0&&angle<90))
      throw Error('Use positive tolerance and move limit, nonnegative reach and an angle between 0° and 90°.');
    if(!Array.isArray(points)||points.length!==(cyl?3:pair?2:1)||points.some(q=>q?.length!==3||!q.every(Number.isFinite)))
      throw Error(cyl?'Pick the start, middle and end of the roundover.':pair?'Pick a point on each wall.':'Pick a point near the center of the face.');
    if(cyl&&![0,1,2].includes(axis))throw Error('Choose the axis along the length of the roundover.');
    const n=p.length/3;
    for(let i=0;i<p.length;i++)if(!Number.isFinite(p[i]))throw Error('The scan has invalid coordinates.');
    const {start,edges,norms,flood}=topology(p,f);
    const seeds=points.map(q=>{
      let best=Infinity,seed=-1;
      for(let i=0;i<n;i++){
        if(start[i]===start[i+1])continue;
        const d=(p[3*i]-q[0])**2+(p[3*i+1]-q[1])**2+(p[3*i+2]-q[2])**2;
        if(d<best){best=d;seed=i}
      }
      if(seed<0)throw Error('No connected surface found.');
      return seed;
    });
    if(new Set(seeds).size!==seeds.length)throw Error('Choose distinct points farther apart.');
    const gate=Math.cos(angle*rad);
    const groups=[];
    const info={type};
    const U=(axis+1)%3,V=(axis+2)%3;
    if(!cyl){
      function growPlane(seed,q,nrm,level){
        return flood(seed,i=>{
          if(reach>0&&(p[3*i]-q[0])**2+(p[3*i+1]-q[1])**2+(p[3*i+2]-q[2])**2>reach*reach)return false;
          return dp(norms,i,nrm)>=gate&&Math.abs(dp(p,i,nrm)-level)<=tol;
        });
      }
      function moments(ids,nrm,level){
        if(ids.length<6)throw Error('Too few connected samples. Pick inside the face or widen the fit band.');
        const center=[0,0,0],C=[0,0,0,0,0,0];
        let w=0;
        for(const i of ids){
          const t=(dp(p,i,nrm)-level)/tol;
          const wt=dp(norms,i,nrm)**4/(1+4*t*t);
          const x=p[3*i]-center[0],y=p[3*i+1]-center[1],z=p[3*i+2]-center[2];
          const r=wt*w/(w+wt);w+=wt;
          center[0]+=x*wt/w;center[1]+=y*wt/w;center[2]+=z*wt/w;
          C[0]+=r*x*x;C[1]+=r*x*y;C[2]+=r*x*z;C[3]+=r*y*y;C[4]+=r*y*z;C[5]+=r*z*z;
        }
        return {center,C:C.map(x=>x/w)};
      }
      for(let k=0;k<seeds.length;k++){
        const seed=seeds[k],q=points[k];
        let nrm=unit(pos(norms,seed));
        const local=flood(seed,i=>dp(norms,i,nrm)>.75,4);
        const sum=[0,0,0];
        for(const i of local)for(let d=0;d<3;d++)sum[d]+=norms[3*i+d];
        nrm=unit(sum);
        let level=dot(q,nrm),ids;
        const initial=nrm;
        for(let it=0;it<6;it++){
          ids=growPlane(seed,q,nrm,level);
          const mm=moments(ids,nrm,level);
          nrm=smallest(mm.C,nrm);
          if(dot(nrm,initial)<.90)throw Error('The patch is not stable enough. Choose a flatter area or reduce the reach.');
          level=dot(nrm,mm.center);
        }
        groups.push({seed,q,nrm,level,ids});
      }
      if(pair){
        const a=groups[0],b=groups[1],polarity=dot(a.nrm,b.nrm)<0?-1:1;
        const mismatch=Math.acos(Math.min(1,Math.abs(dot(a.nrm,b.nrm))))/rad;
        if(mismatch>Math.min(20,angle))throw Error('The selected walls are too far from parallel. Pick a matching pair.');
        info.angleBefore=mismatch;
        // Equal group weights avoid favoring the denser wall. Center each
        // group separately so wall spacing never contributes to covariance.
        for(let it=0;it<4;it++){
          const A=moments(a.ids,a.nrm,a.level),B=moments(b.ids,b.nrm,b.level);
          a.nrm=smallest(A.C.map((x,i)=>x+B.C[i]),a.nrm);
          b.nrm=a.nrm.map(x=>x*polarity);
          a.level=dot(a.nrm,A.center);b.level=dot(b.nrm,B.center);
          for(const g of groups)g.ids=growPlane(g.seed,g.q,g.nrm,g.level);
        }
        info.spacing=Math.abs(a.level-polarity*b.level);
        if(!(info.spacing>1e-6))throw Error('Pick two different walls with measurable separation.');
      }
      for(const g of groups){
        g.ids=growPlane(g.seed,g.q,g.nrm,g.level);
        if(g.ids.length<6)throw Error('The face left the tolerance band. Increase the tolerance or reduce reach.');
      }
      info.normal=groups[0].nrm;
    }else{
      // Circumcircle from projected picks initializes the fit. The middle
      // point selects the intended arc and determines radial normal sign.
      const [a,b,c]=points,x=b[U]-a[U],y=b[V]-a[V],u=c[U]-a[U],v=c[V]-a[V];
      const den=2*(x*v-y*u);
      if(Math.abs(den)<=1e-8*Math.hypot(x,y)*Math.hypot(u,v))throw Error('Picks project onto a line. Check the axis and spread them across the curve.');
      let cx=a[U]+((x*x+y*y)*v-(u*u+v*v)*y)/den;
      let cy=a[V]+((u*u+v*v)*x-(x*x+y*y)*u)/den;
      let radius=Math.hypot(a[U]-cx,a[V]-cy);
      const angleOf=q=>Math.atan2(q[V]-cy,q[U]-cx);
      const side=Math.sign(den);
      const span=(t,s)=>((t-s)*side+tau)%tau;
      let startAngle=angleOf(a),arc=span(angleOf(c),startAngle);
      if(!(arc>=20*rad&&arc<=285*rad&&span(angleOf(b),startAngle)<arc))
        throw Error('Pick a wider, ordered arc around the roundover and check the axis.');
      const seed=seeds[1],s=Math.sign((p[3*seed+U]-cx)*norms[3*seed+U]+(p[3*seed+V]-cy)*norms[3*seed+V]);
      const r0=radius;
      let ids;
      for(let it=0;it<8;it++){
        startAngle=angleOf(a);arc=span(angleOf(c),startAngle);
        let low=Infinity,high=-Infinity;
        ids=flood(seed,i=>{
          if(reach>0&&Math.abs(p[3*i+axis]-b[axis])>reach)return false;
          const dx=p[3*i+U]-cx,dy=p[3*i+V]-cy,l=Math.hypot(dx,dy);
          if(!(l>0)||Math.abs(l-radius)>tol||s*(dx*norms[3*i+U]+dy*norms[3*i+V])<gate*l)return false;
          const t=span(Math.atan2(dy,dx),startAngle);
          if(t>arc)return false;
          low=Math.min(low,t);high=Math.max(high,t);
          return true;
        });
        if(ids.length<10||high-low<.55*arc||!(arc>=15*rad&&arc<=300*rad))
          throw Error('Too little of the arc is connected. Check the axis or choose a wider, cleaner roundover.');
        if(it===7)break;
        // Robust Gauss-Newton update for geometric radial error. Eliminate
        // the radius by centering the two gradient columns.
        let W=0,X=0,Y=0,D=0,xx=0,yy=0,xy=0,xd=0,yd=0;
        for(const i of ids){
          const dx=p[3*i+U]-cx,dy=p[3*i+V]-cy,l=Math.hypot(dx,dy);
          const h=dx/l,k=dy/l,d=l-radius;
          const w=(h*norms[3*i+U]+k*norms[3*i+V])**4/(1+4*(d/tol)**2);
          W+=w;X+=w*h;Y+=w*k;D+=w*d;
          xx+=w*h*h;yy+=w*k*k;xy+=w*h*k;xd+=w*h*d;yd+=w*k*d;
        }
        xx-=X*X/W;yy-=Y*Y/W;xy-=X*Y/W;xd-=X*D/W;yd-=Y*D/W;
        const det=xx*yy-xy*xy;
        if(!(det>1e-9*W*W))throw Error('The arc is too shallow for a reliable radius. Spread the picks farther apart.');
        const du=(xd*yy-yd*xy)/det,dv=(yd*xx-xd*xy)/det;
        cx+=du;cy+=dv;radius+=(D-X*du-Y*dv)/W;
        if(!(radius>.55*r0&&radius<1.8*r0))throw Error('Radius fit is unstable. Check the axis and arc picks.');
      }
      info.axis=axis; info.radius=radius;info.center=[cx,cy];info.arc=arc/rad;
      groups.push({ids,cx,cy,s});
    }

    const label=new Uint8Array(n),lock=new Uint8Array(n),Q=p.slice();
    for(let k=0;k<groups.length;k++)for(const i of groups[k].ids){
      if(label[i])throw Error('The two patches overlap. Pick two separate walls.');
      label[i]=k+1;
    }
    const residual=(g,P,i)=>cyl?Math.hypot(P[3*i+U]-g.cx,P[3*i+V]-g.cy)-info.radius:dp(P,i,g.nrm)-g.level;
    const direction=(g,i)=>{
      if(!cyl)return g.nrm;
      const dx=p[3*i+U]-g.cx,dy=p[3*i+V]-g.cy,l=Math.hypot(dx,dy);
      const z=[0,0,0];z[U]=dx/l;z[V]=dy/l;return z;
    };
    const N=[0,0,0],M=[0,0,0],guard=Math.cos(Math.max(48,Math.min(73,angle+15))*rad);
    const marks=new Int32Array(n);
    for(const g of groups)for(const i of g.ids){
      const z=direction(g,i),sign=cyl?g.s:1;
      let first=-1;
      for(let j=start[i];j<start[i+1];j++){
        const e=edges[j],k=e%3,b=f[k===2?e-2:e+1],c=f[k===0?e+2:e-1];
        normal(p,3*i,3*b,3*c,N);
        if(label[b]!==label[i]||label[c]!==label[i]||sign*dot(z,N)<=guard*Math.hypot(...N)||marks[b])lock[i]=1;
        first=b;marks[b]=c+1;
      }
      // The opposite edges must form exactly one oriented cycle. This
      // catches open borders, duplicate spokes and two fans sharing a vertex.
      let v=first;
      for(let j=start[i];j<start[i+1];j++){
        const next=marks[v]-1;
        if(next<0){lock[i]=1;break}
        marks[v]=0;v=next;
      }
      if(v!==first)lock[i]=1;
      if(lock[i])for(let j=start[i];j<start[i+1];j++){
        const e=edges[j];marks[f[e%3===2?e-2:e+1]]=0;
      }
    }
    let selected=0,before=0;
    for(const g of groups)for(const i of g.ids){
      const d=residual(g,p,i);
      before+=d*d;selected++;
      if(lock[i])continue;
      let weight=1;
      for(let j=start[i];j<start[i+1];j++){
        const e=edges[j],b=f[e%3===2?e-2:e+1];
        if(lock[b]){weight=.5;break}
      }
      const z=direction(g,i),cap=Math.min(limit,pair ? .24*info.spacing : Infinity);
      const shift=Math.sign(d)*Math.min(Math.abs(d),cap)*weight;
      for(let k=0;k<3;k++)Q[3*i+k]=p[3*i+k]-shift*z[k];
      const moved=Math.hypot(Q[3*i]-p[3*i],Q[3*i+1]-p[3*i+1],Q[3*i+2]-p[3*i+2]);
      if(!(moved<=cap)){
        // Enforce the cap on the actual float32 coordinates, even at large
        // offsets where rounding can dominate a submillimeter displacement.
        const scale=Math.max(0,2*cap/moved-1-.00001);
        for(let k=0;k<3;k++)Q[3*i+k]=p[3*i+k]-shift*scale*z[k];
      }
      if(!(Math.hypot(Q[3*i]-p[3*i],Q[3*i+1]-p[3*i+1],Q[3*i+2]-p[3*i+2])<=cap&&
           Math.abs(residual(g,Q,i))<Math.abs(d)))for(let k=0;k<3;k++)Q[3*i+k]=p[3*i+k];
    }
    // Roll back moves on collapsing or strongly rotated triangles. Repeat
    // until the final neighborhood, including restored vertices, is valid.
    let guarded=0;
    for(let pass=0;;pass++){
      let changed=false;
      for(let j=0;j<f.length;j+=3){
        const a=f[j],b=f[j+1],c=f[j+2];
        if(!(label[a]||label[b]||label[c]))continue;
        normal(p,3*a,3*b,3*c,N);normal(Q,3*a,3*b,3*c,M);
        const ratio=dot(N,M),base=dot(N,N);
        if(ratio>=.2*base&&ratio>=.35*Math.sqrt(base*dot(M,M)))continue;
        for(let u=j;u<j+3;u++){
          const i=f[u];
          if(!label[i]||lock[i])continue;
          lock[i]=1;changed=true;guarded++;
          for(let k=0;k<3;k++)Q[3*i+k]=p[3*i+k];
        }
      }
      if(!changed)break;
      if(pass>12)throw Error('Too many small triangles near a fold. Use a lower movement limit.');
    }
    let moved=0,max=0,sum=0,after=0;
    for(const g of groups)for(const i of g.ids){
      const shift=Math.hypot(Q[3*i]-p[3*i],Q[3*i+1]-p[3*i+1],Q[3*i+2]-p[3*i+2]);
      if(shift){moved++;sum+=shift*shift;max=Math.max(max,shift)}
      after+=residual(g,Q,i)**2;
    }
    if(!moved)throw Error('No editable deviations found. This patch may be exact, too small or bounded by sharp edges.');
    return {m:{p:Q,f:f.slice()},info:{...info,selected,moved,guarded,max,rms:Math.sqrt(sum/moved),before:Math.sqrt(before/selected),after:Math.sqrt(after/selected)}};
  }
  return {run};
})();
