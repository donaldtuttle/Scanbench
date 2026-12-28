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

// Same plate as the offline preview test. The grid coarsens beyond x=22
// and the intentional opening is in the densely sampled part.
function unevenCloudDemo(){
 const xyz=[];
 for(let x=0;x<=22;x++)for(let y=0;y<=25;y++)
   if(x<8||x>11||y<10||y>13)xyz.push(x,y,0);
 for(let x=1;x<=10;x++)for(let y=0;y<=16;y++)xyz.push(22+x*25/16,y*25/16,0);
 const m={p:new Float32Array(xyz),f:new Uint32Array()};
 m.box=bounds(m);
 return m;
}
