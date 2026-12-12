// Two missing patches of the top skin. All machined bores keep their sidewalls.
// The bounding diagonals straddle 5 mm to exercise selective filling.
function repairDemo() {
  const mesh=demoMesh(false), p=Array.from(mesh.p), f=Array.from(mesh.f);
  function gap(rim) {
    const ids=rim.map(([x,y])=>p.push(x,y,14)/3-1);
    const side=(a,b,v)=>(p[3*b]-p[3*a])*(p[3*v+1]-p[3*a+1])
                       -(p[3*b+1]-p[3*a+1])*(p[3*v]-p[3*a]);
    // Replace just the triangle containing this outline. Join each edge to
    // its nearest rim vertex and fan the intervening arcs back to the corners.
    for(let i=0;i<f.length;i+=3) {
      const outer=f.slice(i,i+3);
      if(!outer.every((a,k)=>p[3*a+2]===14 &&
        ids.every(v=>side(a,outer[(k+1)%3],v)>0)))continue;
      const links=outer.map((a,k)=>{
        const b=outer[(k+1)%3];
        return ids.reduce((best,v,j)=>side(a,b,v)<side(a,b,ids[best])?j:best,0);
      });
      const patch=[];
      for(let k=0;k<3;k++) {
        const next=(k+1)%3,b=outer[next];
        patch.push(outer[k],b,ids[links[k]]);
        for(let j=links[k];j!==links[next];j=(j+1)%ids.length)
          patch.push(b,ids[(j+1)%ids.length],ids[j]);
      }
      f.splice(i,3,...patch);
      return;
    }
    throw Error("The example opening falls outside its top face.");
  }
  gap([
    [-19.41,1.10],[-19.15,.15],[-18.80,-.72],[-17.81,-1.18],
    [-16.73,-.93],[-16.48,-.41],[-16.30,-.06],[-15.64,.39],
    [-15.69,.98],[-16.50,1.74],[-17.53,1.98],[-18.63,1.88]
  ]);
  gap([
    [35.11,5.34],[35.66,6.37],[36.37,7.47],[36.25,8.80],[35.52,9.82],[34.78,10.66],
    [33.97,11.40],[32.82,11.55],[31.75,11.24],[30.57,11.24],[29.24,10.79],[28.76,9.33],
    [29.14,7.83],[29.29,6.18],[29.87,4.52],[31.23,3.61],[32.81,2.97],[34.23,4.01]
  ]);
  return {p:new Float32Array(p),f:new Uint32Array(f)};
}
