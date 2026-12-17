'use strict';
function clubToday(){return new Date(Date.now()-3*60*60*1000).toISOString().slice(0,10);}
async function refreshClubsBadge(){
  if(!currentUser)return;
  try{const result=await api('clubs/summary'),badge=$('#clubs-badge');if(badge){const invites=Number(result.pending_count)||0,unread=Number(result.unread_count)||0,total=invites+unread;badge.textContent=total>99?'99+':String(total);badge.hidden=!total;badge.setAttribute('aria-label',invites+' convites e '+unread+' avisos não lidos');}}catch{}
}
function clubRoundForm(clubId=null,state={}){
  showModal(clubId?'Nova rodada':'Criar clube',`<form id="club-form">${clubId?'':field('Nome do clube *','name',state.name||'','text','required maxlength="80"')+'<label for="club-description">Descrição</label><textarea id="club-description" name="description" maxlength="1000" rows="3">'+esc(state.description||'')+'</textarea>'}${clubWorkPickerMarkup('club','Obra da rodada *',state)}${field('Data de liberação * (Brasília, UTC−3)','release_date',state.release_date??clubToday(),'date',`required min="${clubToday()}" max="2200-12-31"`)}<p class="subtle">Todos podem registrar sessões desde o início. As notas e os comentários ficam ocultos para os outros até chegar esta data e todos os participantes marcarem a conclusão. A data permanece fixa nesta rodada.</p><div class="actions"><button class="primary" type="submit">${clubId?'Iniciar rodada':'Criar clube'}</button></div><p class="form-message" role="alert"></p></form>`);
  const form=$('#club-form');const picker=mountClubWorkPicker(form,'club',state,{
    readState:()=>({name:form.elements.name?.value||'',description:$('#club-description')?.value||'',release_date:$('#f-release_date').value}),
    rebuild:next=>clubRoundForm(clubId,next)
  });
  form.onsubmit=event=>{event.preventDefault();submit(event.target,async()=>{
    const values=Object.fromEntries(new FormData(event.target));values.work_id=picker.selectedId();
    const result=await api(clubId?'clubs/'+clubId+'/rounds':'clubs','POST',values);closeModal();
    location.hash=clubId?'#clubes/'+clubId+'/'+result.id:'#clubes/'+result.id;refreshClubsBadge();
  });};
}

async function renderClubs(){
  const parts=location.hash.slice(1).split('/');
  if(parts[1]&&/^[1-9][0-9]{0,17}$/.test(parts[1]))return renderClub(Number(parts[1]),/^[1-9][0-9]{0,17}$/.test(parts[2]||'')?Number(parts[2]):null);
  $('#page').innerHTML=heading('Clubes','Escolham uma obra, acompanhem juntos e liberem as opiniões quando todos terminarem.','<button type="button" class="primary" id="new-club">Criar clube</button>')+'<section id="club-notifications-panel" class="settings-panel"></section><div id="clubs-list" aria-live="polite">Carregando…</div>';
  $('#new-club').onclick=()=>clubRoundForm();const host=$('#clubs-list');mountClubNotifications($('#club-notifications-panel'));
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
    const [info,voting]=await Promise.all([api('clubs/'+clubId),api('clubs/'+clubId+'/voting')]);if(location.hash!==hash)return;
    const club=info.club;let round=selectedRound?info.rounds.find(r=>r.id===selectedRound):info.rounds[0];
    if(selectedRound&&!round)round=await api('clubs/'+clubId+'/rounds/'+selectedRound);
    if(round&&round.participating&&!club.archived&&round.id===info.current_round_id){
      const prepared=await api('clubs/'+clubId+'/rounds/'+round.id+'/prepare','POST',{});round.work_id=prepared.work_id;data=await api('state');
    }
    if(location.hash!==hash)return;
    const current=round&&round.id===info.current_round_id;
    pageHost.innerHTML='<a class="text-link" href="#clubes">← Todos os clubes</a>'+heading(esc(club.name),esc(club.description))+`<div class="actions"><button class="secondary" type="button" id="club-refresh">Atualizar clube</button>${!club.archived?'<button class="secondary" type="button" id="club-invite">Convidar amigos</button>':''}<button class="primary" type="button" id="club-new-round" ${info.can_start_round&&!voting.items.length?'':'disabled'}>Nova rodada</button>${club.is_owner?`<button class="secondary danger" type="button" id="club-archive" ${club.archived?'disabled':''}>${club.archived?'Arquivado':'Arquivar clube'}</button>`:'<button class="secondary danger" type="button" id="club-leave">Sair do clube</button>'}</div><p class="subtle">Uma nova rodada pode começar depois da data e da conclusão de todos na rodada atual. O clube aceita até 20 pessoas, incluindo convites pendentes.</p><section class="settings-panel"><h2>Membros</h2><div class="club-members">${info.members.map(person=>`<div class="club-member">${profileAvatar(person)}<div><strong>${esc(person.display_name)}</strong><p class="subtle">${person.is_me?'Você · ':''}${person.status==='invited'?'Convite pendente':'Membro'}</p></div>${club.is_owner&&!person.is_me&&!club.archived?`<button type="button" class="text-link danger" data-club-remove="${esc(person.profile_code)}">Remover</button>`:''}</div>`).join('')}</div></section><div id="club-current-round">${round?`<section class="settings-panel club-round"><p class="eyebrow">RODADA ${round.number}${current?' · ATUAL':''}</p><div class="detail"><div class="poster">${round.work.cover?`<img src="${esc(round.work.cover)}" alt="Capa de ${esc(round.work.title)}">`:`<span class="placeholder">${esc(round.work.title)}</span>`}</div><div><h2>${esc(round.work.title)}</h2><p>${esc(kinds[round.work.kind])} · ${round.work.year||'Sem ano'}</p><p class="subtle">${esc(round.work.genres||'')}</p><p class="synopsis">${esc(round.work.synopsis||'')}</p><p>Liberação a partir de <strong>${esc(dateLabel(round.release_date))}</strong> · Brasília, UTC−3</p><p class="club-release ${round.released?'is-released':''}">${round.released?'✓ Notas e comentários liberados':'🔒 Notas e comentários aguardam a data e a conclusão de todos'}</p>${round.released?'<p class="subtle">Novas entradas não reabrem uma rodada que já foi liberada.</p>':''}<p>${round.participants.filter(p=>p.completed).length} de ${round.participants.length} participantes concluíram</p><div class="club-progress">${round.participants.map(person=>`<div>${profileAvatar(person)}<span>${esc(person.display_name)}${person.is_me?' (você)':''}</span><strong>${person.completed?'✓ Concluiu':'Em andamento'}</strong></div>`).join('')}</div></div></div><div class="actions">${round.participating&&current&&!club.archived?'<button id="club-session" type="button" class="primary">Registrar sessão</button>':''}${round.participating&&!round.released?`<button id="club-complete" type="button" class="secondary">${round.completed?'Retomar esta rodada':'Marcar minha conclusão'}</button>`:''}<button id="club-notes" type="button" class="secondary" ${round.released?'':'disabled'}>Ver sessões do grupo</button></div><p class="subtle">Registrar uma sessão concluída marca sua conclusão na rodada. Você também pode confirmar sua participação pelo botão acima, sem alterar sessões anteriores. Novas sessões desta obra podem ficar vinculadas a outras rodadas suas ainda bloqueadas.</p><div id="club-own-sessions"></div><div id="club-notes-list" aria-live="polite"></div><button id="club-more-notes" class="secondary" type="button" hidden>Mais sessões</button></section>`:'<p class="subtle">Nenhuma rodada criada.</p>'}</div><section class="settings-panel" id="club-voting-panel"></section><section class="settings-panel"><h2>Rodadas</h2><div id="club-round-history">${info.rounds.map(r=>`<a class="club-history-link" href="#clubes/${clubId}/${r.id}"><span>Rodada ${r.number} · ${esc(r.work.title)}</span><span class="subtle">${r.released?'Liberada':'Em andamento'} · ${esc(dateLabel(r.release_date))}</span></a>`).join('')}</div><button type="button" class="secondary" id="club-older-rounds" ${info.next_before?'':'hidden'}>Rodadas anteriores</button></section>`;
    mountClubVoting(clubId,info,voting,()=>renderClub(clubId,selectedRound));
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

function clubWorkPickerMarkup(prefix,label,state){
  const initial=Object.hasOwn(state,'selectedId')?data.works.find(w=>w.id===state.selectedId):data.works[0];
  return `<label for="${prefix}-search">${label}</label><input class="club-work-search" id="${prefix}-search" type="search" role="combobox" aria-autocomplete="list" aria-controls="${prefix}-options" aria-expanded="true" autocomplete="off" maxlength="200" value="${esc(state.query??initial?.title??'')}" placeholder="Digite o título, autor ou gênero…"><label for="${prefix}-kind">Tipo de mídia</label><select id="${prefix}-kind"><option value="">Todos os tipos</option>${Object.entries(kinds).map(([key,text])=>`<option value="${key}" ${state.kind===key?'selected':''}>${esc(text)}</option>`).join('')}</select><input type="hidden" id="${prefix}-work" name="work_id" value="${initial?.id||''}"><div class="club-work-options" id="${prefix}-options" role="listbox" aria-label="Obras encontradas"></div><p id="${prefix}-selected" class="subtle" role="status"></p>${state.allowAdd===false?'':`<button type="button" class="secondary" id="${prefix}-add-work">＋ Adicionar nova obra</button>`}`;
}
function mountClubWorkPicker(form,prefix,state,context){
  const initial=Object.hasOwn(state,'selectedId')?data.works.find(w=>w.id===state.selectedId):data.works[0];let chosen=initial||null,found=[],active=-1;
  const input=form.querySelector('#'+prefix+'-search'),type=form.querySelector('#'+prefix+'-kind'),options=form.querySelector('#'+prefix+'-options'),value=form.querySelector('#'+prefix+'-work'),status=form.querySelector('#'+prefix+'-selected');
  const select=work=>{chosen=work;value.value=work.id;input.value=work.title;status.textContent='Selecionada: '+work.title;input.focus();options.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');$('.form-message',form).textContent='';context.onSelect?.(work);};
  const draw=()=>{
    const query=tagKey(input.value);const matches=data.works.filter(work=>(!type.value||work.kind===type.value)&&tagKey([work.title,work.creator,work.genres,work.year].filter(Boolean).join(' ')).includes(query));found=matches.slice(0,20);active=-1;
    options.hidden=false;input.setAttribute('aria-expanded','true');input.removeAttribute('aria-activedescendant');
    options.innerHTML=found.map((work,index)=>`<button type="button" role="option" id="${prefix}-option-${index}" aria-selected="${chosen?.id===work.id}" data-suggestion-option="${index}"><strong>${esc(work.title)}</strong><small>${esc(kinds[work.kind])} · ${work.year||'Sem ano'}${work.creator?' · '+esc(work.creator):''}</small></button>`).join('')+(matches.length>20?'<p class="subtle">Mostrando 20 resultados. Continue digitando para refinar.</p>':'')||(state.allowAdd===false?'<p class="subtle">Nenhuma obra encontrada na sua biblioteca.</p>':'<p class="subtle">Nenhuma obra encontrada. Use Adicionar nova obra para buscar nos catálogos ou cadastrar.</p>');
    options.querySelectorAll('[data-suggestion-option]').forEach(button=>button.onclick=()=>select(found[Number(button.dataset.suggestionOption)]));
    status.textContent=chosen?'Selecionada: '+chosen.title:(state.allowAdd===false?'Selecione uma obra nas opções.':'Selecione uma obra nas opções ou adicione uma nova.');
  };
  const clear=()=>{chosen=null;value.value='';draw();};input.oninput=clear;type.onchange=clear;input.onfocus=()=>{draw();input.select();};
  input.onkeydown=event=>{
    if(event.key==='Escape'){options.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');return;}
    if(['ArrowDown','ArrowUp'].includes(event.key)&&found.length){event.preventDefault();if(options.hidden)draw();active=active<0?(event.key==='ArrowDown'?0:found.length-1):(active+(event.key==='ArrowDown'?1:-1)+found.length)%found.length;input.setAttribute('aria-activedescendant',prefix+'-option-'+active);options.querySelectorAll('[data-suggestion-option]').forEach((button,index)=>button.setAttribute('aria-selected',String(index===active)));options.querySelector('#'+prefix+'-option-'+active)?.scrollIntoView?.({block:'nearest'});}
    if(event.key==='Enter'&&!options.hidden&&found.length){event.preventDefault();select(found[Math.max(0,active)]);}
  };
  const addButton=form.querySelector('#'+prefix+'-add-work');if(addButton)addButton.onclick=()=>{
    const saved={...state,...context.readState(),selectedId:chosen?.id||0,query:input.value,kind:type.value};
    const back=()=>context.rebuild(saved);
    addWork({query:input.value.trim(),kind:type.value||chosen?.kind||'filme',onCancel:back,onSaved:id=>{const work=data.works.find(w=>w.id===id);context.rebuild({...saved,selectedId:id,query:work?.title||saved.query,kind:work?.kind||saved.kind});}});
  };
  draw();return {selectedId:()=>{if(!chosen||Number(value.value)!==chosen.id)throw new Error(state.allowAdd===false?'Selecione uma obra nas opções.':'Selecione uma obra nas opções ou adicione uma nova.');return chosen.id;}};
}
function clubSuggestionForm(clubId,reload,state={}){
  showModal('Sugerir para a próxima rodada',`<form id="club-suggestion-form">${clubWorkPickerMarkup('suggestion','Pesquise na sua biblioteca',state)}<label for="suggestion-reason">Por que acompanhar esta obra? (sem spoilers)</label><textarea id="suggestion-reason" name="reason" maxlength="1000" rows="3">${esc(state.reason||'')}</textarea><p class="subtle">Até cinco sugestões suas e 30 no total por votação. Sugerir não adiciona a obra às bibliotecas dos outros membros.</p><div class="actions"><button type="submit" class="primary">Enviar sugestão</button></div><p class="form-message" role="alert"></p></form>`);
  const form=$('#club-suggestion-form'),picker=mountClubWorkPicker(form,'suggestion',state,{readState:()=>({reason:$('#suggestion-reason').value}),rebuild:next=>clubSuggestionForm(clubId,reload,next)});
  form.onsubmit=event=>{event.preventDefault();submit(form,async()=>{const result=await api('clubs/'+clubId+'/suggestions','POST',{work_id:picker.selectedId(),reason:$('#suggestion-reason').value});closeModal();await reload();toast(result.existing?'Essa obra já está entre as sugestões.':'Sugestão enviada.');});};
}

function mountClubVoting(clubId,info,voting,reload){
  const host=$('#club-voting-panel'),club=info.club;
  host.innerHTML=`<div class="club-voting-heading"><h2>Escolha da próxima rodada</h2><button id="club-suggest" type="button" class="primary" ${club.archived?'disabled':''}>Sugerir obra</button></div><p class="subtle">Cada membro tem um voto, que pode trocar ou retirar. As sugestões e os votos podem ser feitos enquanto a rodada atual está em andamento.</p><p><strong>${voting.voted_count}</strong> de ${voting.member_count} membros votaram.</p>${voting.tied?'<p class="club-release">Empate na liderança. O grupo precisa desempatar para iniciar a próxima rodada.</p>':''}${voting.items.length?`<div class="club-suggestions">${voting.items.map(item=>`<article class="club-suggestion" data-club-suggestion="${item.id}">${item.cover?`<img class="club-suggestion-cover" src="${esc(item.cover)}" alt="Capa de ${esc(item.work.title)}" loading="lazy">`:''}<div><h3>${esc(item.work.title)}${voting.winner_id===item.id?' <span class="pill">Mais votada</span>':''}</h3><p class="subtle">${esc(kinds[item.work.kind])} · ${item.work.year||'Sem ano'} · Sugerida por ${esc(item.author.display_name)}</p>${item.reason?`<p class="review">${esc(item.reason)}</p>`:''}<p><strong>${item.votes}</strong> ${item.votes===1?'voto':'votos'}</p><div class="actions"><button type="button" class="${item.my_vote?'primary':'secondary'}" data-club-vote="${item.id}" aria-pressed="${item.my_vote}" ${club.archived?'disabled':''}>${item.my_vote?'Retirar meu voto':'Votar'}</button>${item.can_remove?`<button type="button" class="text-link danger" data-club-withdraw="${item.id}">Retirar sugestão</button>`:''}</div></div></article>`).join('')}</div>`:'<p class="subtle">Nenhuma sugestão nesta votação. Escolham títulos que gostariam de acompanhar juntos.</p>'}${club.is_owner?`<div class="actions"><button type="button" id="club-finalize-vote" class="primary" ${voting.can_finalize?'':'disabled'}>Encerrar votação e iniciar rodada</button></div><p class="subtle">O criador pode encerrar quando a rodada atual estiver liberada, houver pelo menos um voto e uma única obra mais votada. Não é necessário esperar o voto de todos.</p>`:'<p class="subtle">O criador do clube encerra a votação depois da liberação da rodada atual.</p>'}${voting.items.length?'<p class="subtle">Com sugestões abertas, a próxima rodada deve ser escolhida pela votação.</p>':''}${voting.last_result?`<p class="subtle">Última escolha por votação: <strong>${esc(voting.last_result.title)}</strong> · ${voting.last_result.votes} ${voting.last_result.votes===1?'voto':'votos'}.</p>`:''}`;
  $('#club-suggest').onclick=()=>clubSuggestionForm(clubId,reload);
  host.querySelectorAll('[data-club-vote]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{const item=voting.items.find(i=>i.id===Number(button.dataset.clubVote));await api('clubs/'+clubId+'/vote',item.my_vote?'DELETE':'PUT',{suggestion_id:item.id});await reload();}catch(error){toast(error.message);button.disabled=false;}});
  host.querySelectorAll('[data-club-withdraw]').forEach(button=>button.onclick=async()=>{if(!confirm('Retirar esta sugestão e desconsiderar seus votos nesta votação?'))return;button.disabled=true;try{await api('clubs/'+clubId+'/suggestions/'+button.dataset.clubWithdraw,'DELETE',{});await reload();}catch(error){toast(error.message);button.disabled=false;}});
  if($('#club-finalize-vote'))$('#club-finalize-vote').onclick=()=>{
    const winner=voting.items.find(i=>i.id===voting.winner_id);if(!winner)return;
    showModal('Encerrar votação',`<form id="club-vote-start"><h3>${esc(winner.work.title)}</h3><p>${winner.votes} votos · ${voting.voted_count} de ${voting.member_count} membros votaram.</p><p>A votação será encerrada agora, mesmo que ainda faltem votos. Esta obra será usada na próxima rodada.</p>${field('Data de liberação das opiniões (Brasília, UTC−3)','release_date',clubToday(),'date',`required min="${clubToday()}" max="2200-12-31"`)}<div class="actions"><button type="submit" class="primary">Confirmar próxima rodada</button></div><p class="form-message" role="alert"></p></form>`);
    $('#club-vote-start').onsubmit=event=>{event.preventDefault();submit(event.target,async()=>{const result=await api('clubs/'+clubId+'/voting/start','POST',{suggestion_id:winner.id,release_date:$('#f-release_date').value});closeModal();location.hash='#clubes/'+clubId+'/'+result.id;});};
  };
}

async function mountClubNotifications(host){
  if(!host)return;
  host.innerHTML='<div class="connection-heading"><h2>Avisos dos clubes</h2><div class="actions"><button type="button" class="secondary" id="refresh-club-notifications">Atualizar avisos</button><button type="button" class="secondary" id="read-club-notifications" disabled>Marcar todos como lidos</button></div></div><div id="club-notification-items" aria-live="polite"></div><button id="more-club-notifications" type="button" class="secondary" hidden>Avisos anteriores</button>';
  const list=host.querySelector('#club-notification-items'),read=host.querySelector('#read-club-notifications'),more=host.querySelector('#more-club-notifications');let before=null,through=null,busy=false;
  const load=async()=>{if(busy)return;busy=true;more.disabled=true;try{
    const result=await api('clubs/notifications'+(before?'?before='+before:''));if(!host.isConnected)return;
    if(through==null&&result.items.length)through=result.items[0].id;
    read.disabled=!result.unread_count;
    for(const note of result.items){
      const item=document.createElement('a');item.className='club-notification'+(note.read?' is-read':'');item.dataset.clubNotification=note.id;
      item.href='#clubes/'+note.club_id+(note.round_id?'/'+note.round_id:'');
      const message=note.kind==='suggestion'?note.actor_name+' sugeriu “'+note.title+'”':note.kind==='vote_ended'?'A votação terminou: “'+note.title+'” foi escolhida':'Nova rodada: “'+note.title+'”';
      item.innerHTML=`<strong>${esc(note.club_name)}</strong><span>${esc(message)}</span><small class="subtle">${esc(new Date(note.created_at).toLocaleString('pt-BR'))}${note.read?'':' · Não lido'}</small>`;
      item.onclick=async event=>{if(event.ctrlKey||event.metaKey)return;event.preventDefault();try{await api('clubs/notifications/read','POST',{id:note.id});refreshClubsBadge();location.hash=item.getAttribute('href');}catch(error){toast(error.message);}};
      list.append(item);
    }
    if(!list.children.length)list.innerHTML='<p class="subtle">Novas sugestões, resultados de votação e rodadas aparecerão aqui.</p>';
    before=result.next_before;more.hidden=!before;
  }catch(error){if(host.isConnected)list.textContent=error.message;}finally{busy=false;if(more.isConnected)more.disabled=false;}};
  read.onclick=async()=>{if(!through)return;read.disabled=true;try{await api('clubs/notifications/read','POST',{through_id:through});host.querySelectorAll('[data-club-notification]').forEach(item=>{item.classList.add('is-read');const small=item.querySelector('small');small.textContent=small.textContent.replace(' · Não lido','');});refreshClubsBadge();}catch(error){toast(error.message);read.disabled=false;}};
  host.querySelector('#refresh-club-notifications').onclick=()=>{if(busy)return;before=null;through=null;list.innerHTML='';load();};
  more.onclick=load;await load();
}
