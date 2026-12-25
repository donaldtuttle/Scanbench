// Screen for pairs of triangles whose interiors cross. Does not test shared
// indices, coplanar overlap, mere contact or agreement with the physical part.
const Crossings = (() => {
  "use strict";
  // Project a triangle's intersection with a plane on one axis of the
  // intersection line. The triangle must strictly straddle the plane.
  function interval(a,b,c,da,db,dc,out,i) {
    // Start with the isolated vertex on one side, zeros on either side.
    if ((da>=0 && db<=0 && dc<=0) || (da<=0 && db>=0 && dc>=0)) {
      out[i]=a+(b-a)*(da/(da-db)); out[i+1]=a+(c-a)*(da/(da-dc));
    } else if ((db>=0 && da<=0 && dc<=0) || (db<=0 && da>=0 && dc>=0)) {
      out[i]=b+(a-b)*(db/(db-da)); out[i+1]=b+(c-b)*(db/(db-dc));
    } else {
      out[i]=c+(a-c)*(dc/(dc-da)); out[i+1]=c+(b-c)*(dc/(dc-db));
    }
  }
  function straddles(a,b,c,u,v,w,p,out,i) {
    const x=p[a],y=p[a+1],z=p[a+2];
    const X=p[b]-x,Y=p[b+1]-y,Z=p[b+2]-z;
    const U=p[c]-x,V=p[c+1]-y,W=p[c+2]-z;
    const nx=Y*W-Z*V,ny=Z*U-X*W,nz=X*V-Y*U;
    const da=nx*(p[u]-x)+ny*(p[u+1]-y)+nz*(p[u+2]-z);
    const db=nx*(p[v]-x)+ny*(p[v+1]-y)+nz*(p[v+2]-z);
    const dc=nx*(p[w]-x)+ny*(p[w+1]-y)+nz*(p[w+2]-z);
    const eps=(Math.abs(nx)+Math.abs(ny)+Math.abs(nz))*1e-9;
    if (!(Math.min(da,db,dc)<-eps && Math.max(da,db,dc)>eps)) return false;
    out[i]=nx; out[i+1]=ny; out[i+2]=nz;
    out[i+3]=da; out[i+4]=db; out[i+5]=dc;
    return true;
  }
  function proper(a,b,c,u,v,w,p,t) {
    if (!straddles(a,b,c,u,v,w,p,t,0)||!straddles(u,v,w,a,b,c,p,t,6)) return false;
    const nx=Math.abs(t[1]*t[8]-t[2]*t[7]), ny=Math.abs(t[2]*t[6]-t[0]*t[8]), nz=Math.abs(t[0]*t[7]-t[1]*t[6]);
    const k=nx>=ny && nx>=nz?0:ny>=nz?1:2;
    interval(p[a+k],p[b+k],p[c+k],t[9],t[10],t[11],t,12);
    interval(p[u+k],p[v+k],p[w+k],t[3],t[4],t[5],t,14);
    return Math.min(Math.max(t[12],t[13]),Math.max(t[14],t[15])) -
           Math.max(Math.min(t[12],t[13]),Math.min(t[14],t[15])) > 1e-9;
  }
  function check({p,f},marked,markedFaces) {
    if(!p || !f || p.length%3 || f.length%3) throw Error('Expected indexed triangle geometry.');
    if(marked && marked.length!==p.length/3) throw Error('Expected one mark per vertex.');
    const n=f.length/3;
    if(markedFaces && markedFaces.length!==n) throw Error('Expected one mark per face.');
    if(n<2) return {crossings:0,tests:0};
    const leaf=8, ArrayType=p instanceof Float32Array ? Float32Array : Float64Array;
    const ids=new Uint32Array(n), box=new ArrayType(n*6);
    const levels=Math.ceil(Math.log2(Math.ceil(n/leaf)));
    const nodes=new ArrayType(6*2**(1+levels));
    for(let i=0;i<n;i++){
      const a=3*f[i*3],b=3*f[i*3+1],c=3*f[i*3+2];
      ids[i]=i;
      for(let k=0;k<3;k++){
        box[6*i+k]=Math.min(p[a+k],p[b+k],p[c+k]);
        box[6*i+k+3]=Math.max(p[a+k],p[b+k],p[c+k]);
        if(!Number.isFinite(box[6*i+k]+box[6*i+k+3])) throw Error('Invalid geometry for crossing test.');
      }
    }
    // In-place median partition on the triangle box centers.
    function center(i,k) { const j=ids[i]*6+k; return box[j]+box[j+3]; }
    function partition(lo,hi,k,m) {
      for(let step=0;step<45 && hi-lo>1;step++){
        const a=center(lo,k),b=center((lo+hi)>>1,k),c=center(hi-1,k);
        const pivot=Math.max(Math.min(a,b),Math.min(c,Math.max(a,b)));
        let left=lo,right=hi,i=lo;
        while(i<right){
          const x=center(i,k),id=ids[i];
          if(x<pivot){ids[i++]=ids[left];ids[left++]=id}
          else if(x>pivot){ids[i]=ids[--right];ids[right]=id}
          else i++;
        }
        if(m<left)hi=left;
        else if(m>=right)lo=right;
        else break;
      }
    }
    function build(node,lo,hi) {
      const h=6*node;
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
      for(let i=lo;i<hi;i++){
        const j=ids[i]*6;
        x0=Math.min(x0,box[j]);y0=Math.min(y0,box[j+1]);z0=Math.min(z0,box[j+2]);
        x1=Math.max(x1,box[j+3]);y1=Math.max(y1,box[j+4]);z1=Math.max(z1,box[j+5]);
      }
      nodes[h]=x0;nodes[h+1]=y0;nodes[h+2]=z0;nodes[h+3]=x1;nodes[h+4]=y1;nodes[h+5]=z1;
      if(hi-lo<=leaf)return;
      const x=x1-x0,y=y1-y0,z=z1-z0,mid=(lo+hi)>>1;
      partition(lo,hi,x>=y&&x>=z?0:y>=z?1:2,mid);
      build(node*2,lo,mid); build(node*2+1,mid,hi);
    }
    function overlap(arr,i,j){
      return arr[i]<=arr[j+3] && arr[j]<=arr[i+3] &&
        arr[i+1]<=arr[j+4] && arr[j+1]<=arr[i+4] &&
        arr[i+2]<=arr[j+5] && arr[j+2]<=arr[i+5];
    }
    let crossings=0,tests=0;
    const t=new Float64Array(16);
    function visit(A,i0,i1,B,j0,j1){
      if(A!==B && !overlap(nodes,6*A,6*B))return;
      if(A===B && i1-i0>leaf){
        const m=(i0+i1)>>1,L=A*2,R=L+1;
        visit(L,i0,m,L,i0,m);visit(L,i0,m,R,m,i1);visit(R,m,i1,R,m,i1);return;
      }
      if(i1-i0>leaf && i1-i0>=j1-j0){
        const m=(i0+i1)>>1;
        visit(2*A,i0,m,B,j0,j1);visit(2*A+1,m,i1,B,j0,j1);return;
      }
      if(j1-j0>leaf){
        const m=(j0+j1)>>1;
        visit(A,i0,i1,2*B,j0,m);visit(A,i0,i1,2*B+1,m,j1);return;
      }
      for(let i=i0;i<i1;i++){
        const k=ids[i]*3,a=f[k],b=f[k+1],c=f[k+2];
        for(let j=A===B ? i+1:j0;j<j1;j++){
          const h=ids[j]*3;
          if(!overlap(box,k*2,h*2))continue;
          const u=f[h],v=f[h+1],w=f[h+2];
          if(a===u||a===v||a===w||b===u||b===v||b===w||c===u||c===v||c===w)continue;
          tests++;
          if(proper(3*a,3*b,3*c,3*u,3*v,3*w,p,t)){
            crossings++;
            if(markedFaces)markedFaces[ids[i]]=markedFaces[ids[j]]=1;
            if(marked)marked[a]=marked[b]=marked[c]=marked[u]=marked[v]=marked[w]=1;
          }
        }
      }
    }
    build(1,0,n); visit(1,0,n,1,0,n);
    return {crossings,tests};
  }
  return {check};
})();
