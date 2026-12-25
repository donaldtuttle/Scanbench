// OBJ faces keep references to the triangle corners that form their perimeter.
// Removing a diagonal changes neither the positions nor the working mesh.
const CadExport=(()=>{
  'use strict';
  const next=i=>i%3===2?i-2:i+1;
  const flat=Math.cos(.001*Math.PI/180),planeMM=1e-5;
  const same=(n,a,b)=>n[3*a]===n[3*b]&&n[3*a+1]===n[3*b+1]&&n[3*a+2]===n[3*b+2];
  function normal(p,a,b,c){
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,d=Math.hypot(nx,ny,nz);
    if(!d)throw Error('Degenerate CAD triangle. Check the source tessellation.');
    return [nx/d,ny/d,nz/d];
  }

  // Pair only two reversed half-edges. A third incident triangle invalidates
  // the earlier pair too. Material, patch and normal seams always stay visible.
  function twins({p,f,mat,patch,normals}){
    const n=p.length/3,first=new Map(),mate=new Int32Array(f.length).fill(-1);
    for(let i=0;i<f.length;i++){
      const a=f[i],b=f[next(i)],key=Math.min(a,b)*n+Math.max(a,b);
      const j=first.get(key);
      if(j===undefined){first.set(key,i);continue}
      if(j<0)continue;
      if(mate[j]>=0){
        mate[mate[j]]=-1;mate[j]=-1;first.set(key,-1);continue;
      }
      const t=Math.floor(i/3),u=Math.floor(j/3);
      if(a===b||f[j]!==b||f[next(j)]!==a||mat[t]!==mat[u]||
         (patch&&patch[t]!==patch[u])||
         (normals&&(!same(normals,i,next(j))||!same(normals,next(i),j)))){
        first.set(key,-1);continue;
      }
      mate[i]=j;mate[j]=i;
    }
    return mate;
  }

  function group(part,mode,wire){
    const {p,f}=part,n=f.length/3;
    const mate=twins(part),owner=new Uint32Array(n),rings=new Array(n);
    for(let i=0;i<n;i++)owner[i]=i;
    const root=i=>owner[Math.floor(i/3)];
    const loop=i=>rings[i]?.loop||[3*i,3*i+1,3*i+2];
    const allows=(i,v)=>!rings[i]||rings[i].apices.includes(v);
    function proposal(i,j,a,b){
      const left=loop(a),right=loop(b);
      if(left.length+right.length>10)return; // at most eight output corners
      // A common apex makes fan triangulation reproduce *every* original
      // oriented triangle. A join along multiple edges cannot be a candidate.
      const apices=[f[i],f[j]].filter(v=>allows(a,v)&&allows(b,v));
      if(!apices.length)return;
      const ring=[];
      for(const [face,edge] of [[left,i],[right,j]]){
        const k=face.indexOf(edge);
        for(let h=1;h<face.length;h++)ring.push(face[(k+h)%face.length]);
      }
      const ids=ring.map(c=>f[c]),m=ring.length;
      if(new Set(ids).size!==m)return;
      const start=ids.indexOf(apices[0]);
      const nodes=ring.slice(start).concat(ring.slice(0,start)),pt=nodes.map(c=>3*f[c]);
      const [nx,ny,nz]=normal(p,pt[0],pt[1],pt[2]);
      for(let h=3;h<m;h++){
        const q=pt[h],o=pt[0];
        if(Math.abs(nx*(p[q]-p[o])+ny*(p[q+1]-p[o+1])+nz*(p[q+2]-p[o+2]))>planeMM)return;
        const [x,y,z]=normal(p,o,pt[h-1],q);
        if(nx*x+ny*y+nz*z<flat)return;
      }
      // Every other point must be strictly inside each oriented edge.
      // This rejects concavity, collinearity and self-intersection.
      let score=1;
      for(let h=0;h<m;h++){
        const q=pt[h],r=pt[(h+1)%m],prev=pt[(h+m-1)%m];
        const x=p[r]-p[q],y=p[r+1]-p[q+1],z=p[r+2]-p[q+2];
        const ex=ny*z-nz*y,ey=nz*x-nx*z,ez=nx*y-ny*x;
        for(const t of pt){
          if(t===q||t===r)continue;
          const u=p[t]-p[q],v=p[t+1]-p[q+1],w=p[t+2]-p[q+2];
          const area=ex*u+ey*v+ez*w;
          if(!(area>0))return;
          if(t===prev)score=Math.min(score,area/Math.sqrt((x*x+y*y+z*z)*(u*u+v*v+w*w)));
        }
        if(score<=1e-6)return;
      }
      return {loop:nodes,apices,score};
    }
    // Favor corners closest to right angles. Bound the number of rounds
    // and store candidate edge IDs instead of copying every possible face.
    const scores=new Float32Array(f.length),used=new Uint8Array(n);
    for(let pass=1;pass<=(mode==='quads'?1:5);pass++){
      const edges=[];
      for(let i=0;i<f.length;i++){
        const j=mate[i];if(j<=i||!wire[i])continue;
        const a=root(i),b=root(j);
        if(a===b||(pass>1&&!rings[a]&&!rings[b]))continue;
        const candidate=proposal(i,j,a,b);
        if(candidate){scores[i]=candidate.score;edges.push(i)}
      }
      if(!edges.length)break;
      edges.sort((a,b)=>scores[b]-scores[a]||a-b);
      for(const i of edges){
        const j=mate[i],a=root(i),b=root(j);
        if(used[a]===pass||used[b]===pass)continue;
        const merged=proposal(i,j,a,b);
        used[a]=used[b]=pass;
        // Every constituent triangle still has its base on this perimeter.
        for(const k of merged.loop)owner[Math.floor(k/3)]=a;
        rings[a]=merged;rings[b]=undefined;
        wire[i]=wire[j]=0;
      }
    }
    return {owner,rings};
  }

  // Appending bounded chunks avoids keeping a separate string per line.
  function writer(){
    let block='',size=0;
    const chunks=[];
    return {
      add(line){
        size+=line.length+1;
        if(size>192*1024*1024)throw Error('OBJ package is too large. Export fewer parts or use coarser tessellation.');
        block+=line+'\n';
        if(block.length>=65536){chunks.push(block);block=''}
      },
      finish(){return chunks.join('')+block}
    };
  }
  const clean=(s,fallback)=>String(s||'').slice(0,128).replace(/[^\p{L}\p{N}_.-]+/gu,'_').replace(/^[_.-]+|[_.-]+$/g,'')||fallback;
  function names(){
    const seen=new Map();
    return base=>{
      let id=base,i=seen.get(base)||1;
      while(seen.has(id))id=base+'_'+(++i);
      seen.set(base,i);seen.set(id,1);
      return id;
    };
  }
  const triple=(p,j)=>p[j]+' '+p[j+1]+' '+p[j+2];
  function prepare(parts,{mode='polygons',split=false}={}){
    if(!['triangles','quads','polygons'].includes(mode))throw Error('Choose triangles, quads or polygons.');
    if(!parts?.length)throw Error('No parts to export.');
    const max=mode==='triangles'?1000000:250000;
    let total=0,points=0;
    for(const {p,f,mat,patch,normals} of parts){
      if(!p?.length||p.length%3||!f?.length||f.length%3||
         (mat&&mat.length!==f.length/3)||(patch&&patch.length!==f.length/3)||
         (normals&&normals.length!==3*f.length))throw Error('Invalid part or corner data.');
      total+=f.length/3;points+=p.length/3;
      if(total>max||points>3000000)throw Error('Export limit reached. Use fewer parts or coarser tessellation.');
      if(!p.every(Number.isFinite)||!f.every(i=>Number.isInteger(i)&&i>=0&&i<p.length/3))throw Error('Bad position or triangle index.');
      if(normals)for(let k=0;k<normals.length;k+=3){
        const len=normals[k]**2+normals[k+1]**2+normals[k+2]**2;
        if(!Number.isFinite(len)||!len)throw Error('Invalid corner normal.');
      }
    }
    const obj=writer(),mtl=writer(),wires=[],counts={triangles:0,quads:0,ngons:0,objects:0};
    const objectName=names(),materialName=names(),library=new Map();
    obj.add('# Scanbench | millimeters');obj.add('mtllib Scanbench.mtl');
    mtl.add('# Scanbench | diffuse RGB');
    let nv=0,nn=0,usedMaterials=0;
    for(const part of parts){
      const {p,f,normals}=part,n=f.length/3,mat=part.mat||new Uint32Array(n);
      const materials=part.materials?.length?part.materials:[{name:'Default',rgb:[.6,.65,.7]}];
      const labels=new Map(),groups=new Map();
      const base=[...(part.path||[]).map(s=>clean(s,'')).filter(Boolean),clean(part.name,'Part')].join('/');
      if(base.length>1800)throw Error('Assembly path too long. Shorten the part or parent names.');
      for(const id of mat){
        if(labels.has(id))continue;
        if(++usedMaterials>65536)throw Error('Export fewer than 65,537 part materials at a time.');
        const entry=materials[id];
        if(!Number.isInteger(id)||!entry||entry.rgb?.length!==3||
           !entry.rgb.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('Invalid material index or RGB.');
        const key=JSON.stringify([entry.name,...entry.rgb]);
        if(!library.has(key)){
          const label=materialName(clean(entry.name,'Finish'));
          library.set(key,label);mtl.add('newmtl '+label);mtl.add('Kd '+triple(entry.rgb,0));mtl.add('');
        }
        labels.set(id,library.get(key));
      }
      const wire=new Uint8Array(f.length).fill(1);wires.push(wire);
      const shape=mode==='triangles'?null:group({...part,mat},mode,wire);
      const face=i=>shape?.rings[i]?.loop||[3*i,3*i+1,3*i+2];
      for(let i=0;i<n;i++){
        if(shape&&shape.owner[i]!==i)continue;
        const id=split?mat[i]:-1;
        if(!groups.has(id))groups.set(id,[]);
        groups.get(id).push(i);
      }
      // Previous object indices are always below the two running offsets.
      // This duplicates seam vertices only when splitting by finish.
      const vi=new Uint32Array(p.length/3),ni=normals&&new Uint32Array(p.length/3),nc=normals&&new Uint32Array(p.length/3);
      for(const [id,faces] of groups){
        const v0=nv,n0=nn;
        if(counts.objects>=4096)throw Error('Export up to 4,096 objects. Use fewer parts or turn off material splitting.');
        obj.add('o '+objectName(split?base+'__'+labels.get(id):base));counts.objects++;
        const position=v=>{vi[v]=++nv;obj.add('v '+triple(p,3*v))};
        if(!split)for(let v=0;v<vi.length;v++)position(v);
        else for(const i of faces)for(const k of face(i))if(vi[f[k]]<=v0)position(f[k]);
        let current=-1;
        for(const i of faces){
          if(current!==mat[i]){current=mat[i];obj.add('usemtl '+labels.get(current))}
          const loop=face(i),sides=loop.length;
          counts[sides===3?'triangles':sides===4?'quads':'ngons']++;
          if(!normals){
            obj.add('vn '+normal(p,3*f[loop[0]],3*f[loop[1]],3*f[loop[2]]).join(' '));nn++;
          }
          let line='f';
          for(const k of loop){
            const v=f[k];
            if(normals&&(ni[v]<=n0||!same(normals,nc[v],k))){
              ni[v]=++nn;nc[v]=k;obj.add('vn '+triple(normals,3*k));
            }
            line+=' '+vi[v]+'//'+(normals?ni[v]:nn);
          }
          obj.add(line);
        }
      }
    }
    return {obj:obj.finish(),mtl:mtl.finish(),counts,wires};
  }
  return {prepare};
})();
