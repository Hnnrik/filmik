'use strict';
let connectionTimer=null,connectionUnread=0,connectionPolling=false,mediaReviewPending=0;
function formattedProfileCode(value){return String(value||'').replace(/^(.{4})(.{4})$/,'$1-$2');}
function paintConnectionBadge(count){
  connectionUnread=Number(count)||0;const badge=$('#connections-badge');
  badge.textContent=connectionUnread>99?'99+':String(connectionUnread);badge.hidden=!connectionUnread;
}
function paintMediaReviewBadge(count){const badge=$('#media-review-badge');mediaReviewPending=Number(count)||0;if(badge){badge.textContent=mediaReviewPending>99?'99+':String(mediaReviewPending);badge.hidden=!mediaReviewPending;}}
function stopConnectionNotifications(){clearInterval(connectionTimer);connectionTimer=null;paintConnectionBadge(0);paintMediaReviewBadge(0);}
async function refreshConnectionNotifications(){
  if(!currentUser||connectionPolling)return;connectionPolling=true;
  try{const result=await api('connections/summary');const changed=connectionUnread!==result.unread_count;paintConnectionBadge(result.unread_count);if(changed&&$('#connections-overview'))await loadConnectionsPanels();if(currentUser?.role==='admin'){const media=await api('admin/media/summary');const mediaChanged=mediaReviewPending!==media.pending_count;paintMediaReviewBadge(media.pending_count);if(mediaChanged&&$('#media-review-queue'))await loadMediaReviewQueue();}}catch{}finally{connectionPolling=false;}
}
function startConnectionNotifications(){
  stopConnectionNotifications();refreshConnectionNotifications();
  connectionTimer=setInterval(()=>{if(!document.hidden)refreshConnectionNotifications();},30000);
}
function profileAvatar(person,large=false){return person.avatar_url?`<img class="profile-avatar ${large?'profile-avatar-large':''}" src="${esc(person.avatar_url)}" alt="Foto de ${esc(person.display_name)}">`:`<span class="profile-avatar avatar-placeholder ${large?'profile-avatar-large':''}" aria-label="Sem foto de perfil">${esc(Array.from(person.display_name||'?').slice(0,1).join('').toUpperCase())}</span>`;}
function connectionPerson(person){return `<div class="profile-identity">${profileAvatar(person)}<div><strong>${esc(person.display_name)}</strong><p class="subtle profile-code-small">${esc(formattedProfileCode(person.profile_code))}</p></div></div>`;}
function feedVerb(kind,status){
  const verbs={filme:['quer assistir','está assistindo','assistiu'],serie:['quer assistir','está assistindo','assistiu'],anime:['quer assistir','está assistindo','assistiu'],livro:['quer ler','está lendo','leu'],jogo:['quer jogar','está jogando','zerou'],musica:['quer ouvir','está ouvindo','ouviu'],album:['quer ouvir','está ouvindo','ouviu']}[kind]||['quer conhecer','está acompanhando','concluiu'];
  return status==='quero-assistir'?verbs[0]:status==='assistindo'?verbs[1]:status==='concluido'?verbs[2]:status==='pausado'?'pausou':status==='abandonado'?'abandonou':'registrou uma sessão de';
}
async function renderFriendsFeed(){
  $('#page').innerHTML=heading('Feed dos amigos','O que seus amigos querem conhecer, estão acompanhando e concluíram.','<button id="refresh-feed" type="button" class="secondary">Atualizar feed</button>')+'<div id="feed-items" aria-live="polite"></div><div class="actions"><button id="more-feed" type="button" class="secondary" hidden>Carregar mais</button></div>';
  const ownToggle=document.createElement('button');ownToggle.type='button';ownToggle.className='secondary';ownToggle.textContent='Minhas atividades';ownToggle.setAttribute('aria-pressed','false');$('#refresh-feed').after(ownToggle);let own=false;
  const host=$('#feed-items'),more=$('#more-feed'),refreshButton=$('#refresh-feed');let next=null,loading=false;const seen=new Set();
  const load=async(reset=false)=>{
    if(loading)return;loading=true;more.disabled=true;refreshButton.disabled=true;
    if(reset){next=null;seen.clear();host.innerHTML='';}
    try{
      const result=await api('feed'+(own?'?own=1':'')+(next?(own?'&':'?')+'cursor='+encodeURIComponent(next):''));if(!host.isConnected)return;
      for(const item of result.items){
        const key=item.actor.profile_code+':'+item.event_key;if(seen.has(key))continue;seen.add(key);
        const article=document.createElement('article');article.className='feed-event';article.dataset.feedEvent=key;
        article.innerHTML=`<div class="connection-row"><a class="feed-actor" href="#perfil/${encodeURIComponent(item.actor.profile_code)}">${profileAvatar(item.actor)}<strong>${esc(item.actor.display_name)}</strong></a><small class="subtle">${esc(new Date(item.occurred_at).toLocaleString('pt-BR'))}</small></div><p class="feed-action">${esc(item.actor.display_name)} ${esc(feedVerb(item.work.kind,item.status))}</p><div class="feed-work">${item.work.cover?`<img src="${esc(item.work.cover)}" alt="Capa de ${esc(item.work.title)}" loading="lazy">`:''}<div><h3>${esc(item.work.title)}</h3><p class="subtle">${esc(kinds[item.work.kind])} · ${item.work.year||'Sem ano'}</p><a class="text-link" href="#perfil/${encodeURIComponent(item.actor.profile_code)}">Ver perfil do amigo</a></div></div>${item.session?`<div class="section"><p class="subtle">${esc(dateLabel(item.session.date))} · ${esc(sessionActivity(item.session,item.work))}</p>${item.session.rating!=null?`<p>★ ${score(item.session.rating)} / 5</p>`:''}${sharedSessionComment(item.session)}</div>`:''}`;
        host.append(article);bindSpoilerComments(article,item.actor.profile_code);mountFeedSocial(article,item);
      }
      next=result.next_cursor;more.hidden=!next;
      if(!seen.size&&own)host.innerHTML=empty('Nenhuma atividade ainda','Adicione uma obra ou registre uma sessão para começar.','');
      if(!seen.size&&!own)host.innerHTML=empty('Seu feed começa com seus amigos','As atividades dos amigos aparecerão aqui.','')+'<a class="text-link" href="#conexoes">Encontrar amigos</a>';
    }catch(error){if(host.isConnected)toast(error.message);}finally{loading=false;if(more.isConnected)more.disabled=false;if(refreshButton.isConnected)refreshButton.disabled=false;}
  };
  ownToggle.onclick=()=>{if(loading)return;own=!own;ownToggle.textContent=own?'Atividades dos amigos':'Minhas atividades';ownToggle.setAttribute('aria-pressed',String(own));load(true);};more.onclick=()=>load();refreshButton.onclick=()=>load(true);await load();
}
function mountFeedSocial(article,item){
  const box=document.createElement('section');box.className='feed-social section';article.append(box);
  const url='feed/'+encodeURIComponent(item.actor.profile_code)+'/'+item.event_key;let state=null,before=null,busy=false;
  box.innerHTML='<div class="actions"><button type="button" class="secondary feed-like" aria-pressed="false">♡ Curtir</button><button type="button" class="secondary feed-comments-toggle" aria-expanded="false">Comentários</button></div><div class="feed-discussion" hidden><button type="button" class="text-link feed-older" hidden>Comentários anteriores</button><div class="feed-comment-list"></div><form class="feed-comment-form"><label>Seu comentário<textarea name="text" maxlength="2000" required rows="3"></textarea></label><label><input type="checkbox" name="spoiler"> Contém spoiler</label><button type="submit" class="primary">Comentar</button><p class="form-message" role="alert"></p></form></div>';
  const like=box.querySelector('.feed-like'),toggle=box.querySelector('.feed-comments-toggle'),discussion=box.querySelector('.feed-discussion'),list=box.querySelector('.feed-comment-list'),form=box.querySelector('form'),older=box.querySelector('.feed-older');
  const paint=result=>{
    state=result;if(!box.isConnected)return;
    like.textContent=(state.liked?'♥ Curtido':'♡ Curtir')+' · '+state.likes;like.setAttribute('aria-pressed',String(state.liked));older.hidden=!state.next_before;
    list.innerHTML=state.comments.map(c=>`<div class="feed-comment" data-comment="${c.id}"><div class="feed-actor">${profileAvatar(c.author)}<strong>${esc(c.author.display_name)}</strong></div>${c.spoiler_hidden?'<button type="button" class="text-link feed-reveal">Mostrar comentário com spoiler</button>':`<p class="feed-comment-text">${esc(c.text)}</p>`}${c.can_delete?'<button type="button" class="text-link feed-delete-comment">Excluir comentário</button>':''}</div>`).join('')||'<p class="subtle">Nenhum comentário nesta página.</p>';
  };
  const run=async(action)=>{if(busy)return;busy=true;like.disabled=true;form.querySelector('button').disabled=true;try{await action();}catch(e){form.querySelector('.form-message').textContent=e.message;toast(e.message);}finally{busy=false;like.disabled=false;form.querySelector('button').disabled=false;}};
  const load=()=>api(url+(before?'?before='+before:'')).then(paint);
  like.onclick=()=>run(async()=>{if(!state)await load();await api(url+'/like',state.liked?'DELETE':'PUT',{});await load();});
  toggle.onclick=()=>run(async()=>{discussion.hidden=!discussion.hidden;toggle.setAttribute('aria-expanded',String(!discussion.hidden));if(!discussion.hidden)await load();});
  older.onclick=()=>run(async()=>{before=state.next_before;await load();});
  form.onsubmit=event=>{event.preventDefault();run(async()=>{await api(url+'/comments','POST',{text:form.elements.text.value,spoiler:form.elements.spoiler.checked});before=null;await load();form.reset();form.querySelector('.form-message').textContent='Comentário publicado.';});};
  list.onclick=event=>{const row=event.target.closest('[data-comment]');if(!row)return;const id=Number(row.dataset.comment);if(event.target.closest('.feed-delete-comment'))run(async()=>{await api(url+'/comments','DELETE',{id});await load();});if(event.target.closest('.feed-reveal'))run(async()=>{paint(await api(url+'/reveal','POST',{id,before}));});};
  load().catch(()=>{like.textContent='♡ Curtir';});
}
async function prepareProfilePhoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)throw new Error('Escolha uma imagem JPG, PNG ou WebP de até 10 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('Não foi possível abrir esta imagem.'));img.src=url;});
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const size=Math.min(image.naturalWidth,image.naturalHeight);if(!size)throw new Error('Imagem inválida.');
    canvas.getContext('2d').drawImage(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size,0,0,256,256);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('Não foi possível preparar a foto.');
    return await fileBase64(blob);
  }finally{URL.revokeObjectURL(url);}
}
function mountProfilePhoto(section){
  const panel=document.createElement('div');panel.className='profile-photo-panel';panel.innerHTML=`<h3>Foto de perfil</h3><div class="profile-identity">${profileAvatar(currentUser,true)}<div><p>A imagem é recortada no centro e ajustada para um quadrado.</p><form id="profile-photo-form"><label for="profile-photo-file">Escolher foto · JPG, PNG ou WebP, até 10 MB</label><input id="profile-photo-file" type="file" accept="image/jpeg,image/png,image/webp" required><div class="actions"><button type="submit" class="primary">Salvar foto</button><button id="remove-profile-photo" type="button" class="secondary" ${currentUser.avatar_url?'':'disabled'}>Remover foto</button></div><p class="form-message" role="alert"></p></form></div></div>`;
  section.append(panel);
  const apply=result=>{currentUser=result.user;updateShell();render();toast('Foto de perfil atualizada.');};
  $('#profile-photo-form').onsubmit=e=>{e.preventDefault();const form=e.target;submit(form,async()=>{const file=$('#profile-photo-file').files[0];if(!file)throw new Error('Selecione uma foto.');const data=await prepareProfilePhoto(file);apply(await api('account/avatar','POST',{data}));});};
  $('#remove-profile-photo').onclick=async e=>{e.currentTarget.disabled=true;try{apply(await api('account/avatar','DELETE',{}));}catch(error){toast(error.message);if($('#remove-profile-photo'))$('#remove-profile-photo').disabled=false;}};
}
async function loadMediaReviewQueue(){
  const host=$('#media-review-queue');if(!host)return;
  const status=$('#media-review-status').value;
  const queue=await api('admin/media?status='+status);if(!host.isConnected)return;
  paintMediaReviewBadge(queue.pending_count);
  host.innerHTML=queue.items.length?queue.items.map((item,index)=>`<article class="connection-row"><div><strong>${esc(item.title)}</strong><p>${esc(kinds[item.kind]||item.kind)} · ${item.year||'Ano não informado'}</p><p class="subtle">${esc(item.owner.display_name)} · ${esc(formattedProfileCode(item.owner.profile_code))} · ${esc(new Date(item.created_at*1000).toLocaleString('pt-BR'))}</p><span class="pill">${item.reviewed_at!=null?'Revisado':'Novo cadastro'}</span></div><button type="button" class="primary" data-review-media="${index}">Revisar cadastro</button></article>`).join(''):'<p class="subtle">Nenhum cadastro aguardando revisão neste filtro.</p>';
  $$('[data-review-media]',host).forEach(button=>button.onclick=()=>openMediaReview(queue.items[Number(button.dataset.reviewMedia)]).catch(error=>toast(error.message)));
}
async function renderMediaReviews(){
  if(currentUser?.role!=='admin'){renderPersonalSettings();return;}
  $('#page').innerHTML=heading('Cadastros de mídias','Novas obras cadastradas por outros usuários. Complete os dados da ficha e conclua a revisão.','<button id="reload-media-reviews" type="button" class="secondary">Atualizar</button>')+'<div class="toolbar"><select id="media-review-status" aria-label="Filtrar revisão dos cadastros"><option value="pending">Aguardando revisão</option><option value="all">Todos, incluindo revisados</option></select></div><section class="settings-panel"><p class="subtle">Até 200 cadastros mais recentes. A revisão altera somente os dados da obra na biblioteca de quem a cadastrou.</p><div id="media-review-queue" aria-live="polite">Carregando cadastros…</div></section>';
  const load=()=>loadMediaReviewQueue().catch(error=>toast(error.message));$('#reload-media-reviews').onclick=load;$('#media-review-status').onchange=load;await load();
}
async function openMediaReview(item){
  const path='admin/media/'+encodeURIComponent(item.owner.profile_code)+'/'+item.id;
  const result=await api(path);if(!currentUser||currentUser.role!=='admin')return;
  const work=result.work;
  showModal('Revisar cadastro de '+result.owner.display_name,`<p class="notice">Você está revisando os dados desta obra na biblioteca de ${esc(result.owner.display_name)}. Sessões, comentários, notas e listas são preservados.</p><form id="admin-media-form"><div class="form-grid">${field('Título *','title',work.title,'text','required maxlength="1000"')}<div><label for="f-kind">Tipo</label><select id="f-kind" name="kind">${Object.entries(kinds).map(([key,label])=>`<option value="${key}" ${key===work.kind?'selected':''}>${esc(label)}</option>`).join('')}</select>${result.kind_locked?'<p class="subtle">O tipo está fixo porque a obra já tem sessões.</p>':''}</div>${field('Ano','year',work.year??'','number','min="1" max="2200"')}${field('Total de episódios','total_episodes',work.total_episodes||0,'number','min="0" max="100000"')}${field('Duração em minutos','runtime',work.runtime||0,'number','min="0" max="10000"')}${field('Gêneros separados por vírgula','genres',work.genres||'','text','maxlength="1000"')}<div class="full"><label for="f-synopsis">Sinopse</label><textarea id="f-synopsis" name="synopsis" maxlength="50000">${esc(work.synopsis||'')}</textarea></div>${field('Fonte do catálogo (opcional)','source',work.source||'','text','maxlength="1000"')}${field('ID na fonte (opcional)','source_id',work.source_id||'','text','maxlength="1000"')}<div class="full">${work.cover?`<img class="entry-cover" src="${esc(work.cover)}" alt="Capa atual">`:''}<label for="review-cover-file">Adicionar ou substituir capa · JPG, PNG ou WebP, até 5 MB</label><input id="review-cover-file" type="file" accept="image/jpeg,image/png,image/webp"></div></div><div class="actions"><button type="submit" class="primary">Salvar e concluir revisão</button></div><p class="form-message" role="alert"></p></form>`);
  mountWorkFields(work);$('#f-kind').disabled=result.kind_locked;
  $('#admin-media-form').onsubmit=e=>{e.preventDefault();const form=e.target;submit(form,async()=>{
    const body={revision:result.revision,metadata:Object.fromEntries(new FormData(form))};const file=$('#review-cover-file').files[0];
    if(file){if(file.size>5*1024*1024)throw new Error('A capa deve ter no máximo 5 MB.');body.cover_data=await fileBase64(file);}
    await api(path,'PUT',body);closeModal();await loadMediaReviewQueue();await refreshConnectionNotifications();toast('Ficha atualizada na biblioteca do usuário. Revisão concluída.');
  });};
}
function sharedSessionComment(session){
  const badge=session.contains_spoiler?'<span class="pill">Contém spoiler</span>':'';
  if(session.spoiler_hidden)return `<div class="shared-session-comment">${badge}<div class="spoiler-warning"><p>Comentário oculto: você ainda não registrou a conclusão desta obra ou não chegou ao episódio desta sessão.</p><button type="button" class="secondary" data-reveal-spoiler="${session.id}">Ver comentário com spoiler</button></div></div>`;
  return `<div class="shared-session-comment">${badge}${session.comment?`<p class="review">${esc(session.comment)}</p>`:'<p class="subtle">Sem comentário nesta sessão.</p>'}</div>`;
}
function bindSpoilerComments(root,code){
  $$('[data-reveal-spoiler]',root).forEach(button=>button.onclick=async()=>{
    const box=button.closest('.shared-session-comment'),hiddenMarkup=box.innerHTML;button.disabled=true;
    try{
      const result=await api('profiles/'+encodeURIComponent(code)+'/sessions/'+button.dataset.revealSpoiler+'/reveal','POST',{});
      if(!box.isConnected||(box.closest('#modal')&&!$('#modal').open))return;
      box.innerHTML='<span class="pill">Contém spoiler</span><p class="review">'+esc(result.comment)+'</p><button type="button" class="secondary" data-hide-spoiler>Ocultar comentário</button>';
      $('[data-hide-spoiler]',box).onclick=()=>{box.innerHTML=hiddenMarkup;const reveal=$('[data-reveal-spoiler]',box);if(reveal)reveal.disabled=false;bindSpoilerComments(box,code);};
    }catch(error){if(button.isConnected)button.disabled=false;toast(error.message);}
  });
}
async function renderConnectionProfile(){
  const host=$('#page');host.innerHTML=heading('Perfil do amigo','Carregando perfil…');
  const hash=location.hash;let code;
  try{
    code=decodeURIComponent(hash.split('/')[1]||'');
    const shared=await api('profiles/'+encodeURIComponent(code));
    if(location.hash!==hash||!currentUser)return;
    const ratings=id=>shared.sessions.filter(session=>session.work_id===id&&session.rating!=null);
    const average=id=>{const values=ratings(id);return values.length?values.reduce((sum,session)=>sum+session.rating,0)/values.length:null;};
    host.innerHTML='<a class="text-link" href="#conexoes">← Voltar para Amigos</a>'+profileAvatar(shared.profile,true)+heading('Perfil de '+esc(shared.profile.display_name),esc(formattedProfileCode(shared.profile.profile_code)))+`<p class="subtle">Obras e comentários de sessões compartilhados com amigos. A lista disponível neste perfil é Recomendados por mim.</p><div class="tabs"><button id="profile-works" class="active" type="button">Todas as mídias <small>${shared.works.length}</small></button><button id="profile-recommendations" type="button">Recomendados por mim <small>${shared.recommendations.length}</small></button></div><div class="toolbar"><select id="profile-kind" aria-label="Tipo de mídia neste perfil"><option value="">Todos os tipos</option>${Object.entries(kinds).map(([key,label])=>`<option value="${key}">${esc(label)}</option>`).join('')}</select><input id="profile-filter" type="search" placeholder="Buscar neste perfil…" aria-label="Buscar neste perfil"></div><div id="shared-collection"></div>`;
    let recommendations=false;
    const detail=work=>{
      const sessions=shared.sessions.filter(session=>session.work_id===work.id);
      showModal(work.title,`<div class="detail"><div class="poster">${work.cover?`<img src="${esc(work.cover)}" alt="Capa de ${esc(work.title)}">`:`<span class="placeholder">${esc(work.title)}</span>`}</div><div><h3>${esc(work.title)}</h3><p class="subtle">${esc(kinds[work.kind]||work.kind)} · ${work.year||'Sem ano'}</p><span class="pill">${esc(statusLabel(work.kind,work.status))}</span>${work.creator?`<p>${esc(work.creator)}</p>`:''}<p class="synopsis">${esc(work.synopsis)}</p></div></div><section class="section"><h3>Sessões e comentários de ${esc(shared.profile.display_name)}</h3>${sessions.length?sessions.map(session=>`<article class="entry"><div class="entry-date">${esc(dateLabel(session.date))}</div><div class="entry-content"><p class="subtle">${esc(sessionActivity(session,work))}</p>${session.status?`<p class="subtle">${esc(statusLabel(work.kind,session.status))}</p>`:''}<p>${session.rating!=null?'★ '+score(session.rating)+' / 5':'Sem avaliação'}</p>${sharedSessionComment(session)}</div></article>`).join(''):`<p class="subtle">Nenhuma sessão registrada para esta obra.</p>`}</section>`);
      bindSpoilerComments($('#modal-body'),shared.profile.profile_code);
    };
    const draw=()=>{
      const query=tagKey($('#profile-filter').value);
      const works=(recommendations?shared.recommendations:shared.works).filter(work=>(!$('#profile-kind').value||work.kind===$('#profile-kind').value)&&tagKey(work.title+' '+(work.genres||'')).includes(query));
      $('#profile-works').classList.toggle('active',!recommendations);$('#profile-recommendations').classList.toggle('active',recommendations);
      $('#shared-collection').innerHTML=works.length?`<div class="grid">${works.map(work=>`<button class="card" data-shared-work="${work.id}"><div class="poster">${work.cover?`<img src="${esc(work.cover)}" alt="Capa de ${esc(work.title)}" loading="lazy">`:`<span class="placeholder">${esc(work.title)}</span>`}<span class="type">${esc(kinds[work.kind]||work.kind)}</span>${average(work.id)!=null?`<span class="rating">★ ${score(average(work.id))}/5</span>`:''}</div><h3>${esc(work.title)}</h3><div class="meta"><span>${work.year||'Sem ano'}</span><span>${esc(statusLabel(work.kind,work.status))}</span></div></button>`).join('')}</div>`:empty('Nenhuma obra por aqui',recommendations?'Nenhuma recomendação encontrada neste perfil.':'Nenhuma obra encontrada neste perfil.','');
      $$('[data-shared-work]').forEach(button=>button.onclick=()=>detail(works.find(work=>work.id===Number(button.dataset.sharedWork))));
    };
    $('#profile-works').onclick=()=>{recommendations=false;draw();};$('#profile-recommendations').onclick=()=>{recommendations=true;draw();};$('#profile-filter').oninput=draw;$('#profile-kind').onchange=draw;draw();
  }catch(error){if(location.hash===hash&&currentUser){closeModal();host.innerHTML=heading('Perfil indisponível','O pedido de amizade precisa estar aceito e o perfil precisa estar ativo.')+'<p class="error">'+esc(error.message)+'</p><a class="text-link" href="#conexoes">Voltar para Amigos</a>';}}
}
async function loadConnectionsPanels(){
  const host=$('#connections-overview');if(!host)return;
  const state=await api('connections');if(!host.isConnected)return;
  paintConnectionBadge(state.unread_count);
  const own=$('#my-profile-code');if(own)own.value=formattedProfileCode(state.profile.profile_code);
  const requestRow=(item,incoming)=>`<article class="connection-row">${connectionPerson(item.profile)}<div class="actions">${incoming?`<button data-connection-action="accept" data-request="${item.id}" class="primary">Aceitar</button><button data-connection-action="reject" data-request="${item.id}" class="secondary">Recusar</button>`:`<button data-connection-action="cancel" data-request="${item.id}" class="secondary">Cancelar pedido</button>`}</div></article>`;
  const people=list=>list.length?list.map(person=>`<article class="connection-row">${connectionPerson(person)}<div class="actions"><a class="secondary profile-link" href="#perfil/${encodeURIComponent(person.profile_code)}">Ver perfil</a><button class="secondary" data-remove-connection="friends" data-profile-code="${esc(person.profile_code)}">Remover amigo</button></div></article>`).join(''):'<p class="subtle">Nenhum amigo por aqui.</p>';
  host.innerHTML=`<section class="settings-panel"><h2>Pedidos recebidos (${state.incoming.length})</h2><p class="subtle">Ao aceitar, vocês serão amigos e os dois poderão ver as obras, os comentários das sessões e Recomendados por mim um do outro.</p>${state.incoming.length?state.incoming.map(item=>requestRow(item,true)).join(''):'<p class="subtle">Nenhum pedido pendente.</p>'}</section><section class="settings-panel"><h2>Amigos (${state.friends.length})</h2>${people(state.friends)}</section><section class="settings-panel"><h2>Pedidos enviados (${state.outgoing.length})</h2>${state.outgoing.length?state.outgoing.map(item=>requestRow(item,false)).join(''):'<p class="subtle">Nenhum pedido pendente.</p>'}</section><section class="settings-panel"><div class="connection-heading"><h2>Notificações</h2><button id="read-connections" class="secondary" ${state.unread_count?'':'disabled'}>Marcar como lidas</button></div>${state.notifications.length?state.notifications.map(note=>`<article class="connection-row ${note.read?'':'notification-unread'}"><div><p><strong>${esc(note.profile.display_name)}</strong> ${note.kind==='accepted'?'aceitou seu pedido de amizade.':note.request_status==='pending'?'enviou um pedido de amizade.':note.request_status==='cancelled'?'cancelou um pedido de amizade.':'enviou um pedido já respondido.'}</p><small class="subtle">${esc(formattedProfileCode(note.profile.profile_code))} · ${esc(new Date(note.created_at*1000).toLocaleString('pt-BR'))}</small></div>${note.read?'':'<span class="pill">Nova</span>'}</article>`).join(''):'<p class="subtle">Você ainda não tem notificações.</p>'}</section>`;
  const action=async(button,path,method,body)=>{button.disabled=true;try{await api(path,method,body);await loadConnectionsPanels();}catch(error){toast(error.message);if(button.isConnected)button.disabled=false;}};
  $$('[data-connection-action]',host).forEach(button=>button.onclick=()=>action(button,'connections/requests/'+button.dataset.request,'PUT',{action:button.dataset.connectionAction}));
  $$('[data-remove-connection]',host).forEach(button=>button.onclick=()=>action(button,'connections/'+button.dataset.removeConnection,'DELETE',{code:button.dataset.profileCode}));
  $('#read-connections').onclick=e=>action(e.currentTarget,'connections/notifications/read','POST',{});
}
async function renderConnections(){
  $('#page').innerHTML=heading('Amigos','Encontre pessoas pelo código e envie um pedido de amizade.','<button id="reload-connections" class="secondary">Atualizar</button>')+`<section class="settings-panel"><h2>Meu código de perfil</h2><div class="search-row"><input id="my-profile-code" aria-label="Meu código de perfil" readonly value="${esc(formattedProfileCode(currentUser.profile_code))}"><button id="copy-profile-code" type="button" class="secondary">Copiar código</button></div><p>Compartilhe este código com quem quer encontrar você. Ele identifica seu perfil e não substitui sua senha. A busca mostra somente nome e código. Ao aceitar um pedido, vocês se tornam amigos e podem consultar as obras, comentários das sessões e recomendados um do outro. As demais listas continuam privadas.</p></section><section class="settings-panel"><h2>Buscar perfil</h2><form id="profile-search-form"><label for="profile-search-code">Código de perfil</label><div class="search-row"><input id="profile-search-code" name="code" required maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH"><button type="submit" class="primary">Buscar</button></div><p class="form-message" role="alert"></p></form><div id="profile-result" aria-live="polite"></div></section><div id="connections-overview" aria-live="polite">Carregando amigos…</div>`;
  $('#copy-profile-code').onclick=async()=>{const input=$('#my-profile-code');try{if(!navigator.clipboard)throw new Error();await navigator.clipboard.writeText(input.value);toast('Código de perfil copiado.');}catch{input.focus();input.select();toast('Selecione e copie seu código de perfil.');}};
  $('#reload-connections').onclick=()=>loadConnectionsPanels().catch(error=>toast(error.message));
  $('#profile-search-form').onsubmit=e=>{e.preventDefault();const form=e.target,host=$('#profile-result');host.innerHTML='';submit(form,async()=>{
    const result=await api('profiles?code='+encodeURIComponent(new FormData(form).get('code').trim()));if(!host.isConnected)return;
    const labels={self:'Este é o seu perfil.',friend:'Vocês já são amigos.',pending:'Seu pedido está aguardando aprovação.',incoming:'Esta pessoa enviou um pedido de amizade. Responda em Pedidos recebidos abaixo.'};
    host.innerHTML=`<article class="connection-row">${connectionPerson(result.profile)}${result.relationship==='none'?'<button id="request-connection" class="primary">Adicionar amigo</button>':`<p class="subtle">${labels[result.relationship]||''}</p>${result.relationship==='friend'?`<a class="secondary profile-link" href="#perfil/${encodeURIComponent(result.profile.profile_code)}">Ver perfil</a>`:''}`}</article>`;
    const button=$('#request-connection');if(button)button.onclick=async()=>{button.disabled=true;try{await api('connections/requests','POST',{code:result.profile.profile_code});if(!host.isConnected)return;host.innerHTML='<p class="notice">Pedido de amizade enviado. Quando a pessoa aceitar, os dois poderão acessar o perfil um do outro.</p>';await loadConnectionsPanels();}catch(error){toast(error.message);if(button.isConnected)button.disabled=false;}};
  });};
  try{await loadConnectionsPanels();}catch(error){if($('#connections-overview'))$('#connections-overview').textContent=error.message;}
}
function updateShell(){
  document.body.classList.remove('auth-screen');
  $('#users-nav').hidden=currentUser?.role!=='admin';
  $('#media-reviews-nav').hidden=currentUser?.role!=='admin';
  let controls=$('#account-controls');if(!controls){controls=document.createElement('div');controls.id='account-controls';controls.className='account-controls';$('.topbar').append(controls);}
  controls.innerHTML=`<a href="#configuracoes" class="subtle">${profileAvatar(currentUser)}${esc(currentUser.display_name)} · ${currentUser.role==='admin'?'Administrador':'Usuário'}</a><button id="logout" class="secondary">Sair</button>`;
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
  $('.settings-panel').before(section);mountProfilePhoto(section);
  const nameForm=document.createElement('form');nameForm.id='display-name-form';nameForm.innerHTML=`<h3>Nome de exibição</h3>${field('Como você quer aparecer no perfil','display_name',currentUser.display_name,'text','required maxlength="80" autocomplete="nickname"')}<p class="subtle">Seu usuário de login e código de perfil continuam os mesmos.</p><div class="actions"><button type="submit" class="primary">Salvar nome</button></div><p class="form-message" role="alert"></p>`;section.prepend(nameForm);
  nameForm.onsubmit=e=>{e.preventDefault();const form=e.target;submit(form,async()=>{const result=await api('account/profile','PUT',Object.fromEntries(new FormData(form)));currentUser=result.user;updateShell();render();toast('Nome de exibição atualizado.');});};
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
