// Curved sheet sampled in millimeters. The missing circle is intentional.
// No faces, precomputed normals or boundary labels enter the mesher.
function cloudDemo(){
 const xyz=[];
 for(let y=-17;y<=17;y++)for(let x=-30;x<=30;x++){
   if(x*x+y*y<=7*7)continue;
   xyz.push(x,y,7*Math.cos(x/16));
 }
 const m={p:new Float32Array(xyz),f:new Uint32Array()};
 m.box=bounds(m);
 return m;
}
