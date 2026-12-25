// Unorganized scanner samples, not a height map. Each sample proposes faces
// from a local tangent plane. See docs/credits.md for related prior work.
const CloudMesh=(()=>{
  'use strict';
  const LIMIT=65536,K=24;
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=v=>{const d=Math.hypot(...v);return d?v.map(x=>x/d):[0,0,0]};
  const delta=(p,i,j)=>[p[3*j]-p[3*i],p[3*j+1]-p[3*i+1],p[3*j+2]-p[3*i+2]];
  const byXYZ=p=>(a,b)=>p[a*3]-p[b*3]||p[a*3+1]-p[b*3+1]||p[a*3+2]-p[b*3+2];

  // Bound the working set. Use a measured point near each occupied voxel's
  // center, never an interpolated point between two sheets.
  function sample(p){
    const n=p.length/3,order=byXYZ(p);
    let ids=[],voxel=0;
    if(n<=LIMIT){
      for(let i=0;i<n;i++)ids.push(i);
    }else{
      const {lo,size}=bounds({p}),span=Math.max(...size);
      if(!span)throw Error('All the samples coincide.');
      for(let res=32768;res>=1;res=Math.floor(res*.72)){
        voxel=span/res;
        const cells=new Map(),r=res+1;
        function cell(i){
          const x=(p[3*i]-lo[0])/voxel,y=(p[3*i+1]-lo[1])/voxel,z=(p[3*i+2]-lo[2])/voxel;
          const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z);
          const key=(a*r+b)*r+c,dist=(x-a-.5)**2+(y-b-.5)**2+(z-c-.5)**2;
          const prev=cells.get(key);
          if(!prev||dist<prev.dist||dist===prev.dist&&order(i,prev.i)<0)cells.set(key,{i,dist});
        }
        for(let i=0;i<n&&cells.size<=LIMIT;i++)cell(i);
        if(cells.size<=LIMIT){ids=Array.from(cells.values(),v=>v.i);break}
      }
    }
    ids.sort(order);
    let len=0;
    for(const id of ids)if(!len||order(id,ids[len-1]))ids[len++]=id;
    if(len<3)throw Error('At least three distinct points are needed.');
    const out=new p.constructor(3*len);
    for(let i=0;i<len;i++)for(let k=0;k<3;k++)out[3*i+k]=p[3*ids[i]+k];
    return {points:out,voxel};
  }

  function neighbors(p){
    const n=p.length/3,k=Math.min(K,n-1),ids=new Uint32Array(k*n);
    const dist=new Float64Array(k),local=new Float64Array(n);
    let row,first,used;
    // The same kd tree as ICP. The farthest of k retained points bounds
    // the next search branch. Resolve equal distances by sorted position.
    const query=Registration.makeSearch(p,(id,d)=>{
      if(id!==row){
        let t=used;
        while(t&&(dist[t-1]>d||dist[t-1]===d&&ids[first+t-1]>id)){
          if(t<k){dist[t]=dist[t-1];ids[first+t]=ids[first+t-1]}
          t--;
        }
        if(t<k){ids[first+t]=id;dist[t]=d;if(used<k)used++}
      }
      return used<k?Infinity:dist[k-1];
    });
    for(row=0;row<n;row++){
      first=row*k;used=0;
      query(p[3*row],p[3*row+1],p[3*row+2],Infinity);
      local[row]=Math.sqrt(dist[Math.min(3,k-1)]);
    }
    const spacing=local.slice().sort()[n>>1];
    return {ids,k,spacing,local};
  }

  // Centering the full neighborhood reduces the bias at a thin rim,
  // where the query lies to one side of both the edge and the midplane.
  function centered(offsets){
    const sum=[0,0,0],n=offsets.length+1;
    for(const d of offsets)for(let k=0;k<3;k++)sum[k]+=d[k];
    const cov=Array(9);
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      let value=-sum[i]*sum[j]/n;
      for(const d of offsets)value+=d[i]*d[j];
      cov[3*i+j]=value;
    }
    return Registration.eigen(cov,3)[2].axis;
  }

  // A plane cutting across the rim of a thin sheet can outvote either
  // face. Test for two tight parallel bands in the larger neighborhood.
  // Fit both bands with a common normal after removing their own centroids.
  function layers(offsets,axis,scale,refine=false){
    let far=0,low=0,high=0;
    for(const d of offsets){
      const h=dot(axis,d);
      low=Math.min(low,h);high=Math.max(high,h);
      if(Math.abs(h)>Math.abs(far))far=h;
    }
    if(Math.abs(far)<.09*scale||Math.abs(far)>2*scale)return;
    const mid=(low+high)/2;
    const sums=[[0,0,0],[0,0,0]],counts=[1,0];

    for(let i=0;i<offsets.length;i++){
      const d=offsets[i],t=dot(axis,d)/far;
      if(!refine&&(t<-.46||t>.45&&t<.55))return;
      const side=refine?Number((t*far-mid)*mid>0):Number(t>.5);
      counts[side]++;
      for(let k=0;k<3;k++)sums[side][k]+=d[k];
    }
    if(Math.min(...counts)<4)return;
    const [left,right]=sums.map((v,i)=>v.map(x=>x/counts[i]));
    let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0;
    for(let i=0;i<offsets.length;i++){
      const [x,y,z]=offsets[i];
      xx+=x*x;xy+=x*y;xz+=x*z;yy+=y*y;yz+=y*z;zz+=z*z;
    }
    for(const [j,[x,y,z]] of [left,right].entries()){
      const w=counts[j];
      xx-=x*x*w;xy-=x*y*w;xz-=x*z*w;yy-=y*y*w;yz-=y*z*w;zz-=z*z*w;
    }
    const [,b,c]=Registration.eigen([xx,xy,xz,xy,yy,yz,xz,yz,zz],3);
    if(b.value<scale*scale)return;
    const normal=c.axis,h0=dot(normal,left),h1=dot(normal,right),gap=Math.abs(h1-h0);

    if(gap<.09*scale||gap>1.8*scale)return;
    if(c.value>(offsets.length+1)*Math.min(.026*scale,.17*gap)**2)
      return refine?layers(offsets,normal,scale):undefined;
    return {normal,flat:true,gap,slab:gap*.5,center:h0};
  }

  // Fit the plane around the query, looking for an especially strong
  // coplanar subset when another wall contributes to the neighborhood.
  function tangent(offsets,scale){
    const v=offsets.slice(0,16);
    let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0;
    for(const [x,y,z] of v){
      const w=1/(scale*scale+x*x+y*y+z*z);
      xx+=x*x*w;xy+=x*y*w;xz+=x*z*w;yy+=y*y*w;yz+=y*z*w;zz+=z*z*w;
    }
    const [a,b,c]=Registration.eigen([xx,xy,xz,xy,yy,yz,xz,yz,zz],3);
    if(!(b.value>a.value*1e-5))return null;
    let normal=c.axis,flat=c.value<=b.value*.012;
    if(v.length>=6&&c.value>b.value*.00005){
      let best=0,layer=c.value<b.value*.11?layers(offsets,centered(offsets),scale,true):null;
      if(layer)return layer;
      const tol=scale*.075;
      for(let i=0;i<Math.min(9,v.length);i++)for(let j=0;j<i;j++){
        const candidate=unit(cross(v[i],v[j]));
        if(!dot(candidate,candidate))continue;
        let score=0;
        for(const d of v)score+=Math.max(0,1-Math.abs(dot(candidate,d))/tol);
        if(!layer&&score>=2.8)layer=layers(offsets,candidate,scale);
        if(score>best){best=score;normal=candidate}
      }
      if(layer)return layer;
      if(flat)return {normal:c.axis,flat};
      if(best>=Math.max(5,v.length*.42))flat=true;
      else if(c.value>b.value*.65)return null;
      else normal=c.axis;
    }
    return {normal,flat};
  }

  // In the local tangent plane, clip a perpendicular bisector against all
  // the other sites. Each finite upper endpoint proposes one incident
  // triangle. Use full 3-D squared distances on the right side, so points
  // on a different surface don't collapse onto this one. A tiny stable
  // weight breaks ties on exactly circular samples such as square grids.
  function propose(p,nn,maxEdge){
    const {ids,k,local,spacing}=nn,n=p.length/3;
    const votes=new Map(),planes=new Array(n);
    const weight=new Float64Array(n);
    for(let i=0;i<n;i++){
      let t=Math.imul(i+1,0x9e3779b1);
      t=Math.imul(t^(t>>>16),0x85ebca6b);
      weight[i]=(t>>>0)/4294967296*1e-7*Math.min(spacing,local[i])**2;
    }
    const x=new Float64Array(k),y=new Float64Array(k),rhs=new Float64Array(k),sites=new Uint32Array(k);
    for(let i=0;i<n;i++){
      const offsets=[];
      for(let q=0;q<k;q++){
        const d=delta(p,i,ids[i*k+q]);
        if(dot(d,d)>(local[i]*2.6)**2)break;
        offsets.push(d);
      }
      const plane=tangent(offsets,local[i]);
      if(!plane)continue;
      planes[i]=plane;
      const normal=plane.normal;
      const u=unit(cross(normal,Math.abs(normal[0])<.8?[1,0,0]:[0,1,0])),v=cross(normal,u);
      const limit=plane.flat ? .22 : .76;
      let count=0;
      for(let q=0;q<offsets.length;q++){
        const d=offsets[q],d2=dot(d,d),j=ids[i*k+q];
        const height=dot(normal,d);
        if(Math.abs(height)>limit*Math.sqrt(d2)||plane.slab&&Math.abs(height-plane.center)>plane.slab)continue;
        sites[count]=j;x[count]=dot(u,d);y[count]=dot(v,d);
        rhs[count++]=(d2+weight[i]-weight[j])/2;
      }
      for(let j=0;j<count;j++){
        const X=x[j],Y=y[j],den=X*X+Y*Y;
        if(!(den>0))continue;
        let hi=Infinity,lo=-Infinity,last=-1;
        for(let q=0;q<count;q++){
          if(q===j)continue;
          const side=X*y[q]-Y*x[q],rem=den*rhs[q]-rhs[j]*(X*x[q]+Y*y[q]);
          if(side>0){
            const t=rem/side;
            if(t<hi){hi=t;last=q}
          }else if(side<0)lo=Math.max(lo,rem/side);
          else if(rem<0){last=-1;break}
          if(lo>=hi)break;
        }
        if(last<0||lo>=hi||(rhs[j]**2+hi**2)>den*(maxEdge*.64)**2)continue;
        const m=sites[j],s=sites[last];
        const a=Math.min(i,m,s),c=Math.max(i,m,s),b=i+m+s-a-c;
        const key=(a*n+b)*n+c;
        votes.set(key,(votes.get(key)||0)+1);
      }
    }
    function misses({slab,normal,center},u,v,s,t){
      return slab&&(Math.abs(s*dot(normal,u)-center)>slab||Math.abs(t*dot(normal,v)-center)>slab);
    }
    const faces=[];
    for(const [key,support] of votes){
      if(support<2)continue;
      const c=key%n,b=Math.floor(key/n)%n,a=Math.floor(key/n/n);
      if(!planes[a]||!planes[b]||!planes[c])continue;
      const ab=delta(p,a,b),ac=delta(p,a,c),bc=delta(p,b,c);
      const d=Math.max(dot(ab,ab),dot(ac,ac),dot(bc,bc));
      if(d>maxEdge**2*(1+1e-12))continue;
      // Even a single vertex with a reliable two-layer fit can veto a bridge.
      if(misses(planes[a],ab,ac,1,1)||misses(planes[b],ab,bc,-1,1)||misses(planes[c],ac,bc,-1,-1))continue;
      const normal=cross(ab,ac),area=Math.sqrt(dot(normal,normal));
      if(!(area>.035*d))continue;
      const fit=Math.min(...[a,b,c].map(i=>Math.abs(dot(planes[i].normal,normal))/area));
      if(fit<.38)continue;
      faces.push({a,b,c,score:support+.3*fit+.5*area/d});
    }
    return faces.sort((a,b)=>b.score-a.score);
  }

  // Strongest local agreement first. Avoid triangles folded back onto
  // an occupied side, and never admit a third face to the same edge.
  function assemble(p,faces,screen=true){
    const n=p.length/3,edge=new Map(),f=[],mate=new Int32Array(3*faces.length).fill(-1);
    const next=i=>i%3===2?i-2:i+1;
    const key=(a,b)=>Math.min(a,b)*n+Math.max(a,b);
    const compatible=(i,a,b,c)=>{
      if(i===undefined)return true;
      if(mate[i]>=0)return false;
      const ab=delta(p,a,b),u=cross(ab,delta(p,a,c)),v=cross(ab,delta(p,a,f[next(next(i))]));
      return dot(u,v)<=.10*Math.sqrt(dot(u,u)*dot(v,v));
    };
    for(const {a,b,c} of faces){
      const i=edge.get(key(a,b)),j=edge.get(key(b,c)),k=edge.get(key(c,a));
      if(!compatible(i,a,b,c)||!compatible(j,b,c,a)||!compatible(k,c,a,b))continue;
      const start=f.length;
      f.push(a,b,c);
      for(let t=start;t<start+3;t++){
        const id=key(f[t],f[next(t)]),other=edge.get(id);
        if(other===undefined)edge.set(id,t);
        else{mate[t]=other;mate[other]=t}
      }
    }
    if(!f.length)throw Error('No supported triangles. Check spacing, increase the edge limit or try a denser scan.');

    // Propagate winding across each edge-connected patch. Use positive
    // signed volume on closed shells. Open patches have no intrinsic outside.
    const flip=new Int8Array(f.length/3),queue=new Uint32Array(f.length/3);
    for(let start=0;start<flip.length;start++)if(!flip[start]){
      const origin=f[start*3];
      let end=1,volume=0;
      queue[0]=start;flip[start]=1;
      for(let j=0;j<end;j++){
        const t=queue[j],i=t*3;
        const a=delta(p,origin,f[i]),b=delta(p,origin,f[i+1]),c=delta(p,origin,f[i+2]);
        volume+=flip[t]*dot(a,cross(b,c));
        for(let u=i;u<i+3;u++){
          const v=mate[u];
          if(v<0)continue;
          const r=Math.floor(v/3);
          if(flip[r])continue;
          flip[r]=(f[u]===f[v]?-1:1)*flip[t];queue[end++]=r;
        }
      }
      if(volume<0)for(let j=0;j<end;j++)flip[queue[j]]*=-1;
    }
    // Compact only vertices that have triangle support. Separate fans
    // that touch only at one point, rather than welding two surfaces.
    const indices=new Uint32Array(f.length),visited=new Uint8Array(f.length),used=new Uint8Array(n),positions=[];
    let unique=0;
    for(let i=0;i<f.length;i++)if(!visited[i]){
      const v=f[i],id=positions.length/3;
      if(!used[v]){used[v]=1;unique++}
      positions.push(p[v*3],p[v*3+1],p[v*3+2]);
      queue[0]=i;visited[i]=1;
      let end=1;
      for(let j=0;j<end;j++){
        const t=queue[j];
        indices[t]=id;
        for(const e of [t,next(next(t))]){
          let u=mate[e];
          if(u<0)continue;
          if(f[u]!==v)u=next(u);
          if(!visited[u]){visited[u]=1;queue[end++]=u}
        }
      }
    }
    for(let i=0;i<flip.length;i++)if(flip[i]<0){
      const t=3*i+1,h=indices[t];indices[t]=indices[t+1];indices[t+1]=h;
    }
    const m={p:new p.constructor(positions),f:indices};
    // Leave a gap where candidates disagree. Rebuild edge adjacency after
    // removing both participants in each detected interior crossing.
    if(screen){
      const bad=new Uint8Array(f.length/3);
      if(Crossings.check(m,null,bad).crossings){
        const kept=[];
        for(let t=0;t<f.length;t+=3)if(!bad[t/3])kept.push({a:f[t],b:f[t+1],c:f[t+2]});
        return {...assemble(p,kept,false),omitted:bad.length-kept.length};
      }
    }
    return {m,used:unique};
  }

  function run(input,{maxEdge=0}={}){
    if(!input?.p||input.p.length%3||input.p.length<9||input.f?.length)
      throw Error('Open a point cloud with at least three points and no faces.');
    if(!Number.isFinite(maxEdge)||maxEdge<0)throw Error('Use 0 for automatic spacing or a positive edge length.');
    for(const v of input.p)if(!Number.isFinite(v))throw Error('Invalid point coordinates.');
    const {points:p,voxel}=sample(input.p),nn=neighbors(p);
    const limit=maxEdge||1.95*nn.spacing;
    const faces=propose(p,nn,limit);
    const {m,used,omitted=0}=assemble(p,faces);
    m.box=bounds(m);
    return {m,info:{input:input.p.length/3,samples:p.length/3,used,voxel,omitted,
      spacing:nn.spacing,maxEdge:limit,now:Quality.audit(m)}};
  }
  return {run};
})();
