// Density is an inferred envelope, not a measurement of the original skin.
// Background on surface nets: S. Frisken Gibson, https://merl.com/publications/TR99-24
// This version uses mean edge crossings and a short relaxation on the quad graph.
const Density=(()=>{
  'use strict';
  function field(p,res){
    const {lo,size}=bounds({p}),span=Math.max(...size);
    if(!(span>0))throw Error('The points coincide.');
    const step=span/res,sigma=1.65,pad=8;
    const origin=lo.map(v=>v-step*pad);
    const dims=size.map(d=>Math.ceil(d/step)+2*pad+1);
    const [nx,ny,nz]=dims,inc=[1,nx,nx*ny],length=nx*ny*nz;
    let v=new Float32Array(length),tmp=new Float32Array(length);
    // Trilinear splats include every sample, even ones that share a grid cell.
    for(let i=0;i<p.length;i+=3){
      const x=(p[i]-origin[0])/step,y=(p[i+1]-origin[1])/step,z=(p[i+2]-origin[2])/step;
      const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z);
      const u=x-a,w=y-b,t=z-c,j=a+b*nx+c*inc[2];
      for(let k=0;k<2;k++)for(let l=0;l<2;l++){
        const h=(k?t:1-t)*(l?w:1-w),idx=j+k*inc[2]+l*nx;
        v[idx]+=(1-u)*h;v[idx+1]+=u*h;
      }
    }
    const input=v.slice(),kernel=Array.from({length:6},(_,k)=>Math.exp(-.5*(k/sigma)**2));
    // Each pass spreads into a previously padded axis. Padding exceeds the
    // kernel radius so neither array wrap nor forced boundary caps are needed.
    for(const stride of inc){
      tmp.fill(0);
      for(let i=0;i<length;i++){
        const value=v[i];if(!value)continue;
        tmp[i]+=value;
        for(let k=1;k<kernel.length;k++){
          const d=k*stride,r=value*kernel[k];tmp[i-d]+=r;tmp[i+d]+=r;
        }
      }
      [v,tmp]=[tmp,v];
    }
    let total=0;
    for(let i=0;i<length;i++)total+=input[i]*v[i];
    return {origin,step,sigma,dims,inc,v,mean:3*total/p.length};
  }

  // An alternating sign pattern on a grid face would connect four quads
  // to the same edge. For near-threshold ties, move the least certain
  // grid value to the other side. Report changes and audit the final mesh.
  function resolve({v,inc},level){
    let edits=0;
    for(let pass=0;pass<3;pass++){
      const start=edits;
      for(let i=0;i<v.length;i++){
        const sign=v[i]>level;
        // Density has a zero border at least two cells wide on all sides.
        if(!sign&&v[i]===0)continue;
        for(let axis=0;axis<3;axis++){
          const a=i+inc[axis],b=i+inc[(axis+1)%3],c=a+inc[(axis+1)%3];
          if((v[a]>level)===sign||(v[b]>level)===sign||(v[c]>level)!==sign)continue;
          let j=i;
          for(const k of [a,b,c])if(Math.abs(v[k]-level)<Math.abs(v[j]-level))j=k;
          if(Math.abs(v[j]-level)>.2*level)continue;
          v[j]=v[j]>level?level*.999:level*1.001;
          edits++;break;
        }
      }
      if(start===edits)break;
    }
    return edits;
  }

  function net({origin,step,dims,inc,v},level){
    const [nx,ny,nz]=dims,ids=new Int32Array(v.length).fill(-1);
    const offsets=Array.from({length:8},(_,t)=>(t&1)+((t>>1)&1)*nx+(t>>2)*nx*ny);
    const positions=[],quads=[],d=new Float64Array(8);
    // Two disjoint sheets can share just the cell's vertex even when every
    // edge has exactly two faces. These opposite-corner cases need a new grid.
    const pinch=new Set([129,66,36,24,126,189,219,231]);
    for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
      const q=x+nx*(y+ny*z);
      let mask=0;
      for(let t=0;t<8;t++){
        d[t]=v[q+offsets[t]]-level;
        if(d[t]>0)mask|=1<<t;
      }
      if(!mask||mask===255)continue;
      if(pinch.has(mask))throw Error('Two surfaces meet at a single grid point. Change detail or threshold and preview again.');
      if(positions.length>=3*165000)throw Error('Too many surface cells. Crop the cloud or lower detail.');
      const id=ids[q]=positions.length/3;
      let a=0,b=0,c=0,count=0;
      for(let axis=0;axis<3;axis++){
        const bit=1<<axis;
        for(let t=0;t<8;t++)if(!(t&bit)&&(d[t]>0)!==(d[t+bit]>0)){
          const u=d[t]/(d[t]-d[t+bit]);
          a+=axis===0?u:t&1;b+=axis===1?u:(t>>1)&1;c+=axis===2?u:t>>2;count++;
        }
        if((d[0]>0)===(d[bit]>0))continue;
        const r=inc[(axis+1)%3],s=inc[(axis+2)%3];
        const j=ids[q-r],k=ids[q-r-s],l=ids[q-s];
        if(j<0||k<0||l<0)throw Error('The density surface touches the grid edge.');
        if(d[0]>0)quads.push(id,j,k,l);else quads.push(id,l,k,j);
      }
      positions.push(x+a/count,y+b/count,z+c/count);
    }
    if(!quads.length)throw Error('No density surface found. Lower the threshold or change detail.');
    const p=new Float64Array(positions),sum=new Float64Array(p.length),degree=new Uint16Array(p.length/3);
    // Relax along the four grid edges only. Avoid a directional bias from
    // the triangle diagonals. Apply a small reverse pass to limit shrinkage.
    for(const factor of [.5,-.46,.5,-.46,.35]){
      sum.fill(0);degree.fill(0);
      for(let t=0;t<quads.length;t++){
        const i=quads[t],j=quads[t%4===3?t-3:t+1];
        degree[i]++;degree[j]++;
        for(let k=0;k<3;k++){sum[3*i+k]+=p[3*j+k];sum[3*j+k]+=p[3*i+k]}
      }
      for(let i=0;i<p.length;i++)p[i]+=factor*(sum[i]/degree[Math.floor(i/3)]-p[i]);
    }
    for(let i=0;i<p.length;i++)p[i]=origin[i%3]+step*p[i];
    const f=new Uint32Array(6*quads.length/4),q=new Uint32Array(quads.length);
    const dist=(a,b)=>(p[3*a]-p[3*b])**2+(p[3*a+1]-p[3*b+1])**2+(p[3*a+2]-p[3*b+2])**2;
    for(let t=0;t<quads.length;t+=4){
      const a=quads[t],b=quads[t+1],c=quads[t+2],d=quads[t+3];
      // Rotate, preserving winding, so the shorter diagonal is always 1–3.
      // The two display triangles and the OBJ face share exactly four IDs.
      q.set(dist(a,c)<=dist(b,d)?[a,b,c,d]:[d,a,b,c],t);
      f.set([q[t],q[t+1],q[t+2],q[t],q[t+2],q[t+3]],t*1.5);
    }
    return {p,f,quads:q};
  }

  function run(input,{detail=112,threshold=25}={}){
    if(!input?.p||input.p.length%3||input.p.length<9||input.f?.length)throw Error('Open a point cloud first.');
    if(![80,112,144].includes(detail)||!Number.isFinite(threshold)||threshold<5||threshold>95)
      throw Error('Use a density threshold from 5 to 95 percent.');
    const grid=field(input.p,detail),level=grid.mean*threshold/100;
    const edits=resolve(grid,level),m=net(grid,level);
    m.box=bounds(m);
    const now=Quality.audit(m);
    return {m,info:{density:true,edits,input:input.p.length/3,threshold,detail,step:grid.step,blur:grid.step*grid.sigma,now}};
  }
  return {run};
})();
