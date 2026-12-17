'use strict';
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kinds = {filme:'Filme', serie:'Série', anime:'Anime',livro:'Livro',jogo:'Jogo',musica:'Música · Beta',album:'Álbum · Beta'};
const statuses = {'quero-assistir':'Quero assistir', assistindo:'Assistindo', pausado:'Pausado', concluido:'Já assistido', abandonado:'Abandonado'};
function statusesFor(kind){
  const labels={livro:['Quero ler','Lendo','Já lido'],jogo:['Quero jogar','Jogando','Zerado'],musica:['Quero ouvir','Ouvindo','Já ouvido'],album:['Quero ouvir','Ouvindo','Já ouvido']};
  if(labels[kind])return {...statuses,'quero-assistir':labels[kind][0],assistindo:labels[kind][1],concluido:labels[kind][2]};
  return kind?statuses:{...statuses,'quero-assistir':'Quero assistir / ler / jogar / ouvir',assistindo:'Em andamento',concluido:'Já assistido / lido / ouvido / zerado'};
}
function statusLabel(kind,status){return statusesFor(kind)[status]||status;}
function progressMarkup(w){
  const unit=['serie','anime'].includes(w.kind)?'episódios':w.kind==='livro'?'páginas':w.kind==='album'?'faixas':'';
  const total=unit==='episódios'?w.total_episodes:unit==='páginas'?w.total_pages:w.total_tracks;
  if(w.kind==='jogo')return `<div class="subtle">${score((w.minutes_logged||0)/60)} h registradas</div>`;
  return unit?`${total?`<div class="progress"><span style="width:${Math.min(100,(w.progress||0)/total*100)}%"></span></div>`:''}<div class="subtle">${w.progress||0} / ${total||'?'} ${unit}</div>`:'';
}
function workInfo(w){
  return `<div class="work-info">${w.creator?`<p>${esc(w.creator)}</p>`:''}${w.publisher?`<p class="subtle">Editora / gravadora: ${esc(w.publisher)}</p>`:''}${w.edition?`<p class="subtle">Edição: ${esc(w.edition)}</p>`:''}${w.isbn?`<p class="subtle">ISBN: ${esc(w.isbn)}</p>`:''}${w.platform?`<p class="subtle">Plataformas: ${esc(w.platform)}</p>`:''}${w.album_title?`<p class="subtle">Álbum: ${esc(w.album_title)}</p>`:''}${w.duration_seconds?`<p class="subtle">Duração: ${Math.floor(w.duration_seconds/60)} min ${w.duration_seconds%60} s</p>`:''}${progressMarkup(w)}</div>`;
}
function sessionActivity(s,w){
  let text=kinds[w.kind];
  if(['serie','anime'].includes(w.kind))text=`Temporada ${s.season} · Ep. ${s.episode_start}${s.episode_end!==s.episode_start?'–'+s.episode_end:''}`;
  if(['livro','album'].includes(w.kind)&&s.unit_start!=null)text+=` · ${w.kind==='livro'?'Páginas':'Faixas'} ${s.unit_start}–${s.unit_end}`;
  if(s.duration_minutes!=null)text+=` · ${score(s.duration_minutes)} min`;
  return text;
}
function mountWorkFields(w){
  const host=document.createElement('div');host.className='full';host.innerHTML='<div class="form-grid">'+[
    field('Autor / artista / desenvolvedora','creator',w.creator||''),field('Editora / gravadora / distribuidora','publisher',w.publisher||''),
    field('Edição','edition',w.edition||''),field('ISBN','isbn',w.isbn||''),field('Total de páginas','total_pages',w.total_pages||0,'number','min="0" max="1000000"'),
    field('Plataformas (edite para indicar onde você joga)','platform',w.platform||''),field('Álbum de origem','album_title',w.album_title||''),
    field('Total de faixas','total_tracks',w.total_tracks||0,'number','min="0" max="1000000"'),field('Duração em segundos','duration_seconds',w.duration_seconds||0,'number','min="0" max="1000000"')].join('')+'</div>';
  $('#f-synopsis').parentElement.before(host);
  const tracklist=document.createElement('input');tracklist.type='hidden';tracklist.name='tracklist';tracklist.value=w.tracklist||'';host.append(tracklist);
  function toggle(){const kind=$('#f-kind').value;$('#f-year').min=kind==='livro'?'1':'1800';const allowed={creator:kind!=='filme'&&kind!=='serie'&&kind!=='anime',publisher:['livro','album','jogo'].includes(kind),edition:['livro','album'].includes(kind),isbn:kind==='livro',total_pages:kind==='livro',platform:kind==='jogo',album_title:kind==='musica',total_tracks:kind==='album',duration_seconds:['musica','album'].includes(kind),runtime:['filme','serie','anime'].includes(kind),total_episodes:['serie','anime'].includes(kind)};for(const [name,show] of Object.entries(allowed)){const input=$('#f-'+name);input.parentElement.hidden=!show;input.disabled=!show;}}
  $('#f-kind').onchange=toggle;toggle();
}
function mountSessionFields(s){
  const host=document.createElement('div');host.id='unit-fields';host.className='full';host.innerHTML='<div class="form-grid">'+field('Início','unit_start',s?.unit_start??'','number','min="1" max="1000000"')+field('Fim','unit_end',s?.unit_end??'','number','min="1" max="1000000"')+'</div><p class="subtle">Intervalo opcional; preencha início e fim para registrar progresso.</p>';
  $('#episode-fields').after(host);
  const full=document.createElement('button');full.type='button';full.id='full-album';full.className='secondary';full.textContent='Registrar álbum completo';host.append(full);
  const time=document.createElement('div');time.id='duration-fields';time.innerHTML=field('Tempo da sessão em minutos (opcional)','duration_minutes',s?.duration_minutes??'','number','min="0" max="100000" step="0.1"');host.after(time);
}
function setSessionKind(work,s){
  const serial=['serie','anime'].includes(work.kind);$('#episode-fields').hidden=!serial;$$('input',$('#episode-fields')).forEach(input=>input.disabled=!serial);
  const units=['livro','album'].includes(work.kind);$('#unit-fields').hidden=!units;$$('input',$('#unit-fields')).forEach(input=>input.disabled=!units);
  $('#unit-fields label[for=f-unit_start]').textContent=work.kind==='livro'?'Página inicial':'Faixa inicial';$('#unit-fields label[for=f-unit_end]').textContent=work.kind==='livro'?'Página final':'Faixa final';
  $('#full-album').hidden=work.kind!=='album'||!work.total_tracks;$('#full-album').onclick=()=>{$('#f-unit_start').value=1;$('#f-unit_end').value=work.total_tracks;if(work.duration_seconds)$('#f-duration_minutes').value=Math.round(work.duration_seconds/6)/10;};
  const status=s&&work.id===s.work_id?(s.status||work.status):work.status;$('#session-status').innerHTML=Object.entries(statusesFor(work.kind)).map(([key,label])=>`<option value="${key}" ${key===status?'selected':''}>${label}</option>`).join('');
}
let data = {works:[],sessions:[],categories:[],lists:[]}, filters = {kind:'',q:'',status:'',sort:'recent',category:''};
let page = 'biblioteca', toastTimer, currentUser=null;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const dateLabel = date => new Date(date + 'T12:00:00').toLocaleDateString('pt-BR');
const score = n => n == null ? '—' : Number(n).toLocaleString('pt-BR', {maximumFractionDigits:1});
function workRating(id){const sessions=data.sessions.filter(s=>s.work_id===id&&s.rating!=null);return sessions.length?sessions.reduce((sum,s)=>sum+s.rating,0)/sessions.length:null;}
function starPicker(host,value=null){
  host.innerHTML='<fieldset class="star-rating"><legend>Sua avaliação da sessão</legend><input name="rating" type="hidden"><div class="star-options" role="radiogroup" aria-label="Nota de zero a cinco estrelas">'+[0,1,2,3,4,5].map(n=>`<button type="button" role="radio" data-star="${n}" aria-label="${n} de 5 estrelas">${n===0?'0':'★'}</button>`).join('')+'</div><div class="star-caption"><output></output><button type="button" class="secondary" data-clear-rating>Sem avaliação</button></div></fieldset>';
  const buttons=$$('[data-star]',host);
  function set(n){value=n;$('input[name=rating]',host).value=n==null?'':n;$('output',host).textContent=n==null?'Ainda sem avaliação':score(n)+' de 5 estrelas';buttons.forEach((b,i)=>{b.setAttribute('aria-checked',String(i===n));b.classList.toggle('filled',n!=null&&i<=n);b.tabIndex=i===(n==null?0:Math.round(n))?0:-1;});}
  buttons.forEach((b,i)=>{b.onclick=()=>set(i);b.onkeydown=e=>{let next;if(['ArrowRight','ArrowUp'].includes(e.key))next=Math.min(5,i+1);if(['ArrowLeft','ArrowDown'].includes(e.key))next=Math.max(0,i-1);if(e.key==='Home')next=0;if(e.key==='End')next=5;if(next!==undefined){e.preventDefault();set(next);buttons[next].focus();}};});
  $('[data-clear-rating]',host).onclick=()=>set(null);set(value);
}
const listNames = w => w.lists.split(',').map(x=>x.trim()).filter(Boolean);
const RECOMMENDATIONS='Recomendados por mim';
function isRecommended(w){return listNames(w).some(name=>tagKey(name)===tagKey(RECOMMENDATIONS));}
async function toggleRecommendation(id,button){
  const w=data.works.find(w=>w.id===id);if(!w)return;
  const removing=isRecommended(w);button.disabled=true;
  try{await api('lists/member',removing?'DELETE':'POST',{name:RECOMMENDATIONS,work_id:id});await refresh();if($('#modal').open&&$('#recommend-work')?.dataset.workId===String(id))detail(id);toast(removing?'Obra removida de Recomendados por mim.':'Obra adicionada a Recomendados por mim.');}
  catch(error){toast(error.message);button.disabled=false;}
}
const categoryNames = w => (w.genres||'').split(',').map(x=>x.trim()).filter(Boolean);
const tagKey = value => value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().trim();
const splitTags = value => String(value||'').split(',').map(x=>x.trim()).filter(Boolean);
function selectedList() { try { return location.hash.startsWith('#listas/') ? decodeURIComponent(location.hash.slice(8)) : ''; } catch { return ''; } }
async function api(path, method='GET', body) {
  const requestingUser=currentUser;
  const response = await fetch('/api/' + path, {method, headers:{'Content-Type':'application/json','X-Filmik':'1'}, ...(body === undefined ? {} : {body:JSON.stringify(body)})});
  const result = await response.json();
  if(!path.startsWith('auth/')&&requestingUser!==currentUser)throw new Error('A conta mudou. Atualize a página para continuar.');
  if (!response.ok){if(response.status===401&&!path.startsWith('auth/')){currentUser=null;data={works:[],sessions:[],categories:[],lists:[]};showLogin(false);}throw new Error(result.error || 'Não foi possível concluir a operação.');}
  return result;
}
function toast(message) { $('#toast').textContent=message; $('#toast').hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('#toast').hidden=true,4500); }
function showModal(title, html) { $('#modal-title').textContent=title; $('#modal-body').innerHTML=html; if (!$('#modal').open) $('#modal').showModal(); }
function closeModal() { $('#modal').close(); }
function errorIn(form,error) { let target=$('.form-message',form); if(!target){target=document.createElement('p');target.className='form-message';target.role='alert';form.append(target);} target.textContent=error.message; }
async function submit(form, action) { const b=$('button[type=submit]',form); if(b)b.disabled=true; try{await action();}catch(e){errorIn(form,e);}finally{if(b)b.disabled=false;} }
async function refresh() { data=await api('state'); render(); }
function heading(title,subtitle,extra='') { return `<div class="page-heading"><div><h1>${title}</h1><p class="subtle">${subtitle}</p></div>${extra}</div>`; }
function stat(label,value,note) {return `<div class="stat"><span class="label">${label}</span><strong>${value}</strong><small>${note}</small></div>`;}
function stats(works) {const ids=new Set(works.map(w=>w.id));const rated=data.sessions.filter(w=>ids.has(w.work_id)&&w.rating!=null);return `<div class="stats">${stat('Na sua biblioteca',works.length,'Histórias para guardar')}${stat('Em andamento',works.filter(w=>w.status==='assistindo').length,'Uma sessão de cada vez')}${stat('Obras finalizadas',works.filter(w=>w.status==='concluido').length,'Do início aos créditos')}${stat('Sua nota média',rated.length?score(rated.reduce((a,w)=>a+w.rating,0)/rated.length):'—',`${rated.length} sessões avaliadas · de 5 estrelas`)}</div>`;}
function poster(w) {return `<div class="poster">${w.cover?`<img src="${esc(w.cover)}" alt="Capa de ${esc(w.title)}" loading="lazy">`:`<span class="placeholder">${esc(w.title)}</span>`}<span class="type">${kinds[w.kind]}</span>${workRating(w.id)!=null?`<span class="rating">★ ${score(workRating(w.id))}/5</span>`:''}</div>`;}
function card(w) {const content=`<button class="card" data-work="${w.id}">${poster(w)}<h3>${esc(w.title)}</h3><div class="meta"><span>${w.year||'Sem ano'}</span><span>${statusLabel(w.kind,w.status)}</span></div>${progressMarkup(w)}</button>`;return Object.hasOwn(kinds,w.kind)?`<div class="film-card">${content}<button type="button" class="recommend-quick" data-recommend="${w.id}" aria-pressed="${isRecommended(w)}" aria-label="${isRecommended(w)?'Remover de':'Adicionar a'} Recomendados por mim: ${esc(w.title)}" title="${isRecommended(w)?'Remover dos recomendados':'Recomendar esta obra'}">${isRecommended(w)?'♥':'♡'}</button></div>`:content;}
function empty(title,text,button='Adicionar uma obra') {return `<div class="empty"><div class="empty-icon">▦</div><h2>${title}</h2><p>${text}</p>${button?`<button class="primary" data-add>${button}</button>`:''}</div>`;}
function bindCards(root=document) {$$('[data-work]',root).forEach(b=>b.onclick=e=>{e.preventDefault();detail(Number(b.dataset.work));});$$('[data-recommend]',root).forEach(button=>button.onclick=()=>toggleRecommendation(Number(button.dataset.recommend),button));$$('[data-add]',root).forEach(b=>b.onclick=addWork);}
function renderLibrary() {
  $('#page').innerHTML=heading('Sua biblioteca','Cada história tem seu lugar. Este é o seu.',`<div class="heading-note">A próxima boa história<br>começa com <strong>um play.</strong></div>`)+'<div id="library-stats"></div>'+
    `<div class="tabs">${[['','Todas as obras'],['filme','Filmes'],['serie','Séries'],['anime','Animes'],['livro','Livros'],['jogo','Jogos'],['musica','Músicas'],['album','Álbuns']].map(([key,label])=>`<button data-kind="${key}" class="${filters.kind===key?'active':''}">${label}${['musica','album'].includes(key)?'<span class="beta-badge">Beta</span>':''}<small>${data.works.filter(w=>!key||w.kind===key).length}</small></button>`).join('')}</div>
    <div class="toolbar"><input id="filter-q" aria-label="Buscar na biblioteca" placeholder="Buscar na sua biblioteca…" value="${esc(filters.q)}"><select id="filter-status" aria-label="Filtrar por status"><option value="">Todos os status</option>${Object.entries(statusesFor(filters.kind)).map(([k,v])=>`<option value="${k}" ${filters.status===k?'selected':''}>${v}</option>`).join('')}</select><select id="filter-category" aria-label="Filtrar por categoria"><option value="">Todas as categorias</option>${data.categories.map(name=>`<option value="${esc(name)}" ${filters.category===name?'selected':''}>${esc(name)}</option>`).join('')}</select><select id="filter-sort" aria-label="Ordenar"><option value="recent">Adicionados recentemente</option><option value="title">Título: A a Z</option><option value="rating">Maior nota</option><option value="year">Mais recentes por ano</option></select></div><div id="collection"></div>`;
  $('#filter-sort').value=filters.sort;
  $$('[data-kind]').forEach(b=>b.onclick=()=>{filters.kind=b.dataset.kind;renderLibrary();});
  $('#filter-q').oninput=e=>{filters.q=e.target.value;renderCollection();};
  $('#filter-status').onchange=e=>{filters.status=e.target.value;renderCollection();};
  $('#filter-category').onchange=e=>{filters.category=e.target.value;renderCollection();};
  $('#filter-sort').onchange=e=>{filters.sort=e.target.value;renderCollection();};
  renderCollection();
}
function renderCollection() {
  let works=data.works.filter(w=>(!filters.kind||w.kind===filters.kind)&&(!filters.status||w.status===filters.status)&&(!filters.category||categoryNames(w).some(c=>tagKey(c)===tagKey(filters.category)))&&tagKey(`${w.title} ${w.genres}`).includes(tagKey(filters.q)));
  $('#library-stats').innerHTML=stats(works);
  if(filters.sort==='title')works.sort((a,b)=>a.title.localeCompare(b.title,'pt-BR'));
  if(filters.sort==='rating')works.sort((a,b)=>(workRating(b.id)??-1)-(workRating(a.id)??-1));
  if(filters.sort==='year')works.sort((a,b)=>(b.year||0)-(a.year||0));
  $('#collection').innerHTML=works.length?`<div class="grid">${works.map(card).join('')}</div>`:empty(data.works.length?'Nenhuma obra encontrada':'Sua coleção começa aqui',data.works.length?'Ajuste a busca ou os filtros para encontrar outras histórias.':'Adicione seu filme favorito, o anime que você está acompanhando ou aquela série da sua lista.',data.works.length?'':'Adicionar primeira obra');
  bindCards($('#collection'));
}
function sessionRow(s,withWork=true) {
  const w=data.works.find(w=>w.id===s.work_id); if(!w)return '';
  const date=new Date(s.date+'T12:00:00');
  const month=date.toLocaleDateString('pt-BR',{month:'short'}).replace('.','');
  return `<article class="entry session-card ${withWork?'session-card-diary':'session-card-compact'}">
    <time class="entry-date" datetime="${esc(s.date)}" aria-label="${dateLabel(s.date)}"><strong>${date.getDate()}</strong><span>${month} ${date.getFullYear()}</span></time>
    ${withWork?`<a class="session-cover" href="#" data-work="${w.id}" aria-label="Abrir ficha de ${esc(w.title)}">${w.cover?`<img src="${esc(w.cover)}" alt="" loading="lazy">`:'<span aria-hidden="true">✦</span>'}</a>`:''}
    <div class="entry-content">${withWork?`<h3><a href="#" data-work="${w.id}">${esc(w.title)}</a></h3>`:''}<div class="session-meta"><span class="subtle">${esc(sessionActivity(s,w))}</span>${s.rating!=null?`<span class="session-rating" aria-label="Nota ${score(s.rating)} de 5 estrelas">★ ${score(s.rating)}<small>/5</small></span>`:''}</div>
    <div class="session-badges session-status"><span class="pill">${s.status?esc(statusLabel(w.kind,s.status)):'Status não registrado'}</span>${s.rewatch?'<span class="pill">Repetição</span>':''}${s.club_round_ids?.length?'<span class="pill">Sessão de clube</span>':''}${s.contains_spoiler?'<span class="pill">Contém spoiler</span>':''}</div></div>
    <div class="entry-actions"><button class="icon-button" data-edit-session="${s.id}" aria-label="Editar sessão" title="Editar sessão">✎</button><button class="icon-button danger" data-delete-session="${s.id}" aria-label="Excluir sessão" title="Excluir sessão">✕</button></div>
    ${s.comment?`<p class="session-comment">${esc(s.comment)}</p>`:''}
  </article>`;
}
function bindSessions(root=document,workId=null) {
  $$('[data-edit-session]',root).forEach(b=>b.onclick=()=>sessionForm(data.sessions.find(s=>s.id===Number(b.dataset.editSession))));
  $$('[data-delete-session]',root).forEach(b=>b.onclick=async()=>{if(!confirm('Excluir este registro do diário? O progresso será recalculado.'))return;try{await api('sessions/'+b.dataset.deleteSession,'DELETE');await refresh();if(workId)detail(workId);toast('Registro excluído.');}catch(e){toast(e.message);}});
}
function detail(id) {
  const w=data.works.find(w=>w.id===id); if(!w)return;
  showModal('Ficha da obra',`<div class="detail">${poster(w)}<div><h3>${esc(w.title)}</h3><p class="subtle">${kinds[w.kind]} · ${w.year||'Sem ano'}${w.runtime?' · '+w.runtime+' min'+(['serie','anime'].includes(w.kind)?' / ep.':''):''}</p><span class="pill">${statusLabel(w.kind,w.status)}</span>${listNames(w).map(x=>`<span class="pill">${esc(x)}</span>`).join('')}<p class="subtle">${esc(w.genres)}</p>${workInfo(w)}<p class="synopsis">${esc(w.synopsis||'Sem sinopse por enquanto.')}</p>${w.tracklist?`<details class="tracklist"><summary>Faixas do álbum</summary><p class="review">${esc(w.tracklist)}</p></details>`:''}</div></div>${w.review||w.rating!=null?`<div class="section"><h2>Avaliação anterior</h2><p class="subtle">Registro preservado da versão anterior${w.rating!=null?' · ★ '+score(w.rating/2)+'/5':''}. As novas avaliações ficam nas sessões.</p><p class="review">${esc(w.review||'')}</p></div>`:''}<div class="actions"><button id="delete-work" class="secondary danger">Excluir obra</button><button id="edit-work" class="secondary">Editar ficha</button>${w.source?'<button id="repair-cover" class="secondary">Buscar capa novamente</button>':''}<button id="log-work" class="primary">Registrar sessão</button></div><div class="section"><h2>Histórico de sessões</h2>${data.sessions.filter(s=>s.work_id===id).map(s=>sessionRow(s,false)).join('')||'<p class="subtle">Ainda não há sessões registradas.</p>'}</div>`);
  $('#edit-work').onclick=()=>workForm(w);
  if(Object.hasOwn(kinds,w.kind)){
    const button=document.createElement('button');button.id='recommend-work';button.type='button';button.className='secondary recommend-detail';button.dataset.workId=String(id);button.setAttribute('aria-pressed',String(isRecommended(w)));button.textContent=isRecommended(w)?'♥ Recomendado por mim':'♡ Recomendar esta obra';button.onclick=()=>toggleRecommendation(id,button);$('#log-work').before(button);
  }
  if($('#repair-cover'))$('#repair-cover').onclick=async e=>{e.target.disabled=true;try{await api('works/'+id+'/cover','POST',{});await refresh();detail(id);toast('Capa atualizada.');}catch(error){toast(error.message);e.target.disabled=false;}};
  const directButton=document.createElement('button');directButton.type='button';directButton.className='secondary';directButton.id='direct-recommend-work';directButton.textContent='Indicar para um amigo';directButton.onclick=()=>sendDirectRecommendation(w);$('#log-work').before(directButton);
  $('#log-work').onclick=()=>sessionForm(null,id);
  $('#delete-work').onclick=async()=>{if(!confirm(`Excluir "${w.title}" e todas as sessões relacionadas?`))return;try{await api('works/'+id,'DELETE');closeModal();await refresh();toast('Obra excluída.');}catch(e){toast(e.message);}};
  bindSessions($('#modal-body'),id);
}
function field(label,name,value='',type='text',extra='') {return `<div><label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}></div>`;}
function tagPicker(host, name, label, initial, type) {
  const selected=[...new Set(splitTags(initial))];
  const options=()=>type==='category'?data.categories:data.lists;
  const id='tags-'+name;
  host.innerHTML=`<label for="${id}">${label}</label><div class="tag-picker"><div class="tag-values"></div><input id="${id}" class="tag-input" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-options" autocomplete="off" placeholder="Digite para buscar ou criar…"><input type="hidden" name="${name}"><div class="tag-options" id="${id}-options" role="listbox" aria-label="Opções de ${label}" hidden></div></div><p class="subtle tag-help">Selecione várias opções. Use Enter para selecionar e × para remover.</p><p class="form-message" role="alert"></p>`;
  const input=$('.tag-input',host), menu=$('.tag-options',host), hidden=$('input[type=hidden]',host);
  let active=-1, choices=[], busy=false;
  function sync() {
    hidden.value=selected.join(', ');
    $('.tag-values',host).innerHTML=selected.map((value,i)=>`<span class="tag-chip">${esc(value)}<button type="button" data-remove-tag="${i}" aria-label="Remover ${esc(value)}">×</button></span>`).join('');
    $$('[data-remove-tag]',host).forEach(button=>button.onclick=()=>{selected.splice(Number(button.dataset.removeTag),1);sync();input.focus();draw();});
  }
  function hide() {menu.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;}
  function highlight() {
    $$('[role=option]',menu).forEach((button,i)=>button.setAttribute('aria-selected',String(i===active)));
    if(active>=0){const button=$$('[role=option]',menu)[active];input.setAttribute('aria-activedescendant',button.id);button.scrollIntoView?.({block:'nearest'});}
    else input.removeAttribute('aria-activedescendant');
  }
  async function choose(index) {
    if(busy||!choices[index])return;
    busy=true;input.disabled=true;
    const choice=choices[index];
    try {
      let value=choice.name;
      if(choice.create) {
        value=(await api('tags','POST',{type,name:value})).name;
        const catalog=options();if(!catalog.some(x=>tagKey(x)===tagKey(value)))catalog.push(value);
        catalog.sort((a,b)=>a.localeCompare(b,'pt-BR'));
      }
      if(!selected.some(x=>tagKey(x)===tagKey(value)))selected.push(value);
      $('.form-message',host).textContent='';input.value='';sync();
    } catch(error) {errorIn(host,error);}
    finally {busy=false;input.disabled=false;input.focus();draw();}
  }
  function draw() {
    const query=input.value.trim();
    const available=options().filter(value=>!selected.some(x=>tagKey(x)===tagKey(value))&&tagKey(value).includes(tagKey(query)));
    choices=available.slice(0,40).map(name=>({name,create:false}));
    if(query&&!options().some(value=>tagKey(value)===tagKey(query))&&!selected.some(value=>tagKey(value)===tagKey(query)))choices.push({name:query,create:true});
    active=-1;
    menu.innerHTML=choices.length?choices.map((choice,i)=>`<button type="button" role="option" aria-selected="false" id="${id}-option-${i}" data-choice="${i}" class="${choice.create?'create-tag':''}">${choice.create?'＋ Criar ':''}${esc(choice.name)}</button>`).join(''):'<p class="subtle">Nenhuma opção disponível. Digite um novo nome para criar.</p>';
    menu.hidden=false;input.setAttribute('aria-expanded','true');input.removeAttribute('aria-activedescendant');
    $$('[data-choice]',menu).forEach(button=>{button.onmousedown=e=>e.preventDefault();button.onclick=()=>choose(Number(button.dataset.choice));});
  }
  input.onfocus=draw;input.oninput=draw;
  input.onblur=()=>{setTimeout(()=>{if(!host.contains(document.activeElement))hide();},0);};
  host.addEventListener('focusout',()=>setTimeout(()=>{if(!host.contains(document.activeElement))hide();},0));
  input.onkeydown=e=>{
    if(e.key==='Escape'){if(!menu.hidden){e.preventDefault();e.stopPropagation();hide();}return;}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(menu.hidden)draw();if(choices.length){active=(active+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length;highlight();}}
    if(e.key==='Enter'){e.preventDefault();if(!menu.hidden&&choices.length)choose(active<0?0:active);}
    if(e.key==='Backspace'&&!input.value&&selected.length){selected.pop();sync();draw();}
    if(e.key==='Tab')hide();
  };
  sync();
  return {pending:()=>input.value.trim(), busy:()=>busy};
}
async function importWork(w,onSaved=null,onCancel=null) {
  if(w.source==='tmdb'||['livro','jogo','musica','album'].includes(w.kind)) {
    try { const details=await api('catalog?'+new URLSearchParams({kind:w.kind,id:w.source_id}));w={...w,...details,remote_cover:details.remote_cover||w.remote_cover,year:details.year??w.year}; }
    catch(error) { toast('Detalhes adicionais indisponíveis. Você pode preencher os campos manualmente.'); }
  }
  workForm(w,onSaved,onCancel);
}
function workForm(w={},onSaved=null,onCancel=null) {
  if(!w.id&&selectedList())w={...w,lists:[...new Set([...listNames({lists:w.lists||''}),selectedList()])].join(', ')};
  const selected = w.kind||'filme';
  showModal(w.id?'Editar ficha':'Nova obra',`<form id="work-form"><div class="form-grid">${field('Título *','title',w.title||'','text','required maxlength="1000"')}<div><label for="f-kind">Tipo</label><select id="f-kind" name="kind">${Object.entries(kinds).map(([k,v])=>`<option value="${k}" ${selected===k?'selected':''}>${v}</option>`).join('')}</select></div>${field('Ano','year',w.year??'','number','min="1800" max="2200"')}${field('Total de episódios (séries / animes)','total_episodes',w.total_episodes||0,'number','min="0" max="100000"')}${field('Duração em minutos (filme ou episódio)','runtime',w.runtime||0,'number','min="0" max="10000"')}${field('Gêneros','genres',w.genres||'')}<div class="full"><label for="cover-file">Capa · JPG, PNG ou WebP, até 5 MB</label><input id="cover-file" type="file" accept="image/jpeg,image/png,image/webp"><p id="cover-state" class="subtle">${w.cover?'Capa salva no servidor.':w.remote_cover?'A capa será baixada ao salvar.':'Opcional. Você pode adicionar uma capa depois.'}</p></div><div class="full"><label for="f-synopsis">Sinopse</label><textarea name="synopsis" id="f-synopsis" maxlength="50000">${esc(w.synopsis||'')}</textarea></div></div><div class="actions"><button type="button" id="cancel-form" class="secondary">Cancelar</button><button type="submit" class="primary">Salvar na biblioteca</button></div><p class="form-message" role="alert"></p></form>`);
  $('#cancel-form').onclick=onCancel||closeModal;
  mountWorkFields(w);
  const categoryHost=$('#f-genres').parentElement;
  const categoryPicker=tagPicker(categoryHost,'genres','Categorias',w.genres||'','category');
  const preview=w.cover||w.remote_cover;
  if(preview){const img=document.createElement('img');img.className='cover-preview';img.src=preview;img.alt='Prévia da capa';$('#cover-state').before(img);}
  if(w.cover||w.remote_cover||w.source) {
    const label=document.createElement('label');label.className='checkbox';
    label.innerHTML='<input type="checkbox" id="without-cover"> Salvar sem capa';
    $('#cover-state').after(label);
  }
  $('#work-form').onsubmit=e=>{e.preventDefault();const form=e.target;submit(form,async()=>{
    if(categoryPicker.busy())throw new Error('Aguarde a criação da tag terminar.');
    if(categoryPicker.pending())throw new Error('Selecione ou crie a tag que você digitou antes de salvar.');
    const values=Object.fromEntries(new FormData(form));values.cover=w.cover||'';values.source=w.source||'';values.source_id=w.source_id||'';values.lists=w.lists||'';
    const file=$('#cover-file').files[0];
    if($('#without-cover')?.checked)values.cover='';
    else if(file){if(file.size>5*1024*1024)throw new Error('A capa deve ter no máximo 5 MB.');values.cover=(await api('cover','POST',{data:await fileBase64(file)})).cover;}
    else if(!values.cover&&w.source){values.fetch_cover=true;values.remote_cover=w.remote_cover||'';}
    const result=await api('works'+(w.id?'/'+w.id:''),w.id?'PUT':'POST',values);if(onSaved){data=await api('state');await onSaved(result.id);}else{await refresh();detail(result.id);}toast('Obra salva na sua biblioteca.');
  });};
}
function fileBase64(file) {return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('Não foi possível ler o arquivo.'));reader.readAsDataURL(file);});}
function addWork(context={}) {
  showModal('Uma nova história para sua coleção',`<p class="subtle">Busque nos catálogos ou preencha a ficha do seu jeito.</p><form id="search-form"><div class="search-row"><input name="q" aria-label="Título da obra" placeholder="Qual é o título?" required maxlength="200"><select name="kind" aria-label="Tipo de obra"><option value="filme">Filme</option><option value="serie">Série</option><option value="anime">Anime</option><option value="livro">Livro</option><option value="jogo">Jogo</option><option value="musica">Música · Beta</option><option value="album">Álbum · Beta</option></select><button type="submit" class="primary">Buscar</button></div><p class="form-message" role="alert"></p></form><div id="search-results" class="search-results"></div><div class="section"><p class="subtle">Prefere começar do zero?</p><button class="secondary" id="manual-work">Cadastrar manualmente</button><p class="subtle">Filmes e séries: TMDB · Animes: AniList · Livros: Open Library · Jogos: IGDB · Músicas e álbuns (Beta): MusicBrainz</p></div>`);
  const queryInput=$('#search-form [name=q]'),kindInput=$('#search-form [name=kind]');queryInput.value=context.query||'';kindInput.value=context.kind||'filme';
  if(context.onCancel){const back=document.createElement('button');back.type='button';back.className='text-link';back.textContent='← Voltar à sugestão';back.onclick=context.onCancel;$('#search-form').before(back);}
  $('#manual-work').onclick=()=>workForm({title:queryInput.value.trim(),kind:kindInput.value},context.onSaved,context.onCancel);
  $('#search-form').onsubmit=e=>{e.preventDefault();const form=e.target;submit(form,async()=>{ $('.form-message',form).textContent='';$('#search-results').innerHTML='<p class="subtle">Buscando histórias…</p>';try{const values=new FormData(form);const found=await api('search?'+new URLSearchParams(values));$('#search-results').innerHTML=found.length?found.map((w,i)=>`<button class="search-result" data-result="${i}">${w.remote_cover?`<img src="${esc(w.remote_cover)}" alt="" loading="lazy">`:''}<span>${esc(w.title)}<small>${w.year||'Ano não informado'} · ${kinds[w.kind]}${w.creator?' · '+esc(w.creator):''}${w.edition?' · '+esc(w.edition):''}</small></span></button>`).join(''):'<p class="subtle">Nenhum resultado. Experimente o título original ou cadastre manualmente.</p>';$$('[data-result]').forEach(b=>b.onclick=()=>importWork(found[Number(b.dataset.result)],context.onSaved,context.onCancel));}catch(error){$('#search-results').innerHTML='';throw error;}});};
}
function sessionForm(s=null,workId=null,recommendationId=null,clubRoundId=null) {
  if(!data.works.length){addWork();return;}
  const selected=workId||s?.work_id||data.works[0].id;
  const workLocked=!!(recommendationId||clubRoundId||s?.club_round_ids?.length);
  showModal(s?'Editar sessão':'Registrar uma sessão',`<form id="session-form"><div class="form-grid"><div class="full">${workLocked?`<label for="session-locked-title">Obra</label><input id="session-locked-title" type="text" value="${esc(data.works.find(w=>w.id===selected)?.title||'')}" disabled><input id="session-work" type="hidden" name="work_id" value="${selected}" disabled>`:clubWorkPickerMarkup('session','Obra *',{selectedId:selected,allowAdd:false})}</div>${field('Data *','date',s?.date||today(),'date','required')}<div><label for="session-status">Status nesta sessão</label><select id="session-status" name="status">${Object.entries(statusesFor(data.works.find(w=>w.id===selected)?.kind)).map(([key,label])=>`<option value="${key}" ${(s?.status||data.works.find(w=>w.id===selected)?.status||'quero-assistir')===key?'selected':''}>${label}</option>`).join('')}</select></div><div id="session-stars" class="full"></div><div id="episode-fields" class="full"><div class="form-grid">${field('Temporada','season',s?.season||1,'number','min="1" max="10000" required')}${field('Episódio inicial','episode_start',s?.episode_start||1,'number','min="1" max="100000" required')}${field('Episódio final','episode_end',s?.episode_end||1,'number','min="1" max="100000" required')}</div></div><div class="full"><label class="checkbox"><input type="checkbox" name="rewatch" ${s?.rewatch?'checked':''}> Estou repetindo / relendo / reassistindo</label><p class="subtle">Repetições entram no diário e nas estatísticas, sem contar novamente páginas, faixas ou episódios no progresso.</p></div><div class="full"><label class="checkbox"><input type="checkbox" name="contains_spoiler" ${s?.contains_spoiler?'checked':''}> Este comentário contém spoiler</label><p class="subtle">Amigos que ainda não concluíram a obra ou não chegaram ao episódio poderão escolher se querem revelar o comentário.</p></div><div class="full"><label for="f-comment">Minha resenha da sessão</label><textarea name="comment" id="f-comment" maxlength="50000">${esc(s?.comment||'')}</textarea></div></div><div class="actions"><button type="submit" class="primary">Salvar sessão</button></div><p class="form-message" role="alert"></p></form>`);
  starPicker($('#session-stars'),s?.rating??null);
  mountSessionFields(s);
  const previousEpisodes=()=>data.sessions.filter(entry=>entry.work_id===Number($('#session-work').value)&&!entry.rewatch&&entry.id!==s?.id).sort((a,b)=>(b.status_order||b.id)-(a.status_order||a.id)||b.id-a.id);
  const continueEpisodes=(chooseSeason=false)=>{
    const work=data.works.find(w=>w.id===Number($('#session-work').value));
    if(!work||!['serie','anime'].includes(work.kind))return;
    const history=previousEpisodes();
    if(chooseSeason)$('#f-season').value=history[0]?.season||1;
    const previous=history.find(entry=>Number(entry.season)===Number($('#f-season').value));
    const start=$('[name=rewatch]').checked?1:Number(previous?.episode_end||0)+1;
    $('#f-episode_start').value=start;$('#f-episode_end').value=start;
  };
  const toggle=()=>{const work=data.works.find(w=>w.id===Number($('#session-work').value));if(!work)return;setSessionKind(work,s);if(!s||work.id!==s.work_id)continueEpisodes(true);};toggle();$('#session-work').onchange=toggle;
  const workPicker=workLocked?null:mountClubWorkPicker($('#session-form'),'session',{selectedId:selected,allowAdd:false},{onSelect:toggle});
  $('#f-season').oninput=()=>continueEpisodes();
  $('[name=rewatch]').onchange=()=>continueEpisodes();
  $('label[for=f-episode_end]').textContent='Assisti até o episódio';
  if(recommendationId){$('#session-work').disabled=true;$('#session-status').value='concluido';}
  if(clubRoundId||s?.club_round_ids?.length)$('#session-work').disabled=true;
  if(clubRoundId){const note=document.createElement('p');note.className='subtle';note.textContent='Sessão de clube: notas e comentários ficam ocultos para os outros até chegar a data e todos concluírem.';$('#session-form').prepend(note);}
  $('#session-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{const values=Object.fromEntries(new FormData(e.target));if(workPicker)values.work_id=String(workPicker.selectedId());values.rewatch=!!values.rewatch;values.contains_spoiler=!!values.contains_spoiler;if(recommendationId){values.recommendation_id=recommendationId;values.work_id=String(workId);}if(clubRoundId){values.club_round_id=clubRoundId;values.work_id=String(workId);}if(s?.club_round_ids?.length)values.work_id=String(s.work_id);await api('sessions'+(s?'/'+s.id:''),s?'PUT':'POST',values);closeModal();await refresh();toast('Sessão salva. Progresso atualizado.');});};
}
function renderDiary() {
  $('#page').innerHTML=heading('Seu diário','Os dias passam. As histórias ficam.','<button id="new-session" class="primary">＋ Registrar sessão</button>')+`<div class="toolbar"><input type="month" id="diary-month" aria-label="Filtrar mês"><button id="all-months" class="secondary">Todos os meses</button></div><div id="entries"></div>`;
  const entries=()=>{const month=$('#diary-month').value;const sessions=data.sessions.filter(s=>!month||s.date.startsWith(month));$('#entries').innerHTML=sessions.length?sessions.map(s=>sessionRow(s)).join(''):empty('Nenhuma sessão por aqui','Registre o que você assistiu e construa seu histórico.','');bindCards($('#entries'));bindSessions($('#entries'));};
  $('#new-session').onclick=()=>sessionForm();$('#diary-month').onchange=entries;$('#all-months').onclick=()=>{$('#diary-month').value='';entries();};entries();
}
function statsPeriod(period,anchor,sessions){
  const day=new Date(anchor+'T12:00:00Z');
  const iso=d=>d.toISOString().slice(0,10);
  const shift=(d,n)=>{const next=new Date(d);next.setUTCDate(next.getUTCDate()+n);return next;};
  let start,end,buckets,title;
  if(period==='week'){
    start=shift(day,-((day.getUTCDay()+6)%7));end=shift(start,7);
    buckets=Array.from({length:7},(_,i)=>{const date=iso(shift(start,i));return {key:date,label:date.slice(8)+'/'+date.slice(5,7)};});title='Atividade semanal';
  }else if(period==='month'){
    start=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),1,12));end=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+1,1,12));
    const days=Math.round((end-start)/86400000);buckets=Array.from({length:days},(_,i)=>({key:iso(shift(start,i)),label:String(i+1)}));title='Atividade mensal';
  }else if(period==='year'){
    start=new Date(Date.UTC(day.getUTCFullYear(),0,1,12));end=new Date(Date.UTC(day.getUTCFullYear()+1,0,1,12));
    buckets=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'].map((label,i)=>({key:iso(start).slice(0,4)+'-'+String(i+1).padStart(2,'0'),label}));title='Atividade anual';
  }else{
    buckets=[...new Set(sessions.map(s=>s.date.slice(0,4)))].sort().map(key=>({key,label:key}));if(!buckets.length)buckets=[{key:anchor.slice(0,4),label:anchor.slice(0,4)}];title='Todo o histórico';
  }
  const selected=sessions.filter(s=>!start||(s.date>=iso(start)&&s.date<iso(end)));
  const counts=new Map();for(const entry of selected){const key=entry.date.slice(0,period==='year'?7:period==='all'?4:10);counts.set(key,(counts.get(key)||0)+1);}
  return {sessions:selected,buckets:buckets.map(bucket=>({...bucket,count:counts.get(bucket.key)||0})),title,caption:start?dateLabel(iso(start))+' a '+dateLabel(iso(shift(end,-1))):'Todas as datas'};
}
function renderStats() {
  $('#page').innerHTML=heading('Sua retrospectiva','Filtre suas sessões por tipo de mídia e período.')+`<div class="toolbar"><select id="stats-kind" aria-label="Tipo de mídia"><option value="">Todos os tipos</option>${Object.entries(kinds).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select><select id="stats-period" aria-label="Período da retrospectiva"><option value="week">Semana</option><option value="month">Mês</option><option value="year">Ano</option><option value="all">Tudo</option></select><input type="date" id="stats-date" aria-label="Data de referência" value="${today()}" required></div><div id="stats-content"></div>`;
  const plot=()=>{
    const period=$('#stats-period').value,kind=$('#stats-kind').value;$('#stats-date').hidden=period==='all';
    if(!$('#stats-date').value||!$('#stats-date').validity.valid)return;
    const workFor=s=>data.works.find(w=>w.id===s.work_id);
    const timeline=statsPeriod(period,$('#stats-date').value,data.sessions.filter(s=>!kind||workFor(s)?.kind===kind));
    const sessions=timeline.sessions;
    const episodes=sessions.filter(s=>['serie','anime'].includes(workFor(s)?.kind)).reduce((a,s)=>a+s.episode_end-s.episode_start+1,0);
    const pages=sessions.filter(s=>workFor(s)?.kind==='livro'&&s.unit_start!=null).reduce((a,s)=>a+s.unit_end-s.unit_start+1,0);
    const mins=sessions.reduce((a,s)=>a+sessionMinutes(s,workFor(s)),0),max=Math.max(1,...timeline.buckets.map(b=>b.count));
    const counts=Object.keys(kinds).map(k=>sessions.filter(s=>workFor(s)?.kind===k).length);
    $('#stats-content').innerHTML=`<div class="stats">${stat('Sessões registradas',sessions.length,timeline.caption)}${stat('Episódios assistidos',episodes,'Inclui reassistidas')}${stat('Páginas lidas',pages,'Inclui releituras')}${stat('Tempo registrado',Math.floor(mins/60)+'h '+Math.round(mins%60)+'min','Tempo informado ou duração conhecida')}</div><div class="chart-grid"><section class="chart-panel"><h2>${timeline.title}</h2><p class="subtle">${timeline.caption} · Sessões ${period==='year'?'por mês':period==='all'?'por ano':'por dia'}</p><div class="stats-chart-scroll"><div class="bars stats-bars" role="img" aria-label="${timeline.buckets.map(b=>b.label+': '+b.count).join(', ')}">${timeline.buckets.map(b=>`<div class="bar-wrap"><b>${b.count}</b><div class="bar" style="height:${b.count/max*140}px"></div><small>${b.label}</small></div>`).join('')}</div></div></section><section class="chart-panel"><h2>Sessões por tipo</h2><div class="distribution">${Object.values(kinds).map((k,i)=>`<div class="distribution-row"><span>${k}</span><div class="progress"><span style="width:${counts[i]/Math.max(1,...counts)*100}%"></span></div><span>${counts[i]}</span></div>`).join('')}</div></section></div><p class="subtle">A semana vai de segunda a domingo. Escolha uma data para consultar outra semana, mês ou ano. Todos os totais e gráficos respeitam os filtros. Repetições entram nas estatísticas. Tempo explícito da sessão tem prioridade sobre a duração da obra.</p>`;
  };
  $('#stats-kind').onchange=plot;$('#stats-period').onchange=plot;$('#stats-date').onchange=plot;plot();
}
function sessionMinutes(s,w){if(s.duration_minutes!=null)return Number(s.duration_minutes);if(!w)return 0;if(w.kind==='filme')return w.runtime||0;if(['serie','anime'].includes(w.kind))return (w.runtime||0)*(s.episode_end-s.episode_start+1);if(w.kind==='musica')return (w.duration_seconds||0)/60;if(w.kind==='album'&&s.unit_start===1&&s.unit_end===w.total_tracks)return (w.duration_seconds||0)/60;return 0;}
function renderLists() {
  const name=selectedList();
  if(name){renderListDetail(name);return;}
  const lists=[...data.lists].sort((a,b)=>Number(tagKey(b)===tagKey(RECOMMENDATIONS))-Number(tagKey(a)===tagKey(RECOMMENDATIONS)));
  $('#page').innerHTML=heading('Minhas listas','Agrupe histórias para cada momento.','<button id="create-list" class="primary">＋ Criar lista</button>')+(lists.length?`<div class="list-grid">${lists.map((name,i)=>`<button class="list-card" data-list="${i}"><span class="subtle">☷ COLEÇÃO</span><strong>${esc(name)}</strong><small>${data.works.filter(w=>listNames(w).includes(name)).length} obras</small></button>`).join('')}</div>`:empty('Uma lista para cada vontade','Crie uma lista e depois escolha as obras. Sua lista pode começar vazia.',''));
  $('#create-list').onclick=createList;
  $$('[data-list]').forEach(b=>b.onclick=()=>{location.hash='listas/'+encodeURIComponent(lists[Number(b.dataset.list)]);});
}
function createList() {
  showModal('Criar lista',`<form id="create-list-form">${field('Nome da lista','name','','text','required maxlength="80" placeholder="Ex.: Favoritos de ficção científica"')}<p class="subtle">Depois de criar, você poderá adicionar obras da biblioteca ou cadastrar novas histórias.</p><div class="actions"><button type="submit" class="primary">Criar lista</button></div><p class="form-message" role="alert"></p></form>`);
  $('#create-list-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{const result=await api('tags','POST',{type:'list',name:new FormData(e.target).get('name')});closeModal();await refresh();location.hash='listas/'+encodeURIComponent(result.name);toast('Lista criada.');});};
}
function renderListDetail(name) {
  if(!data.lists.includes(name)) {
    $('#page').innerHTML=heading('Lista não encontrada','Esta lista não está disponível na sua biblioteca.')+'<a class="text-link" href="#listas">Voltar para Minhas listas</a>';
    return;
  }
  const works=data.works.filter(w=>listNames(w).includes(name));
  $('#breadcrumb').textContent='Minhas listas / '+name;
  $('#page').innerHTML=`<div class="list-back"><a class="text-link" href="#listas">Minhas listas</a><span> / ${esc(name)}</span></div>`+heading(esc(name),`${works.length} obras nesta coleção.`,`<div class="list-actions"><button id="list-delete" class="secondary danger">Excluir lista</button><button id="list-add" class="primary">＋ Adicionar obras</button></div>`)+`<div class="toolbar"><input id="list-search" type="search" aria-label="Buscar nesta lista" placeholder="Buscar nesta lista…"><button id="list-new-work" class="secondary">Cadastrar nova obra</button></div><div id="list-collection"></div>`;
  const draw=()=>{const query=tagKey($('#list-search').value);const found=works.filter(w=>tagKey(w.title+' '+w.genres).includes(query));$('#list-collection').innerHTML=found.length?`<div class="grid">${found.map(w=>`<article class="list-work">${card(w)}<button type="button" class="secondary danger remove-member" data-remove-member="${w.id}">Remover da lista</button></article>`).join('')}</div>`:empty(works.length?'Nenhuma obra encontrada':'Sua lista está pronta para começar',works.length?'Experimente outro título.':'Clique em Adicionar obras para escolher da biblioteca, ou cadastre uma nova obra.','');bindCards($('#list-collection'));$$('[data-remove-member]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{await api('lists/member','DELETE',{name,work_id:Number(button.dataset.removeMember)});await refresh();toast('Obra removida desta lista.');}catch(error){toast(error.message);button.disabled=false;}});};
  $('#list-delete').onclick=async()=>{if(!confirm('Excluir a lista '+name+'? Os filmes, capas e sessões serão mantidos na biblioteca.'))return;try{await api('lists','DELETE',{name});closeModal();data=await api('state');location.hash='listas';render();toast('Lista excluída. Sua biblioteca foi mantida.');}catch(error){toast(error.message);}};
  $('#list-search').oninput=draw;$('#list-add').onclick=()=>listMembers(name);$('#list-new-work').onclick=addWork;draw();
}
function listMembers(name) {
  if(!data.works.length){addWork();return;}
  const selected=new Set(data.works.filter(w=>listNames(w).includes(name)).map(w=>w.id));
  showModal('Adicionar obras a '+name,`<form id="members-form"><label for="member-search">Buscar na biblioteca</label><input id="member-search" type="search" placeholder="Digite o título ou a categoria…"><p class="subtle" id="member-count"></p><div id="member-options" class="member-options"></div><div class="actions"><button id="member-new" type="button" class="secondary">Cadastrar nova obra</button><button type="submit" class="primary">Salvar seleção</button></div><p class="form-message" role="alert"></p></form>`);
  const count=()=>{$('#member-count').textContent=`${selected.size} obras selecionadas. Desmarque uma obra para removê-la desta lista.`;};
  const draw=()=>{const query=tagKey($('#member-search').value);const found=data.works.filter(w=>tagKey(w.title+' '+w.genres).includes(query));$('#member-options').innerHTML=found.length?found.map(w=>`<label class="member-option"><input type="checkbox" value="${w.id}" ${selected.has(w.id)?'checked':''}>${w.cover?`<img src="${esc(w.cover)}" alt="" loading="lazy">`:''}<span><strong>${esc(w.title)}</strong><small>${kinds[w.kind]} · ${w.year||'Sem ano'}</small></span></label>`).join(''):'<p class="subtle">Nenhuma obra encontrada. Você pode cadastrar uma nova obra.</p>';$$('input[type=checkbox]',$('#member-options')).forEach(input=>input.onchange=()=>{if(input.checked)selected.add(Number(input.value));else selected.delete(Number(input.value));count();});count();};
  $('#member-search').oninput=draw;$('#member-new').onclick=addWork;
  $('#members-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{await api('lists/members','PUT',{name,work_ids:[...selected]});closeModal();await refresh();toast('Lista atualizada.');});};draw();
}
function mountCatalogSettings(){
  const section=document.createElement('section');section.className='settings-panel';section.innerHTML='<h2>Livros, jogos e música</h2><p>Open Library (livros), MusicBrainz (músicas e álbuns · Beta) e Cover Art Archive (capas) não precisam de chave para as consultas públicas usadas aqui.</p><h3>Jogos · IGDB / Twitch</h3><p id="igdb-state">Verificando configuração…</p><form id="igdb-form"><label for="igdb-id">Client ID</label><input id="igdb-id" autocomplete="off" required><label for="igdb-secret">Client Secret</label><input id="igdb-secret" type="password" autocomplete="off" required><div class="actions"><button type="button" class="secondary" id="remove-igdb">Remover credenciais</button><button type="submit" class="primary">Salvar IGDB</button></div><p class="form-message" role="alert"></p></form><p>Crie um aplicativo do tipo Confidential no portal Twitch Developers, com autenticação em duas etapas. Use http://localhost como URL de redirecionamento se o formulário pedir. O Intencine obtém o token automaticamente no servidor.</p><a class="text-link" href="https://dev.twitch.tv/console/apps" target="_blank" rel="noopener noreferrer">Abrir portal Twitch Developers</a><p>Uso pessoal não comercial. Credenciais ficam no servidor e não são incluídas no backup exportado.</p>';
  $('.settings-panel').after(section);
  $('#igdb-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{const client=$('#igdb-id').value.trim(),secret=$('#igdb-secret').value.trim();if(!client||!secret)throw new Error('Preencha o Client ID e o Client Secret.');await api('settings','POST',{igdb_client_id:client,igdb_client_secret:secret});$('#igdb-id').value='';$('#igdb-secret').value='';$('#igdb-state').textContent='Credenciais salvas. Teste uma busca de jogos para verificar o acesso.';toast('Credenciais IGDB salvas no servidor.');});};
  $('#remove-igdb').onclick=async()=>{try{await api('settings','POST',{igdb_client_id:'',igdb_client_secret:''});$('#igdb-state').textContent='Credenciais IGDB removidas.';toast('Credenciais removidas.');}catch(error){toast(error.message);}};
}
async function renderSettings() {
  if(currentUser?.role!=='admin'){renderPersonalSettings();return;}
  $('#page').innerHTML=heading('Configurações','Sua biblioteca, sob seu controle.')+`<section class="settings-panel"><h2>Catálogos e importação</h2><p id="token-state">Verificando configuração do TMDB…</p><form id="settings-form"><label for="tmdb-token">TMDB · API Read Access Token</label><input id="tmdb-token" type="password" autocomplete="off" placeholder="Cole o token de leitura do TMDB"><div class="actions"><button type="button" id="remove-token" class="secondary">Remover token salvo</button><button type="submit" class="primary">Salvar token</button></div><p class="form-message" role="alert"></p></form><p>O token é guardado no banco do servidor e não é incluído no backup exportado. A variável TMDB_TOKEN, se definida no servidor, tem prioridade.</p><p>A busca de animes usa o AniList e não precisa de token. O cadastro manual funciona sem internet.</p><a class="text-link" href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">Obter token no TMDB</a></section><section class="settings-panel"><h2>Backup e restauração</h2><p>Exporte obras, sessões, resenhas e capas em um único arquivo JSON. A restauração substitui a biblioteca atual e salva uma cópia do banco anterior no servidor.</p><div class="actions"><button id="export-data" class="primary">Exportar backup</button><button id="restore-data" class="secondary">Restaurar backup</button><input id="restore-file" class="hidden" type="file" accept="application/json,.json"></div></section><section class="settings-panel"><h2>Sobre os dados dos catálogos</h2><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p><p>Metadados de filmes e séries: <a class="text-link" href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">The Movie Database</a>. Animes: <a class="text-link" href="https://anilist.co/" target="_blank" rel="noopener noreferrer">AniList</a>. Fontes adicionais: <a class="text-link" href="https://openlibrary.org/" target="_blank" rel="noopener noreferrer">Open Library</a>, <a class="text-link" href="https://www.igdb.com/" target="_blank" rel="noopener noreferrer">IGDB</a>, <a class="text-link" href="https://musicbrainz.org/" target="_blank" rel="noopener noreferrer">MusicBrainz</a> e <a class="text-link" href="https://coverartarchive.org/" target="_blank" rel="noopener noreferrer">Cover Art Archive / Internet Archive</a>. Capas são armazenadas localmente quando disponíveis. O Intencine registra o consumo; não inclui áudio, jogos ou e-books.</p><p>Intencine 0.28.0 · Uso pessoal · Banco SQLite</p></section>`;
  mountAccountPanel();
  mountCatalogSettings();
  const tokenState=async()=>{try{const s=await api('settings');if($('#igdb-state'))$('#igdb-state').textContent=s.igdb_configured?'IGDB configurada. Você pode buscar jogos.':'Configure as credenciais gratuitas da Twitch para buscar jogos.';if($('#token-state'))$('#token-state').textContent=s.tmdb_configured?'TMDB configurado. Você já pode buscar filmes e séries.':'Sem token TMDB. Configure para buscar filmes e séries.';}catch(e){toast(e.message);}};await tokenState();
  if(!$('#settings-form'))return;
  $('#settings-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{if(!$('#tmdb-token').value.trim())throw new Error('Cole o token antes de salvar.');await api('settings','POST',{tmdb_token:$('#tmdb-token').value.trim()});$('#tmdb-token').value='';await tokenState();toast('Token salvo no servidor.');});};
  $('#remove-token').onclick=async()=>{try{await api('settings','POST',{tmdb_token:''});await tokenState();toast('Token salvo removido.');}catch(e){toast(e.message);}};
  bindBackup();
}
function bindBackup(){
  $('#export-data').onclick=async()=>{try{const backup=await api('export');const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='intencine-backup-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Backup exportado.');}catch(e){toast(e.message);}};
  $('#restore-data').onclick=()=>$('#restore-file').click();
  $('#restore-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>50*1024*1024)throw new Error('O backup deve ter no máximo 50 MB.');const backup=JSON.parse(await file.text());if(!confirm('Substituir toda a biblioteca pelo conteúdo deste backup? Uma cópia do banco atual será mantida no servidor.'))return;$('#restore-data').disabled=true;await api('restore','POST',backup);await refresh();toast('Biblioteca restaurada.');}catch(error){toast(error.message);}finally{if($('#restore-data'))$('#restore-data').disabled=false;}};
}

function render() {
  if(!currentUser){showLogin(false);return;}
  const allowed=['biblioteca','diario','estatisticas','listas','configuracoes','usuarios','conexoes','perfil','cadastros','feed','grafo','indicacoes','clubes'];page=(location.hash.slice(1).split('/')[0])||'biblioteca';if(!allowed.includes(page))page='biblioteca';
  if(['usuarios','cadastros'].includes(page)&&currentUser.role!=='admin')page='configuracoes';
  $('#add-work').hidden=['perfil','cadastros'].includes(page);
  $$('[data-nav]').forEach(a=>a.classList.toggle('active',a.dataset.nav===(page==='perfil'?'conexoes':page)));
  $('#breadcrumb').textContent={biblioteca:'Minha coleção',diario:'Histórico de visualização',estatisticas:'Minha retrospectiva',listas:'Minhas coleções',configuracoes:'Preferências',usuarios:'Gestão de usuários',conexoes:'Amigos e perfis',perfil:'Perfil do amigo',cadastros:'Revisão de cadastros',feed:'Atividades dos amigos',grafo:'Relações entre amigos',indicacoes:'Recomendações diretas',clubes:'Clubes e rodadas'}[page];
  ({biblioteca:renderLibrary,diario:renderDiary,estatisticas:renderStats,listas:renderLists,configuracoes:renderSettings,usuarios:renderUsers,conexoes:renderConnections,perfil:renderConnectionProfile,cadastros:renderMediaReviews,feed:renderFriendsFeed,grafo:renderSocialGraph,indicacoes:renderDirectRecommendations,clubes:renderClubs})[page]();
}
$('#add-work').onclick=addWork;$('#close-modal').onclick=closeModal;
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=$('#modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});
window.addEventListener('hashchange',()=>{closeModal();render();});
startApp().catch(e=>{showLogin(false);toast(e.message);});
