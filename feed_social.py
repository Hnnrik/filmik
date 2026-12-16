"""Interações de atividades; autorização renovada em cada consulta e alteração."""
import re
import sqlite3
import time
from contextlib import closing
import accounts
import activity
import connections


def interact(root, viewer_id, supplied, event_key, method='GET', action='', raw=None):
    raw=raw or {}
    target=connections.view_target(root,viewer_id,supplied)
    if not re.fullmatch(r'(work|session):[1-9][0-9]{0,17}',event_key):
        raise ValueError('Atividade inválida.')
    path=accounts.library(root,target)/'filmik.sqlite3'
    if not path.is_file():raise ValueError('Atividade não encontrada.')
    with closing(sqlite3.connect(path,timeout=20)) as db:
        db.row_factory=sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        with db:
            exists=db.execute("SELECT 1 FROM sqlite_master WHERE name='activity_events'").fetchone()
            event=db.execute('SELECT 1 FROM activity_events WHERE event_key=?',(event_key,)).fetchone() if exists else any(e['event_key']==event_key for e in activity.historical(db))
            if not event:raise ValueError('Atividade não encontrada.')
            if method!='GET':
                activity.init_schema(db)
                if action=='like' and method in ('PUT','DELETE'):
                    if method=='PUT':db.execute('INSERT OR IGNORE INTO activity_likes VALUES (?,?)',(event_key,viewer_id))
                    else:db.execute('DELETE FROM activity_likes WHERE event_key=? AND user_id=?',(event_key,viewer_id))
                elif action=='comments' and method=='POST':
                    text=raw.get('text');spoiler=raw.get('spoiler',False)
                    if not isinstance(text,str) or not 1<=len(text.strip())<=2000 or type(spoiler) is not bool:
                        raise ValueError('Escreva um comentário de até 2.000 caracteres.')
                    if any(ord(c)<32 and c not in '\n\t' for c in text):raise ValueError('Comentário inválido.')
                    with accounts.connect(root) as auth:
                        connections.charge(auth,viewer_id,'feed-comment',30)
                    db.execute('INSERT INTO activity_comments(event_key,user_id,text,spoiler,created_at) VALUES (?,?,?,?,?)',(event_key,viewer_id,text.strip(),int(spoiler),time.time_ns()//1000000))
                elif action=='comments' and method=='DELETE':
                    comment_id=raw.get('id')
                    if type(comment_id) is not int:raise ValueError('Comentário inválido.')
                    row=db.execute('SELECT user_id FROM activity_comments WHERE id=? AND event_key=?',(comment_id,event_key)).fetchone()
                    if not row or (row['user_id']!=viewer_id and target['id']!=viewer_id):
                        raise connections.Forbidden('Você só pode excluir seus comentários ou comentários nas suas atividades.')
                    db.execute('DELETE FROM activity_comments WHERE id=? AND event_key=?',(comment_id,event_key))
                elif action!='reveal' or method!='POST':raise ValueError('Ação inválida.')
            ready=db.execute("SELECT 1 FROM sqlite_master WHERE name='activity_comments'").fetchone()
            if not ready:return {'likes':0,'liked':False,'comments':[],'next_before':None}
            people={p['id']:p for p in connections.friend_targets(root,target['id'])}
            people[target['id']]=target
            ids=tuple(people);marks=','.join('?' for _ in ids)
            likes=db.execute(f'SELECT user_id FROM activity_likes WHERE event_key=? AND user_id IN ({marks})',(event_key,*ids)).fetchall()
            if action=='reveal' and (type(raw.get('id')) is not int or raw['id']<=0):raise ValueError('Comentário inválido.')
            before=raw.get('before')
            if before is not None and (type(before) is not int or not 0<before<2**63):raise ValueError('Página inválida.')
            rows=db.execute(f'SELECT * FROM activity_comments WHERE event_key=? AND user_id IN ({marks}) AND id<? ORDER BY id DESC LIMIT 51',(event_key,*ids,before or 2**63-1)).fetchall()
            comments=[]
            for row in rows[:50]:
                hidden=bool(row['spoiler']) and row['user_id']!=viewer_id and not (action=='reveal' and raw.get('id')==row['id'])
                comments.append({'id':row['id'],'author':connections.profile(people[row['user_id']]),'text':None if hidden else row['text'],'spoiler_hidden':hidden,'created_at':row['created_at'],'can_delete':row['user_id']==viewer_id or target['id']==viewer_id})
            return {'likes':len(likes),'liked':any(r['user_id']==viewer_id for r in likes),'comments':list(reversed(comments)),'next_before':rows[49]['id'] if len(rows)>50 else None}
