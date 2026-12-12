// Estimate the offset of a plane normal to a world axis. Rotate the part
// into its working frame first. The returned plane is a suggestion only.
const Symmetry = (() => {
  'use strict';

  // Stratified draws by triangle area minimize bias from uneven triangulation.
  // Bare clouds retain their sampling density. The shuffle lets each pass use
  // a progressively larger prefix while keeping the estimate reproducible.
  function sample({p,f}) {
    let seed=913711;
    const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
    const triangles=!!f?.length,n=triangles?24576:Math.min(24576,p.length/3);
    const out=new Float64Array(3*n);
    if(triangles){
      const areas=new Float64Array(f.length/3);
      let total=0;
      for(let i=0;i<f.length;i+=3){
        const a=3*f[i],b=3*f[i+1],c=3*f[i+2];
        const u=p[b]-p[a],v=p[b+1]-p[a+1],w=p[b+2]-p[a+2];
        const d=p[c]-p[a],e=p[c+1]-p[a+1],g=p[c+2]-p[a+2];
        total+=Math.hypot(v*g-w*e,w*d-u*g,u*e-v*d);
        areas[i/3]=total;
      }
      if(!total)throw Error('Symmetry needs a mesh with nonzero surface area.');
      for(let j=0,i=0;j<n;j++){
        const t=(j+random())*total/n;
        while(i<areas.length-1&&areas[i]<=t)i++;
        const a=3*f[3*i],b=3*f[3*i+1],c=3*f[3*i+2];
        let u=random(),v=random();
        if(u+v>1){u=1-u;v=1-v}
        for(let k=0;k<3;k++)out[3*j+k]=(1-u-v)*p[a+k]+u*p[b+k]+v*p[c+k];
      }
    }else{
      for(let j=0;j<n;j++){
        const i=3*Math.floor((j+random())*p.length/(3*n));
        for(let k=0;k<3;k++)out[3*j+k]=p[i+k];
      }
    }
    for(let i=n-1;i>0;i--){
      const j=Math.floor(random()*(i+1));
      for(let k=0;k<3;k++){
        const t=out[i*3+k];out[i*3+k]=out[j*3+k];out[j*3+k]=t;
      }
    }
    return out;
  }

  // Match samples with similar projected coordinates. A pair votes for the
  // midpoint along the search axis. Peaks can recover a center shifted far
  // from the box center after a break. Quantiles give additional starts.
  function seeds(q,sorted,k,tol,span) {
    const u=(k+1)%3,v=(k+2)%3,n=q.length/3;
    const cell=Math.max(span[u],span[v])/80,ax=sorted[k],width=span[k];
    if(!cell || width<2*tol)return [];
    const step=Math.max(width/900,tol*.22);
    const bins=new Map(),votes=new Map(),starts=[];
    for(let i=0;i<q.length;i+=3){
      const tag=Math.floor((q[i+u]-sorted[u][n>>1])/cell)+'/'+Math.floor((q[i+v]-sorted[v][n>>1])/cell);
      let row=bins.get(tag);
      if(!row)bins.set(tag,row=[]);
      const a=q[i+k];
      for(const b of row){
        if(Math.abs(a-b)<.08*width)continue;
        const mid=(a+b)*.5,key=Math.round((mid-ax[n>>1])/step);
        let vote=votes.get(key);
        if(!vote)votes.set(key,vote={count:0,sum:0});
        vote.count++;vote.sum+=mid;
      }
      if(row.length<12)row.push(a);
    }
    function add(x){
      if(x>ax[0]&&x<ax[n-1]&&!starts.some(t=>Math.abs(t-x)<step*.6))starts.push(x);
    }
    for(const vote of [...votes.values()].sort((a,b)=>b.count-a.count)){
      add(vote.sum/vote.count);
      if(starts.length===6)break;
    }
    for(const fraction of [0,.005,.03,.15,.3,.45]){
      const i=Math.floor(n*fraction);add((ax[i]+ax[n-1-i])/2);
    }
    return starts;
  }

  function estimate(mesh,tree,q,sorted,span,k,tol){
    const starts=seeds(q,sorted,k,tol,span);
    if(!starts.length)return null;
    const {p,f}=mesh,u=(k+1)%3,v=(k+2)%3;
    const gate=Math.max(tol,span[k]*.01);
    // Exclude the center strip so a point cannot validate its own reflection.
    // Require opposite-side support even during the wider initial search.
    function measure(offset,radius,count,details=false){
      const size=Math.min(count,q.length/3),r2=radius*radius;
      let n=0,hits=0,left=0,right=0,sum=0,support=0,H=0,G=0;
      const reach=details?[]:null;
      for(let i=0;i<3*size;i+=3){
        const s=q[i+k]-offset;
        if(Math.abs(s)<=tol*.5)continue;
        n++;
        const x=offset-s;
        const a=tree.nearest(k===0?x:q[i],k===1?x:q[i+1],k===2?x:q[i+2],r2);
        if(!a)continue;
        const dest=k===0?a.x:k===1?a.y:a.z;
        if((dest-offset)*s>=0)continue;
        if(s<0)left++;else right++;
        hits++;
        if(details)reach.push(Math.abs(s));
        sum+=a.d2;
        // Tukey weights reduce the influence of unmatched or damaged surfaces.
        const w=(1-a.d2/r2)**2;
        support+=w;
        // Gauss-Newton step for the 1-D displacement of the reflection.
        // For triangles, use the squared component of the target normal.
        let sensitivity=1;
        if(a.face>=0){
          const j=3*a.face,l=3*f[j],m=3*f[j+1],h=3*f[j+2];
          const b=p[m+k]-p[l+k],c=p[m+u]-p[l+u],d=p[m+v]-p[l+v];
          const e=p[h+k]-p[l+k],g=p[h+u]-p[l+u],r=p[h+v]-p[l+v];
          const nx=c*r-d*g,ny=d*e-b*r,nz=b*g-c*e;
          const area=nx*nx+ny*ny+nz*nz;
          if(area>0)sensitivity=nx*nx/area;
        }
        H+=w*sensitivity;
        G+=w*(dest-x);
      }
      // Score is reported at the requested tolerance. Rank penalizes broad
      // residuals and candidates that hide most samples on the center strip.
      const score=hits/(n||1),rms=hits?Math.sqrt(sum/hits):Infinity;
      const rank=(support*.65+hits*.35)/size;
      const shift=H>1e-10?Math.max(-radius*.4,Math.min(radius*.4,.5*G/H)):0;
      // An otherwise excellent match on a thin local section can be poor
      // evidence for the whole part. Test the span of the supported region.
      let coverage=0;
      if(details&&hits){
        reach.sort((a,b)=>a-b);
        coverage=Math.min(1,2*reach[Math.floor((hits-1)*.98)]/span[k]);
      }
      return {axis:k,offset,hits,score,n,rms,rank,shift,left,right,coverage};
    }
    function refine(start,radius,count,steps){
      let x=start;
      for(let j=0;j<steps;j++){
        const current=measure(x,radius,count);
        if(Math.abs(current.shift)<radius*1e-7)break;
        x+=current.shift;
      }
      return x;
    }
    const initial=starts.map(x=>measure(x,gate,960)).sort((a,b)=>b.rank-a.rank);
    const ranked=[];
    for(const item of initial.slice(0,4)){
      const x=refine(item.offset,gate,1536,4);
      const y=refine(x,tol,2048,4);
      const res=measure(y,tol,3072);
      if(res.left&&res.right&&res.hits>=4)ranked.push(res);
    }
    if(!ranked.length)return null;
    ranked.sort((a,b)=>b.rank-a.rank);
    let x=refine(ranked[0].offset,tol,8192,5);
    let result=measure(x,tol,12288,true);
    if(!result.left||!result.right||result.hits<4||result.score<.02)return null;
    // On a partial scan a very tight fit can drift towards one unusually
    // smooth patch. Favor the wider consensus only if the strict support
    // is essentially unchanged. The displayed test always uses tol.
    if(gate>tol && result.score<.90 && result.rms>.20*tol){
      const robust=refine(x,gate,8192,5);
      if(Math.abs(robust-x)<.4*tol){
        const check=measure(robust,tol,12288,true);
        if(check.left && check.right && check.hits>=4 && check.score>=result.score-.02) result=check;
      }
    }
    // Preserve a preexisting indexed seam when only very slightly displaced.
    // Re-cutting microns away from it can introduce slivers.
    const seam=new Map(),near=Math.min(tol*.012,span[k]*5e-5);
    let peak=0,snap=0;
    for(let j=k;j<p.length;j+=3)if(Math.abs(p[j]-result.offset)<=near){
      const n=(seam.get(p[j])||0)+1;
      seam.set(p[j],n);
      if(n>peak){snap=p[j];peak=n}
    }
    if(peak>=3){
      const check=measure(snap,tol,12288,true);
      if(check.left && check.right && check.hits>=4 && check.score>=result.score-.001) result=check;
    }
    result.multiple=ranked.some(t=>Math.abs(t.offset-result.offset)>tol&&t.rank>result.rank-.04);
    result.rank*=.6+.4*result.coverage;
    return result;
  }

  function find(mesh,{axis=-1,tol=.5,prefer=0}={}){
    if(![-1,0,1,2].includes(axis))throw Error('Select X, Y, Z or all axes.');
    if(!Number.isFinite(tol)||tol<=0)throw Error('Set a positive symmetry tolerance in mm.');
    if(!mesh?.p||mesh.p.length<18)throw Error('Too few samples to find a mirror plane.');
    const tree=Surface.build(mesh),q=sample(mesh),n=q.length/3;
    const sorted=[0,1,2].map(k=>Float64Array.from({length:n},(_,j)=>q[3*j+k]).sort());
    const trim=Math.floor(n*.005);
    const span=sorted.map(a=>a[n-1-trim]-a[trim]);
    const choices=(axis<0?[0,1,2]:[axis]).map(k=>estimate(mesh,tree,q,sorted,span,k,tol)).filter(Boolean);
    if(!choices.length)throw Error('No opposing matches. Align the part to XYZ, check the tolerance or pick a midpoint.');
    choices.sort((a,b)=>b.rank-a.rank);
    const best=choices.find(t=>t.axis===prefer&&t.rank>=choices[0].rank-.015)||choices[0];
    const other=choices.filter(t=>t!==best);
    const warnings=[];
    if(best.score<.45||Math.min(best.left,best.right)<.10*best.n||best.n<.5*Math.min(n,12288))
      warnings.push('Limited matching surface. Check both sides or pick a midpoint.');
    if(best.coverage<.75)warnings.push('Matches cover only part of the span. Check the ends.');
    if(other.some(t=>t.rank>best.rank-.06 || Math.abs(t.score-best.score)<.05))
      warnings.push('Several axes fit similarly. Verify the intended mirror direction.');
    if(best.multiple)warnings.push('Several offsets fit similarly. Verify the seam.');
    const summary=({axis,offset,score,hits,n,rms,coverage})=>({axis,offset,score,hits,n,rms,coverage});
    return {...summary(best),ambiguous:warnings.length>0,warning:warnings.join(' '),alternatives:other.map(summary),kind:tree.kind,tol};
  }
  return {find};
})();
