// Recheck the mesh after a local fit. Compare movement at matching vertex IDs.
// A zero count in these screens is not an accuracy or manufacturing guarantee.
const Quality=(()=>{
 function audit(m) {
   const edges=Surgery.audit(m);
   return {...edges,crossings:Crossings.check(m).crossings};
 }
 function check(a,result){
   const {m,info}=result;
   if(m.p.length!==a.p.length || m.f.length!==a.f.length)
     throw Error('The fit unexpectedly changed connectivity.');
   for(let i=0;i<a.f.length;i++)if(a.f[i]!==m.f[i])throw Error('Unexpected triangle edit.');
   const values=new Float32Array(a.p.length/3);
   let max=0,changed=0,sum=0;
   for(let j=0,i=0;i<m.p.length;i+=3,j++){
     const d=Math.hypot(m.p[i]-a.p[i],m.p[i+1]-a.p[i+1],m.p[i+2]-a.p[i+2]);
     if(!Number.isFinite(d))throw Error('Invalid fit coordinates.');
     max=Math.max(d,max);sum+=d*d;if(d>0)changed++;values[j]=d;
   }
   const old=audit(a),now=audit(m);
   const worse=Object.keys(now).some(k=>now[k]>old[k]);
   m.box=bounds(m);
   return {m,values,info:{...info,max,changed,globalRms:Math.sqrt(sum/values.length),old,now,worse}};
 }
 function csv(a,opt){
   const {values,centers,tol}=opt;
   if(values.length*3!==a.p.length)throw Error('Refresh the deviation map first.');
   const chunks=['sample_type,zero_based_id,x_mm,y_mm,z_mm,distance_mm,tolerance_mm,within_tolerance\r\n'];
   for(let i=0;i<values.length;i+=8192){
     let rows=[];
     for(let k=i;k<Math.min(values.length,i+8192);k++)
       rows.push(['vertex',k,a.p[3*k],a.p[3*k+1],a.p[3*k+2],values[k],tol,values[k]<=tol?1:0].join(','));
     chunks.push(rows.join('\r\n')+'\r\n');
   }
   for(let i=0;i<(centers?.length||0);i+=8192){
     const rows=[];
     for(let k=i;k<Math.min(centers.length,i+8192);k++){
       const u=a.f[3*k]*3,v=a.f[3*k+1]*3,w=a.f[3*k+2]*3,p=a.p;
       rows.push(['centroid',k,(p[u]+p[v]+p[w])/3,(p[u+1]+p[v+1]+p[w+1])/3,
         (p[u+2]+p[v+2]+p[w+2])/3,centers[k],tol,centers[k]<=tol?1:0].join(','));
     }
     chunks.push(rows.join('\r\n')+'\r\n');
   }
   return {blob:new Blob(chunks,{type:'text/csv;charset=utf-8'})};
 }
 return {check,audit,csv};
})();
