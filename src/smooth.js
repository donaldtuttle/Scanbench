// Denoise indexed surfaces using a normal-constrained, two-step Laplacian.
// The forward and reverse weights are equal. Freezing the normals and the
// graph over the two steps cancels first-order curvature shrinkage.
// No vertex welding, remeshing, automatic seam repair or scale correction.
const Smooth = (() => {
  'use strict';
  const next = e => e%3===2 ? e-2 : e+1;

  // Store area vectors, before normalization, for later orientation checks.
  function faces(p,f,vectors,normals) {
    if (normals) normals.fill(0);
    for (let j=0;j<f.length;j+=3) {
      const a=3*f[j], b=3*f[j+1], c=3*f[j+2];
      const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
      const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
      const x=uy*vz-uz*vy, y=uz*vx-ux*vz, z=ux*vy-uy*vx;
      if(vectors){vectors[j]=x; vectors[j+1]=y; vectors[j+2]=z}
      if(normals)for(let k=j;k<j+3;k++) {
        const i=3*f[k];
        normals[i]+=x; normals[i+1]+=y; normals[i+2]+=z;
      }
    }
    if(normals)for(let i=0;i<p.length;i+=3) {
      const s=Math.sqrt(normals[i]**2+normals[i+1]**2+normals[i+2]**2);
      if(s>0) {normals[i]/=s;normals[i+1]/=s;normals[i+2]/=s}
    }
  }

  // Every unlocked vertex must have one closed, consistently wound fan.
  // Pin both endpoints of every sharp, open, or multiply incident edge.
  function protectedVertices(n,f,face,angle) {
    const locked=new Uint8Array(n), first=new Uint32Array(n), degree=new Uint32Array(n);
    const size=2**Math.ceil(Math.log2(f.length*4/3)), mask=size-1;
    if(size>0x40000000)throw Error('Too many triangles for edge protection.');
    const map=new Int32Array(size), twin=new Uint32Array(f.length);
    const cos=Math.cos(angle*Math.PI/180);
    for(let j=0;j<f.length;j+=3) {
      const x=face[j],y=face[j+1],z=face[j+2], d=x*x+y*y+z*z;
      if(!d){locked[f[j]]=locked[f[j+1]]=locked[f[j+2]]=1; continue}
      for(let e=j;e<j+3;e++){
        const i=f[e],k=f[next(e)];
        degree[i]++; first[i]=e;
        let h=Math.imul(Math.min(i,k),0x9e3779b1)^Math.imul(Math.max(i,k),0x85ebca77);
        h=Math.imul(h^(h>>>16),0x7feb352d);
        let slot=(h^(h>>>15))&mask;
        for(;;slot=(slot+1)&mask){
          const entry=map[slot];
          if(!entry){map[slot]=e+1;break}
          const other=Math.abs(entry)-1,a=f[other],b=f[next(other)];
          if(!((a===i&&b===k)||(a===k&&b===i)))continue;
          if(entry<0 || a===i){locked[i]=locked[k]=1;break}
          map[slot]=-entry;
          const r=other-other%3,u=face[r],v=face[r+1],w=face[r+2];
          if((u*x+v*y+w*z)<=cos*Math.sqrt(d)*Math.sqrt(u*u+v*v+w*w))
            locked[i]=locked[k]=1;
          twin[other]=e+1; twin[e]=other+1;
          break;
        }
      }
    }
    for(let e=0;e<f.length;e++)if(!twin[e])locked[f[e]]=locked[f[next(e)]]=1;
    for(let i=0;i<n;i++)if(!locked[i]){
      // A bow-tie vertex can have two disjoint fans, even with paired edges.
      let e=first[i],count=0;
      while(count<degree[i]) {
        e=next(twin[e]-1);count++;
        if(e===first[i])break;
      }
      if(degree[i]<3||count!==degree[i]||e!==first[i])locked[i]=1;
    }
    return locked;
  }

  function protectTurns(p,q,f,initial,rejected) {
    // Keep the signed projected area of every valid triangle above 10%
    // of its input area. Roll back all vertices of a failing triangle and
    // recheck its neighbors. Reject the pass if rollback cascades too far.
    for(let attempt=0;attempt<12;attempt++){
      let failed=false;
      for(let j=0;j<f.length;j+=3){
        const a=f[j]*3,b=f[j+1]*3,c=f[j+2]*3;
        const ux=q[b]-q[a],uy=q[b+1]-q[a+1],uz=q[b+2]-q[a+2];
        const vx=q[c]-q[a],vy=q[c+1]-q[a+1],vz=q[c+2]-q[a+2];
        const x=initial[j],y=initial[j+1],z=initial[j+2];
        if(x*(uy*vz-uz*vy)+y*(uz*vx-ux*vz)+z*(ux*vy-uy*vx) >= .1*(x*x+y*y+z*z))continue;
        for(let k=j;k<j+3;k++){
          const r=f[k]*3;
          if(q[r]!==p[r]||q[r+1]!==p[r+1]||q[r+2]!==p[r+2])rejected[f[k]]=1;
          q[r]=p[r];q[r+1]=p[r+1];q[r+2]=p[r+2];
        }
        failed=true;
      }
      if(!failed)break;
      if(attempt===11)throw Error('Too many triangles would turn over. Reduce the movement limit.');
    }
  }

  function run(mesh,{passes=3,angle=40,limit=.08}={}) {
    const {p:src,f}=mesh,n=src.length/3;
    if(!f.length)throw Error('Denoising needs a triangle mesh. Import a meshed scan.');
    if(!n || src.length%3 || f.length%3)throw Error('Invalid triangle mesh.');
    if(!Number.isInteger(passes)||passes<1||passes>8)throw Error('Use 1 to 8 whole smoothing passes.');
    if(!(angle>0&&angle<180&&Number.isFinite(angle)))throw Error('Choose a crease angle between 0 and 180 degrees.');
    if(!(limit>0&&Number.isFinite(limit)))throw Error('Enter a positive movement limit in mm.');
    for(let k=0;k<src.length;k++)if(!Number.isFinite(src[k]))throw Error('Invalid scan coordinate.');
    for(let k=0;k<f.length;k++)if(!Number.isInteger(f[k])||f[k]<0||f[k]>=n)throw Error('Invalid triangle index.');

    const initial=new Float64Array(f.length);
    faces(src,f,initial,null);
    const locked=protectedVertices(n,f,initial,angle);
    // Pin all six vertices in each existing crossing pair. The same screen
    // after smoothing can then distinguish any increase from existing damage.
    const crossings=Crossings.check(mesh,locked).crossings;
    const normal=new Float64Array(src.length), minLen=new Float64Array(n);
    const weight=new Float32Array(f.length),sum=new Float64Array(n);
    const pull=new Float64Array(n),feedback=new Float64Array(n);
    const limited=new Uint8Array(n),rejected=new Uint8Array(n);
    const softness=Math.max(.001,1-Math.cos(angle*Math.PI/180));
    let p=src.slice(),q=src.slice();
    for(let pass=0;pass<passes;pass++){
      faces(p,f,null,normal);
      sum.fill(0);pull.fill(0);feedback.fill(0);minLen.fill(Infinity);
      // One outgoing half-edge per neighbor at an unlocked vertex. Suppress
      // influence across normal jumps, and downweight long irregular edges.
      for(let e=0;e<f.length;e++){
        const i=f[e];if(locked[i])continue;
        const a=i*3,b=3*f[next(e)];
        const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
        const d=Math.sqrt(x*x+y*y+z*z);
        minLen[i]=Math.min(minLen[i],d);
        const nx=normal[a],ny=normal[a+1],nz=normal[a+2];
        const change=(1-(nx*normal[b]+ny*normal[b+1]+nz*normal[b+2]))/softness;
        const w=weight[e]=1/(Math.max(1e-20,d)*(1+4*change*change));
        sum[i]+=w;
        pull[i]+=w*(x*nx+y*ny+z*nz);
      }
      for(let i=0;i<n;i++)if(sum[i])pull[i]/=sum[i];
      // Equal and opposite Laplacian steps, combined before rounding. The
      // neighbor's normal displacement is projected onto this vertex normal.
      for(let e=0;e<f.length;e++){
        const i=f[e];if(locked[i])continue;
        const j=f[next(e)],a=3*i,b=3*j;
        const cos=normal[a]*normal[b]+normal[a+1]*normal[b+1]+normal[a+2]*normal[b+2];
        feedback[i]+=weight[e]*cos*pull[j];
      }
      q.set(p);
      for(let i=0;i<n;i++){
        if(locked[i]||!sum[i])continue;
        const d=.3969*(pull[i]-feedback[i]/sum[i]);
        const step=Math.sign(d)*Math.min(Math.abs(d),.24*minLen[i]);
        const a=3*i;
        if(!step)continue;
        const dx=(p[a]-src[a])+step*normal[a];
        const dy=(p[a+1]-src[a+1])+step*normal[a+1];
        const dz=(p[a+2]-src[a+2])+step*normal[a+2];
        const mag=Math.sqrt(dx*dx+dy*dy+dz*dz);
        let scale=mag>limit?limit/mag:1;
        if(scale<1)limited[i]=1;
        // Test the rounded output, since the mm limit applies to the actual
        // Float32 vertices, even in large world coordinates.
        for(let retry=0;retry<6;retry++){
          q[a]=src[a]+dx*scale;q[a+1]=src[a+1]+dy*scale;q[a+2]=src[a+2]+dz*scale;
          const dist=Math.hypot(q[a]-src[a],q[a+1]-src[a+1],q[a+2]-src[a+2]);
          if(dist<=limit)break;
          limited[i]=1;
          scale*=Math.max(.5,1-2*(1-limit/dist)-1e-6*10**retry);
          if(retry===5){q[a]=p[a];q[a+1]=p[a+1];q[a+2]=p[a+2]}
        }
      }
      protectTurns(p,q,f,initial,rejected);
      [p,q]=[q,p];
    }
    // Positive area cannot rule out two unrelated sheets running into one
    // another. Restore participants in new crossings, then check orientation
    // and the crossing count again. No attempt is made to fix old crossings.
    const marks=new Uint8Array(n);
    for(let retry=0; ;retry++){
      marks.fill(0);
      const count=Crossings.check({p,f},marks).crossings;
      if(count===crossings)break;
      if(retry>=4||count<crossings)throw Error('Denoising changed crossing pairs. Use a smaller limit.');
      for(let i=0;i<n;i++)if(marks[i]&&!locked[i]){
        const a=i*3;
        if(p[a]!==src[a]||p[a+1]!==src[a+1]||p[a+2]!==src[a+2])rejected[i]=1;
        p[a]=src[a];p[a+1]=src[a+1];p[a+2]=src[a+2];
      }
      protectTurns(src,p,f,initial,rejected);
    }
    const info={passes,angle,limit,crossings,moved:0,locked:0,limited:0,rejected:0,rms:0,max:0};
    let d2=0;
    for(let i=0;i<n;i++){
      const a=i*3,d=Math.hypot(p[a]-src[a],p[a+1]-src[a+1],p[a+2]-src[a+2]);
      if(!Number.isFinite(d)||d>limit)throw Error('Smoothing exceeded the movement budget.');
      d2+=d*d;
      if(d>0)info.moved++;
      info.max=Math.max(info.max,d);info.locked+=locked[i];info.limited+=limited[i];info.rejected+=rejected[i];
    }
    info.rms=Math.sqrt(d2/n);
    return {m:{p,f:f.slice()},info};
  }
  return {run};
})();
