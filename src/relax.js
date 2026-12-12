// Local relaxation of small folds in one continuous closed shell.
// Operates only on vertices of crossing triangles and their one-ring neighbors.
// An edit is returned only if the final screen and edge audit pass.
function relaxFolds(mesh) {
  const audit=Surgery.audit(mesh);
  if(!mesh.f.length || audit.components!==1 || audit.degenerate || audit.inconsistent || audit.nonmanifold || audit.boundary)
    throw Error('Local relaxation requires one closed, consistently indexed shell. Repair open edges first.');
  const p=mesh.p.slice(),f=mesh.f,n=p.length/3,m={p,f:f.slice()};
  const marks=new Uint8Array(n),alpha=new Float64Array(n),next=new Float64Array(p.length),degree=new Uint32Array(n);
  const steps=[];
  for(let i=0;i<f.length;i++)degree[f[i]]++;
  for(let cycle=0;cycle<=5;cycle++){
    marks.fill(0);let hits=Crossings.check(m,marks).crossings;
    steps.push(hits);
    if(hits===0)break;
    if(cycle===5)throw Error('Crossings remain after five rounds. No geometry was changed.');
    if(hits>f.length/60)throw Error('Crossings are too extensive for local relaxation. No changes applied.');
    for(let i=0;i<n;i++)alpha[i]=marks[i];
    // Consistent winding gives one occurrence of each directed edge.
    for(let i=0;i<f.length;i+=3){
      let a=f[i],b=f[i+1],c=f[i+2];
      if(marks[b]&&!marks[a])alpha[a]=.65;
      if(marks[c]&&!marks[b])alpha[b]=.65;
      if(marks[a]&&!marks[c])alpha[c]=.65;
    }
    for(let pass=0;pass<4;pass++){
      next.fill(0);
      for(let i=0;i<f.length;i+=3){
        const a=f[i],b=f[i+1],c=f[i+2];
        if(alpha[a])for(let j=0;j<3;j++)next[3*a+j]+=p[3*b+j];
        if(alpha[b])for(let j=0;j<3;j++)next[3*b+j]+=p[3*c+j];
        if(alpha[c])for(let j=0;j<3;j++)next[3*c+j]+=p[3*a+j];
      }
      for(let i=0;i<n;i++)if(alpha[i]>0)for(let j=3*i;j<3*i+3;j++)
        p[j]+=.6*alpha[i]*(next[j]/degree[i]-p[j]);
    }
  }
  const final=Surgery.audit(m);
  if(final.components!==1 || final.degenerate || final.inconsistent || final.nonmanifold || final.boundary)
    throw Error('Mesh checks failed after smoothing. No changes applied.');
  let changed=0,maximum=0;
  for(let i=0;i<p.length;i+=3){
    const delta=Math.hypot(p[i]-mesh.p[i],p[i+1]-mesh.p[i+1],p[i+2]-mesh.p[i+2]);
    if(delta>0){changed++;maximum=Math.max(delta,maximum)}
  }
  return {m,info:{steps,changed,maximum,audit:{...final,crossings:0}}};
}
