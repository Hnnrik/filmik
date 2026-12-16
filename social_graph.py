"""Relações entre bibliotecas de amigos, sem expor sessões ou listas privadas."""
from contextlib import closing
import sqlite3
import re
import accounts
import connections
import spoilers

READ_LIMIT=3000


def library_works(path):
    if not path.is_file():return [],False
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True,timeout=20)) as db:
        db.row_factory=sqlite3.Row
        rows=[dict(r) for r in db.execute('''SELECT w.id,w.title,w.kind,w.year,w.genres,w.creator,w.isbn,w.source,w.source_id,w.status,w.cover,
          (w.status='concluido' OR done.work_id IS NOT NULL) AS completed
          FROM works w LEFT JOIN (SELECT DISTINCT work_id FROM sessions WHERE status='concluido') done
          ON done.work_id=w.id ORDER BY w.id DESC LIMIT ?''', (READ_LIMIT+1,))]
    return rows[:READ_LIMIT],len(rows)>READ_LIMIT


def identities(work):
    kind=work['kind'];keys=[]
    if work.get('source') and work.get('source_id'):keys.append((kind,'api',spoilers.normalized(work['source']),str(work['source_id']).strip().casefold()))
    if kind=='livro' and work.get('isbn'):
        import re
        keys.append((kind,'isbn',re.sub(r'[^0-9X]','',work['isbn'].upper())))
    if work.get('year'):keys.append((kind,'manual',spoilers.normalized(work['title']),work['year']))
    return keys


def build(root,user_id,library,params):
    def bounded(name,default,maximum):
        try:value=int(params.get(name,[str(default)])[0])
        except (ValueError,TypeError):raise ValueError('Limite inválido.')
        if not 1<=value<=maximum:raise ValueError('Limite inválido.')
        return value
    limit=bounded('limit',20,50);friend_limit=bounded('friends',5,10)
    relation=params.get('relation',['all'])[0];kind=params.get('kind',[''])[0];genre=params.get('genre',[''])[0]
    if relation not in ('all','want','seen','friend-want'):raise ValueError('Relação inválida.')
    if kind and kind not in ('filme','serie','anime','livro','jogo','musica','album'):raise ValueError('Mídia inválida.')
    if len(genre)>1000:raise ValueError('Gênero inválido.')
    all_friends=connections.friend_targets(root,user_id)
    selected=params.get('friend',[''])[0]
    targets=[p for p in all_friends if not selected or p['profile_code']==selected][:friend_limit]
    own,truncated=library_works(library/'filmik.sqlite3');index={}
    for work in own:
        for key in identities(work):index.setdefault(key,[]).append(work)
    items=[];genres=set();used=[]
    for person in targets:
        target=connections.view_target(root,user_id,person['profile_code'])
        works,cut=library_works(accounts.library(root,target)/'filmik.sqlite3');truncated|=cut
        used.append(connections.profile(target))
        for work in works:
            for name in work['genres'].split(','):
                if name.strip():genres.add(name.strip())
            if kind and work['kind']!=kind:continue
            if genre and spoilers.normalized(genre) not in [spoilers.normalized(g) for g in work['genres'].split(',')]:continue
            candidates={w['id']:w for key in identities(work) for w in index.get(key,[])}
            matches=[w for w in candidates.values() if spoilers.same_work(w,work)]
            common_want=work['status']=='quero-assistir' and any(w['status']=='quero-assistir' for w in matches)
            common_seen=bool(work['completed']) and any(w['completed'] for w in matches)
            rel='want' if common_want else 'seen' if common_seen else 'friend-want' if work['status']=='quero-assistir' else None
            if not rel or (relation!='all' and relation!=rel):continue
            valid_cover=re.fullmatch(r'/covers/([a-f0-9]{64}\.(?:jpg|png|webp))',work['cover'] or '')
            local=matches[0] if matches else None
            own_cover=local.get('cover','') if local else ''
            cover=f"/api/profiles/{target['profile_code']}/covers/{valid_cover[1]}" if valid_cover else own_cover if re.fullmatch(r'/covers/[a-f0-9]{64}\.(?:jpg|png|webp)',own_cover or '') else ''
            items.append({'friend':connections.profile(target),'work':{**{k:work[k] for k in ('id','title','kind','year','genres')},'cover':cover},'local_work_id':local['id'] if local else None,'relation':rel,'_identity':work})
    items.sort(key=lambda x:({'want':0,'seen':1,'friend-want':2}[x['relation']],spoilers.normalized(x['work']['title']),x['friend']['profile_code']))
    media=[];page=items[:limit]
    for item in page:
        identity=item.pop('_identity')
        node=next((i for i,w in enumerate(media) if spoilers.same_work(w,identity)),None)
        if node is None:node=len(media);media.append(identity)
        item['node_key']='media:'+str(node)
    return {'items':page,'total':len(items),'limited':truncated or len(items)>limit or (not selected and len(all_friends)>friend_limit),'friends':[connections.profile(p) for p in all_friends],'shown_friends':used,'genres':sorted(genres),'read_limit':READ_LIMIT}
