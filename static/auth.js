'use strict';
let connectionTimer=null,connectionUnread=0,connectionPolling=false;
function formattedProfileCode(value){return String(value||'').replace(/^(.{4})(.{4})$/,'$1-$2');}
function paintConnectionBadge(count){
  connectionUnread=Number(count)||0;const badge=$('#connections-badge');
  badge.textContent=connectionUnread>99?'99+':String(connectionUnread);badge.hidden=!connectionUnread;
}
function stopConnectionNotifications(){clearInterval(connectionTimer);connectionTimer=null;paintConnectionBadge(0);}
async function refreshConnectionNotifications(){
  if(!currentUser||connectionPolling)return;connectionPolling=true;
  try{const result=await api('connections/summary');const changed=connectionUnread!==result.unread_count;paintConnectionBadge(result.unread_count);if(changed&&$('#connections-overview'))await loadConnectionsPanels();}catch{}finally{connectionPolling=false;}
}
function startConnectionNotifications(){
  stopConnectionNotifications();refreshConnectionNotifications();
  connectionTimer=setInterval(()=>{if(!document.hidden)refreshConnectionNotifications();},30000);
}
function connectionPerson(person){return `<div><strong>${esc(person.display_name)}</strong><p class="subtle profile-code-small">${esc(formattedProfileCode(person.profile_code))}</p></div>`;}
async function loadConnectionsPanels(){
  const host=$('#connections-overview');if(!host)return;
  const state=await api('connections');if(!host.isConnected)return;
  paintConnectionBadge(state.unread_count);
  const own=$('#my-profile-code');if(own)own.value=formattedProfileCode(state.profile.profile_code);
  const requestRow=(item,incoming)=>`<article class="connection-row">${connectionPerson(item.profile)}<div class="actions">${incoming?`<button data-connection-action="accept" data-request="${item.id}" class="primary">Aceitar</button><button data-connection-action="reject" data-request="${item.id}" class="secondary">Recusar</button>`:`<button data-connection-action="cancel" data-request="${item.id}" class="secondary">Cancelar pedido</button>`}</div></article>`;
  const people=(list,follower)=>list.length?list.map(person=>`<article class="connection-row">${connectionPerson(person)}<button class="secondary" data-remove-connection="${follower?'followers':'following'}" data-profile-code="${esc(person.profile_code)}">${follower?'Remover seguidor':'Deixar de seguir'}</button></article>`).join(''):'<p class="subtle">Nenhum perfil por aqui.</p>';
  host.innerHTML=`<section class="settings-panel"><h2>Pedidos recebidos (${state.incoming.length})</h2>${state.incoming.length?state.incoming.map(item=>requestRow(item,true)).join(''):'<p class="subtle">Nenhum pedido pendente.</p>'}</section><section class="settings-panel"><h2>Seguidos (${state.following.length})</h2>${people(state.following,false)}</section><section class="settings-panel"><h2>Seguidores (${state.followers.length})</h2>${people(state.followers,true)}</section><section class="settings-panel"><h2>Pedidos enviados (${state.outgoing.length})</h2>${state.outgoing.length?state.outgoing.map(item=>requestRow(item,false)).join(''):'<p class="subtle">Nenhum pedido pendente.</p>'}</section><section class="settings-panel"><div class="connection-heading"><h2>Notificações</h2><button id="read-connections" class="secondary" ${state.unread_count?'':'disabled'}>Marcar como lidas</button></div>${state.notifications.length?state.notifications.map(note=>`<article class="connection-row ${note.read?'':'notification-unread'}"><div><p><strong>${esc(note.profile.display_name)}</strong> ${note.kind==='accepted'?'aceitou seu pedido para seguir.':note.request_status==='pending'?'quer seguir você.':note.request_status==='cancelled'?'cancelou um pedido para seguir.':'enviou um pedido já respondido.'}</p><small class="subtle">${esc(formattedProfileCode(note.profile.profile_code))} · ${esc(new Date(note.created_at*1000).toLocaleString('pt-BR'))}</small></div>${note.read?'':'<span class="pill">Nova</span>'}</article>`).join(''):'<p class="subtle">Você ainda não tem notificações.</p>'}</section>`;
  const action=async(button,path,method,body)=>{button.disabled=true;try{await api(path,method,body);await loadConnectionsPanels();}catch(error){toast(error.message);if(button.isConnected)button.disabled=false;}};
  $$('[data-connection-action]',host).forEach(button=>button.onclick=()=>action(button,'connections/requests/'+button.dataset.request,'PUT',{action:button.dataset.connectionAction}));
  $$('[data-remove-connection]',host).forEach(button=>button.onclick=()=>action(button,'connections/'+button.dataset.removeConnection,'DELETE',{code:button.dataset.profileCode}));
  $('#read-connections').onclick=e=>action(e.currentTarget,'connections/notifications/read','POST',{});
}
async function renderConnections(){
  $('#page').innerHTML=heading('Conexões','Encontre pessoas pelo código e siga após a aprovação delas.','<button id="reload-connections" class="secondary">Atualizar</button>')+`<section class="settings-panel"><h2>Meu código de perfil</h2><div class="search-row"><input id="my-profile-code" aria-label="Meu código de perfil" readonly value="${esc(formattedProfileCode(currentUser.profile_code))}"><button id="copy-profile-code" type="button" class="secondary">Copiar código</button></div><p>Compartilhe este código com quem quer encontrar você. Ele identifica seu perfil e não substitui sua senha. A busca mostra somente nome e código; suas obras e resenhas continuam privadas.</p></section><section class="settings-panel"><h2>Buscar perfil</h2><form id="profile-search-form"><label for="profile-search-code">Código de perfil</label><div class="search-row"><input id="profile-search-code" name="code" required maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH"><button type="submit" class="primary">Buscar</button></div><p class="form-message" role="alert"></p></form><div id="profile-result" aria-live="polite"></div></section><div id="connections-overview" aria-live="polite">Carregando conexões…</div>`;
  $('#copy-profile-code').onclick=async()=>{const input=$('#my-profile-code');try{if(!navigator.clipboard)throw new Error();await navigator.clipboard.writeText(input.value);toast('Código de perfil copiado.');}catch{input.focus();input.select();toast('Selecione e copie seu código de perfil.');}};
  $('#reload-connections').onclick=()=>loadConnectionsPanels().catch(error=>toast(error.message));
  $('#profile-search-form').onsubmit=e=>{e.preventDefault();const form=e.target,host=$('#profile-result');host.innerHTML='';submit(form,async()=>{
    const result=await api('profiles?code='+encodeURIComponent(new FormData(form).get('code').trim()));if(!host.isConnected)return;
    const labels={self:'Este é o seu perfil.',following:'Você já segue este perfil.',pending:'Seu pedido está aguardando aprovação.'};
    host.innerHTML=`<article class="connection-row">${connectionPerson(result.profile)}${result.relationship==='none'?'<button id="request-connection" class="primary">Solicitar seguir</button>':`<p class="subtle">${labels[result.relationship]||''}</p>`}</article>`;
    const button=$('#request-connection');if(button)button.onclick=async()=>{button.disabled=true;try{await api('connections/requests','POST',{code:result.profile.profile_code});if(!host.isConnected)return;host.innerHTML='<p class="notice">Pedido enviado. Você seguirá este perfil quando ele aceitar.</p>';await loadConnectionsPanels();}catch(error){toast(error.message);if(button.isConnected)button.disabled=false;}};
  });};
  try{await loadConnectionsPanels();}catch(error){if($('#connections-overview'))$('#connections-overview').textContent=error.message;}
}
function updateShell(){
  document.body.classList.remove('auth-screen');
  $('#users-nav').hidden=currentUser?.role!=='admin';
  let controls=$('#account-controls');if(!controls){controls=document.createElement('div');controls.id='account-controls';controls.className='account-controls';$('.topbar').append(controls);}
  controls.innerHTML=`<a href="#configuracoes" class="subtle">${esc(currentUser.display_name)} · ${currentUser.role==='admin'?'Administrador':'Usuário'}</a><button id="logout" class="secondary">Sair</button>`;
  startConnectionNotifications();
  $('#logout').onclick=async()=>{try{await api('auth/logout','POST',{});}finally{currentUser=null;data={works:[],sessions:[],categories:[],lists:[]};showLogin(false);}};
}
function showLogin(setup){
  stopConnectionNotifications();
  closeModal();$('#modal-body').innerHTML='';document.body.classList.add('auth-screen');$('#account-controls')?.remove();
  $('#page').innerHTML=`<section class="login-card"><a class="brand" href="#"><img src="/icon.svg" alt=""><span>Intencine<span class="brand-dot">.</span></span></a><h1>${setup?'Criar administrador':'Entre na sua biblioteca'}</h1><p class="subtle">${setup?'Use o código obtido no terminal do seu servidor. O catálogo atual será preservado nesta primeira conta.':'Seu catálogo, suas listas e suas histórias.'}</p><form id="login-form">${setup?field('Código de configuração','code','','password','required autocomplete="off"'):''}${field('Usuário','username','','text','required minlength="3" maxlength="40" autocomplete="username"')}${setup?field('Nome de exibição','display_name','','text','maxlength="80"'):''}${field('Senha','password','','password',`required ${setup?'minlength="10"':''} maxlength="128" autocomplete="${setup?'new-password':'current-password'}"`)}<div class="actions"><button type="submit" class="primary">${setup?'Criar administrador':'Entrar'}</button></div><p class="form-message" role="alert"></p></form></section>`;
  $('#login-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{const result=await api(setup?'auth/setup':'auth/login','POST',Object.fromEntries(new FormData(e.target)));currentUser=result.user;updateShell();await refresh();});};
}
async function startApp(){const auth=await api('auth/me');currentUser=auth.user;if(!currentUser){showLogin(auth.setup_required);return;}updateShell();await refresh();}
function mountAccountPanel(){
  const section=document.createElement('section');section.className='settings-panel';section.innerHTML=`<h2>Minha conta</h2><p>${esc(currentUser.display_name)} · ${esc(currentUser.username)} · ${currentUser.role==='admin'?'Administrador':'Usuário padrão'}</p><p>Sua biblioteca, listas e sessões pertencem a esta conta.</p><form id="password-form">${field('Senha atual','current_password','','password','required autocomplete="current-password" maxlength="128"')}${field('Nova senha','new_password','','password','required minlength="10" maxlength="128" autocomplete="new-password"')}<div class="actions"><button type="submit" class="primary">Alterar minha senha</button></div><p class="form-message" role="alert"></p></form>`;
  $('.settings-panel').before(section);
  $('#password-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{await api('auth/password','POST',Object.fromEntries(new FormData(e.target)));e.target.reset();toast('Senha alterada. As outras sessões foram encerradas.');});};
}
function renderPersonalSettings(){
  $('#page').innerHTML=heading('Minha conta','Suas preferências e seus registros.')+'<section class="settings-panel"><h2>Backup da minha biblioteca</h2><p>Exporte ou restaure somente suas obras, capas, listas, sessões e avaliações. Contas e credenciais das APIs não fazem parte deste arquivo.</p><div class="actions"><button id="export-data" class="primary">Exportar backup</button><button id="restore-data" class="secondary">Restaurar backup</button><input id="restore-file" class="hidden" type="file" accept="application/json,.json"></div></section>';
  mountAccountPanel();bindBackup();
}
async function renderUsers(){
  if(currentUser?.role!=='admin'){renderPersonalSettings();return;}
  $('#page').innerHTML=heading('Usuários','Cada conta tem sua própria biblioteca. Administradores também gerenciam usuários e APIs.')+`<section class="settings-panel"><h2>Criar conta</h2><form id="new-user-form"><div class="form-grid">${field('Usuário','username','','text','required minlength="3" maxlength="40" autocomplete="off"')}${field('Nome de exibição','display_name','','text','maxlength="80"')}${field('Senha inicial','password','','password','required minlength="10" maxlength="128" autocomplete="new-password"')}<div><label for="new-role">Perfil</label><select id="new-role" name="role"><option value="user">Usuário padrão</option><option value="admin">Administrador</option></select></div></div><div class="actions"><button type="submit" class="primary">Criar usuário</button></div><p class="form-message" role="alert"></p></form></section><section class="settings-panel"><h2>Contas cadastradas</h2><div id="users-list">Carregando…</div></section>`;
  $('#new-user-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{await api('users','POST',Object.fromEntries(new FormData(e.target)));toast('Usuário criado com biblioteca própria.');await renderUsers();});};
  try{
    const users=await api('users');if(!$('#users-list'))return;
    $('#users-list').innerHTML=users.map(user=>`<article class="user-row"><div><strong>${esc(user.display_name)}</strong><p class="subtle">${esc(user.username)} · ${user.role==='admin'?'Administrador':'Usuário padrão'} · ${user.active?'Ativo':'Desativado'}</p></div>${user.id===currentUser.id?'<span class="pill">Sua conta</span>':`<div class="user-actions"><label>Perfil<select data-role-user="${user.id}"><option value="user" ${user.role==='user'?'selected':''}>Usuário padrão</option><option value="admin" ${user.role==='admin'?'selected':''}>Administrador</option></select></label><button data-save-user="${user.id}">Salvar perfil</button><button data-password-user="${user.id}">Redefinir senha</button><button class="secondary" data-active-user="${user.id}" data-active="${user.active?0:1}">${user.active?'Desativar':'Ativar'}</button></div>`}</article>`).join('');
    $$('[data-save-user]').forEach(button=>button.onclick=async()=>{try{await api('users/'+button.dataset.saveUser,'PUT',{role:$('[data-role-user="'+button.dataset.saveUser+'"]').value});toast('Perfil atualizado. O usuário precisará entrar novamente.');await renderUsers();}catch(error){toast(error.message);}});
    $$('[data-active-user]').forEach(button=>button.onclick=async()=>{try{await api('users/'+button.dataset.activeUser,'PUT',{active:button.dataset.active==='1'});await renderUsers();}catch(error){toast(error.message);}});
    $$('[data-password-user]').forEach(button=>button.onclick=()=>{const id=button.dataset.passwordUser;showModal('Redefinir senha',`<form id="reset-user-password">${field('Nova senha','password','','password','required minlength="10" maxlength="128" autocomplete="new-password"')}<div class="actions"><button type="submit" class="primary">Salvar nova senha</button></div><p class="form-message" role="alert"></p></form>`);$('#reset-user-password').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{await api('users/'+id,'PUT',Object.fromEntries(new FormData(e.target)));closeModal();toast('Senha redefinida. As sessões anteriores foram encerradas.');});};});
  }catch(error){toast(error.message);}
}
