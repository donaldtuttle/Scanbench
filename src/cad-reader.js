// No model data appears in the fixed request. The whole package is verified
// before decompression, and only two named entries are used in the worker.
const StepReader=(()=>{
  'use strict';
  const file='occt-import-js-0.0.23.tgz';
  const url='https://registry.npmjs.org/occt-import-js/-/'+file;
  const sha='eaab9ca7bf02799360d8fc70468dc8bf78eb2073c3fafb1ff982006e558fc1f3';
  const size=4382337;
  let active=null;
  async function unpack(buf){
    if(buf.byteLength!==size)throw Error('Choose the original '+file+' package.');
    if(!globalThis.crypto?.subtle||typeof DecompressionStream==='undefined')
      throw Error('STEP requires Web Crypto and gzip support. Use a current browser with HTTPS or a local HTML file.');
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',buf));
    if([...digest].map(x=>x.toString(16).padStart(2,'0')).join('')!==sha)
      throw Error('STEP reader verification failed. Choose a fresh copy of '+file+'.');
    const stream=new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    const text=new TextDecoder(),field=(i,n)=>text.decode(bytes.subarray(i,i+n)).split('\0')[0];
    let js,wasm;
    for(let i=0;i+512<=bytes.length&&bytes[i];){
      const path=field(i,100),n=parseInt(field(i+124,12),8);
      i+=512;
      if(!Number.isSafeInteger(n)||n<0||n>bytes.length-i)throw Error('Invalid STEP package.');
      if(path==='package/dist/occt-import-js.js')js=text.decode(bytes.subarray(i,i+n));
      if(path==='package/dist/occt-import-js.wasm')wasm=bytes.slice(i,i+n);
      i+=512*Math.ceil(n/512);
    }
    if(!js||!wasm)throw Error('Missing STEP engine files.');
    return {js,wasm,archive:new Blob([buf],{type:'application/gzip'})};
  }
  async function enable(local,signal){
    let bytes;
    if(local){
      if(local.size!==size)throw Error('Select '+file+' without extracting it.');
      bytes=await local.arrayBuffer();
    }else{
      const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
      if(!r.ok)throw Error('The STEP reader is unavailable from npm. Load a saved package instead.');
      bytes=await r.arrayBuffer();
    }
    const verified=await unpack(bytes);
    if(signal.aborted)throw Error('Canceled');
    active=verified;
  }
  return {enable,unpack,file,url,get engine(){return active}};
})();
