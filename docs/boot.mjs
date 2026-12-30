const RELEASE="1.9.4-51876403-6ac2-431c-8328-d08c325f7e3a";
const status=document.querySelector('#status');
try{
 if(!('serviceWorker' in navigator))throw Error('This pilot needs a browser with service workers over HTTPS or localhost.');
 const workerURL=new URL('./worker.mjs?release='+encodeURIComponent(RELEASE),location.href).href;
 await navigator.serviceWorker.register(workerURL,{type:'module',scope:'./',updateViaCache:'none'});
 await navigator.serviceWorker.ready;
 if(navigator.serviceWorker.controller?.scriptURL!==workerURL)await new Promise((resolve,reject)=>{
  const check=()=>{if(navigator.serviceWorker.controller?.scriptURL===workerURL){clearTimeout(timer);navigator.serviceWorker.removeEventListener('controllerchange',check);resolve();}};
  const timer=setTimeout(()=>{navigator.serviceWorker.removeEventListener('controllerchange',check);reject(Error('The new game loader could not activate. Reload the pilot.'));},20000);
  navigator.serviceWorker.addEventListener('controllerchange',check);check();
 });
 // Open the existing game UI at the top level, preserving its viewport,
 // language selector, localized legal links and fullscreen/input behavior.
 location.replace(new URL('game/'+RELEASE+'/index.html'+location.search+location.hash,location.href).href);
}catch(error){status.textContent=error.message;}
