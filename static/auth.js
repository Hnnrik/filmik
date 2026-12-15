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
async function renderConnectionProfile(){
  const host=$('#page');host.innerHTML=heading('Perfil da conexão','Carregando perfil…');
  const hash=location.hash;let code;
  try{
    code=decodeURIComponent(hash.split('/')[1]||'');
    const shared=await api('profiles/'+encodeURIComponent(code));
    if(location.hash!==hash||!currentUser)return;
    const ratings=id=>shared.sessions.filter(session=>session.work_id===id&&session.rating!=null);
    const average=id=>{const values=ratings(id);return values.length?values.reduce((sum,session)=>sum+session.rating,0)/values.length:null;};
    host.innerHTML='<a class="text-link" href="#conexoes">← Voltar para Conexões</a>'+heading('Perfil de '+esc(shared.profile.display_name),esc(formattedProfileCode(shared.profile.profile_code)))+`<p class="subtle">Filmes e comentários de sessões compartilhados com seguidores aprovados. A lista disponível neste perfil é Recomendados por mim.</p><div class="tabs"><button id="profile-films" class="active" type="button">Filmes <small>${shared.works.length}</small></button><button id="profile-recommendations" type="button">Recomendados por mim <small>${shared.recommendations.length}</small></button></div><div class="toolbar"><input id="profile-filter" type="search" placeholder="Buscar neste perfil…" aria-label="Buscar neste perfil"></div><div id="shared-collection"></div>`;
    let recommendations=false;
    const detail=work=>{
      const sessions=shared.sessions.filter(session=>session.work_id===work.id);
      showModal(work.title,`<div class="detail"><div class="poster">${work.cover?`<img src="${esc(work.cover)}" alt="Capa de ${esc(work.title)}">`:`<span class="placeholder">${esc(work.title)}</span>`}</div><div><h3>${esc(work.title)}</h3><p class="subtle">${esc(kinds[work.kind]||work.kind)} · ${work.year||'Sem ano'}</p><span class="pill">${esc(statusLabel(work.kind,work.status))}</span>${work.creator?`<p>${esc(work.creator)}</p>`:''}<p class="synopsis">${esc(work.synopsis)}</p></div></div><section class="section"><h3>Sessões e comentários de ${esc(shared.profile.display_name)}</h3>${sessions.length?sessions.map(session=>`<article class="entry"><div class="entry-date">${esc(dateLabel(session.date))}</div><div class="entry-content">${session.status?`<p class="subtle">${esc(statusLabel(work.kind,session.status))}</p>`:''}<p>${session.rating!=null?'★ '+score(session.rating)+' / 5':'Sem avaliação'}</p>${session.comment?`<p class="review">${esc(session.comment)}</p>`:'<p class="subtle">Sem comentário nesta sessão.</p>'}</div></article>`).join(''):`<p class="subtle">${work.kind==='filme'?'Nenhuma sessão registrada para este filme.':'Este perfil compartilha comentários das sessões de filmes.'}</p>`}</section>`);
    };
    const draw=()=>{
      const query=tagKey($('#profile-filter').value);
      const works=(recommendations?shared.recommendations:shared.works).filter(work=>tagKey(work.title+' '+(work.genres||'')).includes(query));
      $('#profile-films').classList.toggle('active',!recommendations);$('#profile-recommendations').classList.toggle('active',recommendations);
      $('#shared-collection').innerHTML=works.length?`<div class="grid">${works.map(work=>`<button class="card" data-shared-work="${work.id}"><div class="poster">${work.cover?`<img src="${esc(work.cover)}" alt="Capa de ${esc(work.title)}" loading="lazy">`:`<span class="placeholder">${esc(work.title)}</span>`}<span class="type">${esc(kinds[work.kind]||work.kind)}</span>${average(work.id)!=null?`<span class="rating">★ ${score(average(work.id))}/5</span>`:''}</div><h3>${esc(work.title)}</h3><div class="meta"><span>${work.year||'Sem ano'}</span><span>${esc(statusLabel(work.kind,work.status))}</span></div></button>`).join('')}</div>`:empty('Nenhuma obra por aqui',recommendations?'Nenhuma recomendação encontrada neste perfil.':'Nenhum filme encontrado neste perfil.','');
      $$('[data-shared-work]').forEach(button=>button.onclick=()=>detail(works.find(work=>work.id===Number(button.dataset.sharedWork))));
    };
    $('#profile-films').onclick=()=>{recommendations=false;draw();};$('#profile-recommendations').onclick=()=>{recommendations=true;draw();};$('#profile-filter').oninput=draw;draw();
  }catch(error){if(location.hash===hash&&currentUser){closeModal();host.innerHTML=heading('Perfil indisponível','O pedido para seguir precisa estar aceito e o perfil precisa estar ativo.')+'<p class="error">'+esc(error.message)+'</p><a class="text-link" href="#conexoes">Voltar para Conexões</a>';}}
}
async function loadConnectionsPanels(){
  const host=$('#connections-overview');if(!host)return;
  const state=await api('connections');if(!host.isConnected)return;
  paintConnectionBadge(state.unread_count);
  const own=$('#my-profile-code');if(own)own.value=formattedProfileCode(state.profile.profile_code);
  const requestRow=(item,incoming)=>`<article class="connection-row">${connectionPerson(item.profile)}<div class="actions">${incoming?`<button data-connection-action="accept" data-request="${item.id}" class="primary">Aceitar</button><button data-connection-action="reject" data-request="${item.id}" class="secondary">Recusar</button>`:`<button data-connection-action="cancel" data-request="${item.id}" class="secondary">Cancelar pedido</button>`}</div></article>`;
  const people=(list,follower)=>list.length?list.map(person=>`<article class="connection-row">${connectionPerson(person)}<div class="actions">${!follower?`<a class="secondary profile-link" href="#perfil/${encodeURIComponent(person.profile_code)}">Ver perfil</a>`:''}<button class="secondary" data-remove-connection="${follower?'followers':'following'}" data-profile-code="${esc(person.profile_code)}">${follower?'Remover seguidor':'Deixar de seguir'}</button></div></article>`).join(''):'<p class="subtle">Nenhum perfil por aqui.</p>';
  host.innerHTML=`<section class="settings-panel"><h2>Pedidos recebidos (${state.incoming.length})</h2><p class="subtle">Ao aceitar, esta pessoa poderá ver seus filmes, os comentários das sessões de filmes e Recomendados por mim.</p>${state.incoming.length?state.incoming.map(item=>requestRow(item,true)).join(''):'<p class="subtle">Nenhum pedido pendente.</p>'}</section><section class="settings-panel"><h2>Seguidos (${state.following.length})</h2>${people(state.following,false)}</section><section class="settings-panel"><h2>Seguidores (${state.followers.length})</h2>${people(state.followers,true)}</section><section class="settings-panel"><h2>Pedidos enviados (${state.outgoing.length})</h2>${state.outgoing.length?state.outgoing.map(item=>requestRow(item,false)).join(''):'<p class="subtle">Nenhum pedido pendente.</p>'}</section><section class="settings-panel"><div class="connection-heading"><h2>Notificações</h2><button id="read-connections" class="secondary" ${state.unread_count?'':'disabled'}>Marcar como lidas</button></div>${state.notifications.length?state.notifications.map(note=>`<article class="connection-row ${note.read?'':'notification-unread'}"><div><p><strong>${esc(note.profile.display_name)}</strong> ${note.kind==='accepted'?'aceitou seu pedido para seguir.':note.request_status==='pending'?'quer seguir você.':note.request_status==='cancelled'?'cancelou um pedido para seguir.':'enviou um pedido já respondido.'}</p><small class="subtle">${esc(formattedProfileCode(note.profile.profile_code))} · ${esc(new Date(note.created_at*1000).toLocaleString('pt-BR'))}</small></div>${note.read?'':'<span class="pill">Nova</span>'}</article>`).join(''):'<p class="subtle">Você ainda não tem notificações.</p>'}</section>`;
  const action=async(button,path,method,body)=>{button.disabled=true;try{await api(path,method,body);await loadConnectionsPanels();}catch(error){toast(error.message);if(button.isConnected)button.disabled=false;}};
  $$('[data-connection-action]',host).forEach(button=>button.onclick=()=>action(button,'connections/requests/'+button.dataset.request,'PUT',{action:button.dataset.connectionAction}));
  $$('[data-remove-connection]',host).forEach(button=>button.onclick=()=>action(button,'connections/'+button.dataset.removeConnection,'DELETE',{code:button.dataset.profileCode}));
  $('#read-connections').onclick=e=>action(e.currentTarget,'connections/notifications/read','POST',{});
}
async function renderConnections(){
  $('#page').innerHTML=heading('Conexões','Encontre pessoas pelo código e siga após a aprovação delas.','<button id="reload-connections" class="secondary">Atualizar</button>')+`<section class="settings-panel"><h2>Meu código de perfil</h2><div class="search-row"><input id="my-profile-code" aria-label="Meu código de perfil" readonly value="${esc(formattedProfileCode(currentUser.profile_code))}"><button id="copy-profile-code" type="button" class="secondary">Copiar código</button></div><p>Compartilhe este código com quem quer encontrar você. Ele identifica seu perfil e não substitui sua senha. A busca mostra somente nome e código. Ao aceitar um seguidor, você permite que ele veja seus filmes, os comentários das sessões de filmes e Recomendados por mim. As demais listas continuam privadas.</p></section><section class="settings-panel"><h2>Buscar perfil</h2><form id="profile-search-form"><label for="profile-search-code">Código de perfil</label><div class="search-row"><input id="profile-search-code" name="code" required maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH"><button type="submit" class="primary">Buscar</button></div><p class="form-message" role="alert"></p></form><div id="profile-result" aria-live="polite"></div></section><div id="connections-overview" aria-live="polite">Carregando conexões…</div>`;
  $('#copy-profile-code').onclick=async()=>{const input=$('#my-profile-code');try{if(!navigator.clipboard)throw new Error();await navigator.clipboard.writeText(input.value);toast('Código de perfil copiado.');}catch{input.focus();input.select();toast('Selecione e copie seu código de perfil.');}};
  $('#reload-connections').onclick=()=>loadConnectionsPanels().catch(error=>toast(error.message));
  $('#profile-search-form').onsubmit=e=>{e.preventDefault();const form=e.target,host=$('#profile-result');host.innerHTML='';submit(form,async()=>{
    const result=await api('profiles?code='+encodeURIComponent(new FormData(form).get('code').trim()));if(!host.isConnected)return;
    const labels={self:'Este é o seu perfil.',following:'Você já segue este perfil.',pending:'Seu pedido está aguardando aprovação.'};
    host.innerHTML=`<article class="connection-row">${connectionPerson(result.profile)}${result.relationship==='none'?'<button id="request-connection" class="primary">Solicitar seguir</button>':`<p class="subtle">${labels[result.relationship]||''}</p>${result.relationship==='following'?`<a class="secondary profile-link" href="#perfil/${encodeURIComponent(result.profile.profile_code)}">Ver perfil</a>`:''}`}</article>`;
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
