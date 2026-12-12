// Intersections of the triangulated surface with an infinite world-axis line.
// Coordinates are in mm. The caller decides which pair of hits to measure.
// Uses Surgery.audit to flag mesh-wide edge problems, even on an even hit count.
const Sections = (() => {
  'use strict';
  const E=32*Number.EPSILON;
  // Roundoff filter in projected coordinates relative to the requested line.
  // A zero classifies an edge or vertex contact, not a global mm tolerance.
  function area(x,y,u,v) {
    const a=x*v,b=y*u;
    return Math.abs(a-b)<=E*(Math.abs(a)+Math.abs(b)) ? 0 : a-b;
  }
  function spans(x,y,u,v) {
    return x*u+y*v<=E*(Math.abs(x*u)+Math.abs(y*v));
  }
  function line(mesh,{axis,at}={}) {
    if(![0,1,2].includes(axis)) throw Error('Choose X, Y or Z for the section line.');
    const u=(axis+1)%3,v=(axis+2)%3;
    if(!at||at.length!==3||!Number.isFinite(at[u])||!Number.isFinite(at[v]))
      throw Error('Enter the two fixed coordinates in millimeters.');
    if(!mesh?.p?.length||!mesh?.f?.length)
      throw Error('Line measurements require a mesh with triangles.');
    const topology=Surgery.audit(mesh);
    const {p,f}=mesh, X=at[u],Y=at[v],events=[];
    let grazing=false;
    // Always interpolate the same way on both sides of a shared mesh edge.
    function edge(a,b,sign) {
      if(a>b){const t=a;a=b;b=t}
      const k=Math.abs(p[b+u]-p[a+u])>=Math.abs(p[b+v]-p[a+v])?u:v;
      const fraction=(at[k]-p[a+k])/(p[b+k]-p[a+k]);
      events.push({z:p[a+axis]+fraction*(p[b+axis]-p[a+axis]),sign,key:a+'/'+b});
    }
    for(let i=0;i<f.length;i+=3) {
      const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3;
      const ax=p[a+u]-X,bx=p[b+u]-X,cx=p[c+u]-X;
      if(Math.min(ax,bx,cx)>0||Math.max(ax,bx,cx)<0)continue;
      const ay=p[a+v]-Y,by=p[b+v]-Y,cy=p[c+v]-Y;
      if(Math.min(ay,by,cy)>0||Math.max(ay,by,cy)<0)continue;
      const A=area(bx,by,cx,cy), B=area(cx,cy,ax,ay), C=area(ax,ay,bx,by);
      if(!A&&!B&&!C) {
        // This line lies along a face, or it touches a collapsed triangle.
        // Its intersection can be an interval. Do not invent endpoints from
        // internal diagonals. Adjacent transverse faces supply isolated hits.
        if(spans(ax,ay,bx,by)||spans(bx,by,cx,cy)||spans(cx,cy,ax,ay))grazing=true;
        continue;
      }
      if(Math.min(A,B,C)<0&&Math.max(A,B,C)>0)continue;
      const total=A+B+C,sign=Math.sign(total);
      if((!A)+(!B)+(!C)===2) {
        const j=A?a:B?b:c;
        events.push({z:p[j+axis],sign,key:j});
      } else if(!A)edge(b,c,sign);
      else if(!B)edge(c,a,sign);
      else if(!C)edge(a,b,sign);
      else events.push({z:p[a+axis]+(B*(p[b+axis]-p[a+axis])+C*(p[c+axis]-p[a+axis]))/total,sign,key:null});
    }
    events.sort((a,b)=>a.z-b.z);
    const hits=[];
    let prev,coincident=false,sequence=false;
    for(const e of events) {
      if(!Number.isFinite(e.z))throw Error('Invalid intersection. Try another section position.');
      if(prev&&Math.abs(e.z-prev.z)<=4*E*Math.max(1,Math.abs(e.z),Math.abs(prev.z))) {
        if(e.key===null||e.key!==prev.key)coincident=true;
        if(e.sign!==prev.sign)grazing=true;
        continue;
      }
      if(prev&&e.sign===prev.sign)sequence=true;
      hits.push(e.z===0?0:e.z);
      prev=e;
    }
    const issues=[];
    if(topology.boundary)issues.push('The mesh has open edges.');
    if(topology.nonmanifold||topology.inconsistent)issues.push('The mesh has nonmanifold edges or winding conflicts.');
    if(topology.degenerate)issues.push('The mesh contains degenerate triangles.');
    if(grazing||coincident)issues.push('The line grazes an edge, lies along a face or meets coincident surfaces. Shift it slightly.');
    if(hits.length%2||sequence)issues.push('The intersections do not form a regular sequence of crossings.');
    const pos=Array.from(at);pos[axis]=0;
    return {axis,at:pos,hits,topology,ambiguous:!!issues.length,
      warning:issues.join(' ')||(!hits.length?'This line misses the mesh. Try another position.':'')};
  }
  return {line};
})();
