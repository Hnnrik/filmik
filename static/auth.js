'use strict';
function graphAvatarMarkup(person,clip,radius){
  const initial=Array.from(person?.display_name||'?').slice(0,1).join('').toUpperCase();
  return `<text class="graph-avatar-initial" y="6" text-anchor="middle" aria-hidden="true">${esc(initial)}</text>${person?.avatar_url?`<defs><clipPath id="${clip}"><circle r="${radius}"/></clipPath></defs><image class="graph-avatar-image" href="${esc(person.avatar_url)}" x="${-radius}" y="${-radius}" width="${radius*2}" height="${radius*2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})" aria-label="Foto de ${esc(person.display_name)}"/>`:''}`;
}
function graphMediaMarkup(node){
  if(node.type==='group')return '<text class="graph-group-symbol" y="7" text-anchor="middle" aria-hidden="true">＋</text>';
  const clip='graph-cover-'+node.index;
  return `<rect x="-25" y="-35" width="50" height="70" rx="6" class="graph-cover-border graph-${node.relation}"/><rect x="-23" y="-33" width="46" height="66" rx="4" class="graph-cover-background"/><text y="7" class="graph-cover-placeholder" text-anchor="middle" aria-hidden="true">▧</text>${node.cover?`<defs><clipPath id="${clip}"><rect x="-23" y="-33" width="46" height="66" rx="4"/></clipPath></defs><image class="graph-cover-image" href="${esc(node.cover)}" x="-23" y="-33" width="46" height="66" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})" aria-label="Capa de ${esc(node.label)}"/>`:''}`;
}
function highlightGraphNode(host,nodes,links,node){
  const adjacent=new Set([node.index]);for(const link of links){if(link.from===node)adjacent.add(link.to.index);if(link.to===node)adjacent.add(link.from.index);}
  host.querySelectorAll('[data-graph-node]').forEach(el=>{const index=Number(el.dataset.graphNode);el.classList.toggle('graph-selected',index===node.index);el.classList.toggle('graph-muted',!adjacent.has(index));el.setAttribute('aria-pressed',String(index===node.index));});
  host.querySelectorAll('[data-graph-edge]').forEach(el=>{const link=links[Number(el.dataset.graphEdge)];el.classList.toggle('graph-highlight',link.from===node||link.to===node);el.classList.toggle('graph-muted',link.from!==node&&link.to!==node);});
}
function mountDynamicGraph(host,nodes,links){
  host._graphCleanup?.();const svg=host.querySelector('.social-graph'),viewport=host.querySelector('.graph-viewport');if(!svg)return;
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||false;
  let paused=reduced,frame=null,steps=0,drag=null,suppressClick=false,gesture=null;const pointers=new Map(),view={x:0,y:0,k:1};
  const elements=nodes.map(n=>svg.querySelector(`[data-graph-node="${n.index}"]`));
  const edges=links.map((l,i)=>svg.querySelector(`[data-graph-edge="${i}"]`));
  const selfEdges=[...svg.querySelectorAll('[data-graph-self-edge]')];
  nodes.forEach(n=>{n.vx=0;n.vy=0;});
  const motion=host.querySelector('#graph-motion');
  const motionLabel=()=>{motion.textContent=paused?'Ativar movimento':'Pausar movimento';motion.setAttribute('aria-pressed',String(paused));};motionLabel();
  const draw=()=>{
    nodes.forEach((n,i)=>elements[i].setAttribute('transform',`translate(${n.x.toFixed(2)} ${n.y.toFixed(2)})`));
    links.forEach((l,i)=>{for(const [key,value] of Object.entries({x1:l.from.x,y1:l.from.y,x2:l.to.x,y2:l.to.y}))edges[i].setAttribute(key,value.toFixed(2));});
    selfEdges.forEach(el=>{const n=nodes[Number(el.dataset.graphSelfEdge)];el.setAttribute('x2',n.x.toFixed(2));el.setAttribute('y2',n.y.toFixed(2));});
  };
  const camera=()=>{viewport.setAttribute('transform',`translate(${view.x} ${view.y}) scale(${view.k})`);host.querySelector('#graph-zoom').textContent=Math.round(view.k*100)+'%';};
  const point=event=>{
    if(svg.createSVGPoint&&svg.getScreenCTM?.()){
      const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());
    }
    const rect=svg.getBoundingClientRect();return {x:(event.clientX-rect.left)*800/(rect.width||800),y:(event.clientY-rect.top)*700/(rect.height||700)};
  };
  const zoom=(factor,p={x:400,y:350})=>{const next=Math.max(.45,Math.min(3,view.k*factor));view.x=p.x-(p.x-view.x)*next/view.k;view.y=p.y-(p.y-view.y)*next/view.k;view.k=next;camera();};
  const step=()=>{
    frame=null;if(paused||!svg.isConnected||document.hidden||steps++>420)return;
    for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
      const a=nodes[i],b=nodes[j];let dx=b.x-a.x,dy=b.y-a.y;if(Math.abs(dx)+Math.abs(dy)<.1){dx=.5;dy=.3;}
      const d=Math.max(1,Math.hypot(dx,dy)),spacing=a.type==='media'||b.type==='media'?98:75,force=Math.min(3,2200/(d*d))+(d<spacing?(spacing-d)*.035:0);const fx=dx/d*force,fy=dy/d*force;
      a.vx-=fx;a.vy-=fy;b.vx+=fx;b.vy+=fy;
    }
    for(const link of links){const dx=link.to.x-link.from.x,dy=link.to.y-link.from.y,d=Math.max(1,Math.hypot(dx,dy)),force=(d-155)*.009;link.from.vx+=dx/d*force;link.from.vy+=dy/d*force;link.to.vx-=dx/d*force;link.to.vy-=dy/d*force;}
    let energy=0;
    nodes.forEach(n=>{
      const dx=n.x-400,dy=n.y-350,d=Math.max(1,Math.hypot(dx,dy));
      const force=n.type==='friend'?(d-190)*.006:(d-250)*.0015;n.vx-=dx/d*force;n.vy-=dy/d*force;
      if(d<80){n.vx+=dx/d*2;n.vy+=dy/d*2;}
      n.vx=Math.max(-7,Math.min(7,n.vx*.82));n.vy=Math.max(-7,Math.min(7,n.vy*.82));
      if(drag?.node!==n){n.x=Math.max(65,Math.min(735,n.x+n.vx));n.y=Math.max(60,Math.min(620,n.y+n.vy));energy+=Math.abs(n.vx)+Math.abs(n.vy);}else{n.vx=0;n.vy=0;}
    });draw();if(steps<80||energy>.1)frame=window.requestAnimationFrame?.(step);
  };
  const start=()=>{steps=0;if(!paused&&frame==null&&window.requestAnimationFrame)frame=window.requestAnimationFrame(step);};
  const stop=()=>{if(frame!=null)window.cancelAnimationFrame?.(frame);frame=null;};host._graphCleanup=stop;
  motion.onclick=()=>{paused=!paused;motionLabel();if(paused)stop();else start();};
  host.querySelector('[data-graph-zoom="in"]').onclick=()=>zoom(1.25);host.querySelector('[data-graph-zoom="out"]').onclick=()=>zoom(.8);
  host.querySelector('#graph-reset').onclick=()=>{
    stop();view.x=0;view.y=0;view.k=1;camera();nodes.forEach((n,i)=>{const angle=2*Math.PI*i/nodes.length-Math.PI/2;n.x=400+310*Math.cos(angle);n.y=350+270*Math.sin(angle);n.vx=0;n.vy=0;});draw();start();
  };
  svg.addEventListener('wheel',event=>{event.preventDefault();zoom(Math.exp(-Math.max(-100,Math.min(100,event.deltaY))*.003),point(event));},{passive:false});
  svg.addEventListener('click',event=>{if(suppressClick){event.preventDefault();event.stopImmediatePropagation();suppressClick=false;}},true);
  svg.addEventListener('pointerdown',event=>{
    if(event.button!=null&&event.button!==0)return;const p=point(event);pointers.set(event.pointerId,p);suppressClick=false;
    svg.setPointerCapture?.(event.pointerId);
    if(pointers.size===2){const [a,b]=[...pointers.values()];gesture={distance:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)),center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};drag=null;return;}
    const target=event.target.closest('[data-graph-node]'),node=target?nodes[Number(target.dataset.graphNode)]:null;
    drag={id:event.pointerId,node,start:p,previous:p,moved:false,offset:node?{x:(p.x-view.x)/view.k-node.x,y:(p.y-view.y)/view.k-node.y}:null};
    svg.classList.add('graph-dragging');if(node)start();
  });
  svg.addEventListener('pointermove',event=>{
    if(!pointers.has(event.pointerId))return;const p=point(event);pointers.set(event.pointerId,p);
    if(pointers.size>=2&&gesture){
      const [a,b]=[...pointers.values()],distance=Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)),center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};zoom(distance/gesture.distance,gesture.center);view.x+=center.x-gesture.center.x;view.y+=center.y-gesture.center.y;camera();gesture={distance,center};suppressClick=true;return;
    }
    if(!drag||drag.id!==event.pointerId)return;
    if(Math.hypot(p.x-drag.start.x,p.y-drag.start.y)>4)drag.moved=true;if(!drag.moved)return;
    if(drag.node){drag.node.x=Math.max(40,Math.min(760,(p.x-view.x)/view.k-drag.offset.x));drag.node.y=Math.max(40,Math.min(635,(p.y-view.y)/view.k-drag.offset.y));drag.node.vx=0;drag.node.vy=0;draw();start();}
    else{view.x+=p.x-drag.previous.x;view.y+=p.y-drag.previous.y;camera();}drag.previous=p;
  });
  const release=event=>{pointers.delete(event.pointerId);if(svg.hasPointerCapture?.(event.pointerId))svg.releasePointerCapture(event.pointerId);if(drag?.id===event.pointerId){const finished=drag;suppressClick=finished.moved;drag=null;if(finished.node&&!finished.moved&&event.type==='pointerup'){elements[finished.node.index].focus?.();elements[finished.node.index].dispatchEvent(new MouseEvent('click',{bubbles:true}));}start();}if(gesture){gesture=null;suppressClick=true;}svg.classList.remove('graph-dragging');if(suppressClick)window.setTimeout(()=>{suppressClick=false;},0);};
  svg.addEventListener('pointerup',release);svg.addEventListener('pointercancel',release);svg.addEventListener('lostpointercapture',event=>{if(pointers.has(event.pointerId))release(event);});
  svg.querySelectorAll('.graph-avatar-image,.graph-cover-image').forEach(image=>image.addEventListener('error',()=>image.remove()));camera();draw();start();
}
async function refreshRecommendationBadge(){
  if(!currentUser)return;try{const result=await api('recommendations/summary');const badge=$('#recommendations-badge');if(badge){badge.textContent=result.pending_count>99?'99+':String(result.pending_count);badge.hidden=!result.pending_count;}}catch{}
}
async function sendDirectRecommendation(work){
  try{
    const result=await api('connections');const friends=result.friends||[];
    showModal('Indicar para um amigo',friends.length?`<p>Indicar <strong>${esc(work.title)}</strong>. A pessoa decide se quer adicionar à própria biblioteca.</p><form id="direct-recommend-form"><label for="direct-recipient">Amigo</label><select id="direct-recipient" name="code">${friends.map(p=>`<option value="${esc(p.profile_code)}">${esc(p.display_name)} · ${esc(formattedProfileCode(p.profile_code))}</option>`).join('')}</select><div class="actions"><button type="submit" class="primary">Enviar indicação</button></div><p class="form-message" role="alert"></p></form>`:'<p>Adicione um amigo para enviar uma indicação.</p><a class="text-link" href="#conexoes">Encontrar amigos</a>');
    if($('#direct-recommend-form'))$('#direct-recommend-form').onsubmit=e=>{e.preventDefault();submit(e.target,async()=>{const result=await api('recommendations','POST',{work_id:work.id,code:$('#direct-recipient').value});closeModal();toast(result.existing?'Esta indicação já está pendente.':'Indicação enviada.');});};
  }catch(error){toast(error.message);}
}
async function renderDirectRecommendations(){
  $('#page').innerHTML=heading('Indicações','Recomende qualquer mídia a um amigo. As respostas ficam entre quem enviou e quem recebeu.')+'<div class="toolbar"><button id="received-recs" class="primary" type="button">Recebidas</button><button id="sent-recs" class="secondary" type="button">Enviadas</button></div><div id="direct-recommendations" aria-live="polite"></div><button id="more-recs" type="button" class="secondary" hidden>Carregar mais</button>';
  const host=$('#direct-recommendations'),more=$('#more-recs');let sent=false,before=null,busy=false;
  const load=async(reset=false)=>{
    if(busy)return;busy=true;more.disabled=true;if(reset){host.innerHTML='';before=null;}
    try{
      const params=new URLSearchParams();if(sent)params.set('sent','1');if(before)params.set('before',before);
      const result=await api('recommendations'+(params.size?'?'+params:''));if(!host.isConnected)return;
      for(const item of result.items){
        const article=document.createElement('article');article.className='feed-event';article.dataset.directRecommendation=item.id;
        const pending=item.status==='pending';const labels={pending:'Aguardando resposta',want:'Quer conhecer',seen:'Sessão registrada',declined:'Não quer conhecer'};
        article.innerHTML=`<p class="subtle">${sent?'Para':'De'} ${esc((sent?item.recipient:item.sender).display_name)} · ${esc(new Date(item.created_at).toLocaleDateString('pt-BR'))}</p><h2>${esc(item.work.title)}</h2><p>${esc(kinds[item.work.kind])} · ${item.work.year||'Sem ano'}</p><p class="subtle">${esc(item.work.genres)}</p><details><summary>Sinopse</summary><p class="review">${esc(item.work.synopsis||'Sem sinopse.')}</p></details><p class="pill">${esc(labels[item.status]||item.status)}</p>${item.reason?`<p class="review"><strong>Motivo:</strong> ${esc(item.reason)}</p>`:''}${!sent&&pending?'<div class="actions"><button type="button" class="primary" data-rec-action="want">Quero assistir</button><button type="button" class="secondary" data-rec-action="seen">Já assisti</button><button type="button" class="secondary" data-rec-action="decline">Não quero assistir</button></div>':''}`;
        const verbs={livro:['Quero ler','Já li','Não quero ler'],jogo:['Quero jogar','Já joguei','Não quero jogar'],musica:['Quero ouvir','Já ouvi','Não quero ouvir'],album:['Quero ouvir','Já ouvi','Não quero ouvir']}[item.work.kind]||['Quero assistir','Já assisti','Não quero assistir'];
        article.querySelectorAll('[data-rec-action]').forEach((button,index)=>{button.textContent=verbs[index];button.onclick=async()=>{
          const action=button.dataset.recAction;
          const respond=async(reason)=>{
            const result=await api('recommendations/'+item.id+'/respond','POST',{action,...(reason?{reason}:{})});
            if(action==='seen'&&result.status==='pending-session'){await refresh();sessionForm(null,result.work_id,item.id);}
            else{closeModal();await renderDirectRecommendations();toast(result.already_answered?'Esta indicação já foi respondida.':'Resposta enviada.');}
            refreshRecommendationBadge();
          };
          if(action==='decline'){
            showModal('Por que não quer conhecer?',`<form id="decline-recommendation"><p>Seu motivo será compartilhado com ${esc(item.sender.display_name)}.</p><label for="decline-reason">Motivo *</label><textarea id="decline-reason" name="reason" maxlength="1000" required rows="4"></textarea><div class="actions"><button class="primary" type="submit">Enviar resposta</button></div><p class="form-message" role="alert"></p></form>`);
            $('#decline-recommendation').onsubmit=e=>{e.preventDefault();submit(e.target,()=>respond($('#decline-reason').value.trim()));};
          }else{button.disabled=true;try{await respond();}catch(error){toast(error.message);button.disabled=false;}}
        };});host.append(article);
      }
      before=result.next_before;more.hidden=!before;if(!host.children.length)host.innerHTML=empty('Nenhuma indicação por aqui',sent?'Abra uma obra na biblioteca e use “Indicar para um amigo”.':'As indicações dos seus amigos aparecerão aqui.','');refreshRecommendationBadge();
    }catch(error){toast(error.message);}finally{busy=false;more.disabled=false;}
  };
  $('#received-recs').onclick=()=>{if(busy)return;sent=false;load(true);};$('#sent-recs').onclick=()=>{if(busy)return;sent=true;load(true);};more.onclick=()=>load();await load();
}
const graphRelationLabels={want:'Queremos ver em comum',seen:'Já vimos em comum','friend-want':'O amigo quer ver'};
async function renderSocialGraph(){
  $('#page').innerHTML=heading('Em comum','Explore relações entre suas mídias e as bibliotecas dos seus amigos.')+`<form id="graph-controls" class="toolbar"><label>Relação<select name="relation"><option value="all">Todas</option>${Object.entries(graphRelationLabels).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label><label>Mídia<select name="kind"><option value="">Todas</option>${Object.entries(kinds).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label><label>Amigo<select name="friend"><option value="">Todos (até o limite)</option></select></label><label>Gênero<select name="genre"><option value="">Todos</option></select></label><label>Máximo de relações<select name="limit"><option>10</option><option selected>20</option><option>30</option><option>50</option></select></label><label>Máximo de amigos<select name="friends"><option>3</option><option selected>5</option><option>10</option></select></label><label>Agrupamento<select name="group"><option value="auto">Automático (acima de 12 títulos)</option><option value="genres">Por gênero</option><option value="all">Todas as capas</option></select></label><button class="primary" type="submit">Atualizar grafo</button></form><p class="subtle">“Já vimos” considera obras concluídas ou com uma sessão anterior de conclusão. Cadastros manuais sem ano podem não ser reconhecidos como a mesma obra.</p><div id="social-graph" aria-live="polite"></div>`;
  const form=$('#graph-controls'),host=$('#social-graph');let result=null,busy=false;const expandedGenres=new Set();
  const paint=()=>{
    if(!result||!host.isConnected)return;
    const mediaKey=item=>item.node_key||item.friend.profile_code+':'+item.work.id;
    const uniqueCount=new Set(result.items.map(mediaKey)).size;const genreTitles=new Map();
    for(const item of result.items){const genre=tagKey(item.work.genres.split(',').map(x=>x.trim()).find(Boolean)||'Sem gênero');if(!genreTitles.has(genre))genreTitles.set(genre,new Set());genreTitles.get(genre).add(mediaKey(item));}
    const grouped=form.elements.group.value==='genres'||(form.elements.group.value==='auto'&&uniqueCount>12);
    const nodes=[];const friends=new Map();const groupNodes=new Map();const links=[];
    for(const item of result.items){
      const code=item.friend.profile_code;if(!friends.has(code)){const node={label:item.friend.display_name,type:'friend',code,person:item.friend};friends.set(code,node);nodes.push(node);}
      const genre=item.work.genres.split(',').map(x=>x.trim()).find(Boolean)||'Sem gênero';const genreKey=tagKey(genre);
      const collapsed=grouped&&(form.elements.group.value!=='auto'||genreTitles.get(genreKey).size>1)&&!expandedGenres.has(genreKey);const key=collapsed?'genre:'+genreKey:mediaKey(item);
      if(!groupNodes.has(key)){const node={label:collapsed?genre:item.work.title,type:collapsed?'group':'media',genreKey,relation:item.relation,items:[],cover:item.work.cover||''};groupNodes.set(key,node);nodes.push(node);}
      const node=groupNodes.get(key);node.items.push(item);if(!node.cover&&item.work.cover)node.cover=item.work.cover;
      const existing=links.find(link=>link.from===friends.get(code)&&link.to===node);
      if(!existing)links.push({from:friends.get(code),to:node,relation:item.relation});else if(existing.relation!==item.relation)existing.relation='mixed';
    }
    for(const node of nodes)if(node.items)node.count=new Set(node.items.map(mediaKey)).size;
    nodes.forEach((node,i)=>{const angle=2*Math.PI*i/Math.max(nodes.length,1)-Math.PI/2;node.x=400+310*Math.cos(angle);node.y=350+270*Math.sin(angle);node.index=i;});
    host.innerHTML=`<p>${uniqueCount} títulos · ${result.items.length} relações exibidas${result.limited?' · Limite aplicado; refine os filtros para explorar mais.':''}.</p><p class="graph-legend"><span class="graph-want">● Queremos ver</span> <span class="graph-seen">● Já vimos</span> <span class="graph-friend-want">● O amigo quer ver</span> <span class="graph-mixed">● Relações variadas</span></p>${nodes.length?`<div class="graph-tools" role="group" aria-label="Controles do grafo"><button type="button" class="secondary" data-graph-zoom="in" aria-label="Aproximar grafo">＋</button><button type="button" class="secondary" data-graph-zoom="out" aria-label="Afastar grafo">−</button><button type="button" class="secondary" id="graph-reset">Centralizar e reorganizar</button><button type="button" class="secondary" id="graph-motion" aria-pressed="false">Pausar movimento</button><button type="button" class="secondary" id="graph-collapse" ${grouped&&expandedGenres.size?'':'hidden'}>Reagrupar gêneros</button><output id="graph-zoom" aria-live="polite">100%</output></div><p class="subtle graph-help">Arraste as fotos e os títulos para organizar. Arraste o fundo para navegar. Use dois dedos ou a roda do mouse para ampliar. Clique em uma capa para abrir a ficha; clique em um gênero para expandir seus títulos.</p><div class="graph-scroll"><svg class="social-graph" viewBox="0 0 800 700" role="group" aria-label="Grafo interativo de mídias e amigos. Os mesmos dados estão disponíveis nos botões abaixo."><title>Relações de mídias entre amigos</title><g class="graph-viewport">${links.map((link,i)=>`<line data-graph-edge="${i}" x1="${link.from.x}" y1="${link.from.y}" x2="${link.to.x}" y2="${link.to.y}" class="graph-line graph-${link.relation}"/>`).join('')}${[...friends.values()].map(n=>`<line data-graph-self-edge="${n.index}" x1="400" y1="350" x2="${n.x}" y2="${n.y}" class="graph-self-line"/>`).join('')}<g transform="translate(400 350)" class="graph-self-node"><circle r="34" class="graph-self"/>${graphAvatarMarkup(currentUser,'graph-self-photo',30)}<text y="51" text-anchor="middle">Você</text></g>${nodes.map(node=>`<g class="graph-node" data-graph-node="${node.index}" transform="translate(${node.x} ${node.y})" tabindex="0" role="button" aria-label="${esc((node.type==='group'?'Expandir gênero ':node.type==='media'?'Abrir ficha de ':'Ver conexões de ')+node.label)}"><title>${esc(node.label)}</title><circle r="${node.type==='friend'||node.type==='group'?26:16}" class="${node.type==='friend'?'graph-friend':node.type==='group'?'graph-group-neutral':'graph-'+node.relation}"/>${node.type==='friend'?graphAvatarMarkup(node.person,'graph-photo-'+node.index,23):graphMediaMarkup(node)}<text y="${node.type==='media'?55:43}" text-anchor="middle">${esc(Array.from(node.label).slice(0,20).join(''))}${Array.from(node.label).length>20?'…':''}${node.type==='group'?' ('+node.count+')':''}</text></g>`).join('')}</g></svg></div><div class="graph-node-buttons">${nodes.map(node=>`<button type="button" class="secondary" data-graph-node="${node.index}">${node.type==='friend'?profileAvatar(node.person):node.type==='media'&&node.cover?`<img class="graph-button-cover" src="${esc(node.cover)}" alt="" loading="lazy">`:''}${esc(node.label)}${node.type==='group'?' · '+node.count+' títulos':''}</button>`).join('')}</div><div id="graph-selection" class="section"></div>`:empty('Nenhuma relação encontrada','Adicione amigos e ajuste os filtros. As bibliotecas continuam individuais.','')}`;
    const select=(index,activate=false)=>{
      const node=nodes[index];if(!node)return;highlightGraphNode(host,nodes,links,node);const items=node.type==='friend'?result.items.filter(item=>item.friend.profile_code===node.code):node.items;
      $('#graph-selection').innerHTML=`<h2>${esc(node.label)}</h2><ul class="graph-relations">${items.map(item=>`<li><button type="button" class="text-link" data-graph-work="${items.indexOf(item)}">${esc(item.work.title)}</button> · ${esc(kinds[item.work.kind])} · ${item.work.year||'Sem ano'}<p>${esc(graphRelationLabels[item.relation])} · <a class="text-link" href="#perfil/${encodeURIComponent(item.friend.profile_code)}">${esc(item.friend.display_name)}</a></p></li>`).join('')}</ul>`;
      host.querySelectorAll('[data-graph-work]').forEach(button=>button.onclick=()=>openGraphWork(items[Number(button.dataset.graphWork)]));
      if(activate&&node.type==='group'){expandedGenres.add(node.genreKey);paint();}
      else if(activate&&node.type==='media')openGraphWork(node.items[0]);
    };
    host.querySelectorAll('[data-graph-node]').forEach(button=>{button.onclick=()=>select(Number(button.dataset.graphNode),true);button.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(Number(button.dataset.graphNode),true);}};});
    if(nodes.length){select(nodes.findIndex(n=>n.type!=='friend'));mountDynamicGraph(host,nodes,links);host.querySelector('#graph-collapse').onclick=()=>{expandedGenres.clear();paint();};}
  };
  const load=async()=>{if(busy)return;busy=true;try{
    const params=new URLSearchParams(new FormData(form));params.delete('group');result=await api('social/graph?'+params);expandedGenres.clear();if(!host.isConnected)return;
    const friend=form.elements.friend,genre=form.elements.genre;const oldFriend=friend.value,oldGenre=genre.value;
    friend.innerHTML='<option value="">Todos (até o limite)</option>'+result.friends.map(p=>`<option value="${esc(p.profile_code)}">${esc(p.display_name)}</option>`).join('');friend.value=oldFriend;
    genre.innerHTML='<option value="">Todos</option>'+result.genres.map(g=>`<option>${esc(g)}</option>`).join('');genre.value=oldGenre;paint();
  }catch(error){toast(error.message);}finally{busy=false;}};
  form.onsubmit=e=>{e.preventDefault();load();};form.elements.group.onchange=paint;await load();
}
let connectionTimer=null,connectionUnread=0,connectionPolling=false,mediaReviewPending=0;
function formattedProfileCode(value){return String(value||'').replace(/^(.{4})(.{4})$/,'$1-$2');}
function paintConnectionBadge(count){
  connectionUnread=Number(count)||0;const badge=$('#connections-badge');
  badge.textContent=connectionUnread>99?'99+':String(connectionUnread);badge.hidden=!connectionUnread;
}
function paintMediaReviewBadge(count){const badge=$('#media-review-badge');mediaReviewPending=Number(count)||0;if(badge){badge.textContent=mediaReviewPending>99?'99+':String(mediaReviewPending);badge.hidden=!mediaReviewPending;}}
function stopConnectionNotifications(){clearInterval(connectionTimer);connectionTimer=null;paintConnectionBadge(0);paintMediaReviewBadge(0);const recBadge=$('#recommendations-badge');if(recBadge)recBadge.hidden=true;const clubBadge=$('#clubs-badge');if(clubBadge)clubBadge.hidden=true;}
async function refreshConnectionNotifications(){
  if(!currentUser||connectionPolling)return;connectionPolling=true;
  try{const result=await api('connections/summary');const changed=connectionUnread!==result.unread_count;paintConnectionBadge(result.unread_count);if(changed&&$('#connections-overview'))await loadConnectionsPanels();if(currentUser?.role==='admin'){const media=await api('admin/media/summary');const mediaChanged=mediaReviewPending!==media.pending_count;paintMediaReviewBadge(media.pending_count);if(mediaChanged&&$('#media-review-queue'))await loadMediaReviewQueue();}}catch{}finally{connectionPolling=false;refreshRecommendationBadge();refreshClubsBadge();}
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
  if(session.club_locked)return '<div class="shared-session-comment"><p class="spoiler-warning">Sessão de clube: notas e comentários aguardam a data e a conclusão de todos.</p></div>';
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
function showSharedWorkDetail(shared,work){
      const sessions=shared.sessions.filter(session=>session.work_id===work.id);
      showModal(work.title,`<div class="detail"><div class="poster">${work.cover?`<img src="${esc(work.cover)}" alt="Capa de ${esc(work.title)}">`:`<span class="placeholder">${esc(work.title)}</span>`}</div><div><h3>${esc(work.title)}</h3><p class="subtle">${esc(kinds[work.kind]||work.kind)} · ${work.year||'Sem ano'}</p><span class="pill">${esc(statusLabel(work.kind,work.status))}</span>${work.creator?`<p>${esc(work.creator)}</p>`:''}<p class="subtle">${esc(work.genres||'')}</p>${work.platform?`<p class="subtle">Plataformas: ${esc(work.platform)}</p>`:''}<p class="synopsis">${esc(work.synopsis)}</p></div></div><section class="section"><h3>Sessões e comentários de ${esc(shared.profile.display_name)}</h3>${sessions.length?sessions.map(session=>`<article class="entry"><div class="entry-date">${esc(dateLabel(session.date))}</div><div class="entry-content"><p class="subtle">${esc(sessionActivity(session,work))}</p>${session.status?`<p class="subtle">${esc(statusLabel(work.kind,session.status))}</p>`:''}<p>${session.rating!=null?'★ '+score(session.rating)+' / 5':'Sem avaliação'}</p>${sharedSessionComment(session)}</div></article>`).join(''):`<p class="subtle">Nenhuma sessão registrada para esta obra.</p>`}</section>`);
      if(shared.profile.profile_code!==currentUser.profile_code){
        const actions=document.createElement('div');actions.className='actions';
        const button=document.createElement('button');button.id='add-shared-work';button.type='button';button.className='primary';
        const label=statusesFor(work.kind)['quero-assistir'];button.textContent=label;actions.append(button);$('#modal-body .detail').after(actions);
        button.onclick=async()=>{button.disabled=true;button.textContent='Adicionando…';try{
          const result=await api('profiles/'+encodeURIComponent(shared.profile.profile_code)+'/works/'+work.id+'/add','POST',{});
          data=await api('state');if(!button.isConnected)return;button.disabled=false;button.textContent='Abrir minha ficha';button.onclick=()=>detail(result.work_id);
          toast(result.already_exists?'Esta obra já está na sua biblioteca.':'Obra adicionada à sua biblioteca.');
        }catch(error){if(button.isConnected){button.disabled=false;button.textContent=label;}toast(error.message);}};
      }
      bindSpoilerComments($('#modal-body'),shared.profile.profile_code);
}
let graphWorkRequest=0;
async function openGraphWork(item){
  const request=++graphWorkRequest;
  if(item.local_work_id&&data.works.some(work=>work.id===item.local_work_id)){detail(item.local_work_id);return;}
  const hash=location.hash;
  try{const shared=await api('profiles/'+encodeURIComponent(item.friend.profile_code)+'/works/'+item.work.id);if(location.hash!==hash||!currentUser||request!==graphWorkRequest)return;const work=shared.works.find(work=>work.id===item.work.id);if(!work)throw new Error('Obra não encontrada.');showSharedWorkDetail(shared,work);}catch(error){toast(error.message);}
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
    const detail=work=>showSharedWorkDetail(shared,work);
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
  $('#page').innerHTML=`<section class="login-card"><a class="brand" href="#"><img src="/icon-amber.svg" alt=""><span>Intencine<span class="brand-dot">.</span></span></a><h1>${setup?'Criar administrador':'Entre na sua biblioteca'}</h1><p class="subtle">${setup?'Use o código obtido no terminal do seu servidor. O catálogo atual será preservado nesta primeira conta.':'Seu catálogo, suas listas e suas histórias.'}</p><form id="login-form">${setup?field('Código de configuração','code','','password','required autocomplete="off"'):''}${field('Usuário','username','','text','required minlength="3" maxlength="40" autocomplete="username"')}${setup?field('Nome de exibição','display_name','','text','maxlength="80"'):''}${field('Senha','password','','password',`required ${setup?'minlength="10"':''} maxlength="128" autocomplete="${setup?'new-password':'current-password'}"`)}<div class="actions"><button type="submit" class="primary">${setup?'Criar administrador':'Entrar'}</button></div><p class="form-message" role="alert"></p></form></section>`;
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
