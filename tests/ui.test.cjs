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
async function setup(hash='biblioteca'){
  const dom=new JSDOM(fs.readFileSync(path.join(root,'static/index.html'),'utf8'),{url:'http://localhost/#'+hash,runScripts:'outside-only'});
  const win=dom.window;
  win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  win.HTMLDialogElement.prototype.close=function(){this.open=false;};
  win.confirm=()=>true;
  const state={works:[work(1,'Filme de ação','Ação, Aventura','Favoritos','concluido'),work(2,'História misteriosa','Mistério','','assistindo'),work(3,'Drama para rever','Drama','Rever')],sessions:[],categories:['Ação','Aventura','Drama','Ficção científica','Mistério'],lists:['Favoritos','Rever']};
  const requests=[];
  win.fetch=async(url,options={})=>{
    const body=options.body?JSON.parse(options.body):null;requests.push({url,body});
    let result;
    if(url==='/api/state')result=structuredClone(state);
    else if(url==='/api/tags'){
      const catalog=body.type==='list'?state.lists:state.categories;
      let name=catalog.find(x=>normalize(x)===normalize(body.name));
      if(!name){name=body.name.trim();catalog.push(name);}
      result={name,type:body.type};
    }else if(url==='/api/lists/members'){
      for(const w of state.works){const tags=w.lists.split(',').map(x=>x.trim()).filter(x=>x&&x!==body.name);if(body.work_ids.includes(w.id))tags.push(body.name);w.lists=tags.join(', ');}
      result={ok:true};
    }else if(url==='/api/works'){
      const id=Math.max(...state.works.map(w=>w.id))+1;state.works.push({...body,id,progress:0});result={id};
    }else throw new Error('Requête inattendue: '+url);
    return {ok:true,json:async()=>result};
  };
  win.eval(fs.readFileSync(path.join(root,'static/app.js'),'utf8'));
  await until(()=>win.document.querySelector('#page h1'));
  const $=s=>win.document.querySelector(s);
  const input=(s,value)=>{$(s).value=value;$(s).dispatchEvent(new win.Event('input',{bubbles:true}));};
  const submit=s=>$(s).dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));
  return {dom,win,state,requests,$,input,submit};
}

test('categorias sugerem por texto sem acento e ficam como tags removíveis',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());
  x.$('#add-work').click();x.$('#manual-work').click();
  x.input('#tags-genres','aca');
  const suggestion=x.$('#tags-genres-options [data-choice]');assert.equal(suggestion.textContent,'Ação');suggestion.click();
  await until(()=>x.$('input[name=genres]').value==='Ação');
  assert.match(x.$('.tag-chip').textContent,/Ação/);
  x.$('[aria-label="Remover Ação"]').click();assert.equal(x.$('input[name=genres]').value,'');
});

test('criar categoria com + persiste e listas também têm seleção por tags',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('#add-work').click();x.$('#manual-work').click();
  x.input('#tags-genres','Cinema brasileiro');assert.match(x.$('.create-tag').textContent,/Criar Cinema brasileiro/);x.$('.create-tag').click();
  await until(()=>x.$('input[name=genres]').value==='Cinema brasileiro');assert.ok(x.state.categories.includes('Cinema brasileiro'));
  x.input('#tags-lists','favo');x.$('#tags-lists-options [data-choice]').click();await until(()=>x.$('input[name=lists]').value==='Favoritos');
  assert.equal(x.$('#tags-lists-options .create-tag'),null);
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
  x.$('#add-work').click();x.$('#manual-work').click();assert.equal(x.$('input[name=lists]').value,'Para sábado');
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

test('salvar obra envia categorias e listas selecionadas, bloqueando texto ainda não escolhido',async t=>{
  const x=await setup();t.after(()=>x.dom.window.close());x.$('#add-work').click();x.$('#manual-work').click();x.input('#f-title','Minha obra');x.input('#tags-genres','Mistério');x.submit('#work-form');await tick();
  assert.ok(!x.requests.some(r=>r.url==='/api/works'));
  x.$('#tags-genres-options [data-choice]').click();await until(()=>x.$('input[name=genres]').value==='Mistério');x.submit('#work-form');await until(()=>x.requests.some(r=>r.url==='/api/works'));
  assert.equal(x.requests.find(r=>r.url==='/api/works').body.genres,'Mistério');
});
