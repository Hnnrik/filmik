const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function page({secure=true,standalone=false,fail=false}={}){
  const dom=new JSDOM(fs.readFileSync(path.join(root,'static/index.html'),'utf8'),{url:'https://intencine.example/',runScripts:'outside-only'});
  const win=dom.window,registrations=[];
  win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  win.HTMLDialogElement.prototype.close=function(){this.open=false;};
  Object.defineProperty(win,'isSecureContext',{value:secure});
  win.matchMedia=()=>({matches:standalone});
  Object.defineProperty(win.navigator,'serviceWorker',{value:{register:async(...args)=>{registrations.push(args);if(fail)throw new Error('indisponível');return {};}}});
  win.eval(fs.readFileSync(path.join(root,'static/pwa.js'),'utf8'));
  return {dom,win,registrations,button:win.document.getElementById('install-app'),dialog:win.document.getElementById('pwa-help')};
}
test('registra o worker em HTTPS e oferece instruções sem depender de aviso automático',async t=>{
  const x=page();t.after(()=>x.dom.window.close());assert.equal(x.registrations.length,1);assert.equal(x.registrations[0][0],'/sw.js');assert.equal(x.registrations[0][1].updateViaCache,'none');assert.equal(x.button.hidden,false);
  x.button.click();assert.equal(x.dialog.open,true);assert.match(x.dialog.textContent,/Android/);assert.match(x.dialog.textContent,/iPhone/);assert.match(x.dialog.textContent,/Tailscale/);
  x.win.document.getElementById('pwa-help-close').click();assert.equal(x.dialog.open,false);
});
test('HTTP não registra worker nem finge que pode instalar',t=>{
  const x=page({secure:false});t.after(()=>x.dom.window.close());assert.equal(x.registrations.length,0);x.button.click();assert.match(x.dialog.textContent,/HTTPS/);
});
test('aviso nativo é acionado pelo usuário e instalação esconde o botão',async t=>{
  const x=page();t.after(()=>x.dom.window.close());let prompted=0;
  const event=new x.win.Event('beforeinstallprompt',{cancelable:true});event.prompt=async()=>{prompted++;};event.userChoice=Promise.resolve({outcome:'accepted'});x.win.dispatchEvent(event);
  assert.equal(event.defaultPrevented,true);assert.equal(prompted,0);x.button.click();await tick();assert.equal(prompted,1);assert.equal(x.button.hidden,true);
  x.win.dispatchEvent(new x.win.Event('appinstalled'));assert.equal(x.dialog.open,false);
});
test('dispensa não reutiliza aviso e falha de registro mantém ajuda disponível',async t=>{
  const x=page({fail:true});t.after(()=>x.dom.window.close());await tick();let prompted=0;
  const event=new x.win.Event('beforeinstallprompt',{cancelable:true});event.prompt=async()=>{prompted++;};event.userChoice=Promise.resolve({outcome:'dismissed'});x.win.dispatchEvent(event);x.button.click();await tick();assert.equal(x.button.hidden,false);
  x.button.click();assert.equal(prompted,1);assert.equal(x.dialog.open,true);
});
test('janela já instalada não oferece outra instalação',t=>{
  const x=page({standalone:true});t.after(()=>x.dom.window.close());assert.equal(x.button.hidden,true);
});
function worker(fetch){
  const listeners={};
  const self={location:{origin:'https://intencine.example'},skipWaiting:async()=>{},clients:{claim:async()=>{}},addEventListener:(name,fn)=>listeners[name]=fn};
  // No Cache API or storage is provided: attempted persistence would fail this test.
  vm.runInNewContext(fs.readFileSync(path.join(root,'static/sw.js'),'utf8'),{self,fetch,Response,URL});return listeners;
}
test('worker não intercepta API, login, capas, métodos de gravação ou outros sites',()=>{
  const listeners=worker(()=>assert.fail('Não deve consultar ou persistir estes pedidos.'));
  for(const [pathname,mode,method] of [['/api/state','cors','GET'],['/api/auth/login','cors','POST'],['/covers/capa.png','no-cors','GET'],['/api/export','navigate','GET'],['/accounts.sqlite3','navigate','GET'],['/','navigate','POST'],['https://other.example/','navigate','GET']]){
    listeners.fetch({request:{url:new URL(pathname,'https://intencine.example').href,mode,method},respondWith:()=>assert.fail('Pedido privado ou fora de escopo interceptado.')});
  }
});
test('navegação usa rede sem cache; offline mostra somente mensagem genérica',async()=>{
  const request={url:'https://intencine.example/',method:'GET',mode:'navigate'};
  let result;const online=worker(async(actual,options)=>{assert.equal(actual,request);assert.equal(options.cache,'no-store');return new Response('Resposta atual do servidor');});
  online.fetch({request,respondWith:value=>result=value});assert.equal(await (await result).text(),'Resposta atual do servidor');
  const offline=worker(async()=>{throw new Error('rede indisponível');});offline.fetch({request,respondWith:value=>result=value});const response=await result;
  assert.equal(response.status,503);assert.equal(response.headers.get('cache-control'),'no-store');assert.match(await response.text(),/Tentar novamente/);
});


test('manifest e atalho Apple usam novos ícones âmbar nos tamanhos anunciados',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'static/manifest.webmanifest'),'utf8'));
 assert.equal(manifest.id,'/');
 for(const icon of manifest.icons){assert.match(icon.src,/amber/);const png=fs.readFileSync(path.join(root,'static',icon.src));assert.equal(png.toString('ascii',1,4),'PNG');assert.equal(png.readUInt32BE(16),Number(icon.sizes.split('x')[0]));assert.equal(png.readUInt32BE(20),Number(icon.sizes.split('x')[1]));}
 const html=fs.readFileSync(path.join(root,'static/index.html'),'utf8');assert.match(html,/apple-touch-icon-amber.png/);assert.match(html,/icon-amber.svg/);
 assert.match(fs.readFileSync(path.join(root,'static/icon-amber.svg'),'utf8'),/#ffb454/);
});
