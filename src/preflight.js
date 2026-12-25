// Validate the exact bytes offered for download. STL has no shared index
// buffer. Test the connectivity resulting from Scanbench's exact XYZ weld.
async function stlPreflight(a){
 const blob=Formats.exportFile(a,'stl'), m=Formats.parse(await blob.arrayBuffer(),'roundtrip.stl');
 if(m.f.length!==a.f.length)throw Error('STL triangle count changed during validation.');
 let maxRounding=0;
 for(let j=0;j<a.f.length;j++){
   const i=a.f[j]*3,k=m.f[j]*3;
   for(let h=0;h<3;h++)if(Math.fround(a.p[i+h])!==m.p[k+h])
     throw Error('Triangle positions or winding changed during validation.');
   if(a.p instanceof Float64Array)maxRounding=Math.max(maxRounding,
     Math.hypot(a.p[i]-m.p[k],a.p[i+1]-m.p[k+1],a.p[i+2]-m.p[k+2]));
 }
 const source=Surgery.audit(a),out=Surgery.audit(m);
 const audit={...out,crossings:Crossings.check(m).crossings};
 const box=bounds(m);
 return {blob,info:{source,audit,box,...(maxRounding?{maxRounding}:{}),triangles:m.f.length/3,sourceVertices:a.p.length/3,stlVertices:m.p.length/3}};
}
