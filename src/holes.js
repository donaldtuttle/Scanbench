// Conservative boundary repair for indexed surfaces. Preserve both positions
// and face order so the viewport can distinguish the newly appended faces.
const Holes = (() => {
  "use strict";

  function trace({p,f},keepEdges=false) {
    const edges=[];
    if (!f.length) throw Error("Hole repair needs a triangle mesh.");
    const n=p.length/3, next=new Int32Array(n), prev=new Int32Array(n), dirty=new Uint8Array(n);
    // Store successor+1 in the direction required by the cap, so that the
    // original and new triangles traverse every rim edge in opposite directions.
    const report=Surgery.audit({p,f}, (i,state)=>{
      if(!state){dirty[f[i]]=dirty[f[i+1]]=dirty[f[i+2]]=1;return;}
      const u=f[i%3===2?i-2:i+1], v=f[i];
      if(state!==1){dirty[u]=dirty[v]=1;return;}
      if(keepEdges&&edges.length<200000)edges.push(u,v);
      next[u]=next[u] ? -1 : v+1;
      prev[v]=prev[v] ? -1 : u+1;
    });
    const loops=[], caps=[], visited=new Uint8Array(n);
    let blocked=report.boundary;
    if(blocked>100000) throw Error("More than 100,000 open edges. Isolate a welded surface first.");
    for(let start=0;start<n;start++) {
      if(visited[start] || next[start]<=0) continue;
      let v=start, perimeter=0, reason="";
      const ids=[], lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
      do {
        if(visited[v] || next[v]<=0 || prev[v]<=0) break;
        visited[v]=1;
        if(dirty[v]) reason="Rim touches invalid faces or edges.";
        ids.push(v);
        const u=next[v]-1;
        for(let k=0;k<3;k++) {
          const x=p[3*v+k];
          if(x<lo[k])lo[k]=x;
          if(x>hi[k])hi[k]=x;
        }
        perimeter+=Math.hypot(p[3*v]-p[3*u],p[3*v+1]-p[3*u+1],p[3*v+2]-p[3*u+2]);
        v=u;
      } while(v!==start);
      if(v!==start || ids.length<3) continue;
      blocked-=ids.length;
      const span=Math.hypot(...hi.map((x,k)=>x-lo[k]));
      const center=hi.map((x,k)=>(x+lo[k])/2);
      const loop={id:loops.length,ids,center,span,perimeter,reason};
      loops.push(loop);
      if(loops.length>4096) throw Error("Over 4,096 loops. Isolate a connected surface first.");
      if(!reason) {
        try { caps.push(Cap.triangulate(p,ids)); }
        catch(e) { loop.reason=e.message;caps.push(null); }
      } else caps.push(null);
    }
    return {report,loops,caps,next,prev,blocked,edges};
  }

  // Test cap faces against the original scan. The general crossing audit
  // excludes connected pairs and coplanar overlaps, both important here.
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const norm=a=>{const d=Math.hypot(...a);return d?a.map(x=>x/d):null;};
  function triangle(p,ids){
    const q=ids.map(i=>[p[3*i],p[3*i+1],p[3*i+2]]);
    const n=norm(cross(sub(q[1],q[0]),sub(q[2],q[0])));
    if(!n) return null;
    const sides=q.map((a,i)=>norm(cross(n,sub(q[(i+1)%3],a))));
    return {ids,q,n,sides};
  }

  // Clip segment ab to a thin triangular prism. Includes coplanar contacts,
  // even when a complete triangle lies inside another without crossing edges.
  function hits(a,b,t){
    let lo=0, hi=1;
    for(let j=0;j<5;j++){
      const axis=j<3?t.sides[j]:t.n;
      const origin=j<3?t.q[j]:t.q[0], sign=j===4?-1:1;
      const x=sign*dot(axis,sub(a,origin))+1e-9, y=sign*dot(axis,sub(b,origin))+1e-9;
      if(x<0 && y<0)return false;
      if(x<0)lo=Math.max(lo,x/(x-y));
      if(y<0)hi=Math.min(hi,x/(x-y));
      if(lo>hi)return false;
    }
    return true;
  }
  function contact(a,b,next){
    const shared=a.ids.filter(i=>b.ids.includes(i));
    if(shared.length===3)return true;
    if(shared.length===2){
      // A pre-existing diagonal would become non-manifold. Across a genuine
      // rim, a fold within ~2.6 degrees of 180 can double a noisy flat sheet.
      const [u,v]=shared;
      return (next[u]!==v+1 && next[v]!==u+1) || dot(a.n,b.n)<-0.999;
    }
    for(let j=0;j<3;j++) {
      const k=(j+1)%3;
      // With one shared corner, only the opposite edges can distinguish
      // additional overlap from ordinary contact at that vertex.
      if(!shared.length || a.ids[(j+2)%3]===shared[0])
        if(hits(a.q[j],a.q[k],b))return true;
      if(!shared.length || b.ids[(j+2)%3]===shared[0])
        if(hits(b.q[j],b.q[k],a))return true;
    }
    return false;
  }

  // Index only proposed triangles. Stream the existing scan once, even for a
  // large batch of holes. The tree is temporary and never crosses the worker.
  function box(p,i,j,k){
    const x=3*i,y=3*j,z=3*k;
    return [Math.min(p[x],p[y],p[z]),Math.min(p[x+1],p[y+1],p[z+1]),Math.min(p[x+2],p[y+2],p[z+2]),
            Math.max(p[x],p[y],p[z]),Math.max(p[x+1],p[y+1],p[z+1]),Math.max(p[x+2],p[y+2],p[z+2])];
  }
  function tree(items) {
    if(items.length===1)return items[0];
    const b=items[0].box.slice();
    for(const t of items)for(let k=0;k<3;k++){
      b[k]=Math.min(b[k],t.box[k]); b[k+3]=Math.max(b[k+3],t.box[k+3]);
    }
    let axis=0;
    for(let k=1;k<3;k++)if(b[k+3]-b[k]>b[axis+3]-b[axis])axis=k;
    const mid=items.length>>1;
    items.sort((a,b)=>(a.box[axis]+a.box[axis+3])-(b.box[axis]+b.box[axis+3]));
    return {box:b,left:tree(items.slice(0,mid)),right:tree(items.slice(mid))};
  }
  function visit(node,b,test){
    const a=node.box;
    if(a[0]>b[3]||a[1]>b[4]||a[2]>b[5]||b[0]>a[3]||b[1]>a[4]||b[2]>a[5])return;
    if(node.left){visit(node.left,b,test);visit(node.right,b,test);}
    else test(node);
  }

  function screen({p,f},{loops,caps,next,prev},selected) {
    const faces=[], fans=new Map();
    for(const loop of loops) {
      if(loop.reason || (selected && !selected.has(loop.id)))continue;
      for(const v of loop.ids)fans.set(v,new Map());
      const tris=caps[loop.id];
      for(let i=0;i<tris.length;i+=3) {
        const a=tris[i],b=tris[i+1],c=tris[i+2];
        const tri=triangle(p,[a,b,c]);
        if(!tri)throw Error("Cap contains a flat triangle.");
        faces.push({box:box(p,a,b,c),tri,loop});
      }
    }
    if(!faces.length)return;
    const root=tree(faces);
    let a,b,c,source;
    function compare(t){
      if(t.loop.reason)return;
      if(source===undefined)source=triangle(p,[a,b,c]);
      if(source && contact(source,t.tri,next))t.loop.reason="Cap overlaps or folds back onto the surface.";
    }
    for(let i=0;i<f.length;i+=3){
      a=f[i];b=f[i+1];c=f[i+2];
      fans.get(a)?.set(b,c);fans.get(b)?.set(c,a);fans.get(c)?.set(a,b);
      source=undefined;
      visit(root,box(p,a,b,c),compare);
    }
    for(const loop of loops){
      if(loop.reason || (selected && !selected.has(loop.id)))continue;
      // Each rim vertex must have one connected fan, without a second shell
      // touching the same vertex. An edge-count test alone would miss this.
      for(const v of loop.ids){
        const fan=fans.get(v);
        let a=prev[v]-1,steps=0;
        while(fan.has(a) && steps<fan.size){a=fan.get(a);steps++;}
        if(steps!==fan.size || a!==next[v]-1){
          loop.reason="Rim touches a split surface.";
          break;
        }
      }
    }
    if(!selected || selected.size<2 || loops.some(l=>selected.has(l.id) && l.reason))return;
    for(const face of faces)visit(root,face.box,t=>{
      if(t.loop.id>face.loop.id && contact(face.tri,t.tri,next))
        throw Error("Selected caps intersect. Preview each separately.");
    });
  }

  function scan(m,policy) {
    const data=trace(m,!!policy);
    screen(m,data);
    const result={loops:data.loops,boundary:data.report.boundary,blocked:data.blocked};
    if(policy){
      policy.assess(m,data);
      if(data.blocked)result.junctions=policy.junctions(m,data);
    }
    return result;
  }

  function fill(mesh,{ids}={},policy) {
    if(!Array.isArray(ids) || !ids.length) throw Error("Select at least one opening.");
    const selected=new Set(ids);
    if(selected.size!==ids.length)throw Error("Select each opening only once.");
    const data=trace(mesh);
    if(policy)policy.assess(mesh,data);
    const chosen=ids.map(id=>{
      if(!Number.isInteger(id)||id<0||id>=data.loops.length)throw Error("Invalid selection. Find holes again.");
      return data.loops[id];
    });
    screen(mesh,data,selected);
    let edges=0,added=0;
    for(const loop of chosen) {
      if(loop.reason)throw Error("Opening "+(loop.id+1)+". "+loop.reason);
      edges+=loop.ids.length;
      added+=data.caps[loop.id].length/3;
    }
    const before={...data.report,crossings:Crossings.check(mesh).crossings};
    const m={p:mesh.p.slice(),f:new Uint32Array(mesh.f.length+3*added)};
    m.f.set(mesh.f);
    let offset=mesh.f.length;
    for(const loop of chosen) {
      const tris=data.caps[loop.id];
      m.f.set(tris,offset);
      offset+=tris.length;
    }
    const after={...Surgery.audit(m),crossings:Crossings.check(m).crossings};
    if(after.boundary!==before.boundary-edges || after.degenerate!==before.degenerate ||
       after.components!==before.components || after.nonmanifold!==before.nonmanifold ||
       after.inconsistent!==before.inconsistent || after.crossings!==before.crossings)
      throw Error("The proposed fill failed the mesh checks. Try a smaller selection.");
    return {m,info:{before,after,filled:chosen.length,added}};
  }
  return {scan,fill};
})();
