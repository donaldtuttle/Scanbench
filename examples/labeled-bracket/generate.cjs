'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sha256,topology,orderedLoops,verify}=require('./geometry.cjs');
const provenance=require('./provenance.json');
const root=path.resolve(__dirname,'../..');
const sources=provenance.generators.map(g=>{
  // Normalize Git checkout line endings; generator text otherwise stays pinned.
  const text=fs.readFileSync(path.join(root,g.path),'utf8').replaceAll('\r\n','\n');
  assert.equal(sha256(text),g.sha256,`${g.path} differs from the pinned source. Review provenance before regenerating.`);
  return text;
});
const {demoMesh,repairDemo}=new Function(sources.join('\n')+'\nreturn {demoMesh,repairDemo};')();
function indexed(m) {
  return {schema_version:1,units:'mm',index_base:0,positions:Array.from(m.p),triangles:Array.from(m.f)};
}
function encode(m) { return JSON.stringify(m)+'\n'; }
const intact=indexed(demoMesh(false)),damaged=indexed(repairDemo());
const intactBytes=encode(intact),damagedBytes=encode(damaged);
const loops=orderedLoops(topology(damaged).boundary);
const labels={
  schema_version:1,units:'mm',provenance,
  scope:{mesh:'damaged.mesh.json',sha256:sha256(damagedBytes),index_base:0,vertex_count:damaged.positions.length/3,triangle_count:damaged.triangles.length/3},
  boundary_order:'Incident triangle edge direction; lowest index first; closing vertex omitted; last connects to first.',
  defects:loops.map((ids,i)=>({id:i===0?'small-top-patch':'large-top-patch',kind:'missing_surface_patch',edge_count:ids.length,boundary_vertex_indices:ids}))
};
const result=verify(intactBytes,damagedBytes,labels);

// Draw the actual z=14 top-skin triangles; no invented geometry or photo texture.
const topTriangles=m=>m.triangles.filter((_,i,a)=>{
  const k=i-i%3;return [a[k],a[k+1],a[k+2]].every(v=>m.positions[3*v+2]===14);
});
const top={...intact,triangles:topTriangles(intact)};
const area=ids=>ids.reduce((sum,a,i)=>{const b=ids[(i+1)%ids.length],p=intact.positions;return sum+p[3*a]*p[3*b+1]-p[3*b]*p[3*a+1]},0)/2;
const topLoops=orderedLoops(topology(top).boundary).sort((a,b)=>Math.abs(area(b))-Math.abs(area(a)));
assert.equal(topLoops.length,8,'Expected outside profile plus seven intentional openings');
const intentional=topLoops.slice(1);
const fullEdges=topology(damaged).edges;
for(const ids of intentional)for(let i=0;i<ids.length;i++){
  const {edgeKey}=require('./geometry.cjs');
  assert.equal(fullEdges.get(edgeKey(ids[i],ids[(i+1)%ids.length])).length,2);
}
const project=(p,v)=>[600+p[3*v]*8,380-p[3*v+1]*8];
const points=(p,ids)=>ids.map(v=>project(p,v).map(n=>n.toFixed(2)).join(',')).join(' ');
const triangles=topTriangles(damaged),p=damaged.positions;
let skin='';
for(let i=0;i<triangles.length;i+=3)skin+=`M${points(p,triangles.slice(i,i+3)).replaceAll(' ', 'L')}Z`;
const defectMarkup=loops.map((ids,i)=>`<polygon points="${points(p,ids)}" fill="#ffedd5" stroke="#c2410c" stroke-width="2.5"/><text x="${i===0?459:859}" y="${i===0?379:317}" font-size="17" font-weight="700" text-anchor="middle" fill="#9a3412">${i+1}</text>`).join('');
const intentionalMarkup=intentional.map(ids=>`<polygon points="${points(intact.positions,ids)}" fill="none" stroke="#007d77" stroke-width="2"/>`).join('');
const annotated=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800" role="img" aria-labelledby="title desc">
<title id="title">One bracket, two labeled defects, seven intentional openings</title>
<desc id="desc">Orthographic top-skin projection of the actual damaged indexed mesh. Orange loops identify the 12-edge and 18-edge missing patches. Teal outlines identify six mounting bores and the center slot, whose edges have two incident triangles in the full mesh.</desc>
<rect width="1200" height="800" fill="#f4f7fb"/>
<g font-family="Arial, Helvetica, sans-serif" fill="#17304c">
<text x="48" y="52" font-size="30" font-weight="700">One bracket. Two labeled defects.</text>
<text x="48" y="82" font-size="18">Controlled synthetic geometry · millimeters · top skin at Z = 14 mm</text>
<path d="${skin}" fill="#adc5de"/>
${intentionalMarkup}${defectMarkup}
<path d="M459 390 L459 630 L220 630" fill="none" stroke="#c2410c" stroke-width="2"/>
<path d="M862 332 L1000 420 L1000 630 L760 630" fill="none" stroke="#c2410c" stroke-width="2"/>
<text x="130" y="660" font-size="21" font-weight="700" fill="#9a3412">1 · Small top patch</text>
<text x="130" y="686" font-size="17">12 ordered boundary edges</text>
<text x="750" y="660" font-size="21" font-weight="700" fill="#9a3412">2 · Large top patch</text>
<text x="750" y="686" font-size="17">18 ordered boundary edges</text>
<path d="M600 230 L600 127" fill="none" stroke="#007d77" stroke-width="2"/>
<text x="600" y="116" text-anchor="middle" font-size="18" font-weight="700" fill="#007d77">Teal: six bores + center slot are intentional</text>
<rect x="48" y="724" width="1104" height="52" rx="8" fill="#e1eaf3"/>
<text x="68" y="747" font-size="17">Orange: 12 + 18 = all 30 open mesh edges. Each belongs to one triangle.</text>
<text x="68" y="768" font-size="16">Teal rims meet sidewalls: two triangles per edge. Intact mesh: zero open edges.</text>
</g></svg>
`;
const files={'intact.mesh.json':intactBytes,'damaged.mesh.json':damagedBytes,'labels.json':JSON.stringify(labels,null,2)+'\n','annotated.svg':annotated};
function build(){return files}
if(require.main===module){
  const args=process.argv.slice(2);
  assert.ok(args.length===0||(args.length===1&&args[0]==='--check'),'Usage: node generate.cjs [--check]');
  // Generate again in a fresh module evaluation in the test suite. This check
  // also compares the current outputs against the committed bytes.
  for(const [name,bytes] of Object.entries(files)){
    const target=path.join(__dirname,name);
    if(args[0]==='--check')assert.equal(fs.readFileSync(target,'utf8'),bytes,`${name} is stale; regenerate the example.`);
    else fs.writeFileSync(target,bytes);
  }
  console.log(JSON.stringify({...result,assets:args[0]==='--check'?'verified':'generated'},null,2));
}
module.exports={build};
