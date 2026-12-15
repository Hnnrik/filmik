'use strict';
(() => {
  const button=document.getElementById('install-app');
  const dialog=document.getElementById('pwa-help');
  const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
  let installPrompt=null;
  const update=()=>{button.hidden=standalone();};
  const help=message=>{document.getElementById('pwa-help-content').innerHTML=message;dialog.showModal();};
  document.getElementById('pwa-help-close').onclick=()=>dialog.close();
  update();
  if(window.isSecureContext&&'serviceWorker' in navigator){
    navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{
      // Installation help remains available if the browser refuses registration.
    });
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();installPrompt=event;update();
  });
  window.addEventListener('appinstalled',()=>{installPrompt=null;button.hidden=true;dialog.close();});
  button.onclick=async()=>{
    if(!window.isSecureContext){
      help('<p>Abra o Intencine pelo endereço <strong>HTTPS</strong> do servidor para instalar no celular. O endereço HTTP com IP continua funcionando no navegador.</p><p>Instalar não altera as permissões de acesso nem substitui seu login.</p>');return;
    }
    if(installPrompt){
      const pending=installPrompt;installPrompt=null;
      try{await pending.prompt();const choice=await pending.userChoice;if(choice.outcome==='accepted')button.hidden=true;}catch{installPrompt=null;}
      return;
    }
    help('<p><strong>Android:</strong> abra este endereço no Chrome e procure <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong> no menu do navegador.</p><p><strong>iPhone/iPad:</strong> abra no Safari, toque em <strong>Compartilhar → Adicionar à Tela de Início</strong> e confirme a abertura como aplicativo, se essa opção aparecer.</p><p>Se estiver no navegador interno de outro aplicativo, abra o endereço no Chrome ou Safari. A instalação depende do suporte do navegador.</p><p>O Intencine continua precisando de conexão com o servidor e da sua conta. Se o endereço for privado do Tailscale, mantenha o Tailscale conectado.</p>');
  };
})();
