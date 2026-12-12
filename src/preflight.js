// Validate the exact bytes offered for download. STL has no shared index
// buffer. Test the connectivity resulting from Scanbench's exact XYZ weld.
async function stlPreflight(a){
 const blob=Formats.exportFile(a,'stl'), m=Formats.parse(await blob.arrayBuffer(),'roundtrip.stl');
 if(m.f.length!==a.f.length)throw Error('STL triangle count changed during validation.');
 for(let j=0;j<a.f.length;j++){
   const i=a.f[j]*3,k=m.f[j]*3;
   if(a.p[i]!==m.p[k] || a.p[i+1]!==m.p[k+1] || a.p[i+2]!==m.p[k+2])
     throw Error('Triangle positions or winding changed during validation.');
 }
 const source=Surgery.audit(a),out=Surgery.audit(m);
 const audit={...out,crossings:Crossings.check(m).crossings};
 const box=bounds(m);
 return {blob,info:{source,audit,box,triangles:m.f.length/3,sourceVertices:a.p.length/3,stlVertices:m.p.length/3}};
}
