'use strict';
function clubToday(){return new Date(Date.now()-3*60*60*1000).toISOString().slice(0,10);}
async function refreshClubsBadge(){
  if(!currentUser)return;
  try{const result=await api('clubs/summary'),badge=$('#clubs-badge');if(badge){badge.textContent=result.pending_count>99?'99+':String(result.pending_count);badge.hidden=!result.pending_count;}}catch{}
}
function clubRoundForm(clubId=null){
  if(!data.works.length){toast('Adicione uma obra à biblioteca para escolher para o clube.');return;}
  showModal(clubId?'Nova rodada':'Criar clube',`<form id="club-form">${clubId?'':field('Nome do clube *','name','','text','required maxlength="80"')+'<label for="club-description">Descrição</label><textarea id="club-description" name="description" maxlength="1000" rows="3"></textarea>'}<label for="club-work">Obra da rodada *</label><select id="club-work" name="work_id" required>${data.works.map(work=>`<option value="${work.id}">${esc(work.title)} · ${esc(kinds[work.kind])}</option>`).join('')}</select>${field('Data de liberação * (Brasília, UTC−3)','release_date',clubToday(),'date',`required min="${clubToday()}" max="2200-12-31"`)}<p class="subtle">Todos podem registrar sessões desde o início. As notas e os comentários ficam ocultos para os outros até chegar esta data e todos os participantes marcarem a conclusão. A data permanece fixa nesta rodada.</p><div class="actions"><button class="primary" type="submit">${clubId?'Iniciar rodada':'Criar clube'}</button></div><p class="form-message" role="alert"></p></form>`);
  $('#club-form').onsubmit=event=>{event.preventDefault();submit(event.target,async()=>{
    const values=Object.fromEntries(new FormData(event.target));values.work_id=Number(values.work_id);
    const result=await api(clubId?'clubs/'+clubId+'/rounds':'clubs','POST',values);closeModal();
    location.hash=clubId?'#clubes/'+clubId+'/'+result.id:'#clubes/'+result.id;refreshClubsBadge();
  });};
}
async function renderClubs(){
  const parts=location.hash.slice(1).split('/');
  if(parts[1]&&/^[1-9][0-9]{0,17}$/.test(parts[1]))return renderClub(Number(parts[1]),/^[1-9][0-9]{0,17}$/.test(parts[2]||'')?Number(parts[2]):null);
  $('#page').innerHTML=heading('Clubes','Escolham uma obra, acompanhem juntos e liberem as opiniões quando todos terminarem.','<button type="button" class="primary" id="new-club">Criar clube</button>')+'<div id="clubs-list" aria-live="polite">Carregando…</div>';
  $('#new-club').onclick=()=>clubRoundForm();const host=$('#clubs-list');
  try{
    const result=await api('clubs');if(!host.isConnected)return;
    host.innerHTML=result.items.length?'<div class="list-grid">'+result.items.map(club=>`<article class="settings-panel club-card"><h2>${esc(club.name)}</h2><p class="subtle">Criado por ${esc(club.owner.display_name)}${club.archived?' · Arquivado':''}</p><p>${esc(club.description)}</p>${club.work_title?`<p><strong>${esc(club.work_title)}</strong></p><p class="subtle">Data de liberação: ${esc(dateLabel(club.release_date))}</p>`:''}${club.status==='invited'?`<p class="subtle">Ao aceitar, você entra no clube e compartilha as sessões vinculadas às rodadas com seus membros após a liberação. A obra atual será adicionada à sua biblioteca se ainda não estiver lá.</p><div class="actions"><button class="primary" type="button" data-club-answer="accept" data-club="${club.id}" ${club.archived?'disabled':''}>Aceitar convite</button><button class="secondary" type="button" data-club-answer="decline" data-club="${club.id}">Recusar</button></div>`:`<a class="text-link" href="#clubes/${club.id}">Abrir clube →</a>`}</article>`).join('')+'</div>':empty('Seu próximo encontro começa aqui','Crie um clube e convide amigos para acompanhar uma obra juntos.','');
    host.querySelectorAll('[data-club-answer]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{
      await api('clubs/'+button.dataset.club+'/membership','POST',{action:button.dataset.clubAnswer});refreshClubsBadge();
      if(button.dataset.clubAnswer==='accept'){data=await api('state');location.hash='#clubes/'+button.dataset.club;}
      else await renderClubs();
    }catch(error){toast(error.message);button.disabled=false;}});
  }catch(error){if(host.isConnected)host.textContent=error.message;}
}
async function renderClub(clubId,selectedRound=null){
  const hash=location.hash;$('#page').innerHTML='<a class="text-link" href="#clubes">← Todos os clubes</a>'+heading('Clube','Carregando…');
  const pageHost=$('#page');let notesBefore=null,notesLoading=false;
  try{
    const info=await api('clubs/'+clubId);if(location.hash!==hash)return;
    const club=info.club;let round=selectedRound?info.rounds.find(r=>r.id===selectedRound):info.rounds[0];
    if(selectedRound&&!round)round=await api('clubs/'+clubId+'/rounds/'+selectedRound);
    if(round&&round.participating&&!club.archived&&round.id===info.current_round_id){
      const prepared=await api('clubs/'+clubId+'/rounds/'+round.id+'/prepare','POST',{});round.work_id=prepared.work_id;data=await api('state');
    }
    if(location.hash!==hash)return;
    const current=round&&round.id===info.current_round_id;
    pageHost.innerHTML='<a class="text-link" href="#clubes">← Todos os clubes</a>'+heading(esc(club.name),esc(club.description))+`<div class="actions"><button class="secondary" type="button" id="club-refresh">Atualizar clube</button>${!club.archived?'<button class="secondary" type="button" id="club-invite">Convidar amigos</button>':''}<button class="primary" type="button" id="club-new-round" ${info.can_start_round?'':'disabled'}>Nova rodada</button>${club.is_owner?`<button class="secondary danger" type="button" id="club-archive" ${club.archived?'disabled':''}>${club.archived?'Arquivado':'Arquivar clube'}</button>`:'<button class="secondary danger" type="button" id="club-leave">Sair do clube</button>'}</div><p class="subtle">Uma nova rodada pode começar depois da data e da conclusão de todos na rodada atual. O clube aceita até 20 pessoas, incluindo convites pendentes.</p><section class="settings-panel"><h2>Membros</h2><div class="club-members">${info.members.map(person=>`<div class="club-member">${profileAvatar(person)}<div><strong>${esc(person.display_name)}</strong><p class="subtle">${person.is_me?'Você · ':''}${person.status==='invited'?'Convite pendente':'Membro'}</p></div>${club.is_owner&&!person.is_me&&!club.archived?`<button type="button" class="text-link danger" data-club-remove="${esc(person.profile_code)}">Remover</button>`:''}</div>`).join('')}</div></section><div id="club-current-round">${round?`<section class="settings-panel club-round"><p class="eyebrow">RODADA ${round.number}${current?' · ATUAL':''}</p><div class="detail"><div class="poster">${round.work.cover?`<img src="${esc(round.work.cover)}" alt="Capa de ${esc(round.work.title)}">`:`<span class="placeholder">${esc(round.work.title)}</span>`}</div><div><h2>${esc(round.work.title)}</h2><p>${esc(kinds[round.work.kind])} · ${round.work.year||'Sem ano'}</p><p class="subtle">${esc(round.work.genres||'')}</p><p class="synopsis">${esc(round.work.synopsis||'')}</p><p>Liberação a partir de <strong>${esc(dateLabel(round.release_date))}</strong> · Brasília, UTC−3</p><p class="club-release ${round.released?'is-released':''}">${round.released?'✓ Notas e comentários liberados':'🔒 Notas e comentários aguardam a data e a conclusão de todos'}</p>${round.released?'<p class="subtle">Novas entradas não reabrem uma rodada que já foi liberada.</p>':''}<p>${round.participants.filter(p=>p.completed).length} de ${round.participants.length} participantes concluíram</p><div class="club-progress">${round.participants.map(person=>`<div>${profileAvatar(person)}<span>${esc(person.display_name)}${person.is_me?' (você)':''}</span><strong>${person.completed?'✓ Concluiu':'Em andamento'}</strong></div>`).join('')}</div></div></div><div class="actions">${round.participating&&current&&!club.archived?'<button id="club-session" type="button" class="primary">Registrar sessão</button>':''}${round.participating&&!round.released?`<button id="club-complete" type="button" class="secondary">${round.completed?'Retomar esta rodada':'Marcar minha conclusão'}</button>`:''}<button id="club-notes" type="button" class="secondary" ${round.released?'':'disabled'}>Ver sessões do grupo</button></div><p class="subtle">Registrar uma sessão concluída marca sua conclusão na rodada. Você também pode confirmar sua participação pelo botão acima, sem alterar sessões anteriores. Novas sessões desta obra podem ficar vinculadas a outras rodadas suas ainda bloqueadas.</p><div id="club-own-sessions"></div><div id="club-notes-list" aria-live="polite"></div><button id="club-more-notes" class="secondary" type="button" hidden>Mais sessões</button></section>`:'<p class="subtle">Nenhuma rodada criada.</p>'}</div><section class="settings-panel"><h2>Rodadas</h2><div id="club-round-history">${info.rounds.map(r=>`<a class="club-history-link" href="#clubes/${clubId}/${r.id}"><span>Rodada ${r.number} · ${esc(r.work.title)}</span><span class="subtle">${r.released?'Liberada':'Em andamento'} · ${esc(dateLabel(r.release_date))}</span></a>`).join('')}</div><button type="button" class="secondary" id="club-older-rounds" ${info.next_before?'':'hidden'}>Rodadas anteriores</button></section>`;
    $('#club-refresh').onclick=()=>renderClub(clubId,selectedRound);
    $('#club-new-round').onclick=()=>clubRoundForm(clubId);
    if($('#club-invite'))$('#club-invite').onclick=async()=>{
      try{const friends=(await api('connections')).friends||[];
        const available=friends.filter(p=>!info.members.some(m=>m.profile_code===p.profile_code));
        showModal('Convidar para '+club.name,available.length?`<form id="club-invite-form"><label for="club-friend">Amigo</label><select id="club-friend">${available.map(p=>`<option value="${esc(p.profile_code)}">${esc(p.display_name)} · ${esc(formattedProfileCode(p.profile_code))}</option>`).join('')}</select><div class="actions"><button class="primary" type="submit">Enviar convite</button></div><p class="form-message" role="alert"></p></form>`:'<p>Todos os seus amigos disponíveis já estão no clube ou foram convidados.</p>');
        if($('#club-invite-form'))$('#club-invite-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{await api('clubs/'+clubId+'/members','POST',{code:$('#club-friend').value});closeModal();await renderClub(clubId,selectedRound);toast('Convite enviado.');});};
      }catch(error){toast(error.message);}
    };
    const act=async(path,method,body)=>{try{await api(path,method,body);await renderClub(clubId,selectedRound);refreshClubsBadge();}catch(error){toast(error.message);}};
    pageHost.querySelectorAll('[data-club-remove]').forEach(button=>button.onclick=()=>{if(confirm('Remover esta pessoa do clube? Ela deixará de participar da liberação das rodadas.'))act('clubs/'+clubId+'/members','DELETE',{code:button.dataset.clubRemove});});
    if($('#club-archive'))$('#club-archive').onclick=()=>{if(confirm('Arquivar o clube? Não será possível iniciar novas rodadas. As sessões ainda bloqueadas continuam seguindo a data e as conclusões.'))act('clubs/'+clubId+'/archive','PUT',{});};
    if($('#club-leave'))$('#club-leave').onclick=async()=>{if(!confirm('Sair do clube? Suas obras e sessões continuam na sua biblioteca.'))return;try{await api('clubs/'+clubId+'/membership','DELETE',{});location.hash='#clubes';}catch(error){toast(error.message);}};
    let historyBefore=info.next_before;
    $('#club-older-rounds').onclick=async()=>{try{const older=await api('clubs/'+clubId+'?before='+historyBefore);if(location.hash!==hash)return;$('#club-round-history').insertAdjacentHTML('beforeend',older.rounds.map(r=>`<a class="club-history-link" href="#clubes/${clubId}/${r.id}">Rodada ${r.number} · ${esc(r.work.title)}</a>`).join(''));historyBefore=older.next_before;$('#club-older-rounds').hidden=!historyBefore;}catch(error){toast(error.message);}};
    if(round){
      const own=data.sessions.filter(s=>s.club_round_ids?.includes(round.id));
      $('#club-own-sessions').innerHTML='<h3>Minhas sessões desta rodada</h3>'+(own.length?own.map(s=>sessionRow(s,false)).join(''):'<p class="subtle">Ainda não há sessões suas nesta rodada.</p>');bindSessions($('#club-own-sessions'));bindCards($('#club-own-sessions'));
      if($('#club-session'))$('#club-session').onclick=()=>sessionForm(null,round.work_id,null,round.id);
      if($('#club-complete'))$('#club-complete').onclick=()=>act('clubs/'+clubId+'/rounds/'+round.id+'/complete','PUT',{completed:!round.completed});
      const loadNotes=async(reset=false)=>{
        if(notesLoading)return;notesLoading=true;const host=$('#club-notes-list'),more=$('#club-more-notes');more.disabled=true;
        if(reset){notesBefore=null;host.innerHTML='<h3>Sessões compartilhadas · podem conter spoilers</h3>';}
        try{
          const result=await api('clubs/'+clubId+'/rounds/'+round.id+'/sessions'+(notesBefore?'?before='+encodeURIComponent(JSON.stringify(notesBefore)):''));if(!host.isConnected)return;
          host.insertAdjacentHTML('beforeend',result.items.map(session=>`<article class="entry"><div class="entry-content"><div class="feed-actor">${profileAvatar(session.author)}<strong>${esc(session.author.display_name)}</strong></div><p class="subtle">${esc(dateLabel(session.date))} · ${esc(sessionActivity(session,round.work))}</p><p>${session.rating!=null?'★ '+score(session.rating)+' / 5':''}</p>${session.club_locked?sharedSessionComment(session):`<p class="review">${esc(session.comment||'Sem comentário.')}</p>`}</div></article>`).join('')||'<p class="subtle">Nenhuma sessão nesta página.</p>');notesBefore=result.next_before;more.hidden=!notesBefore;
        }catch(error){toast(error.message);}finally{notesLoading=false;if(more.isConnected)more.disabled=false;}
      };
      $('#club-notes').onclick=()=>loadNotes(true);$('#club-more-notes').onclick=()=>loadNotes();
    }
  }catch(error){if(location.hash===hash)pageHost.innerHTML='<a class="text-link" href="#clubes">← Todos os clubes</a>'+empty('Não foi possível abrir o clube',error.message,'');}
}
