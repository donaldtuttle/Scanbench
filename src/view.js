"use strict";
const add=(a,b,s=1)=>a.map((x,i)=>x+s*b[i]), dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function extent(meshes){
 const lo=[0,1,2].map(i=>Math.min(...meshes.map(m=>m.box.lo[i]))),hi=[0,1,2].map(i=>Math.max(...meshes.map(m=>m.box.hi[i])));
 return {lo,hi,c:lo.map((x,i)=>(x+hi[i])/2),size:hi.map((x,i)=>x-lo[i]),d:Math.max(...hi.map((x,i)=>x-lo[i]),.001)};
}
function corners(box){
 return Array.from({length:8},(_,j)=>box.lo.map((x,i)=>(1<<i)&j?box.hi[i]:x));
}
const axes=['X','Y','Z'], axcolors=['#ce494f','#16835d','#2873da'];
// Colors are interpolated at each visible sample from the three vertex values.
// Display saturation is independent of the statistics in the comparison panel.
const rampColors=[[30,83,156],[18,173,164],[246,211,94],[239,130,50],[190,40,73]];
const ramp=Array.from({length:513},(_,i)=>{
 const t=Math.min(3,Math.floor(i/128)),u=i/128-t;
 return rampColors[t].map((c,k)=>Math.round(c+(rampColors[t+1][k]-c)*u));
});
class Viewer {
 constructor(canvas){
   this.el=canvas;this.ctx=canvas.getContext('2d');this.off=document.createElement('canvas');this.grid=true;this.box=false;
   this.cx=[0,0,0];this.w=0;this.h=0;this.scale=1;this.name='Iso';this.cam('Iso');
 }
 cam(name){
  this.name=name;
  [this.az,this.alt]=({Top:[0,Math.PI/2],Front:[0,0],Right:[Math.PI/2,0],Iso:[.48,.78]})[name];
 }
 basis(){
   let a=this.az,b=this.alt,X=Math.cos(a),Y=Math.sin(a),c=Math.cos(b),s=Math.sin(b);
   this.u=[X,Y,0];this.v=[-Y*s,X*s,c];this.n=[Y*c,-X*c,s];
 }
 resize(){
   const w=Math.max(2,this.el.clientWidth),h=Math.max(2,this.el.clientHeight);
   if(this.w!==w||this.h!==h){
     if(this.w)this.scale*=Math.min(w/this.w,h/this.h);
     this.w=w;this.h=h;
     this.dpr=Math.max(1,Math.min(2,window.devicePixelRatio||1));
     this.el.width=Math.round(w*this.dpr);this.el.height=Math.round(h*this.dpr);
     this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
   }
 }
 fit(models){
   this.resize();this.basis();
   const b=extent(models);this.cx=b.c;
   let x=0,y=0;
   for(let pt of corners(b)){let p=add(pt,b.c,-1);x=Math.max(x,Math.abs(dot(p,this.u)));y=Math.max(y,Math.abs(dot(p,this.v)))}
   this.scale=Math.min(this.w*.355/Math.max(x,.001),this.h*.32/Math.max(y,.001));
 }
 project(pt){
   let v=add(pt,this.cx,-1);return [this.w*.5+this.scale*dot(v,this.u),this.h*.5-this.scale*dot(v,this.v),this.scale*dot(v,this.n)]
 }
 unproject(x,y,d=0){
   let q=add(this.cx,this.u,(x-this.w/2)/this.scale);q=add(q,this.v,(this.h/2-y)/this.scale);
   return add(q,this.n,d/this.scale);
 }
 pick(x,y,part=false){
   if(!this.zbuf)return null;
   const s=this.ss,w=this.off.width,h=this.off.height;
   for(let r=0;r<=Math.ceil(5*s);r++){
     let best=-Infinity,k;
     for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
       if(r&&Math.abs(i)<r&&Math.abs(j)<r) continue;
       let a=Math.floor(x*s)+i,b=Math.floor(y*s)+j;
       if(a<0||a>=w||b<0||b>=h)continue;
       const id=a+b*w;
       if(this.zbuf[id]>best){best=this.zbuf[id];k=id;}
     }
     if(k!==undefined){
       if(part)return this.layers[k];
       if(this.cloudIds && this.cloudIds[k]>=0){
         const m=this.cloudMeshes[this.layers[k]],offset=this.cloudIds[k];
         return Array.from(m.p.subarray(offset,offset+3));
       }
       return this.unproject((k%w+.5)/s,(Math.floor(k/w)+.5)/s,best/s);
     }
   }
   return null;
 }
 probe(x,y){
   if(!this.fields || !this.ss)return;
   const a=Math.floor(x*this.ss),b=Math.floor(y*this.ss);
   if(a<0||a>=this.off.width||b<0||b>=this.off.height)return;
   const val=this.fields[a+this.off.width*b];
   return Number.isFinite(val)?val:undefined;
 }
 pan(dx,dy){this.cx=add(add(this.cx,this.u,-dx/this.scale),this.v,dy/this.scale)}
 zoom(x,y,f){
   const anchor=this.unproject(x,y);this.scale=Math.min(1e6,Math.max(.00001,this.scale*f));
   this.cx=add(this.cx,add(anchor,this.unproject(x,y),-1));
 }
 draw(state,fast=false){
   this.resize();this.basis();
   const c=this.ctx,w=this.w,h=this.h,models=state.items.map(o=>o.mesh),b=extent(models);
   c.clearRect(0,0,w,h);
   const path=(points,col,width=1,dash=[],fill=false)=>{
     c.beginPath();c.moveTo(...points[0].slice(0,2));for(let p of points.slice(1))c.lineTo(...p.slice(0,2));
     if(fill){c.closePath();c.fillStyle=fill;c.fill()}
     c.setLineDash(dash);c.strokeStyle=col;c.lineWidth=width;c.stroke();c.setLineDash([]);
   };
   const line=(a,d,...args)=>path([this.project(a),this.project(d)],...args);
   const tag=(x,y,label,bg='#243547',fg='#fff')=>{
     c.font='600 11px "Segoe UI",sans-serif';let tw=c.measureText(label).width+16;
     x=Math.max(tw/2+5,Math.min(w-tw/2-5,x));y=Math.max(16,Math.min(h-16,y));
     c.fillStyle=bg;c.beginPath();c.roundRect(x-tw/2,y-11,tw,22,5);c.fill();c.textAlign='center';c.textBaseline='middle';c.fillStyle=fg;c.fillText(label,x,y+.5);
   };
   let g=Math.pow(10,Math.floor(Math.log10(45/this.scale)));
   if(g*this.scale<10)g*=5;else if(g*this.scale<23)g*=2;
   if(this.grid){
     let s=2,base=b.lo[2]-b.d*.026;
     if(Math.abs(this.n[2])<.08){s=Math.abs(this.n[1])>.5?1:0;base=b.c[s]}
     const i=(s+1)%3,j=(s+2)%3;
     const mid=add(this.cx,this.n,(base-this.cx[s])/this.n[s]), l=Math.min(180,Math.ceil(Math.hypot(w,h)/this.scale/g/Math.max(.1,Math.abs(this.n[s]))));
     for(let dir of [i,j]){
       let other=dir===i?j:i;
       for(let k=-l;k<=l;k++){
         let a=mid.slice(),v=k+Math.round(mid[dir]/g);a[dir]=v*g;a[other]-=g*l;
         let q=a.slice();q[other]+=g*l*2;
         line(a,q,v%5?'#68819818':'#6881982b',1);
       }
     }
   }
   this.render(state,b,fast);
   if(state.normalAxes&&!fast){
     const {p}=models[0],axes=state.normalAxes,seen=new Set(),s=this.ss,W=this.off.width,H=this.off.height;
     const len=13/this.scale,step=3*Math.max(1,Math.floor(p.length/3/20000));
     c.beginPath();c.lineWidth=1.2;c.strokeStyle='#087d74';c.lineCap='round';
     for(let i=0;i<p.length;i+=step){
       if(!axes[i]&&!axes[i+1]&&!axes[i+2])continue;
       const pt=[p[i],p[i+1],p[i+2]],q=this.project(pt),x=Math.floor(q[0]*s),y=Math.floor(q[1]*s);
       if(x<0||x>=W||y<0||y>=H||q[2]*s<this.zbuf[y*W+x]-2*s)continue;
       const key=Math.floor(q[0]/14)+','+Math.floor(q[1]/14);
       if(seen.has(key))continue;seen.add(key);
       const axis=[axes[i],axes[i+1],axes[i+2]],a=this.project(add(pt,axis,-len/2)),d=this.project(add(pt,axis,len/2));
       if(Math.hypot(a[0]-d[0],a[1]-d[1])<2){c.moveTo(q[0]+1.4,q[1]);c.arc(q[0],q[1],1.4,0,2*Math.PI)}
       else{c.moveTo(a[0],a[1]);c.lineTo(d[0],d[1])}
     }
     c.stroke();c.lineCap='butt';
   }
   if(this.box){
     const pts=corners(b);
     for(let i=0;i<8;i++)for(let k=0;k<3;k++)if(!(i&(1<<k)))line(pts[i],pts[i|(1<<k)],'#344d66a8',1,[4,3]);
   }
   if(state.plane){
     const {axis:i,offset,side}=state.plane,j=(i+1)%3,k=(i+2)%3;
     let pts=[0,1,3,2].map(v=>{
       let a=b.c.slice();a[i]=offset;a[j]+=(v&1?1:-1)*(b.size[j]/2+b.d*.104);a[k]+=(v&2?1:-1)*(b.size[k]/2+b.d*.104);
       return this.project(a);
     });
     path([...pts,pts[0]],'#bb5816',1.4,[],'rgba(241,145,50,0.135)');
     let top=pts.reduce((a,d)=>a[1]<d[1]?a:d);
     tag(top[0],Math.max(65,top[1]-15),axes[i]+'  '+(+offset.toFixed(3))+' mm','#a34913');
   }
   if(state.rims)state.rims(this,models[0],tag);
   if(state.section){
     const {axis,at,hits,idx}=state.section;
     const coord=x=>{let a=at.slice();a[axis]=x;return a};
     const offset=Math.max(1,b.size[axis]*.05);
     const p=this.project(coord(b.lo[axis]-offset)),q=this.project(coord(b.hi[axis]+offset));
     path([p,q],'#9c460b',2,[4,3]);
     for(const t of hits) {
       const [x,y]=this.project(coord(t));
       c.beginPath();c.arc(x,y,4,0,2*Math.PI);c.fillStyle='#d9682b';c.fill();
       c.lineWidth=1.75;c.strokeStyle='#fff';c.stroke();
     }
     if(idx>=0&&hits.length>idx+1){
       const r=this.project(coord(hits[idx])),s=this.project(coord(hits[idx+1]));
       path([r,s],'#ffb454',4);
       tag((r[0]+s[0])/2,(r[1]+s[1])/2-22,(hits[idx+1]-hits[idx]).toFixed(3)+' mm','#873710');
     }
   }
   const markers=state.markers||[];
   let pp=markers.map(p=>this.project(p));
   if(state.connect&&pp.length>1)path(pp,'#ed9638',2);
   for(let i=0;i<pp.length;i++){
     let [x,y]=pp[i];c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fillStyle='#f29931';c.fill();c.strokeStyle='white';c.lineWidth=2;c.stroke();tag(x+15,y-16,''+(i+1));
   }
   if(state.measure&&pp.length===2)tag((pp[0][0]+pp[1][0])/2,(pp[0][1]+pp[1][1])/2-26,state.measure);
   const center=[58,h-62];
   for(let i of [0,1,2].sort((a,b)=>this.n[a]-this.n[b])){
     let x=center[0]+this.u[i]*34,y=center[1]-this.v[i]*34;
     path([center,[x,y]],axcolors[i],2);c.beginPath();c.arc(x,y,9,0,Math.PI*2);c.fillStyle=axcolors[i];c.fill();
     c.fillStyle='white';c.font='bold 10px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(axes[i],x,y+.5);
   }
   let sw=g*this.scale;
   path([[w-24-sw,h-30],[w-24-sw,h-25],[w-24,h-25],[w-24,h-30]],'#526479',1.5);
   c.fillStyle='#526479';c.font='11px "Segoe UI",sans-serif';c.fillText(Number(g.toPrecision(3))+' mm',w-24-sw/2,h-40);
 }
 render(state,b,fast){
   const c=this.ctx,s=fast?.76:Math.min(2,Math.max(1,Math.sqrt(2500000/(this.w*this.h))));
   this.ss=s;
   const W=Math.ceil(this.w*s),H=Math.ceil(this.h*s),len=W*H;
   if(this.off.width!==W||this.off.height!==H){
      this.off.width=W;this.off.height=H;
      this.image=this.off.getContext('2d').createImageData(W,H);
      this.zbuf=new Float32Array(len);this.layers=new Uint16Array(len);
      this.cloudIds=null;
   }
   const z=this.zbuf,rgba=this.image.data,layer=this.layers;
   const heat=state.heat?.values,unit=heat?512/state.heat.cap:1;
   const wire=!!state.wire;
   if(heat){
     if(this.fields?.length!==len)this.fields=new Float32Array(len);
     this.fields.fill(NaN);
   }else this.fields=null;
   z.fill(-Infinity);rgba.fill(0);
   this.cloudMeshes=state.items.map(v=>v.mesh);
   if(this.cloudMeshes.some(m=>!m.f.length)){this.cloudIds??=new Int32Array(len);this.cloudIds.fill(-1)}
   else this.cloudIds=null;
   let {u,v,n,cx}=this,scale=this.scale*s;
   for(let l=0;l<state.items.length;l++){
     let {mesh:m,moving}=state.items[l],p=m.p,f=m.f;
     let P=new Float32Array(p.length), usePoints=!f.length||(fast&&f.length>375000);
     let inc=usePoints&&fast?3*Math.max(1,Math.floor(p.length/540000)):3;
     let radius=Math.round(s*(fast?1.1:1.45));
     const palette=m.materials?.map(q=>q.rgb.map(v=>255*v));
     const mask=state.items[l].mask;
     let color=moving?[226,123,44]:[82,139,182],mint=[32,176,151];
     const cut=state.tint;
     for(let i=0;i<p.length;i+=inc){
       let x=p[i]-cx[0],y=p[i+1]-cx[1],d=p[i+2]-cx[2];
       const X=(x*u[0]+y*u[1]+d*u[2])*scale+this.w*s*.5,Y=-(x*v[0]+y*v[1]+d*v[2])*scale+this.h*s*.5,Z=(x*n[0]+y*n[1]+d*n[2])*scale;
       if(!usePoints){P[i]=X;P[i+1]=Y;P[i+2]=Z;continue}
       let col=state.pointFlags?(state.pointFlags[i/3]?[226,50,47]:[91,148,186]):heat?ramp[Math.min(512,Math.round(heat[i/3]*unit))]:cut&&(p[i+cut.axis]-cut.offset)*cut.side<0?mint:color;
       const j=Math.floor(X),k=Math.floor(Y),r=state.pointFlags?.[i/3]?Math.round(s*3):radius;
       for(let yy=Math.max(0,k-r);yy<=Math.min(H-1,k+r);yy++)for(let xx=Math.max(0,j-r);xx<=Math.min(W-1,j+r);xx++){
         if((xx-j)**2+(yy-k)**2>r*r)continue;
         let t=yy*W+xx;if(Z<=z[t])continue;
         z[t]=Z;layer[t]=l;if(this.cloudIds)this.cloudIds[t]=i;
         if(heat)this.fields[t]=heat[i/3];
         const shade=heat?1:.86+.25*Math.tanh(Z/(b.d*scale*.4));
         rgba[4*t]=col[0]*shade;rgba[4*t+1]=col[1]*shade;rgba[4*t+2]=col[2]*shade;rgba[4*t+3]=255;
       }
     }
     if(usePoints)continue;
     for(let i=0;i<f.length;i+=3){
       let a=3*f[i],d=3*f[i+1],e=3*f[i+2];
       let A=P[a],B=P[a+1],C=P[a+2],D=P[d],E=P[d+1],F=P[d+2],G=P[e],I=P[e+1],J=P[e+2];
       let x0=Math.max(0,Math.ceil(Math.min(A,D,G)-.5)),x1=Math.min(W-1,Math.floor(Math.max(A,D,G)-.5));
       let y0=Math.max(0,Math.ceil(Math.min(B,E,I)-.5)),y1=Math.min(H-1,Math.floor(Math.max(B,E,I)-.5));
       if(x1<x0||y1<y0)continue;
       let U=D-A,V=E-B,Q=F-C,L=G-A,M=I-B,N=J-C;
       let nz=U*M-V*L;if(Math.abs(nz)<1e-11)continue;
       let nx=V*N-Q*M,ny=Q*L-U*N;
       const norm=(nz>0?1:-1)/Math.sqrt(nx*nx+ny*ny+nz*nz),sx=nx*norm,sy=ny*norm,sz=nz*norm;
       const lambert=Math.min(1,Math.max(0,-.38*sx-.72*sy+.58*sz)),spec=Math.pow(Math.max(0,-.22*sx-.40*sy+.888*sz),28);
       let tone=.35+.64*lambert+.08*sz,gloss=30*spec+8*sz+9*(1-sz)**3;
       const col=i>=state.patchStart?mint:cut&&((p[a+cut.axis]+p[d+cut.axis]+p[e+cut.axis])/3-cut.offset)*cut.side<0?mint:palette?.[m.mat?.[i/3]]||color;
       let r=col[0]*tone+gloss,gg=col[1]*tone+gloss,bb=col[2]*tone+gloss;
       let inv=1/nz;
       // A barycentric weight times its projected altitude is distance to
       // the opposite edge in screen samples. Limit line weight on narrow
       // facets without fading edges to zero on densely tessellated models.
       let ha,hd,he,ink,stroke,lightInk;
       if(wire){
         const area2=Math.abs(nz);
         ha=area2/Math.sqrt((L-U)**2+(M-V)**2);
         hd=area2/Math.sqrt(L*L+M*M);
         he=area2/Math.sqrt(U*U+V*V);
         stroke=Math.min(.67*s+.5,.5+.27*Math.min(ha,hd,he));
         lightInk=.2126*r+.7152*gg+.0722*bb<120;
         if(mask){
           if(!mask[i+1])ha=Infinity;
           if(!mask[i+2])hd=Infinity;
           if(!mask[i])he=Infinity;
         }
         ink=.43+.50*Math.min(1,area2/(10*s*s));
       }
       let q0=0,q1=0,q2=0,correction=0;
       if(heat){q0=heat[a/3];q1=heat[d/3]-q0;q2=heat[e/3]-q0;
         // Piecewise linear field on the three subtriangles sharing the centroid.
         if(state.heat.centers)correction=3*(state.heat.centers[i/3]-q0)-q1-q2;
       }
       for(let y=y0;y<=y1;y++){
         let h=y+.5-B;
         for(let x=x0;x<=x1;x++){
            let w=x+.5-A,j=(w*M-h*L)*inv,k=(h*U-w*V)*inv;
            if(j< -1e-7||k< -1e-7||j+k>1.0000001)continue;
            let t=y*W+x,depth=C+j*Q+k*N;
            if(depth<=z[t])continue;
            z[t]=depth;layer[t]=l;if(this.cloudIds)this.cloudIds[t]=-1;
            if(heat){
              const val=Math.max(0,q0+j*q1+k*q2+Math.min(j,k,1-j-k)*correction),swatch=ramp[Math.min(512,Math.round(val*unit))];
              this.fields[t]=val;
              const light=.8+.19*tone;
              r=swatch[0]*light;gg=swatch[1]*light;bb=swatch[2]*light;
            }
            // Shade only the depth-tested sample. Never write lines through
            // nearer surfaces or modify depth, hit testing or heat readings.
            const o=4*t;
            rgba[o+3]=255;
            if(wire){
              const dist=Math.min(ha===Infinity?Infinity:(1-j-k)*ha,hd===Infinity?Infinity:j*hd,he===Infinity?Infinity:k*he);
              if(dist<stroke){
                const alpha=ink*Math.min(1,stroke-dist);
                rgba[o]=r+((lightInk?245:6)-r)*alpha;
                rgba[o+1]=gg+((lightInk?251:18)-gg)*alpha;
                rgba[o+2]=bb+((lightInk?255:32)-bb)*alpha;
                continue;
              }
            }
            rgba[o]=r;rgba[o+1]=gg;rgba[o+2]=bb;
         }
       }
     }
   }
   if(!fast){
     const samples=[-W,W,-1,1,-3*W-3,-3*W+3,3*W-3,3*W+3,-9*W,9*W,-9,9];
     const maxGap=Math.max(24,b.d*scale*.12);
     for(let i=0;i<len;i++)if(z[i]!==-Infinity){
       let occlusion=0;
       for(let k=0;k<12;k++){let gap=z[i+samples[k]]-z[i];if(gap>(k<4?1.7:k<8?6:11)&&gap<maxGap)occlusion++}
       if(occlusion){let d=1-occlusion*.065;for(let j=0;j<3;j++)rgba[4*i+j]*=d}
     }
   }
   this.off.getContext('2d').putImageData(this.image,0,0);
   c.save();
   if(!fast){c.shadowColor='#13263c34';c.shadowOffsetY=10*this.dpr;c.shadowBlur=21*this.dpr}
   c.drawImage(this.off,0,0,W/s,H/s);c.restore();
 }
}
