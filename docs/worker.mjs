const EXPECTED_RELEASE="1.10.0-c6bf10f2-d4a9-4e67-ab0d-0a68a4e27595";
import {LoadBytes,ImportKey} from './vendor/browser.mjs?release=1.10.0-c6bf10f2-d4a9-4e67-ab0d-0a68a4e27595';
const base=new URL('./',import.meta.url),game=new URL('game/'+EXPECTED_RELEASE+'/',base),pending=new Map();let release;
async function Manifest(){if(!release)release=(async()=>{const r=await fetch(new URL('manifest.json?release='+encodeURIComponent(EXPECTED_RELEASE),base),{cache:'no-store'});if(!r.ok)throw Error('Manifest unavailable');const m=await r.json();if(m.release!==EXPECTED_RELEASE||m.schema!==1||m.access!=='public-anonymous')throw Error('Invalid public manifest');const key=await ImportKey(Uint8Array.from(atob(m.key),c=>c.charCodeAt(0)));return {m,key};})().catch(error=>{release=null;throw error;});return release;}
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
async function Serve(request){
 const url=new URL(request.url),name=decodeURIComponent(url.pathname.slice(game.pathname.length))||'index.html';
 const {m,key}=await Manifest(),entry=m.files[name];
 if(!entry||entry.metadata.packageId!==name||entry.metadata.release!==m.release||!/^packages\/[a-f0-9]{64}\.mux$/.test(entry.file))return new Response('Not found',{status:404});
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 if(!pending.has(name))pending.set(name,(async()=>{
  const response=await fetch(new URL(entry.file,base));
  // Content-Length describes the compressed HTTP representation. Fetch exposes
  // decoded bytes; incompressible encrypted files can grow when a CDN gzips them.
  const headers=new Headers(response.headers);
  if(headers.get('content-encoding')&&headers.get('content-encoding')!=='identity')headers.delete('content-length');
  const decoded=new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  const r=await LoadBytes(decoded,{key,policy:'encrypted',expected:entry.metadata,maxBytes:entry.bytes});return r.bytes;
 })());
 let bytes;try{bytes=await pending.get(name);if(bytes.length>4*1024*1024)pending.delete(name);while(pending.size>32)pending.delete(pending.keys().next().value);}catch(error){pending.delete(name);throw error;}
 const headers={'Content-Type':entry.metadata.contentType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'};
 const range=request.headers.get('range');if(range){const match=/^bytes=(\d+)-(\d*)$/.exec(range);if(!match)return new Response(null,{status:416});const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),bytes.length-1):bytes.length-1;if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+bytes.length}});headers['Content-Range']=`bytes ${start}-${end}/${bytes.length}`;return new Response(request.method==='HEAD'?null:bytes.slice(start,end+1),{status:206,headers});}
 return new Response(request.method==='HEAD'?null:bytes.slice(),{headers});
}
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(url.origin===game.origin&&url.pathname.startsWith(game.pathname))event.respondWith(Serve(event.request).catch(()=>new Response('Unable to authenticate this game package. Reload the pilot.',{status:502})));});
