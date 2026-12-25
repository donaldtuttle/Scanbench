// All geometry is observed in the active mesh's coordinate frame. These tests
// identify evidence worth checking, never a probability or intended part shape.
const Rescan = (() => {
  'use strict';
  const sub=(a,b)=>a.map((x,k)=>x-b[k]);
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const length=a=>Math.hypot(...a);
  const messages={
    paired:['Opposing rims','A through-hole and two blind pockets can leave the same rims.',
      'Scan into both marked ends at a tilt. Capture the sidewall and any ledge. Check the depth from both ends if the center stays hidden.'],
    multiple:['Several aligned rims','More than one connection is possible.',
      'Scan each opening from both faces. Measure the depth to each step or floor before joining any surfaces.'],
    wall:['Possible missing wall','Two long edges run in opposite directions. A cap could cut across the opening.',
      'Tilt toward the marked wall from each end. Capture both long edges and overlap the remaining sidewall.'],
    round:['Round opening','This rim could be the mouth of a drilled feature.',
      'Look down the marked opening, then tilt to capture the inner wall. Check the opposite face and measure the depth.'],
    bent:['Curved gap','The rim changes depth. A flat patch could erase a curve or step.',
      'Scan across the marked rim from two oblique angles. Include the adjoining faces and the bottom of the gap.'],
    review:['Irregular boundary','The rim failed a mesh check.',
      'Check the marked edges for duplicate surfaces or tears. Rescan from the opposite side with overlap on intact material.'],
    junction:['Untraced edges','These edges do not form separate closed rims.',
      'Inspect the marked region for split edges or overlapping scans. Acquire a continuous pass across the damaged boundary.']
  };
  function warning(kind,at){
    const [label,why,how]=messages[kind];
    return {kind,label,why,how,at};
  }

  // Midpoint subdivision turns each long side of a missing wall into many
  // short collinear segments. Test the straight runs as well as the raw edges.
  // This descriptor never changes the actual rim, indices or fill geometry.
  function crossesWall(edges,perimeter){
    if(edges.length<8)return false;
    const sizes=edges.map(e=>e.len).sort((a,b)=>a-b);
    const cut=Math.max(sizes[Math.floor(sizes.length/2)]*2.5,.115*perimeter);
    const long=edges.filter(e=>e.len>cut);
    return long.some(a=>long.some(b=>dot(a.d,b.d)<-.92*a.len*b.len));
  }
  function straightRuns(pts,edges){
    const corners=pts.filter((_,i)=>{
      const a=edges[(i+edges.length-1)%edges.length],b=edges[i];
      return dot(a.d,b.d)<=(1-1e-8)*a.len*b.len;
    });
    if(corners.length===pts.length)return edges;
    return corners.map((a,i)=>{
      const d=sub(corners[(i+1)%corners.length],a);
      return {d,len:length(d),corner:a};
    });
  }

  // Perimeter weighting keeps a densely sampled corner from pulling the
  // estimated center away from the feature. The area normal follows the loop.
  function describe(p,loop){
    const pts=loop.ids.map(v=>[p[v*3],p[v*3+1],p[v*3+2]]);
    const edges=[],c=[0,0,0],normal=[0,0,0];
    for(let i=0;i<pts.length;i++){
      const a=pts[i],b=pts[(i+1)%pts.length],d=sub(b,a),len=length(d);
      edges.push({d,len});
      for(let k=0;k<3;k++){
        c[k]+=(a[k]+b[k])*.5*(len/loop.perimeter);
        const j=(k+1)%3,h=(k+2)%3;
        normal[k]+=(a[j]-pts[0][j])*d[h]-(a[h]-pts[0][h])*d[j];
      }
    }
    const area=length(normal);
    if(!(area>0))return {c,local:'review'};
    const n=normal.map(x=>x/area);
    let lo=Infinity,hi=-Infinity,max=0;
    for(const a of pts){
      const v=sub(a,c),t=dot(v,n),r=length(v);
      lo=Math.min(lo,t);hi=Math.max(hi,t);max=Math.max(max,r);
    }
    const diameter=2*max,depth=hi-lo;
    function regular(samples){
      if(samples.length<8)return false;
      let mean=0,sum=0;
      for(const a of samples){
        const r=length(sub(a,c));
        mean+=r;sum+=r*r;
      }
      mean/=samples.length;
      return Math.sqrt(Math.max(0,sum/samples.length-mean*mean))/mean<=.045;
    }
    const desc={c,n,diameter,depth};
    // A missing sector can pass the capper's flatness check. Detect long
    // transversals independently, including on arbitrarily rotated parts.
    const runs=edges.length>=8?straightRuns(pts,edges):edges;
    if(crossesWall(edges,loop.perimeter)||(runs!==edges&&crossesWall(runs,loop.perimeter)))
      desc.local='wall';
    if(!desc.local&&depth>.085*diameter)desc.local='bent';
    // Chord midpoints lie closer to the center of a coarse circular rim.
    // Keep the original corner test as well as the measured sample test.
    if(!desc.local&&2*Math.PI*area/loop.perimeter**2>.85&&
       (regular(pts)||(runs!==edges&&regular(runs.map(e=>e.corner)))))desc.local='round';
    return desc;
  }

  function aligned(a,b){
    const small=Math.min(a.diameter,b.diameter);
    if(Math.max(a.diameter,b.diameter)>2*small || Math.abs(dot(a.n,b.n))<.94)return false;
    const x=b.c[0]-a.c[0],y=b.c[1]-a.c[1],z=b.c[2]-a.c[2];
    const d2=x*x+y*y+z*z;
    if(d2<(.025*small)**2)return false;
    // Require an axial displacement as well as roughly concentric rims.
    // Parallel boundaries on a single plate must not match one another.
    const da=x*a.n[0]+y*a.n[1]+z*a.n[2],db=x*b.n[0]+y*b.n[1]+z*b.n[2];
    const axial=Math.min(da*da,db*db);
    return axial>.72*d2 && d2-axial<(.18*small+.04*Math.sqrt(d2))**2;
  }

  function assess({p},data){
    const {loops}=data;
    const ds=loops.map(l=>describe(p,l));
    // Keep only the first candidate and a count, even on fragmented scans.
    const mates=new Int32Array(ds.length).fill(-1),counts=new Uint16Array(ds.length);
    // Curved sectors on unrelated walls can also face one another. Hold
    // them individually, while allowing a flat elongated slot to pair.
    const flat=[];
    ds.forEach((d,i)=>{
      if(d.n && d.depth<=(d.local==='wall' ? .06 : .16)*d.diameter)flat.push(i);
    });
    for(let i=0;i<flat.length;i++)for(let j=i+1;j<flat.length;j++){
      const a=flat[i],b=flat[j];
      if(!aligned(ds[a],ds[b]))continue;
      if(!counts[a]++)mates[a]=b;
      if(!counts[b]++)mates[b]=a;
    }
    for(const l of loops){
      const i=l.id,d=ds[i],mate=mates[i];
      let kind=d.local||(l.reason?'review':'');
      if(counts[i])kind=counts[i]===1&&counts[mate]===1?'paired':'multiple';
      if(!kind)continue;
      const flag=warning(kind,d.c);
      if(kind==='paired'){
        flag.mate=mate;
        flag.separation=length(sub(ds[mate].c,d.c));
      }
      if(l.reason)flag.check=l.reason;
      l.rescan=flag;
      l.reason='Rescan first. '+flag.label+'.';
    }
  }
  // Isolate connected sets of untraced edges, so each instruction points
  // at an actual tear instead of the center of several unrelated tears.
  function junctions({p},{edges,loops}){
    const traced=new Set(loops.flatMap(l=>l.ids)),adj=new Map();
    function link(a,b){
      if(!adj.has(a))adj.set(a,[]);
      adj.get(a).push(b);
    }
    for(let i=0;i<edges.length;i+=2){
      const a=edges[i],b=edges[i+1];
      if(!traced.has(a)){link(a,b);link(b,a);}
    }
    const groups=[];
    for(const first of adj.keys()){
      const todo=[first],segments=[],lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      while(todo.length){
        const a=todo.pop();
        if(!adj.has(a))continue;
        for(let k=0;k<3;k++){
          lo[k]=Math.min(lo[k],p[3*a+k]);hi[k]=Math.max(hi[k],p[3*a+k]);
        }
        for(const b of adj.get(a)){
          if(a<b)segments.push(a,b);
          if(adj.has(b))todo.push(b);
        }
        adj.delete(a);
      }
      const center=hi.map((x,k)=>(x+lo[k])/2);
      groups.push({...warning('junction',center),segments,span:length(sub(hi,lo))});
    }
    return groups;
  }
  return {assess,junctions};
})();
