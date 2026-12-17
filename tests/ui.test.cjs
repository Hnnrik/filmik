const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');

const root=path.resolve(__dirname,'..');
const work=(id,title,genres,lists,status='quero-assistir')=>({id,title,kind:'filme',year:2020,genres,lists,status,rating:null,cover:'',review:'',synopsis:'',total_episodes:0,runtime:100,progress:0});
const normalize=value=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await tick();}assert.fail('A interação não chegou ao estado esperado.');}
async function setup(hash='biblioteca',extraWorks=[],authOptions={}){
  const dom=new JSDOM(fs.readFileSync(path.join(root,'static/index.html'),'utf8'),{url:'http://localhost/#'+hash,runScripts:'outside-only'});
  const win=dom.window;
  win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  win.HTMLDialogElement.prototype.close=function(){this.open=false;};
  win.confirm=()=>true;
  if(authOptions.reducedMotion)win.matchMedia=()=>({matches:true});
  if(authOptions.graphAnimation){
    const frames=new Map();let frameId=0;
    Object.defineProperty(win.document,'hidden',{value:false,configurable:true});
    win.requestAnimationFrame=callback=>{frames.set(++frameId,callback);return frameId;};
    win.cancelAnimationFrame=id=>frames.delete(id);
    win.runGraphFrame=()=>{const batch=[...frames.values()];frames.clear();batch.forEach(callback=>callback(0));};
    win.pendingGraphFrames=()=>frames.size;
  }
  const state={works:[work(1,'Filme de ação','Ação, Aventura','Favoritos','concluido'),work(2,'História misteriosa','Mistério','','assistindo'),work(3,'Drama para rever','Drama','Rever')],sessions:[],categories:['Ação','Aventura','Drama','Ficção científica','Mistério'],lists:['Favoritos','Rever']};
  state.works.push(...extraWorks);
  state.sessions.push(...(authOptions.sessions||[]));
  let user=authOptions.anonymous?null:{id:1,username:'admin',display_name:'Administrador',role:authOptions.role||'admin',active:1,profile_code:'ABCDEFGH',avatar_url:authOptions.avatar||''};
  const social={profile:{display_name:'Administrador',profile_code:'ABCDEFGH'},incoming:[],outgoing:[],friends:[],following:[],followers:[],notifications:[],unread_count:0,...authOptions.connections};
  const foundProfile=authOptions.profile||{display_name:'Amigo',profile_code:'JKLMNPQR'};
  const mediaReviews=structuredClone(authOptions.mediaReviews||[]);
  const feedSocial=structuredClone(authOptions.feedSocial||{likes:0,liked:false,comments:[],next_before:null});
  const directRecs=structuredClone(authOptions.directRecs||[]);
  const clubList=structuredClone(authOptions.clubList||[]),clubInfo=structuredClone(authOptions.clubInfo||null),clubVoting=structuredClone(authOptions.clubVoting||{items:[],voted_count:0,member_count:2,winner_id:null,tied:false,can_finalize:false,last_result:null});
  const clubNotifications=structuredClone(authOptions.clubNotifications||[]);
  const settings={};
  const requests=[];
  win.fetch=async(url,options={})=>{
    const body=options.body?JSON.parse(options.body):null;requests.push({url,body,method:options.method});
    let result;
    if(url==='/api/auth/me')result={user,setup_required:!!authOptions.setup};
    else if(url==='/api/auth/login'||url==='/api/auth/setup'){user={id:1,username:body.username,display_name:body.username,role:authOptions.role||'admin',active:1,profile_code:'ABCDEFGH'};result={user};}
    else if(url==='/api/auth/logout'){user=null;result={ok:true};}
    else if(url==='/api/account/avatar'){user={...user,avatar_url:options.method==='DELETE'?'':'/api/avatars/ABCDEFGH?v=nova'};result={user};}
    else if(url==='/api/account/profile'){user={...user,display_name:body.display_name};result={user};}
    else if(url==='/api/feed'||url.startsWith('/api/feed?'))result=(authOptions.feedPages||[])[url.includes('?')?1:0]||{items:[],next_cursor:null};
    else if(url.startsWith('/api/feed/')){
      if(url.endsWith('/like')){feedSocial.liked=options.method==='PUT';feedSocial.likes=feedSocial.liked?1:0;}
      if(url.endsWith('/comments')&&options.method==='POST')feedSocial.comments.push({id:99,author:{display_name:'Eu',profile_code:'ABCDEFGH'},text:body.text,spoiler_hidden:false,can_delete:true});
      if(url.endsWith('/comments')&&options.method==='DELETE')feedSocial.comments=feedSocial.comments.filter(c=>c.id!==body.id);
      if(url.endsWith('/reveal')){const c=feedSocial.comments.find(c=>c.id===body.id);c.text='Revelação <script>segura</script>';c.spoiler_hidden=false;}
      result=structuredClone(feedSocial);
    }
    else if(url==='/api/clubs/summary')result={pending_count:clubList.filter(c=>c.status==='invited').length,unread_count:clubNotifications.filter(n=>!n.read).length};
    else if(url==='/api/clubs/notifications/read'){clubNotifications.forEach(n=>{if(n.id===body.id||(body.through_id&&n.id<=body.through_id))n.read=true;});result={unread_count:clubNotifications.filter(n=>!n.read).length};}
    else if(url.startsWith('/api/clubs/notifications'))result={items:structuredClone(clubNotifications),unread_count:clubNotifications.filter(n=>!n.read).length,next_before:null};
    else if(url==='/api/clubs'&&options.method==='POST')result={id:1};
    else if(url==='/api/clubs')result={items:structuredClone(clubList)};
    else if(/^\/api\/clubs\/\d+\/voting$/.test(url))result=structuredClone(clubVoting);
    else if(/^\/api\/clubs\/\d+\/suggestions$/.test(url)&&options.method==='POST')result={id:1,existing:false};
    else if(/^\/api\/clubs\/\d+\/suggestions\/\d+$/.test(url)){clubVoting.items=clubVoting.items.filter(item=>item.id!==Number(url.split('/')[5]));result={ok:true};}
    else if(/^\/api\/clubs\/\d+\/vote$/.test(url)){
      clubVoting.items.forEach(item=>{if(item.my_vote){item.votes--;item.my_vote=false;}});const item=clubVoting.items.find(item=>item.id===body.suggestion_id);if(options.method==='PUT'){item.votes++;item.my_vote=true;}result={ok:true};
    }
    else if(/^\/api\/clubs\/\d+\/voting\/start$/.test(url))result={id:2};
    else if(/^\/api\/clubs\/\d+(?:\?before=.*)?$/.test(url))result=structuredClone(clubInfo);
    else if(/^\/api\/clubs\/\d+\/rounds\/\d+\/prepare$/.test(url))result={work_id:1};
    else if(/^\/api\/clubs\/\d+\/rounds\/\d+\/complete$/.test(url)){
      const round=clubInfo.rounds.find(r=>r.id===Number(url.split('/')[5]));round.completed=body.completed;round.participants.find(p=>p.is_me).completed=body.completed;if(authOptions.clubReleaseOnComplete)round.released=body.completed;result={ok:true};
    }
    else if(/^\/api\/clubs\/\d+\/rounds\/\d+\/sessions/.test(url))result={items:structuredClone(authOptions.clubNotes||[]),next_before:null};
    else if(/^\/api\/clubs\/\d+\/rounds\/\d+$/.test(url))result=structuredClone(clubInfo.rounds.find(r=>r.id===Number(url.split('/')[5])));
    else if(/^\/api\/clubs\/\d+\/rounds$/.test(url))result={id:2};
    else if(/^\/api\/clubs\/\d+\/membership$/.test(url)){const entry=clubList.find(c=>c.id===Number(url.split('/')[3]));if(entry)entry.status=body?.action==='accept'?'member':'declined';result={ok:true};}
    else if(/^\/api\/clubs\/\d+\/(members|archive)$/.test(url))result={ok:true};
    else if(url.startsWith('/api/social/graph?'))result=structuredClone(authOptions.graphResult||{items:[],friends:[],genres:[],shown_friends:[],limited:false});
    else if(url==='/api/recommendations/summary')result={pending_count:directRecs.filter(i=>i.status==='pending').length};
    else if(url==='/api/recommendations'&&options.method==='POST')result={id:1};
    else if(/^\/api\/recommendations\/\d+\/respond$/.test(url)){
      const item=directRecs.find(r=>r.id===Number(url.split('/')[3]));
      if(body.action==='decline'){item.status='declined';item.reason=body.reason;result={status:'declined'};}
      else if(body.action==='seen')result={status:'pending-session',work_id:1};
      else{item.status='want';result={status:'want',work_id:1};}
    }
    else if(url==='/api/recommendations'||url.startsWith('/api/recommendations?'))result={items:structuredClone(directRecs),pending_count:directRecs.filter(i=>i.status==='pending').length,next_before:null};
    else if(url==='/api/users')result=[];
    else if(url==='/api/admin/media/summary')result={pending_count:mediaReviews.filter(item=>item.reviewed_at==null).length};
    else if(url.startsWith('/api/admin/media?'))result={pending_count:mediaReviews.filter(item=>item.reviewed_at==null).length,items:mediaReviews.filter(item=>url.endsWith('all')||item.reviewed_at==null)};
    else if(url.startsWith('/api/admin/media/')){
      const item=mediaReviews.find(item=>url.endsWith('/'+item.id));
      if(body){item.reviewed_at=1700000001;Object.assign(item.work,body.metadata);result={ok:true};}
      else result={owner:item.owner,work:item.work,revision:'revision-inicial',kind_locked:true,reviewed:item.reviewed_at!=null};
    }
    else if(url==='/api/connections/summary')result={unread_count:social.unread_count};
    else if(url==='/api/connections')result=structuredClone(social);
    else if(url.startsWith('/api/profiles?code='))result={profile:foundProfile,relationship:authOptions.relationship||'none'};
    else if(url.startsWith('/api/profiles/')&&url.endsWith('/add')){
      const shared=authOptions.sharedProfile;const original=shared.works.find(w=>w.id===Number(url.split('/').at(-2)));
      const id=Math.max(...state.works.map(w=>w.id))+1;state.works.push({...original,id,status:'quero-assistir',lists:'',rating:null,review:''});result={work_id:id,already_exists:false};
    }
    else if(url.startsWith('/api/profiles/')&&url.endsWith('/reveal')){
      if(authOptions.revealError)return {ok:false,status:403,json:async()=>({error:authOptions.revealError})};
      result={id:Number(url.split('/').at(-2)),comment:authOptions.revealedComment||'Comentário revelado'};
    }
    else if(url.startsWith('/api/profiles/')){
      if(authOptions.sharedError)return {ok:false,status:403,json:async()=>({error:authOptions.sharedError})};
      result=authOptions.sharedProfile||{profile:foundProfile,works:[],sessions:[],recommendations:[]};
    }
    else if(url==='/api/connections/requests'){social.outgoing.push({id:99,profile:foundProfile});result={id:99,status:'pending'};}
    else if(url.startsWith('/api/connections/requests/')){
      const id=Number(url.split('/').at(-1));const item=social.incoming.find(item=>item.id===id);
      if(body.action==='accept'&&item)social.friends.push(item.profile);
      social.incoming=social.incoming.filter(item=>item.id!==id);social.outgoing=social.outgoing.filter(item=>item.id!==id);result={ok:true};
    }
    else if(url==='/api/connections/notifications/read'){social.unread_count=0;social.notifications.forEach(note=>note.read=true);result={ok:true};}
    else if(url==='/api/connections/friends'){social.friends=social.friends.filter(profile=>profile.profile_code!==body.code);result={ok:true};}
    else if(url==='/api/connections/following'){social.following=social.following.filter(profile=>profile.profile_code!==body.code);result={ok:true};}
    else if(url==='/api/connections/followers'){social.followers=social.followers.filter(profile=>profile.profile_code!==body.code);result={ok:true};}
    else if(url==='/api/settings'){if(body)Object.assign(settings,body);result={tmdb_configured:!!settings.tmdb_token,igdb_configured:!!(settings.igdb_client_id&&settings.igdb_client_secret)};}
    else if(url==='/api/state')result=structuredClone(state);
    else if(url==='/api/tags'){
      const catalog=body.type==='list'?state.lists:state.categories;
      let name=catalog.find(x=>normalize(x)===normalize(body.name));
      if(!name){name=body.name.trim();catalog.push(name);}
      result={name,type:body.type};
    }else if(url==='/api/lists/members'){
      for(const w of state.works){const tags=w.lists.split(',').map(x=>x.trim()).filter(x=>x&&x!==body.name);if(body.work_ids.includes(w.id))tags.push(body.name);w.lists=tags.join(', ');}
      result={ok:true};
    }else if(url==='/api/lists/member'||url==='/api/lists'){
      for(const w of state.works){if(url==='/api/lists'||w.id===body.work_id){const names=w.lists.split(',').map(x=>x.trim()).filter(x=>x&&x!==body.name);if(options.method==='POST')names.push(body.name);w.lists=names.join(', ');}}
      if(options.method==='POST'&&!state.lists.includes(body.name))state.lists.push(body.name);
      if(url==='/api/lists')state.lists=state.lists.filter(n=>n!==body.name);result={ok:true};
    }else if(url==='/api/works'){
      const id=Math.max(...state.works.map(w=>w.id))+1;state.works.push({...body,id,status:'quero-assistir',progress:0});result={id};
    }else if(url==='/api/sessions'){if(body.recommendation_id){const rec=directRecs.find(r=>r.id===body.recommendation_id);if(rec)rec.status='seen';}const id=state.sessions.length+1;state.sessions.push({...body,id,work_id:Number(body.work_id),rating:body.rating===''?null:Number(body.rating)});state.works.find(w=>w.id===Number(body.work_id)).status=body.status;result={id};}
    else if(url.startsWith('/api/sessions/')){const id=Number(url.split('/').at(-1));Object.assign(state.sessions.find(session=>session.id===id),body,{work_id:Number(body.work_id),rating:body.rating===''?null:Number(body.rating)});result={id};}
    else if(url==='/api/search?q=Interestelar&kind=filme')result=[{title:'Interestelar',kind:'filme',source:'tmdb',source_id:'157336',remote_cover:'https://image.tmdb.org/t/p/w500/example.jpg'}];
    else if(url.startsWith('/api/catalog?'))result={genres:'Ficção científica',remote_cover:'https://image.tmdb.org/t/p/w500/example.jpg'};
    else throw new Error('Requête inattendue: '+url);
    return {ok:true,json:async()=>result};
  };
  win.eval(fs.readFileSync(path.join(root,'static/auth.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'static/clubs.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'static/app.js'),'utf8'));
  await until(()=>win.document.querySelector('#page h1'));
  const $=s=>win.document.querySelector(s);
  const input=(s,value)=>{$(s).value=value;$(s).dispatchEvent(new win.Event('input',{bubbles:true}));};
  const submit=s=>$(s).dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));
  return {dom,win,state,requests,$,input,submit};
}

test('usuário altera nome de exibição e a identificação é atualizada sem mudar login ou código',async t=>{
  const x=await setup('configuracoes',[],{role:'user'});t.after(()=>x.dom.window.close());assert.ok(x.$('#display-name-form'));
  x.input('#f-display_name','Henrique');x.submit('#display-name-form');await until(()=>x.$('#account-controls').textContent.includes('Henrique'));
  const sent=x.requests.find(request=>request.url==='/api/account/profile');assert.equal(sent.method,'PUT');assert.deepEqual(sent.body,{display_name:'Henrique'});
  assert.equal(x.$('#f-display_name').value,'Henrique');assert.match(x.$('.settings-panel').textContent,/admin/);
});

test('feed mostra atividade e opinião dos amigos e carrega mais sem misturar listas',async t=>{
  const actor={display_name:'Amigo',profile_code:'JKLMNPQR',avatar_url:''},media=work(1,'Filme do amigo','','');
  const first={event_key:'work:1',occurred_at:1700000000000,kind:'work',actor,work:media,status:'quero-assistir',session:null};
  const second={event_key:'session:1',occurred_at:1700000001000,kind:'session',actor,work:media,status:'concluido',session:{id:1,work_id:1,date:'2026-12-08',comment:'Adorei este filme',rating:5,contains_spoiler:false,spoiler_hidden:false}};
  const x=await setup('feed',[],{feedPages:[{items:[first],next_cursor:'pagina2'},{items:[second],next_cursor:null}]});t.after(()=>x.dom.window.close());await until(()=>x.$('.feed-event'));
  assert.match(x.$('#feed-items').textContent,/Amigo quer assistir/);assert.equal(x.$('#more-feed').hidden,false);x.$('#more-feed').click();await until(()=>x.win.document.querySelectorAll('.feed-event').length===2);
  assert.match(x.$('#feed-items').textContent,/Amigo assistiu/);assert.match(x.$('#feed-items').textContent,/Adorei este filme/);assert.equal(x.$('#more-feed').hidden,true);assert.doesNotMatch(x.$('#feed-items').textContent,/Favoritos|Rever/);
  assert.ok(x.requests.some(request=>request.url==='/api/feed?cursor=pagina2'));x.$('#refresh-feed').click();await until(()=>x.win.document.querySelectorAll('.feed-event').length===1);
});

test('feed mantém spoiler oculto até escolha explícita e escapa conteúdo de opiniões',async t=>{
  const item={event_key:'session:7',occurred_at:1700000000000,kind:'session',actor:{display_name:'<img src=x>',profile_code:'JKLMNPQR'},work:{...work(1,'Livro','',''),kind:'livro'},status:'assistindo',session:{id:7,work_id:1,date:'2026-12-08',contains_spoiler:true,spoiler_hidden:true,comment:null}};
  const x=await setup('feed',[],{feedPages:[{items:[item],next_cursor:null}],revealedComment:'Final secreto <script>alert(1)</script>'});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-reveal-spoiler]'));
  assert.match(x.$('#feed-items').textContent,/está lendo/);assert.equal(x.$('#feed-items img[src=x]'),null);assert.doesNotMatch(x.$('#feed-items').textContent,/Final secreto/);
  x.$('[data-reveal-spoiler]').click();await until(()=>x.$('[data-hide-spoiler]'));assert.match(x.$('#feed-items').textContent,/Final secreto/);assert.equal(x.$('#feed-items script'),null);assert.equal(x.$('#modal').open,false);
  x.$('[data-hide-spoiler]').click();assert.doesNotMatch(x.$('#feed-items').textContent,/Final secreto/);
});

test('feed vazio orienta a encontrar amigos',async t=>{
  const x=await setup('feed');t.after(()=>x.dom.window.close());await until(()=>x.$('#feed-items .empty'));assert.match(x.$('#feed-items').textContent,/Encontrar amigos/);assert.equal(x.$('#more-feed').hidden,true);
});

test('usuário padrão pode preparar, salvar e remover a própria foto na conta',async t=>{
  const x=await setup('configuracoes',[],{role:'user'});t.after(()=>x.dom.window.close());assert.ok(x.$('#profile-photo-form'));assert.equal(x.$('#remove-profile-photo').disabled,true);
  const png=fs.readFileSync(path.join(root,'static/icons/icon-192.png'));let crop;
  x.win.URL.createObjectURL=()=> 'blob:foto';x.win.URL.revokeObjectURL=()=>{};
  x.win.Image=class{constructor(){this.naturalWidth=640;this.naturalHeight=480;}set src(value){x.win.queueMicrotask(()=>this.onload());}};
  x.win.HTMLCanvasElement.prototype.getContext=()=>({drawImage:(...args)=>crop=args});
  x.win.HTMLCanvasElement.prototype.toBlob=function(callback){assert.equal(this.width,256);assert.equal(this.height,256);callback(new x.win.Blob([png],{type:'image/png'}));};
  Object.defineProperty(x.$('#profile-photo-file'),'files',{value:[new x.win.File([png],'foto.png',{type:'image/png'})]});x.submit('#profile-photo-form');
  await until(()=>x.requests.some(request=>request.url==='/api/account/avatar'));
  const sent=x.requests.find(request=>request.url==='/api/account/avatar');assert.equal(sent.method,'POST');assert.equal(sent.body.data,png.toString('base64'));assert.deepEqual(crop.slice(1),[80,0,480,480,0,0,256,256]);
  await until(()=>x.$('.profile-photo-panel img'));assert.equal(x.$('#remove-profile-photo').disabled,false);assert.match(x.$('#account-controls img').getAttribute('src'),/api\/avatars/);
  x.$('#remove-profile-photo').click();await until(()=>!x.$('.profile-photo-panel img'));assert.equal(x.$('#remove-profile-photo').disabled,true);
});

test('fotos aparecem em amigos, pedidos e no perfil compartilhado',async t=>{
  const person={display_name:'Amigo',profile_code:'JKLMNPQR',avatar_url:'/api/avatars/JKLMNPQR?v=foto'};
  const x=await setup('conexoes',[],{connections:{friends:[person],incoming:[{id:1,profile:person}]},sharedProfile:{profile:person,works:[],sessions:[],recommendations:[]}});t.after(()=>x.dom.window.close());await until(()=>x.$('#connections-overview .profile-avatar'));
  assert.equal(x.win.document.querySelectorAll('#connections-overview img.profile-avatar').length,2);x.$('.profile-link').click();await until(()=>x.$('#page img.profile-avatar-large'));assert.equal(x.$('#page img.profile-avatar-large').getAttribute('src'),person.avatar_url);
});

test('admin recebe aviso de novo cadastro e completa a ficha na biblioteca do autor',async t=>{
  const item={id:17,title:'Cadastro incompleto',kind:'livro',year:null,created_at:1700000000,reviewed_at:null,owner:{display_name:'Autor',profile_code:'JKLMNPQR'},work:{...work(17,'Cadastro incompleto','',''),kind:'livro',year:null,creator:'',synopsis:'',source:'',source_id:''}};
  const x=await setup('cadastros',[],{mediaReviews:[item]});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-review-media]'));
  assert.equal(x.$('#media-reviews-nav').hidden,false);assert.equal(x.$('#media-review-badge').textContent,'1');assert.equal(x.$('#media-review-badge').hidden,false);
  x.$('[data-review-media]').click();await until(()=>x.$('#admin-media-form'));
  assert.equal(x.$('#f-kind').disabled,true);assert.equal(x.$('#admin-media-form [name=status]'),null);assert.equal(x.$('#admin-media-form [name=lists]'),null);assert.equal(x.$('#admin-media-form [name=rating]'),null);assert.equal(x.$('#admin-media-form [name=comment]'),null);
  x.input('#f-year','2021');x.input('#f-creator','Nome do autor');x.input('#f-synopsis','Sinopse adicionada');x.submit('#admin-media-form');await until(()=>!x.$('#modal').open);
  const saved=x.requests.find(request=>request.url==='/api/admin/media/JKLMNPQR/17'&&request.method==='PUT');assert.equal(saved.body.revision,'revision-inicial');assert.equal(saved.body.metadata.creator,'Nome do autor');assert.equal(saved.body.metadata.year,'2021');assert.ok(!('status' in saved.body.metadata));
  await until(()=>x.$('#media-review-badge').hidden);assert.ok(!x.requests.some(request=>request.url==='/api/works/17'));assert.equal(x.state.works[0].title,'Filme de ação');
  x.$('#media-review-status').value='all';x.$('#media-review-status').dispatchEvent(new x.win.Event('change'));await until(()=>x.$('[data-review-media]'));assert.match(x.$('#media-review-queue').textContent,/Revisado/);
});

test('usuário padrão não vê Cadastros nem consulta a API administrativa ao forçar a rota',async t=>{
  const x=await setup('cadastros',[],{role:'user'});t.after(()=>x.dom.window.close());assert.equal(x.$('#media-reviews-nav').hidden,true);assert.ok(x.$('#password-form'));assert.ok(!x.requests.some(request=>request.url.startsWith('/api/admin/')));
});

test('sessão permite marcar spoiler, exibe o aviso no diário e mantém a marcação na edição',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('[data-work="1"]').click();x.$('#log-work').click();
  assert.equal(x.$('[name=contains_spoiler]').checked,false);x.$('[name=contains_spoiler]').checked=true;x.input('#f-comment','Revelação do final');x.submit('#session-form');await until(()=>!x.$('#modal').open);
  assert.equal(x.requests.find(request=>request.url==='/api/sessions').body.contains_spoiler,true);
  x.$('[data-work="1"]').click();assert.match(x.$('#modal-body').textContent,/Contém spoiler/);x.$('[data-edit-session="1"]').click();assert.equal(x.$('[name=contains_spoiler]').checked,true);
  x.$('[name=contains_spoiler]').checked=false;x.submit('#session-form');await until(()=>x.requests.some(request=>request.url==='/api/sessions/1'));
  assert.equal(x.requests.find(request=>request.url==='/api/sessions/1').body.contains_spoiler,false);
});

test('perfil oferece todos os tipos e seus comentários, mantendo apenas recomendados como lista',async t=>{
  const works=['filme','serie','anime','livro','jogo','musica','album'].map((kind,i)=>({...work(i+1,'Obra '+kind,'Ação',''),kind}));
  const sharedProfile={profile:{display_name:'Amigo',profile_code:'JKLMNPQR'},works,recommendations:[works[6]],sessions:works.map(work=>({id:work.id,work_id:work.id,date:'2026-12-08',season:1,episode_start:1,episode_end:3,comment:'Comentário '+work.kind,rating:4}))};
  const x=await setup('perfil/JKLMNPQR',[],{sharedProfile});t.after(()=>x.dom.window.close());await until(()=>x.$('#profile-kind'));
  for(const work of works){x.$('#profile-kind').value=work.kind;x.$('#profile-kind').dispatchEvent(new x.win.Event('change'));assert.equal(x.win.document.querySelectorAll('[data-shared-work]').length,1);x.$('[data-shared-work]').click();assert.match(x.$('#modal-body').textContent,new RegExp('Comentário '+work.kind));x.$('#close-modal').click();}
  assert.equal(x.win.document.querySelectorAll('#page .tabs button').length,2);assert.doesNotMatch(x.$('#page').textContent,/Favoritos|Rever/);
});

test('comentário com spoiler só entra na tela depois de revelar e pode ser ocultado novamente',async t=>{
  const sharedProfile={profile:{display_name:'Amigo',profile_code:'JKLMNPQR'},works:[work(1,'Obra','','')],recommendations:[],sessions:[{id:7,work_id:1,date:'2026-12-08',contains_spoiler:true,spoiler_hidden:true,comment:null},{id:8,work_id:1,date:'2026-12-08',contains_spoiler:true,spoiler_hidden:false,comment:'Já conhecido'}]};
  const secret='O final <img src=x onerror=alert(1)>';
  const x=await setup('perfil/JKLMNPQR',[],{sharedProfile,revealedComment:secret});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-shared-work]'));x.$('[data-shared-work]').click();
  assert.match(x.$('#modal-body').textContent,/Já conhecido/);assert.doesNotMatch(x.$('#modal-body').textContent,/O final/);assert.ok(!x.requests.some(request=>request.url.endsWith('/reveal')));
  x.$('[data-reveal-spoiler]').click();await until(()=>x.$('[data-hide-spoiler]'));assert.match(x.$('#modal-body').textContent,/O final/);assert.equal(x.$('#modal-body img'),null);
  assert.ok(x.requests.some(request=>request.url==='/api/profiles/JKLMNPQR/sessions/7/reveal'&&request.method==='POST'));
  x.$('[data-hide-spoiler]').click();assert.doesNotMatch(x.$('#modal-body').textContent,/O final/);assert.ok(x.$('[data-reveal-spoiler]'));
  x.$('#close-modal').click();x.$('[data-shared-work]').click();assert.doesNotMatch(x.$('#modal-body').textContent,/O final/);
});

test('falha de permissão ao revelar mantém o spoiler oculto',async t=>{
  const sharedProfile={profile:{display_name:'Amigo',profile_code:'JKLMNPQR'},works:[work(1,'Obra','','')],recommendations:[],sessions:[{id:7,work_id:1,date:'2026-12-08',contains_spoiler:true,spoiler_hidden:true,comment:null}]};
  const x=await setup('perfil/JKLMNPQR',[],{sharedProfile,revealError:'Amizade removida.'});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-shared-work]'));x.$('[data-shared-work]').click();x.$('[data-reveal-spoiler]').click();await until(()=>x.$('#toast').textContent==='Amizade removida.');assert.equal(x.$('[data-hide-spoiler]'),null);assert.ok(x.$('[data-reveal-spoiler]'));
});

test('perfil seguido mostra filmes e comentários corretos com IDs iguais aos da própria biblioteca',async t=>{
  const profile={display_name:'Conexão',profile_code:'JKLMNPQR'};
  const film={...work(1,'Filme da conexão','Ação','','concluido'),synopsis:'Sinopse da conexão'};
  const sharedProfile={profile,works:[film],recommendations:[film,{...work(8,'Livro recomendado','',''),kind:'livro'}],sessions:[{id:1,work_id:1,date:'2026-12-08',rating:4,status:'concluido',comment:'Comentário da conexão <img src=x onerror=alert(1)>'}]};
  const x=await setup('conexoes',[],{role:'user',connections:{friends:[profile]},sharedProfile,sessions:[{id:1,work_id:1,date:'2026-12-08',rating:1,comment:'Comentário só meu'}]});t.after(()=>x.dom.window.close());
  await until(()=>x.$('.profile-link'));x.$('.profile-link').click();await until(()=>x.$('#profile-works'));
  assert.equal(x.$('#add-work').hidden,true);assert.match(x.$('#shared-collection').textContent,/Filme da conexão/);assert.match(x.$('#shared-collection .rating').textContent,/4\/5/);
  assert.equal(x.$('#page [data-work]'),null);assert.equal(x.$('#page [data-recommend]'),null);assert.doesNotMatch(x.$('#page').textContent,/Favoritos|Rever/);
  x.$('[data-shared-work="1"]').click();assert.match(x.$('#modal-body').textContent,/Comentário da conexão/);assert.doesNotMatch(x.$('#modal-body').textContent,/Comentário só meu/);assert.equal(x.$('#modal-body img'),null);assert.equal(x.$('#modal-body [data-edit-session]'),null);assert.equal(x.$('#log-work'),null);
  x.$('#close-modal').click();x.$('#profile-recommendations').click();assert.match(x.$('#shared-collection').textContent,/Livro recomendado/);
  x.input('#profile-filter','Livro');assert.equal(x.win.document.querySelectorAll('[data-shared-work]').length,1);
  x.win.location.hash='biblioteca';await until(()=>x.$('#collection'));assert.equal(x.$('#add-work').hidden,false);assert.match(x.$('#collection').textContent,/Filme de ação/);
});

test('busca permite abrir perfil apenas de quem já é seguido e acesso negado mostra mensagem',async t=>{
  const x=await setup('conexoes',[],{relationship:'friend',sharedError:'Seu acesso a este perfil foi removido.'});t.after(()=>x.dom.window.close());
  x.input('#profile-search-code','JKLM-NPQR');x.submit('#profile-search-form');await until(()=>x.$('#profile-result .profile-link'));
  x.$('#profile-result .profile-link').click();await until(()=>x.$('#page h1').textContent==='Perfil indisponível');
  assert.equal(x.$('#shared-collection'),null);assert.match(x.$('#page').textContent,/acesso.*removido/);
});

test('perfil vazio mantém somente as abas Filmes e Recomendados por mim',async t=>{
  const x=await setup('perfil/JKLMNPQR');t.after(()=>x.dom.window.close());await until(()=>x.$('#profile-works'));
  assert.equal(x.win.document.querySelectorAll('#page .tabs button').length,2);assert.match(x.$('#shared-collection').textContent,/Nenhuma obra/);
  x.$('#profile-recommendations').click();assert.match(x.$('#shared-collection').textContent,/Nenhuma recomendação/);
});

test('usuário padrão encontra perfil e envia pedido sem criar amizade antes do aceite',async t=>{
  const x=await setup('conexoes',[],{role:'user'});t.after(()=>x.dom.window.close());await until(()=>x.$('#my-profile-code')?.value==='ABCD-EFGH');
  x.input('#profile-search-code','JKLM-NPQR');x.submit('#profile-search-form');await until(()=>x.$('#request-connection'));
  assert.match(x.$('#profile-result').textContent,/Amigo/);assert.equal(x.$('#request-connection').textContent,'Adicionar amigo');x.$('#request-connection').click();await until(()=>x.$('#profile-result').textContent.includes('Pedido de amizade enviado'));
  assert.ok(x.requests.some(request=>request.url==='/api/connections/requests'&&request.body.code==='JKLMNPQR'));
  await until(()=>x.$('[data-connection-action="cancel"]'));
  assert.match(x.$('#connections-overview').textContent,/Amigos \(0\)/);assert.ok(!x.requests.some(request=>request.url==='/api/users'||request.url==='/api/settings'));
  x.$('[data-connection-action="cancel"]').click();await until(()=>!x.$('[data-connection-action="cancel"]'));
});

test('pedidos recebidos podem ser aceitos e notificações marcadas como lidas',async t=>{
  const profile={display_name:'Amigo',profile_code:'JKLMNPQR'};
  const x=await setup('conexoes',[],{connections:{incoming:[{id:4,profile}],unread_count:1,notifications:[{id:1,kind:'request',request_status:'pending',profile,created_at:1700000000,read:false}]}});t.after(()=>x.dom.window.close());
  await until(()=>x.$('[data-connection-action="accept"]'));assert.equal(x.$('#connections-badge').hidden,false);assert.equal(x.$('#connections-badge').textContent,'1');
  x.$('[data-connection-action="accept"]').click();await until(()=>x.$('[data-remove-connection="friends"]'));
  assert.equal(x.$('.profile-link').getAttribute('href'),'#perfil/JKLMNPQR');
  assert.doesNotMatch(x.$('#page').textContent,/Seguidores|Seguidos|seguir você|Deixar de seguir/);
  assert.ok(x.requests.some(request=>request.url==='/api/connections/requests/4'&&request.body.action==='accept'));
  x.$('#read-connections').click();await until(()=>x.$('#connections-badge').hidden);assert.match(x.$('#connections-overview').textContent,/Amigos \(1\)/);
  x.$('[data-remove-connection="friends"]').click();await until(()=>!x.$('[data-remove-connection="friends"]'));
});

test('amizades permitem recusar, remover amigo e escapam nomes de perfil',async t=>{
  const profile={display_name:'<img src=x onerror=alert(1)>',profile_code:'JKLMNPQR'};
  const x=await setup('conexoes',[],{profile,connections:{incoming:[{id:7,profile}],friends:[profile]}});t.after(()=>x.dom.window.close());
  await until(()=>x.$('[data-connection-action="reject"]'));assert.equal(x.$('#connections-overview img'),null);
  x.$('[data-connection-action="reject"]').click();await until(()=>!x.$('[data-connection-action="reject"]'));
  x.$('[data-remove-connection="friends"]').click();await until(()=>!x.$('[data-remove-connection="friends"]'));
  x.input('#profile-search-code','JKLM-NPQR');x.submit('#profile-search-form');await until(()=>x.$('#request-connection'));assert.equal(x.$('#profile-result img'),null);assert.match(x.$('#profile-result').textContent,/<img/);
});

test('pedido recebido aparece na busca sem oferecer outro pedido de amizade',async t=>{
  const profile={display_name:'Amigo',profile_code:'JKLMNPQR'};
  const x=await setup('conexoes',[],{relationship:'incoming',connections:{incoming:[{id:8,profile}]}});t.after(()=>x.dom.window.close());
  x.input('#profile-search-code','JKLM-NPQR');x.submit('#profile-search-form');await until(()=>x.$('#profile-result').textContent.includes('Pedidos recebidos'));
  assert.equal(x.$('#request-connection'),null);assert.equal(x.$('.profile-link'),null);
  x.$('[data-connection-action="accept"]').click();await until(()=>x.$('.profile-link'));x.$('.profile-link').click();await until(()=>x.$('#profile-works'));
  assert.match(x.$('#page h1').textContent,/Perfil de Amigo/);
});

test('estatísticas da biblioteca acompanham tipo, gênero, busca e status, incluindo as notas',async t=>{
  const sessions=[{id:1,work_id:1,rating:5},{id:2,work_id:2,rating:1},{id:3,work_id:4,rating:3}];
  const x=await setup('biblioteca',[{...work(4,'Série de ação','Ação','','assistindo'),kind:'serie'}],{sessions});t.after(()=>x.dom.window.close());
  const values=()=>Array.from(x.win.document.querySelectorAll('#library-stats .stat strong'),node=>node.textContent);
  const change=(selector,value)=>{x.$(selector).value=value;x.$(selector).dispatchEvent(new x.win.Event('change'));};
  assert.deepEqual(values(),['4','2','1','3']);
  x.$('[data-kind="serie"]').click();assert.deepEqual(values(),['1','1','0','3']);
  x.$('[data-kind=""]').click();change('#filter-category','Ação');assert.deepEqual(values(),['2','1','1','4']);
  change('#filter-status','concluido');assert.deepEqual(values(),['1','0','1','5']);
  change('#filter-status','');x.input('#filter-q','Série');assert.deepEqual(values(),['1','1','0','3']);
  x.input('#filter-q','nenhuma obra');assert.deepEqual(values(),['0','0','0','—']);
  x.input('#filter-q','');change('#filter-category','');assert.deepEqual(values(),['4','2','1','3']);
});

test('categorias sugerem por texto sem acento e ficam como tags removíveis',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());
  x.$('#add-work').click();x.$('#manual-work').click();
  x.input('#tags-genres','aca');
  const suggestion=x.$('#tags-genres-options [data-choice]');assert.equal(suggestion.textContent,'Ação');suggestion.click();
  await until(()=>x.$('input[name=genres]').value==='Ação');
  assert.match(x.$('.tag-chip').textContent,/Ação/);
  x.$('[aria-label="Remover Ação"]').click();assert.equal(x.$('input[name=genres]').value,'');
});

test('criar categoria com + persiste e cadastro não pede listas, nota ou resenha',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('#add-work').click();x.$('#manual-work').click();
  x.input('#tags-genres','Cinema brasileiro');assert.match(x.$('.create-tag').textContent,/Criar Cinema brasileiro/);x.$('.create-tag').click();
  await until(()=>x.$('input[name=genres]').value==='Cinema brasileiro');assert.ok(x.state.categories.includes('Cinema brasileiro'));
  assert.equal(x.$('input[name=lists]'),null);assert.equal(x.$('input[name=rating]'),null);assert.equal(x.$('textarea[name=review]'),null);
});

test('tags permitem escolher com teclado sem enviar a ficha',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('#add-work').click();x.$('#manual-work').click();x.input('#tags-genres','mist');
  const input=x.$('#tags-genres');input.dispatchEvent(new x.win.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));input.dispatchEvent(new x.win.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  await until(()=>x.$('input[name=genres]').value==='Mistério');assert.ok(!x.requests.some(r=>r.url==='/api/works'));
});

test('lista criada na página de listas pode começar vazia e abre sua própria subtela',async t=>{
  const x=await setup('listas');t.after(()=>x.dom.window.close());x.$('#create-list').click();x.input('#f-name','Para sábado');x.submit('#create-list-form');
  await until(()=>x.$('#list-add'));
  assert.equal(x.$('#page h1').textContent,'Para sábado');assert.equal(x.win.location.hash,'#listas/Para%20s%C3%A1bado');assert.ok(x.state.lists.includes('Para sábado'));
  x.$('#add-work').click();x.$('#manual-work').click();x.input('#f-title','Obra da lista');x.submit('#work-form');await until(()=>x.requests.some(r=>r.url==='/api/works'));assert.equal(x.requests.find(r=>r.url==='/api/works').body.lists,'Para sábado');
});

test('abrir uma lista não substitui ou filtra a biblioteca geral',async t=>{
  const x=await setup('listas');t.after(()=>x.dom.window.close());x.$('[data-list="0"]').click();await until(()=>x.$('#list-add'));
  assert.equal(x.$('#page h1').textContent,'Favoritos');assert.equal(x.win.document.querySelectorAll('#list-collection [data-work]').length,1);
  x.win.location.hash='biblioteca';await until(()=>x.$('#collection'));
  assert.equal(x.$('#page h1').textContent,'Sua biblioteca');assert.equal(x.win.document.querySelectorAll('#collection [data-work]').length,3);
});

test('adicionar obras dentro da lista mantém seleção durante buscas e preserva outras listas',async t=>{
  const x=await setup('listas/Favoritos');t.after(()=>x.dom.window.close());x.$('#list-add').click();
  x.input('#member-search','Drama');const checkbox=x.$('#member-options input');assert.equal(checkbox.value,'3');checkbox.click();x.input('#member-search','misteriosa');assert.match(x.$('#member-count').textContent,/2 obras/);x.submit('#members-form');
  await until(()=>x.win.document.querySelectorAll('#list-collection [data-work]').length===2);
  assert.equal(x.state.works[2].lists,'Rever, Favoritos');assert.equal(x.win.location.hash,'#listas/Favoritos');
});

test('filtro de categoria combina com status e Já assistido mantém o valor antigo',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());
  assert.match(x.$('#filter-status').textContent,/Já assistido/);assert.doesNotMatch(x.$('#filter-status').textContent,/Concluído/);
  x.$('#filter-category').value='Ação';x.$('#filter-category').dispatchEvent(new x.win.Event('change'));assert.equal(x.win.document.querySelectorAll('#collection [data-work]').length,1);
  x.$('#filter-status').value='assistindo';x.$('#filter-status').dispatchEvent(new x.win.Event('change'));assert.equal(x.win.document.querySelectorAll('#collection [data-work]').length,0);
  x.$('#filter-status').value='concluido';x.$('#filter-status').dispatchEvent(new x.win.Event('change'));assert.equal(x.win.document.querySelectorAll('#collection [data-work]').length,1);
});

test('salvar obra envia categorias selecionadas, bloqueando texto ainda não escolhido',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('#add-work').click();x.$('#manual-work').click();x.input('#f-title','Minha obra');x.input('#tags-genres','Mistério');x.submit('#work-form');await tick();
  assert.ok(!x.requests.some(r=>r.url==='/api/works'));
  x.$('#tags-genres-options [data-choice]').click();await until(()=>x.$('input[name=genres]').value==='Mistério');x.submit('#work-form');await until(()=>x.requests.some(r=>r.url==='/api/works'));
  assert.equal(x.requests.find(r=>r.url==='/api/works').body.genres,'Mistério');
});

test('sessão usa cinco estrelas, permite zero e mantém resenha somente na sessão',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('[data-work="1"]').click();x.$('#log-work').click();
  assert.equal(x.win.document.querySelectorAll('[data-star]').length,6);
  x.$('[data-star="5"]').click();assert.equal(x.$('input[name=rating]').value,'5');assert.equal(x.win.document.querySelectorAll('[data-star].filled').length,6);
  x.$('[data-star="0"]').click();assert.equal(x.$('input[name=rating]').value,'0');
  x.input('#f-comment','Minha resenha desta sessão');x.submit('#session-form');await until(()=>x.requests.some(r=>r.url==='/api/sessions'));
  const request=x.requests.find(r=>r.url==='/api/sessions');assert.equal(request.body.rating,'0');assert.equal(request.body.comment,'Minha resenha desta sessão');
});

test('estrelas têm teclado e opção sem avaliação distinta de zero',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('[data-work="1"]').click();x.$('#log-work').click();
  x.$('[data-star="3"]').dispatchEvent(new x.win.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));assert.equal(x.$('input[name=rating]').value,'4');
  x.$('[data-clear-rating]').click();assert.equal(x.$('input[name=rating]').value,'');
});

test('importação mostra prévia e solicita salvar a capa no servidor junto da obra',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('#add-work').click();x.input('#search-form input[name=q]','Interestelar');x.submit('#search-form');await until(()=>x.$('[data-result]'));x.$('[data-result]').click();await until(()=>x.$('.cover-preview'));
  assert.match(x.$('.cover-preview').src,/image.tmdb.org/);assert.equal(x.$('input[name=lists]'),null);x.submit('#work-form');await until(()=>x.requests.some(r=>r.url==='/api/works'));
  const request=x.requests.find(r=>r.url==='/api/works');assert.equal(request.body.fetch_cover,true);assert.match(request.body.remote_cover,/example.jpg/);assert.equal(request.body.rating,undefined);assert.equal(request.body.review,undefined);
});

test('remover uma obra da lista não apaga a obra e excluir a lista preserva a biblioteca',async t=>{
  const x=await setup('listas/Favoritos');t.after(()=>x.dom.window.close());
  assert.ok(x.$('[data-remove-member="1"]'));x.$('[data-remove-member="1"]').click();
  await until(()=>!x.$('#list-collection [data-work]'));
  assert.equal(x.state.works.length,3);assert.equal(x.state.works[0].lists,'');assert.ok(x.state.lists.includes('Favoritos'));
  x.$('#list-delete').click();await until(()=>x.win.location.hash==='#listas');
  assert.equal(x.state.works.length,3);assert.deepEqual(x.state.lists,['Rever']);assert.equal(x.$('#page h1').textContent,'Minhas listas');
});

test('cancelar exclusão da lista não envia a solicitação',async t=>{
  const x=await setup('listas/Favoritos');t.after(()=>x.dom.window.close());x.win.confirm=()=>false;x.$('#list-delete').click();await tick();
  assert.ok(!x.requests.some(r=>r.url==='/api/lists'));assert.ok(x.state.lists.includes('Favoritos'));
});

test('cadastro não mostra status e sessão salva e exibe o status escolhido',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('#add-work').click();x.$('#manual-work').click();assert.equal(x.$('#f-status'),null);assert.equal(x.$('#work-form select[name=status]'),null);
  x.$('#close-modal').click();x.$('[data-work="1"]').click();x.$('#log-work').click();
  x.$('#session-status').value='pausado';x.input('#f-comment','Parei por enquanto');x.submit('#session-form');await until(()=>x.requests.some(r=>r.url==='/api/sessions'));await until(()=>!x.$('#modal').open);
  assert.equal(x.state.works[0].status,'pausado');assert.equal(x.state.sessions[0].status,'pausado');
  x.$('[data-work="1"]').click();assert.match(x.$('.session-status').textContent,/Pausado/);
});

test('série continua após o último episódio e envia o intervalo até onde assisti',async t=>{
  const x=await setup('biblioteca',[{...work(4,'Série','',''),kind:'serie',total_episodes:30}]);t.after(()=>x.dom.window.close());
  x.$('[data-work="4"]').click();x.$('#log-work').click();
  assert.equal(x.$('#f-episode_start').value,'1');x.input('#f-episode_end','5');x.submit('#session-form');await until(()=>!x.$('#modal').open);
  x.$('[data-work="4"]').click();x.$('#log-work').click();
  assert.equal(x.$('#f-episode_start').value,'6');assert.equal(x.$('#f-episode_end').value,'6');
  x.input('#f-episode_end','10');x.submit('#session-form');await until(()=>x.state.sessions.length===2);
  const saved=x.requests.filter(r=>r.url==='/api/sessions').at(-1).body;
  assert.equal(saved.episode_start,'6');assert.equal(saved.episode_end,'10');
  await until(()=>!x.$('#modal').open);x.$('[data-work="4"]').click();x.$('[data-edit-session="1"]').click();
  assert.equal(x.$('#f-episode_start').value,'1');assert.equal(x.$('#f-episode_end').value,'5');
});

test('continuação respeita temporada e obra, e permite reassistir do início',async t=>{
  const x=await setup('biblioteca',[{...work(4,'Série','',''),kind:'serie'},{...work(5,'Anime','',''),kind:'anime'}]);t.after(()=>x.dom.window.close());
  x.state.sessions.push({id:1,work_id:4,season:2,episode_start:1,episode_end:5,date:'2026-01-01',rewatch:false,status_order:1});
  x.state.sessions.push({id:2,work_id:4,season:2,episode_start:1,episode_end:2,date:'2026-01-02',rewatch:true,status_order:2});
  x.$('[data-work="1"]').click();x.$('#log-work').click();x.submit('#session-form');await until(()=>!x.$('#modal').open);
  x.$('[data-work="4"]').click();x.$('#log-work').click();
  assert.equal(x.$('#f-season').value,'2');assert.equal(x.$('#f-episode_start').value,'6');
  x.input('#f-season','3');assert.equal(x.$('#f-episode_start').value,'1');
  x.input('#f-season','2');assert.equal(x.$('#f-episode_start').value,'6');
  x.$('[name=rewatch]').checked=true;x.$('[name=rewatch]').dispatchEvent(new x.win.Event('change'));assert.equal(x.$('#f-episode_start').value,'1');
  x.$('[name=rewatch]').checked=false;x.$('[name=rewatch]').dispatchEvent(new x.win.Event('change'));assert.equal(x.$('#f-episode_start').value,'6');
  x.$('#session-work').value='5';x.$('#session-work').dispatchEvent(new x.win.Event('change'));assert.equal(x.$('#f-season').value,'1');assert.equal(x.$('#f-episode_start').value,'1');
});

test('trocar a obra da sessão seleciona o status atual da nova obra',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('[data-work="1"]').click();x.$('#log-work').click();
  assert.equal(x.$('#session-status').value,'concluido');x.$('#session-work').value='2';x.$('#session-work').dispatchEvent(new x.win.Event('change'));assert.equal(x.$('#session-status').value,'assistindo');
});

test('livro pode ser cadastrado com autor, ISBN e páginas sem campos de episódios',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('#add-work').click();x.$('#manual-work').click();
  x.$('#f-kind').value='livro';x.$('#f-kind').dispatchEvent(new x.win.Event('change'));
  assert.equal(x.$('#f-total_episodes').disabled,true);assert.equal(x.$('#f-total_pages').disabled,false);assert.equal(x.$('#f-year').min,'1');
  x.input('#f-title','Livro');x.input('#f-creator','Autora');x.input('#f-total_pages','200');x.input('#f-isbn','9781234567890');x.submit('#work-form');await until(()=>x.requests.some(r=>r.url==='/api/works'));
  const body=x.requests.find(r=>r.url==='/api/works').body;assert.equal(body.kind,'livro');assert.equal(body.creator,'Autora');assert.equal(body.total_pages,'200');assert.equal(body.total_episodes,undefined);
});

test('sessão de livro registra páginas e estrelas e mostra status de leitura',async t=>{
  const book={...work(4,'Livro','Drama',''),kind:'livro',creator:'Autora',total_pages:200};
  const x=await setup('biblioteca',[book]);t.after(()=>x.dom.window.close());x.$('[data-work="4"]').click();x.$('#log-work').click();
  assert.equal(x.$('#episode-fields').hidden,true);assert.equal(x.$('#unit-fields').hidden,false);assert.match(x.$('#session-status').textContent,/Quero ler/);
  x.input('#f-unit_start','1');x.input('#f-unit_end','20');x.$('[data-star="4"]').click();x.$('#session-status').value='assistindo';x.submit('#session-form');await until(()=>x.requests.some(r=>r.url==='/api/sessions'));
  const body=x.requests.find(r=>r.url==='/api/sessions').body;assert.equal(body.unit_end,'20');assert.equal(body.rating,'4');assert.equal(body.episode_end,undefined);
});

test('jogo registra minutos e status Zerado sem páginas ou episódios',async t=>{
  const game={...work(4,'Jogo','RPG',''),kind:'jogo',platform:'PC'};
  const x=await setup('biblioteca',[game]);t.after(()=>x.dom.window.close());x.$('[data-work="4"]').click();x.$('#log-work').click();
  assert.equal(x.$('#unit-fields').hidden,true);assert.match(x.$('#session-status').textContent,/Zerado/);x.input('#f-duration_minutes','90');x.submit('#session-form');await until(()=>x.requests.some(r=>r.url==='/api/sessions'));
  assert.equal(x.requests.find(r=>r.url==='/api/sessions').body.duration_minutes,'90');
});

test('álbum completo preenche faixas e tempo; música e álbum têm filtros próprios',async t=>{
  const album={...work(4,'Disco','Rock','Favoritos'),kind:'album',total_tracks:4,duration_seconds:1200,tracklist:'1.1 · Faixa um'};
  const x=await setup('biblioteca',[album]);t.after(()=>x.dom.window.close());assert.ok(x.$('[data-kind="livro"]'));assert.ok(x.$('[data-kind="jogo"]'));assert.ok(x.$('[data-kind="musica"]'));x.$('[data-kind="album"]').click();assert.equal(x.win.document.querySelectorAll('#collection [data-work]').length,1);
  x.$('[data-work="4"]').click();assert.match(x.$('.tracklist').textContent,/Faixa um/);x.$('#log-work').click();x.$('#full-album').click();assert.equal(x.$('#f-unit_start').value,'1');assert.equal(x.$('#f-unit_end').value,'4');assert.equal(x.$('#f-duration_minutes').value,'20');assert.match(x.$('#session-status').textContent,/Já ouvido/);
});

test('configuração IGDB fica na página de configurações e não preenche segredos de volta',async t=>{
  const x=await setup('configuracoes');t.after(()=>x.dom.window.close());await until(()=>x.$('#igdb-form'));
  x.input('#igdb-id','client');x.input('#igdb-secret','private');x.submit('#igdb-form');await until(()=>x.requests.some(r=>r.url==='/api/settings'&&r.body?.igdb_client_secret));await until(()=>x.$('#igdb-secret').value==='');
  assert.equal(x.requests.find(r=>r.body?.igdb_client_secret).body.igdb_client_secret,'private');assert.match(x.$('#igdb-state').textContent,/salvas/);
});

test('atalho do coração recomenda filme em um clique sem abrir a ficha',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());const button=x.$('[data-recommend="1"]');assert.equal(button.getAttribute('aria-pressed'),'false');button.click();
  await until(()=>x.$('[data-recommend="1"]').getAttribute('aria-pressed')==='true');assert.equal(x.$('#modal').open,false);assert.equal(x.state.works[0].lists,'Favoritos, Recomendados por mim');assert.ok(x.state.lists.includes('Recomendados por mim'));
  x.$('[data-recommend="1"]').click();await until(()=>x.$('[data-recommend="1"]').getAttribute('aria-pressed')==='false');assert.equal(x.state.works[0].lists,'Favoritos');
});

test('botão na ficha recomenda e remove preservando a ficha aberta',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('[data-work="2"]').click();x.$('#recommend-work').click();await until(()=>x.$('#recommend-work').getAttribute('aria-pressed')==='true');assert.equal(x.$('#modal').open,true);assert.match(x.$('#recommend-work').textContent,/Recomendado por mim/);
  x.$('#recommend-work').click();await until(()=>x.$('#recommend-work').getAttribute('aria-pressed')==='false');assert.equal(x.state.works[1].lists,'');
});

test('lista de recomendados fica em destaque em Minhas listas e não muda a biblioteca',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('[data-recommend="1"]').click();await until(()=>x.state.lists.includes('Recomendados por mim'));x.win.location.hash='listas';await until(()=>x.$('[data-list="0"]'));assert.match(x.$('[data-list="0"]').textContent,/Recomendados por mim/);x.$('[data-list="0"]').click();await until(()=>x.$('#list-collection'));assert.equal(x.win.document.querySelectorAll('#list-collection [data-work]').length,1);
  x.win.location.hash='biblioteca';await until(()=>x.$('#collection'));assert.equal(x.win.document.querySelectorAll('#collection [data-work]').length,3);
});

test('coração recomenda e remove todos os sete tipos de mídia',async t=>{
  const works=['filme','serie','anime','livro','jogo','musica','album'].map((kind,i)=>({...work(i+4,kind,'',''),kind}));
  const x=await setup('biblioteca',works);t.after(()=>x.dom.window.close());
  for(const w of works){assert.ok(x.$('[data-recommend="'+w.id+'"]'));x.$('[data-recommend="'+w.id+'"]').click();await until(()=>x.$('[data-recommend="'+w.id+'"]').getAttribute('aria-pressed')==='true');x.$('[data-work="'+w.id+'"]').click();assert.ok(x.$('#recommend-work'));assert.match(x.$('#recommend-work').textContent,/Recomendado/);x.$('#recommend-work').click();await until(()=>x.$('[data-recommend="'+w.id+'"]').getAttribute('aria-pressed')==='false');assert.match(x.$('#recommend-work').textContent,/Recomendar/);x.$('#close-modal').click();}
});

test('Intencine aparece na biblioteca e login, e somente música e álbum recebem Beta',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());
  assert.match(x.win.document.title,/Intencine/);assert.match(x.$('.brand').textContent,/Intencine/);assert.match(x.$('footer').textContent,/INTENCINE/);
  for(const kind of ['musica','album'])assert.equal(x.$('[data-kind="'+kind+'"] .beta-badge').textContent,'Beta');
  assert.equal(x.$('[data-kind="serie"] .beta-badge'),null);
  x.$('#add-work').click();assert.match(x.$('[name=kind] option[value=musica]').textContent,/Beta/);assert.match(x.$('[name=kind] option[value=album]').textContent,/Beta/);
  x.$('#manual-work').click();assert.match(x.$('#f-kind option[value=musica]').textContent,/Beta/);assert.match(x.$('#f-kind option[value=album]').textContent,/Beta/);
  x.$('#logout').click();await until(()=>x.$('#login-form'));assert.match(x.$('.login-card .brand').textContent,/Intencine/);
});

test('visitante vê somente login e não carrega a biblioteca',async t=>{
  const x=await setup('biblioteca',[],{anonymous:true});t.after(()=>x.dom.window.close());
  assert.ok(x.$('#login-form'));assert.ok(x.win.document.body.classList.contains('auth-screen'));assert.equal(x.$('#collection'),null);assert.ok(!x.requests.some(r=>r.url==='/api/state'));
  x.input('#f-username','amigo');x.input('#f-password','senha-de-teste');x.submit('#login-form');await until(()=>x.$('#collection'));assert.ok(!x.win.document.body.classList.contains('auth-screen'));assert.ok(x.$('#logout'));
});

test('primeiro acesso solicita código local para criar administrador',async t=>{
  const x=await setup('biblioteca',[],{anonymous:true,setup:true});t.after(()=>x.dom.window.close());
  assert.ok(x.$('#f-code'));assert.match(x.$('#page h1').textContent,/Criar administrador/);x.input('#f-code','codigo-local');x.input('#f-username','dono');x.input('#f-password','senha-de-teste');x.submit('#login-form');await until(()=>x.requests.some(r=>r.url==='/api/auth/setup'));await until(()=>x.$('#collection'));
});

test('usuário padrão tem conta e backup próprios mas não vê configurações das APIs',async t=>{
  const x=await setup('configuracoes',[],{role:'user'});t.after(()=>x.dom.window.close());
  assert.ok(x.$('#password-form'));assert.ok(x.$('#export-data'));assert.equal(x.$('#settings-form'),null);assert.equal(x.$('#igdb-form'),null);assert.equal(x.$('#users-nav').hidden,true);assert.ok(!x.requests.some(r=>r.url==='/api/settings'));
  x.win.location.hash='usuarios';await until(()=>x.$('#password-form'));await tick();assert.ok(!x.requests.some(r=>r.url==='/api/users'));assert.equal(x.$('#new-user-form'),null);
});

test('administrador vê APIs e pode criar conta padrão pela interface',async t=>{
  const x=await setup('usuarios');t.after(()=>x.dom.window.close());assert.equal(x.$('#users-nav').hidden,false);await until(()=>x.$('#new-user-form'));x.input('#f-username','amigo');x.input('#f-password','senha-amigo-teste');assert.equal(x.$('#new-role').value,'user');x.submit('#new-user-form');await until(()=>x.requests.some(r=>r.url==='/api/users'&&r.body));assert.equal(x.requests.find(r=>r.url==='/api/users'&&r.body).body.role,'user');
});

test('sair fecha ficha e remove dados privados da página',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('[data-work="1"]').click();assert.equal(x.$('#modal').open,true);x.$('#logout').click();await until(()=>x.$('#login-form'));assert.equal(x.$('#modal').open,false);assert.equal(x.$('#collection'),null);assert.ok(x.win.document.body.classList.contains('auth-screen'));
});


test('retrospectiva começa na semana e cruza o ano sem misturar tipos de mídia',async t=>{
  const entries=[{id:1,work_id:1,date:'2025-12-29'},{id:2,work_id:4,date:'2026-01-04',season:1,episode_start:1,episode_end:5},{id:3,work_id:1,date:'2026-01-05'},{id:4,work_id:1,date:'2025-12-28'}];
  const x=await setup('estatisticas',[{...work(4,'Série','',''),kind:'serie'}],{sessions:entries});t.after(()=>x.dom.window.close());
  const change=(selector,value)=>{x.$(selector).value=value;x.$(selector).dispatchEvent(new x.win.Event('change'));};
  assert.equal(x.$('#stats-period').value,'week');
  change('#stats-date','2026-01-01');assert.equal(x.win.document.querySelectorAll('.bar-wrap').length,7);assert.equal(x.$('.stat strong').textContent,'2');assert.match(x.$('.bars').getAttribute('aria-label'),/29\/12: 1/);assert.match(x.$('.bars').getAttribute('aria-label'),/04\/01: 1/);
  change('#stats-kind','serie');assert.equal(x.$('.stat strong').textContent,'1');assert.equal(x.win.document.querySelectorAll('.stat strong')[1].textContent,'5');
  change('#stats-kind','filme');assert.equal(x.$('.stat strong').textContent,'1');assert.equal(x.win.document.querySelectorAll('.stat strong')[1].textContent,'0');
  change('#stats-period','all');assert.equal(x.$('.stat strong').textContent,'3');assert.equal(x.$('#stats-date').hidden,true);assert.equal(x.win.document.querySelectorAll('.bar-wrap').length,2);
});

test('mês, ano e tudo filtram totais e gráfico, inclusive fevereiro bissexto e biblioteca vazia',async t=>{
  const entries=[{id:1,work_id:1,date:'2024-02-29'},{id:2,work_id:1,date:'2024-03-01'},{id:3,work_id:1,date:'2025-02-28'}];
  const x=await setup('estatisticas',[],{sessions:entries});t.after(()=>x.dom.window.close());
  const change=(selector,value)=>{x.$(selector).value=value;x.$(selector).dispatchEvent(new x.win.Event('change'));};
  change('#stats-date','2024-02-15');change('#stats-period','month');assert.equal(x.$('.stat strong').textContent,'1');assert.equal(x.win.document.querySelectorAll('.bar-wrap').length,29);
  change('#stats-period','year');assert.equal(x.$('.stat strong').textContent,'2');assert.equal(x.win.document.querySelectorAll('.bar-wrap').length,12);
  change('#stats-period','all');assert.equal(x.$('.stat strong').textContent,'3');
  change('#stats-kind','livro');assert.equal(x.$('.stat strong').textContent,'0');assert.doesNotMatch(x.$('#stats-content').innerHTML,/NaN|Infinity/);
  change('#stats-period','week');assert.equal(x.$('#stats-date').hidden,false);assert.equal(x.win.document.querySelectorAll('.bar-wrap').length,7);
});

 test('feed permite curtir, comentar e excluir sem interpretar HTML',async t=>{
  const item={event_key:'work:1',occurred_at:1700000000000,kind:'work',actor:{display_name:'Amigo',profile_code:'JKLMNPQR'},work:work(1,'Filme','',''),status:'quero-assistir',session:null};
  const x=await setup('feed',[],{feedPages:[{items:[item],next_cursor:null}]});t.after(()=>x.dom.window.close());
  await until(()=>x.$('.feed-like')?.textContent.includes('0'));
  x.$('.feed-like').click();await until(()=>x.$('.feed-like').getAttribute('aria-pressed')==='true');
  x.$('.feed-comments-toggle').click();await until(()=>!x.$('.feed-discussion').hidden&&!x.$('.feed-comment-form button').disabled);
  x.$('.feed-comment-form textarea').value='<img src=x onerror=alert(1)>';
  x.$('.feed-comment-form').dispatchEvent(new x.dom.window.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>x.$('[data-comment="99"]')&&!x.$('.feed-comment-form button').disabled);assert.equal(x.$('.feed-comment-text img'),null);assert.match(x.$('.feed-comment-text').textContent,/<img/);
  x.$('.feed-delete-comment').click();await until(()=>!x.$('[data-comment="99"]'));
  assert.ok(x.requests.some(r=>r.url.endsWith('/work:1/comments')&&r.method==='POST'));
 });
 test('comentário com spoiler no feed exige escolha para revelar',async t=>{
  const item={event_key:'work:1',occurred_at:1700000000000,kind:'work',actor:{display_name:'Amigo',profile_code:'JKLMNPQR'},work:work(1,'Filme','',''),status:'quero-assistir',session:null};
  const x=await setup('feed',[],{feedPages:[{items:[item],next_cursor:null}],feedSocial:{likes:0,liked:false,next_before:null,comments:[{id:7,author:{display_name:'Outro',profile_code:'NPQRSTUV'},text:null,spoiler_hidden:true,can_delete:false}]}});t.after(()=>x.dom.window.close());
  await until(()=>x.$('.feed-reveal'));assert.equal(x.$('.feed-comment-text'),null);
  x.$('.feed-comments-toggle').click();await until(()=>!x.$('.feed-discussion').hidden&&!x.$('.feed-comment-form button').disabled);
  x.$('.feed-reveal').click();await until(()=>x.$('.feed-comment-text'));assert.match(x.$('.feed-comment-text').textContent,/Revelação/);assert.equal(x.$('.feed-comment-text script'),null);
 });

const directRec=()=>({id:10,work:{title:'Indicação de filme',kind:'filme',year:2020,genres:'Ação',synopsis:'Sinopse'},sender:{display_name:'Amigo',profile_code:'JKLMNPQR'},recipient:{display_name:'Eu',profile_code:'ABCDEFGH'},status:'pending',reason:'',created_at:1700000000000});
test('grafo agrupa gêneros, explora relações e envia filtros com limites',async t=>{
 const friend={display_name:'Amigo <script>',profile_code:'JKLMNPQR'};
 const item={friend,work:{id:1,title:'Filme em comum',kind:'filme',year:2020,genres:'Ação'},relation:'want',node_key:'media:0'};
 const x=await setup('grafo',[],{graphResult:{items:[item],friends:[friend],genres:['Ação'],limited:true}});t.after(()=>x.dom.window.close());
 await until(()=>x.$('.social-graph'));assert.match(x.$('#social-graph').textContent,/Limite aplicado/);assert.equal(x.$('#social-graph script'),null);
 const form=x.$('#graph-controls');form.elements.group.value='all';form.elements.group.dispatchEvent(new x.win.Event('change'));
 assert.match(x.$('.graph-node-buttons').textContent,/Filme em comum/);
 x.$('.graph-node-buttons button').click();assert.match(x.$('#graph-selection').textContent,/Filme em comum/);
 form.elements.kind.value='filme';form.elements.friend.value='JKLMNPQR';form.elements.genre.value='Ação';form.elements.limit.value='10';
 form.dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url.includes('limit=10')));
 const request=x.requests.find(r=>r.url.includes('limit=10'));assert.match(request.url,/kind=filme/);assert.match(request.url,/friend=JKLMNPQR/);
});
test('indicação abre destinatário específico e envia a obra da biblioteca',async t=>{
 const x=await setup('biblioteca',[],{connections:{friends:[{display_name:'Amigo',profile_code:'JKLMNPQR'}]}});t.after(()=>x.dom.window.close());
 x.$('[data-work="1"]').click();x.$('#direct-recommend-work').click();await until(()=>x.$('#direct-recommend-form'));
 x.$('#direct-recommend-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));
 await until(()=>x.requests.some(r=>r.url==='/api/recommendations'&&r.method==='POST'));
 assert.deepEqual(x.requests.find(r=>r.url==='/api/recommendations'&&r.method==='POST').body,{work_id:1,code:'JKLMNPQR'});
});
test('recusar indicação exige formulário de motivo e mostra a resposta escapada',async t=>{
 const x=await setup('indicacoes',[],{directRecs:[directRec()]});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-rec-action="decline"]'));
 x.$('[data-rec-action="decline"]').click();assert.equal(x.$('#decline-reason').required,true);
 x.$('#decline-reason').value='Não gosto desse estilo <script>texto</script>';
 x.$('#decline-recommendation').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));
 await until(()=>x.$('[data-direct-recommendation]')?.textContent.includes('Não gosto'));
 assert.equal(x.$('[data-direct-recommendation] script'),null);
 assert.ok(x.requests.some(r=>r.body?.action==='decline'&&r.body.reason.includes('Não gosto')));
});
test('já assisti abre sessão e só envia a indicação com o salvamento da sessão',async t=>{
 const x=await setup('indicacoes',[],{directRecs:[directRec()]});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-rec-action="seen"]'));
 x.$('[data-rec-action="seen"]').click();await until(()=>x.$('#session-form'));
 assert.equal(x.$('#session-work').disabled,true);assert.equal(x.$('#session-status').value,'concluido');
 assert.equal(x.requests.filter(r=>r.url==='/api/sessions').length,0);
 x.$('#session-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));
 await until(()=>x.requests.some(r=>r.url==='/api/sessions'));
 const request=x.requests.find(r=>r.url==='/api/sessions');assert.equal(request.body.recommendation_id,10);assert.equal(request.body.work_id,'1');
});

function dynamicGraphFixture(avatar=true){
 const friend={display_name:'Amiga',profile_code:'JKLMNPQR',avatar_url:avatar?'/api/avatars/JKLMNPQR?v=photo':''};
 return {items:[{friend,work:{id:1,title:'Filme em comum',kind:'filme',year:2020,genres:'Ação'},relation:'want',node_key:'media:0'}],friends:[friend],genres:['Ação'],limited:false};
}
function graphPointer(win,target,type,x,y,id=1){const event=new win.MouseEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true,button:0});Object.defineProperty(event,'pointerId',{value:id});target.dispatchEvent(event);}
test('grafo mostra fotos, recorte circular e iniciais quando a imagem falha',async t=>{
 const x=await setup('grafo',[],{avatar:'/api/avatars/ABCDEFGH?v=own',graphResult:dynamicGraphFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('.graph-avatar-image'));
 const friend=x.$('.graph-node .graph-avatar-image');assert.equal(friend.getAttribute('href'),'/api/avatars/JKLMNPQR?v=photo');assert.match(friend.getAttribute('clip-path'),/^url\(#graph-photo-/);
 assert.equal(x.$('.graph-self-node .graph-avatar-image').getAttribute('href'),'/api/avatars/ABCDEFGH?v=own');
 friend.dispatchEvent(new x.win.Event('error'));assert.equal(x.$('.graph-node .graph-avatar-image'),null);assert.equal(x.$('.graph-node .graph-avatar-initial').textContent,'A');
});
test('grafo permite zoom, arraste dos nós, navegação pelo fundo e centralização',async t=>{
 const x=await setup('grafo',[],{graphResult:dynamicGraphFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('.graph-viewport'));
 const svg=x.$('.social-graph');svg.getBoundingClientRect=()=>({left:0,top:0,width:800,height:700});
 x.$('[data-graph-zoom="in"]').click();assert.equal(x.$('#graph-zoom').textContent,'125%');
 x.$('#graph-reset').click();const node=x.$('svg [data-graph-node="0"]'),old=node.getAttribute('transform');
 graphPointer(x.win,node,'pointerdown',400,80);graphPointer(x.win,svg,'pointermove',480,120);graphPointer(x.win,svg,'pointerup',480,120);
 assert.notEqual(node.getAttribute('transform'),old);assert.equal(x.$('[data-graph-edge]').getAttribute('x1'),'480.00');assert.equal(node.classList.contains('graph-selected'),false);
 graphPointer(x.win,node,'pointerdown',480,120);graphPointer(x.win,svg,'pointerup',480,120);assert.equal(node.classList.contains('graph-selected'),true);
 const camera=x.$('.graph-viewport').getAttribute('transform');graphPointer(x.win,svg,'pointerdown',200,200);graphPointer(x.win,svg,'pointermove',250,230);graphPointer(x.win,svg,'pointerup',250,230);assert.notEqual(x.$('.graph-viewport').getAttribute('transform'),camera);
 svg.dispatchEvent(new x.win.WheelEvent('wheel',{clientX:400,clientY:350,deltaY:-100,bubbles:true,cancelable:true}));assert.notEqual(x.$('#graph-zoom').textContent,'100%');
 x.$('#graph-reset').click();assert.equal(x.$('#graph-zoom').textContent,'100%');assert.equal(node.getAttribute('transform'),old);
});
test('grafo respeita movimento reduzido, pausa a simulação e aceita zoom com dois dedos',async t=>{
 const x=await setup('grafo',[],{graphResult:dynamicGraphFixture(false),reducedMotion:true,graphAnimation:true});t.after(()=>x.dom.window.close());await until(()=>x.$('#graph-motion'));
 assert.equal(x.$('#graph-motion').getAttribute('aria-pressed'),'true');assert.equal(x.win.pendingGraphFrames(),0);
 x.$('#graph-motion').click();const node=x.$('svg [data-graph-node="0"]'),old=node.getAttribute('transform');x.win.runGraphFrame();assert.notEqual(node.getAttribute('transform'),old);
 x.$('#graph-motion').click();assert.equal(x.win.pendingGraphFrames(),0);
 const svg=x.$('.social-graph');svg.getBoundingClientRect=()=>({left:0,top:0,width:800,height:700});
 graphPointer(x.win,svg,'pointerdown',300,350,1);graphPointer(x.win,svg,'pointerdown',500,350,2);graphPointer(x.win,svg,'pointermove',600,350,2);assert.equal(x.$('#graph-zoom').textContent,'150%');graphPointer(x.win,svg,'pointerup',300,350,1);graphPointer(x.win,svg,'pointerup',600,350,2);
});

test('capas do grafo abrem ficha compartilhada com proteção de spoilers',async t=>{
 const graph=dynamicGraphFixture();graph.items[0].work.cover='/api/profiles/JKLMNPQR/covers/capa.png';
 const shared={profile:graph.friends[0],works:[{...work(1,'Filme em comum','Ação',''),cover:graph.items[0].work.cover,synopsis:'Sinopse compartilhada'}],sessions:[{id:2,work_id:1,date:'2026-12-01',status:'concluido',rating:4,comment:null,spoiler_hidden:true,contains_spoiler:true}],recommendations:[]};
 const x=await setup('grafo',[],{graphResult:graph,sharedProfile:shared});t.after(()=>x.dom.window.close());await until(()=>x.$('.graph-cover-image'));
 assert.equal(x.$('#modal').open,false);assert.equal(x.$('.graph-cover-image').getAttribute('href'),graph.items[0].work.cover);
 x.$('svg [data-graph-node="1"]').dispatchEvent(new x.win.MouseEvent('click',{bubbles:true}));await until(()=>x.$('#modal').open);assert.match(x.$('#modal-body').textContent,/Sinopse compartilhada/);assert.ok(x.$('[data-reveal-spoiler]'));
 assert.ok(x.requests.some(r=>r.url==='/api/profiles/JKLMNPQR/works/1'));
});
test('capa de obra já cadastrada abre a própria ficha e imagem inválida usa placeholder',async t=>{
 const graph=dynamicGraphFixture();graph.items[0].local_work_id=1;graph.items[0].work.cover='/covers/local.png';
 const x=await setup('grafo',[],{graphResult:graph});t.after(()=>x.dom.window.close());await until(()=>x.$('.graph-cover-image'));
 x.$('.graph-cover-image').dispatchEvent(new x.win.Event('error'));assert.equal(x.$('.graph-cover-image'),null);assert.ok(x.$('.graph-cover-placeholder'));
 x.$('svg [data-graph-node="1"]').dispatchEvent(new x.win.MouseEvent('click',{bubbles:true}));assert.equal(x.$('#modal').open,true);assert.match(x.$('#modal-body').textContent,/Filme de ação/);assert.ok(x.$('#log-work'));
 assert.equal(x.requests.filter(r=>r.url.includes('/works/1')&&r.url.startsWith('/api/profiles')).length,0);
});
test('agrupamento automático usa quantidade de títulos e permite expandir e reagrupar',async t=>{
 const graph=dynamicGraphFixture();const first=graph.items[0];graph.items=Array.from({length:13},(_,i)=>({...first,node_key:'media:'+i,work:{...first.work,id:i+1,title:'Título '+i,cover:'/covers/'+i+'.png'}}));
 const x=await setup('grafo',[],{graphResult:graph});t.after(()=>x.dom.window.close());await until(()=>x.$('.graph-group-symbol'));
 assert.equal(x.$('.graph-cover-image'),null);assert.match(x.$('.graph-node-buttons').textContent,/13 títulos/);
 x.$('svg [data-graph-node="1"]').dispatchEvent(new x.win.MouseEvent('click',{bubbles:true}));assert.equal(x.win.document.querySelectorAll('.graph-cover-image').length,13);assert.equal(x.$('#modal').open,false);assert.equal(x.$('#graph-collapse').hidden,false);
 x.$('#graph-collapse').click();assert.equal(x.$('.graph-cover-image'),null);assert.ok(x.$('.graph-group-symbol'));
 const form=x.$('#graph-controls');form.elements.group.value='all';form.elements.group.dispatchEvent(new x.win.Event('change'));assert.equal(x.win.document.querySelectorAll('.graph-cover-image').length,13);
});
test('modo automático não agrupa até doze títulos e não conta relações repetidas como títulos',async t=>{
 const graph=dynamicGraphFixture();const first=graph.items[0];graph.items=Array.from({length:24},(_,i)=>({...first,node_key:'media:'+(i%12),work:{...first.work,id:(i%12)+1,title:'Título '+(i%12),cover:'/covers/'+(i%12)+'.png'}}));
 const x=await setup('grafo',[],{graphResult:graph});t.after(()=>x.dom.window.close());await until(()=>x.$('.graph-cover-image'));
 assert.equal(x.$('.graph-group-symbol'),null);assert.equal(x.win.document.querySelectorAll('.graph-cover-image').length,12);assert.match(x.$('#social-graph').textContent,/12 títulos/);
});

test('agrupamento automático mantém gêneros com um título como capas',async t=>{
 const graph=dynamicGraphFixture();const first=graph.items[0];graph.items=Array.from({length:13},(_,i)=>({...first,node_key:'media:'+i,work:{...first.work,id:i+1,title:'Título '+i,genres:i===0?'Mistério':'Ação',cover:'/covers/'+i+'.png'}}));
 const x=await setup('grafo',[],{graphResult:graph});t.after(()=>x.dom.window.close());await until(()=>x.$('.graph-group-symbol'));
 assert.equal(x.win.document.querySelectorAll('.graph-cover-image').length,1);assert.match(x.$('.graph-node-buttons').textContent,/12 títulos/);
});

test('ficha compartilhada do grafo adiciona obra com um clique e permite abrir a própria ficha',async t=>{
 const graph=dynamicGraphFixture();graph.items[0].work.kind='livro';graph.items[0].work.id=40;
 const shared={profile:graph.friends[0],works:[{...work(40,'Livro do amigo','Drama',''),kind:'livro',synopsis:'Sinopse do livro'}],sessions:[],recommendations:[]};
 const x=await setup('grafo',[],{graphResult:graph,sharedProfile:shared});t.after(()=>x.dom.window.close());await until(()=>x.$('.graph-cover-placeholder'));
 x.$('svg [data-graph-node="1"]').dispatchEvent(new x.win.MouseEvent('click',{bubbles:true}));await until(()=>x.$('#add-shared-work'));
 assert.equal(x.$('#add-shared-work').textContent,'Quero ler');x.$('#add-shared-work').click();assert.equal(x.$('#add-shared-work').disabled,true);
 await until(()=>x.$('#add-shared-work')?.textContent==='Abrir minha ficha');
 assert.ok(x.requests.some(r=>r.url==='/api/profiles/JKLMNPQR/works/40/add'&&r.method==='POST'));
 assert.equal(x.state.works.filter(w=>w.title==='Livro do amigo').length,1);assert.equal(x.state.works.at(-1).status,'quero-assistir');
 x.$('#add-shared-work').click();assert.ok(x.$('#log-work'));assert.match(x.$('#modal-body').textContent,/Livro do amigo/);
});

function clubFixture(released=false){
 const me={display_name:'Administrador',profile_code:'ABCDEFGH',is_me:true,completed:false};const friend={display_name:'Amigo',profile_code:'JKLMNPQR',is_me:false,completed:false};
 return {club:{id:1,name:'Clube de teste',description:'Vamos juntos',archived:false,is_owner:true},members:[{...me,status:'member'},{...friend,status:'member'}],rounds:[{id:11,number:1,release_date:'2026-12-20',released,work:{title:'Filme do clube',kind:'filme',year:2020,genres:'Ação',synopsis:'Uma obra'},participants:[me,friend],participating:true,work_id:1,completed:false}],current_round_id:11,can_start_round:released,next_before:null};
}
test('clubes criam primeira rodada com obra da biblioteca e data',async t=>{
 const x=await setup('clubes',[],{clubInfo:clubFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('#new-club'));
 x.$('#new-club').click();x.$('#f-name').value='Clube da galera';x.$('#f-release_date').value='2027-01-01';
 x.$('#club-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url==='/api/clubs'&&r.method==='POST'));
 const request=x.requests.find(r=>r.url==='/api/clubs'&&r.method==='POST');assert.equal(request.body.name,'Clube da galera');assert.equal(request.body.work_id,1);assert.equal(request.body.release_date,'2027-01-01');
});
test('convite de clube é aceito e abre grupo com obra preparada',async t=>{
 const info=clubFixture();info.club.is_owner=false;
 const x=await setup('clubes',[],{clubInfo:info,clubList:[{id:1,name:'Clube de teste',description:'Vamos juntos',owner:{display_name:'Amigo'},status:'invited',archived:false,work_title:'Filme do clube',release_date:'2026-12-20'}]});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-club-answer="accept"]'));
 x.$('[data-club-answer="accept"]').click();await until(()=>x.$('#club-session'));
 assert.ok(x.requests.some(r=>r.url==='/api/clubs/1/membership'&&r.body.action==='accept'));
 assert.ok(x.requests.some(r=>r.url==='/api/clubs/1/rounds/11/prepare'&&r.method==='POST'));assert.equal(x.$('#club-notes').disabled,true);assert.equal(x.$('#club-new-round').disabled,true);
});
test('sessão de clube usa formulário existente com vínculo da rodada',async t=>{
 const x=await setup('clubes/1',[],{clubInfo:clubFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('#club-session'));
 x.$('#club-session').click();assert.equal(x.$('#session-work').disabled,true);assert.match(x.$('#session-form').textContent,/notas e comentários ficam ocultos/);
 x.$('#session-status').value='concluido';x.$('#session-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url==='/api/sessions'));
 assert.equal(x.requests.find(r=>r.url==='/api/sessions').body.club_round_id,11);
});
test('clube bloqueado não carrega opiniões e liberado mostra sessões',async t=>{
 const hidden=await setup('clubes/1',[],{clubInfo:clubFixture(false),clubNotes:[{comment:'NÃO MOSTRAR'}]});t.after(()=>hidden.dom.window.close());await until(()=>hidden.$('#club-notes'));
 assert.equal(hidden.$('#club-notes').disabled,true);assert.doesNotMatch(hidden.$('#page').textContent,/NÃO MOSTRAR/);assert.equal(hidden.requests.filter(r=>r.url.endsWith('/sessions')).length,0);
 const open=await setup('clubes/1',[],{clubInfo:clubFixture(true),clubNotes:[{id:1,author:{display_name:'Amigo'},date:'2026-12-16',rating:4,comment:'Ótima obra <script>literal</script>',status:'concluido'}]});t.after(()=>open.dom.window.close());await until(()=>open.$('#club-notes'));
 open.$('#club-notes').click();await until(()=>open.$('#club-notes-list').textContent.includes('Ótima obra'));assert.equal(open.$('#club-notes-list script'),null);
});
test('sessão de clube bloqueada no perfil não oferece revelação',async t=>{
 const shared={profile:{display_name:'Amigo',profile_code:'JKLMNPQR'},works:[work(1,'Obra','','')],sessions:[{id:1,work_id:1,date:'2026-12-16',comment:null,rating:null,club_locked:true,spoiler_hidden:false,contains_spoiler:true}],recommendations:[]};
 const x=await setup('perfil/JKLMNPQR',[],{sharedProfile:shared});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-shared-work]'));x.$('[data-shared-work]').click();
 assert.match(x.$('#modal-body').textContent,/aguardam a data e a conclusão de todos/);assert.equal(x.$('[data-reveal-spoiler]'),null);
});

function votingFixture(){return {items:[{id:31,work:{title:'Livro sugerido',kind:'livro',year:2020},author:{display_name:'Amigo'},reason:'Uma boa leitura <script>literal</script>',cover:'',votes:0,my_vote:false,can_remove:true},{id:32,work:{title:'Jogo sugerido',kind:'jogo',year:2021},author:{display_name:'Outro'},reason:'Para jogar juntos',cover:'',votes:0,my_vote:false,can_remove:false}],winner_id:null,tied:false,can_finalize:false,voted_count:0,member_count:2,last_result:null};}
test('membros sugerem obra da biblioteca sem esperar a rodada terminar',async t=>{
 const x=await setup('clubes/1',[],{clubInfo:clubFixture(false)});t.after(()=>x.dom.window.close());await until(()=>x.$('#club-suggest'));
 x.$('#club-suggest').click();x.$('#suggestion-reason').value='Para acompanhar juntos';x.$('#club-suggestion-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));
 await until(()=>x.requests.some(r=>r.url==='/api/clubs/1/suggestions'&&r.method==='POST'));
 const request=x.requests.find(r=>r.url==='/api/clubs/1/suggestions'&&r.method==='POST');assert.equal(request.body.work_id,1);assert.equal(request.body.reason,'Para acompanhar juntos');
});
test('votação permite escolher trocar e retirar o próprio voto',async t=>{
 const x=await setup('clubes/1',[],{clubInfo:clubFixture(true),clubVoting:votingFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-club-vote="31"]'));
 assert.equal(x.$('#club-voting-panel script'),null);assert.equal(x.$('#club-new-round').disabled,true);
 x.$('[data-club-vote="31"]').click();await until(()=>x.$('[data-club-vote="31"]')?.getAttribute('aria-pressed')==='true');
 x.$('[data-club-vote="32"]').click();await until(()=>x.$('[data-club-vote="32"]')?.getAttribute('aria-pressed')==='true');assert.equal(x.$('[data-club-vote="31"]').getAttribute('aria-pressed'),'false');
 x.$('[data-club-vote="32"]').click();await until(()=>x.$('[data-club-vote="32"]')?.getAttribute('aria-pressed')==='false');assert.ok(x.requests.some(r=>r.url==='/api/clubs/1/vote'&&r.method==='DELETE'));
 x.$('[data-club-withdraw="31"]').click();await until(()=>!x.$('[data-club-suggestion="31"]'));
});
test('criador encerra votação com vencedora e data da nova rodada',async t=>{
 const voting=votingFixture();voting.items=voting.items.slice(0,1);voting.items[0].votes=2;voting.winner_id=31;voting.can_finalize=true;voting.voted_count=2;
 const x=await setup('clubes/1',[],{clubInfo:clubFixture(true),clubVoting:voting});t.after(()=>x.dom.window.close());await until(()=>x.$('#club-finalize-vote'));
 assert.equal(x.$('#club-finalize-vote').disabled,false);x.$('#club-finalize-vote').click();assert.match(x.$('#club-vote-start').textContent,/Livro sugerido/);
 x.$('#f-release_date').value='2027-01-02';x.$('#club-vote-start').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url==='/api/clubs/1/voting/start'));
 const request=x.requests.find(r=>r.url==='/api/clubs/1/voting/start');assert.equal(request.body.suggestion_id,31);assert.equal(request.body.release_date,'2027-01-02');
});
test('empate bloqueia encerramento e membro comum não vê a ação de encerrar',async t=>{
 const voting=votingFixture();voting.tied=true;voting.items.forEach(item=>item.votes=1);
 const x=await setup('clubes/1',[],{clubInfo:clubFixture(true),clubVoting:voting});t.after(()=>x.dom.window.close());await until(()=>x.$('#club-finalize-vote'));
 assert.equal(x.$('#club-finalize-vote').disabled,true);assert.match(x.$('#club-voting-panel').textContent,/Empate na liderança/);
 const info=clubFixture(true);info.club.is_owner=false;
 const member=await setup('clubes/1',[],{clubInfo:info,clubVoting:voting});t.after(()=>member.dom.window.close());await until(()=>member.$('#club-suggest'));assert.equal(member.$('#club-finalize-vote'),null);
});

test('avisos de clubes mostram indicador e permitem marcar todos como lidos',async t=>{
 const x=await setup('clubes',[],{clubNotifications:[{id:9,club_id:1,club_name:'Clube',kind:'suggestion',title:'Obra <script>',actor_name:'Amigo',round_id:null,created_at:1700000000000,read:false}]});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-club-notification="9"]'));
 assert.match(x.$('#club-notification-items').textContent,/sugeriu/);assert.equal(x.$('#club-notification-items script'),null);await until(()=>x.$('#clubs-badge').textContent==='1');
 x.$('#read-club-notifications').click();await until(()=>x.$('[data-club-notification="9"]').classList.contains('is-read'));await until(()=>x.$('#clubs-badge').hidden);
 assert.ok(x.requests.some(r=>r.url==='/api/clubs/notifications/read'&&r.body.through_id===9));
});
test('clicar em aviso marca somente o aviso e abre sua rodada',async t=>{
 const x=await setup('clubes',[],{clubInfo:clubFixture(true),clubNotifications:[{id:7,club_id:1,club_name:'Clube',kind:'round_started',title:'Nova obra',actor_name:'Amigo',round_id:11,created_at:1700000000000,read:false}]});t.after(()=>x.dom.window.close());await until(()=>x.$('[data-club-notification="7"]'));
 x.$('[data-club-notification="7"]').click();await until(()=>x.win.location.hash==='#clubes/1/11');assert.ok(x.requests.some(r=>r.url==='/api/clubs/notifications/read'&&r.body.id===7));
});
test('sugestão filtra obras ao digitar e permite escolher pelo teclado',async t=>{
 const x=await setup('clubes/1',[],{clubInfo:clubFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('#club-suggest'));x.$('#club-suggest').click();
 const input=x.$('#suggestion-search');input.value='misteriosa';input.dispatchEvent(new x.win.Event('input'));assert.equal(x.win.document.querySelectorAll('[data-suggestion-option]').length,1);assert.match(x.$('#suggestion-options').textContent,/História misteriosa/);
 input.dispatchEvent(new x.win.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));input.dispatchEvent(new x.win.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));assert.equal(x.$('#suggestion-work').value,'2');
 x.$('#club-suggestion-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url==='/api/clubs/1/suggestions'));assert.equal(x.requests.find(r=>r.url==='/api/clubs/1/suggestions').body.work_id,2);
});
test('obra ausente pode ser cadastrada e retorna selecionada à sugestão preservando motivo',async t=>{
 const x=await setup('clubes/1',[],{clubInfo:clubFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('#club-suggest'));x.$('#club-suggest').click();
 x.$('#suggestion-search').value='Uma obra nova';x.$('#suggestion-search').dispatchEvent(new x.win.Event('input'));x.$('#suggestion-reason').value='Vamos conhecer juntos';assert.match(x.$('#suggestion-options').textContent,/Nenhuma obra/);
 x.$('#suggestion-add-work').click();assert.equal(x.$('#search-form [name=q]').value,'Uma obra nova');x.$('#manual-work').click();assert.equal(x.$('#f-title').value,'Uma obra nova');
 x.$('#work-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.$('#club-suggestion-form'));assert.equal(x.$('#suggestion-reason').value,'Vamos conhecer juntos');assert.equal(x.$('#suggestion-search').value,'Uma obra nova');assert.equal(x.$('#suggestion-work').value,'4');
 x.$('#club-suggestion-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url==='/api/clubs/1/suggestions'));assert.equal(x.requests.find(r=>r.url==='/api/clubs/1/suggestions').body.work_id,4);
});

test('busca nos catálogos também retorna a obra salva para a sugestão',async t=>{
 const x=await setup('clubes/1',[],{clubInfo:clubFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('#club-suggest'));x.$('#club-suggest').click();
 x.$('#suggestion-search').value='Interestelar';x.$('#suggestion-search').dispatchEvent(new x.win.Event('input'));x.$('#suggestion-add-work').click();
 x.$('#search-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.$('[data-result="0"]'));x.$('[data-result="0"]').click();await until(()=>x.$('#work-form'));
 x.$('#work-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.$('#club-suggestion-form'));assert.equal(x.$('#suggestion-work').value,'4');assert.match(x.$('#suggestion-search').value,/Interestelar/);
 assert.ok(x.requests.some(r=>r.url==='/api/works'&&r.body.source==='tmdb'&&r.body.source_id==='157336'));
});

test('criação de clube pesquisa a obra digitando e envia a seleção escolhida',async t=>{
 const x=await setup('clubes',[],{clubInfo:clubFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('#new-club'));x.$('#new-club').click();
 x.$('#f-name').value='Clube da busca';x.$('#f-release_date').value='2027-02-01';
 x.$('#club-search').value='misteriosa';x.$('#club-search').dispatchEvent(new x.win.Event('input'));assert.equal(x.win.document.querySelectorAll('#club-options [role=option]').length,1);
 x.$('#club-search').dispatchEvent(new x.win.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));x.$('#club-search').dispatchEvent(new x.win.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));assert.equal(x.$('#club-work').value,'2');
 x.$('#club-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url==='/api/clubs'&&r.method==='POST'));assert.equal(x.requests.find(r=>r.url==='/api/clubs'&&r.method==='POST').body.work_id,2);
});
test('nova obra na criação do clube preserva nome descrição e data',async t=>{
 const x=await setup('clubes',[],{clubInfo:clubFixture()});t.after(()=>x.dom.window.close());await until(()=>x.$('#new-club'));x.$('#new-club').click();
 x.$('#f-name').value='Meu clube';x.$('#club-description').value='Uma descrição';x.$('#f-release_date').value='2027-03-05';x.$('#club-search').value='Obra inédita';x.$('#club-search').dispatchEvent(new x.win.Event('input'));
 x.$('#club-add-work').click();x.$('#manual-work').click();x.$('#work-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.$('#club-form'));
 assert.equal(x.$('#f-name').value,'Meu clube');assert.equal(x.$('#club-description').value,'Uma descrição');assert.equal(x.$('#f-release_date').value,'2027-03-05');assert.equal(x.$('#club-work').value,'4');assert.equal(x.$('#club-search').value,'Obra inédita');
 x.$('#club-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url==='/api/clubs'&&r.method==='POST'));const request=x.requests.find(r=>r.url==='/api/clubs'&&r.method==='POST');assert.equal(request.body.work_id,4);assert.equal(request.body.release_date,'2027-03-05');
});

test('sessão pesquisa obra e atualiza episódios sem perder data nota ou comentário',async t=>{
 const series={...work(4,'Série alvo','Drama','','assistindo'),kind:'serie',total_episodes:20};
 const x=await setup('biblioteca',[series],{sessions:[{id:1,work_id:4,date:'2026-12-01',season:2,episode_start:1,episode_end:5,status_order:1,rewatch:false}]});t.after(()=>x.dom.window.close());
 x.$('[data-work="1"]').click();x.$('#log-work').click();x.$('#f-date').value='2027-01-01';x.$('#f-comment').value='Meu comentário';x.$('[data-star="4"]').click();
 x.$('#session-search').value='serie alvo';x.$('#session-search').dispatchEvent(new x.win.Event('input'));x.$('#session-option-0').click();
 assert.equal(x.$('#session-work').value,'4');assert.equal(x.$('#episode-fields').hidden,false);assert.equal(x.$('#f-season').value,'2');assert.equal(x.$('#f-episode_start').value,'6');assert.equal(x.$('#session-status').value,'assistindo');
 assert.equal(x.$('#f-date').value,'2027-01-01');assert.equal(x.$('#f-comment').value,'Meu comentário');
 x.$('#session-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.requests.some(r=>r.url==='/api/sessions'));
 const request=x.requests.find(r=>r.url==='/api/sessions');assert.equal(request.body.work_id,'4');assert.equal(request.body.episode_start,'6');assert.equal(request.body.rating,'4');assert.equal(request.body.comment,'Meu comentário');
});
test('sessão não salva a seleção antiga quando a busca não tem uma obra escolhida',async t=>{
 const x=await setup();t.after(()=>x.dom.window.close());x.$('[data-work="1"]').click();x.$('#log-work').click();
 x.$('#session-search').value='Título inexistente';x.$('#session-search').dispatchEvent(new x.win.Event('input'));assert.equal(x.$('#session-work').value,'');
 x.$('#session-form').dispatchEvent(new x.win.Event('submit',{bubbles:true,cancelable:true}));await until(()=>x.$('#session-form .form-message').textContent.includes('Selecione uma obra'));
 assert.equal(x.requests.filter(r=>r.url==='/api/sessions').length,0);
});


test('diário destaca data, nota e comentário seguro sem perder edição da sessão',async t=>{
 const x=await setup('diario',[],{sessions:[{id:91,work_id:1,date:'2026-12-16',status:'concluido',rating:4.5,comment:'Uma opinião <script>segura</script>\nCom duas linhas.',contains_spoiler:true}]});t.after(()=>x.dom.window.close());
 const card=x.$('.session-card-diary');assert.ok(card);assert.equal(card.querySelector('time').dateTime,'2026-12-16');assert.equal(card.querySelector('time strong').textContent,'16');
 assert.match(card.querySelector('.session-rating').textContent,/4,5/);assert.match(card.querySelector('.session-badges').textContent,/spoiler/);
 assert.match(card.querySelector('.session-comment').textContent,/<script>segura<\/script>/);assert.equal(card.querySelector('.session-comment script'),null);
 assert.equal(card.querySelector('.session-cover').dataset.work,'1');card.querySelector('[data-edit-session]').click();assert.ok(x.$('#session-form'));assert.equal(x.$('#f-comment').value,'Uma opinião <script>segura</script>\nCom duas linhas.');
});
