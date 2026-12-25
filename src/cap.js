// Triangulate one oriented, simple rim using the original vertices.
// Topology and collisions against the rest of the shell are checked in holes.js.
const Cap = (() => {
  'use strict';
  const limit=1024, eps=1e-13, minCos=.35;
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const unit=v=>{
    const len=Math.hypot(...v);
    if (!(len>eps)) throw Error('The rim is flat along a line or crosses itself.');
    return v.map(t=>t/len);
  };

  function project(p,ids,importQuad){
    const n=ids.length, lo=[Infinity,Infinity,Infinity], hi=lo.map(v=>-v);
    if(new Set(ids).size!==n) throw Error('The rim passes through a vertex twice.');
    for(const i of ids){
      if(!Number.isInteger(i) || i<0 || 3*i+2>=p.length) throw Error('Invalid rim vertex.');
      for(let d=0;d<3;d++){
        const t=p[3*i+d];
        if(!Number.isFinite(t)) throw Error('Invalid rim coordinate.');
        lo[d]=Math.min(lo[d],t); hi[d]=Math.max(hi[d],t);
      }
    }
    // Use dimensionless tolerances, even for a very small gap far from the origin.
    const size=hi.map((v,d)=>v-lo[d]), span=Math.hypot(...size);
    if(!Number.isFinite(span)||span===0) throw Error('The rim has no usable span.');
    const q=Array.from(ids,i=>lo.map((v,d)=>(p[3*i+d]-v-.5*size[d])/span));
    // Oriented area normal makes the rim counterclockwise in this local frame.
    const sum=[0,0,0];
    for(let i=0;i<n;i++){
      const a=cross(q[i],q[(i+1)%n]);
      for(let d=0;d<3;d++) sum[d]+=a[d];
    }
    const w=unit(sum), u=unit(cross(Math.abs(w[0])<.8?[1,0,0]:[0,1,0],w)), v=cross(w,u);
    const x=q.map(t=>dot(u,t)), y=q.map(t=>dot(v,t)), z=q.map(t=>dot(w,t));
    if(Math.max(...z)-Math.min(...z)>.12){
      // A measured OBJ quad can curve across its diagonal. Only allow this
      // for a convex projection and a mild fold. Hole repair stays strict.
      if(!importQuad||n!==4)throw Error('The rim bends too far out of plane.');
      const normal=i=>{
        const [a,b,c]=[i,(i+1)%4,(i+2)%4];
        const ab=q[b].map((v,k)=>v-q[a][k]),ac=q[c].map((v,k)=>v-q[a][k]);
        const face=unit(cross(ab,ac));
        if(dot(face,w)<minCos)throw Error('Folded or nonconvex OBJ quad.');
        return face;
      };
      const normals=[0,1,2,3].map(normal);
      if(dot(normals[0],normals[2])<Math.SQRT1_2)throw Error('OBJ quad bends too far across its diagonal.');
      return {x,y,z,split:true};
    }
    return {x,y,z};
  }

  function triangulate(p,ids,importQuad=false){
    const n=ids?.length;
    if(!p || p.length%3 || !Number.isInteger(n) || n<3) throw Error('A rim needs at least three vertices.');
    if(n>limit) throw Error('More than 1,024 rim vertices. Split or simplify this gap first.');
    const {x,y,z,split}=project(p,ids,importQuad);
    const turn=(a,b,c)=>(x[b]-x[a])*(y[c]-y[a])-(y[b]-y[a])*(x[c]-x[a]);
    const len2=(a,b)=>(x[b]-x[a])**2+(y[b]-y[a])**2+(z[b]-z[a])**2;
    const apart=(a,b)=>a>eps && b>eps || a< -eps && b< -eps;
    // Reject self-crossings, coincident segments and nonadjacent point contacts.
    for(let i=0;i<n;i++){
      const j=(i+1)%n, xy=(x[j]-x[i])**2+(y[j]-y[i])**2;
      if(xy<1e-18 || xy<minCos**2*len2(i,j)) throw Error('The rim folds back or has coincident points.');
      for(let k=i+2;k<n;k++){
        const l=(k+1)%n;
        if(l===i || Math.max(x[k],x[l])<Math.min(x[i],x[j])-eps ||
           Math.max(x[i],x[j])<Math.min(x[k],x[l])-eps ||
           Math.max(y[k],y[l])<Math.min(y[i],y[j])-eps ||
           Math.max(y[i],y[j])<Math.min(y[k],y[l])-eps) continue;
        if(!apart(turn(i,j,k),turn(i,j,l)) && !apart(turn(k,l,i),turn(k,l,j)))
          throw Error('The projected rim crosses or touches itself.');
      }
    }

    // Larger projected area per squared edge length favors compact triangles.
    // A positive projected area also keeps every face in the requested winding.
    function quality(a,b,c){
      const area=turn(a,b,c);
      if(area<=eps) return 0;
      const nx=(y[b]-y[a])*(z[c]-z[a])-(z[b]-z[a])*(y[c]-y[a]);
      const ny=(z[b]-z[a])*(x[c]-x[a])-(x[b]-x[a])*(z[c]-z[a]);
      if(area**2<minCos**2*(area**2+nx**2+ny**2)) return 0;
      return area/(len2(a,b)+len2(b,c)+len2(c,a));
    }
    if(split){
      if(!quality(0,1,2)||!quality(0,2,3))throw Error('Degenerate OBJ quad.');
      return [ids[0],ids[1],ids[2],ids[0],ids[2],ids[3]];
    }
    const prev=Array.from(ids,(_,i)=>(i+n-1)%n), next=prev.map((_,i)=>(i+1)%n);
    function ear(b){
      const a=prev[b], c=next[b], score=quality(a,b,c);
      if(!score) return 0;
      // Include points ON the proposed diagonal. Skipping these would leave
      // T-junctions at collinear samples, which show up as leaks after export.
      for(let d=next[c];d!==a;d=next[d])
        if(turn(a,b,d)>=-eps && turn(b,c,d)>=-eps && turn(c,a,d)>=-eps) return 0;
      return score;
    }
    const scores=next.map((_,i)=>ear(i)), result=[];
    let head=0;
    for(let left=n;left>3;left--){
      let best=-1, score=0;
      for(let i=0;i<n;i++){
        if(!scores[i]) continue;
        // For a quadrilateral consider both faces of each possible split.
        const s=left===4?Math.min(scores[i],quality(prev[i],next[i],next[next[i]])):scores[i];
        if(s>score){score=s;best=i;}
      }
      if(best<0) throw Error('Cannot cap this rim without folds or flat triangles.');
      const a=prev[best], c=next[best];
      result.push(ids[a],ids[best],ids[c]);
      next[a]=c; prev[c]=a; head=c;
      scores[best]=0;
      scores[a]=ear(a); scores[c]=ear(c);
    }
    const a=prev[head],c=next[head];
    if(!quality(a,head,c)) throw Error('The last cap triangle would be too steep or flat.');
    result.push(ids[a],ids[head],ids[c]);
    return result;
  }
  return {triangulate};
})();
