"""Recomendações dirigidas; cada destinatário decide sobre sua própria biblioteca."""
import json
import time
import accounts
import connections
import spoilers
import activity
import media_admin


def init_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS direct_recommendations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL REFERENCES users(id),
      recipient_id INTEGER NOT NULL REFERENCES users(id), sender_work_id INTEGER NOT NULL,
      work_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', reason TEXT NOT NULL DEFAULT '',
      recipient_work_id INTEGER, created_at INTEGER NOT NULL, answered_at INTEGER)''')
    db.execute('CREATE INDEX IF NOT EXISTS direct_rec_inbox ON direct_recommendations(recipient_id,id)')
    db.execute('CREATE INDEX IF NOT EXISTS direct_rec_sent ON direct_recommendations(sender_id,id)')


def allowed(db,user_id,record_id):
    row=db.execute('SELECT * FROM direct_recommendations WHERE id=? AND recipient_id=?',(record_id,user_id)).fetchone()
    if not row:raise connections.Forbidden('Recomendação indisponível.')
    if not connections.are_friends(db,row['sender_id'],user_id) or db.execute('SELECT COUNT(*) FROM users WHERE id IN (?,?) AND active=1',(user_id,row['sender_id'])).fetchone()[0]!=2:
        raise connections.Forbidden('Esta recomendação exige uma amizade ativa.')
    return row


def send(root,user_id,raw,work):
    target=connections.view_target(root,user_id,raw.get('code'))
    if target['id']==user_id:raise ValueError('Escolha um amigo para recomendar.')
    if not work:raise ValueError('Obra não encontrada na sua biblioteca.')
    # Metadata only: never send lists, reviews, ratings or sessions.
    fields=('title','kind','year','genres','synopsis','cover','source','source_id','creator','publisher','isbn','edition','platform','album_title','total_episodes','runtime','total_pages','total_tracks','duration_seconds','tracklist')
    snapshot={key:work[key] for key in fields}
    with accounts.connect(root) as db:
        connections.charge(db,user_id,'direct-recommendation',30)
        db.execute('BEGIN IMMEDIATE')
        previous=db.execute("SELECT id FROM direct_recommendations WHERE sender_id=? AND recipient_id=? AND sender_work_id=? AND status='pending'",(user_id,target['id'],work['id'])).fetchone()
        if previous:return {'id':previous['id'],'existing':True}
        record_id=db.execute('INSERT INTO direct_recommendations(sender_id,recipient_id,sender_work_id,work_json,created_at) VALUES (?,?,?,?,?)',(user_id,target['id'],work['id'],json.dumps(snapshot,ensure_ascii=False),time.time_ns()//1000000)).lastrowid
        return {'id':record_id}


def pending_count(db,user_id):
    return db.execute('''SELECT COUNT(*) FROM direct_recommendations r JOIN users u ON u.id=r.sender_id WHERE r.recipient_id=? AND r.status='pending' AND u.active=1 AND EXISTS (SELECT 1 FROM follows f WHERE (f.follower_id=r.sender_id AND f.following_id=r.recipient_id) OR (f.follower_id=r.recipient_id AND f.following_id=r.sender_id))''',(user_id,)).fetchone()[0]


def summary(root,user_id):
    with accounts.connect(root) as db:return {'pending_count':pending_count(db,user_id)}


def listing(root,user_id,params):
    sent=params.get('sent',[''])[0]=='1';field='sender_id' if sent else 'recipient_id'
    try:before=int(params.get('before',[str(2**63-1)])[0])
    except (ValueError,TypeError):raise ValueError('Página inválida.')
    if not 0<before<2**63:raise ValueError('Página inválida.')
    with accounts.connect(root) as db:
        rows=db.execute(f'''SELECT r.*,s.display_name AS sender_name,s.profile_code AS sender_code,
          t.display_name AS recipient_name,t.profile_code AS recipient_code
          FROM direct_recommendations r JOIN users s ON s.id=r.sender_id JOIN users t ON t.id=r.recipient_id
          WHERE r.{field}=? AND r.id<? AND s.active=1 AND t.active=1 AND EXISTS
          (SELECT 1 FROM follows f WHERE (f.follower_id=r.sender_id AND f.following_id=r.recipient_id)
          OR (f.follower_id=r.recipient_id AND f.following_id=r.sender_id)) ORDER BY r.id DESC LIMIT 31''',(user_id,before)).fetchall()
        items=[]
        for row in rows[:30]:
            work=json.loads(row['work_json']);work={k:work[k] for k in ('title','kind','year','genres','synopsis')}
            items.append({'id':row['id'],'work':work,'sender':{'display_name':row['sender_name'],'profile_code':row['sender_code']},'recipient':{'display_name':row['recipient_name'],'profile_code':row['recipient_code']},'status':row['status'],'reason':row['reason'],'created_at':row['created_at']})
        pending=pending_count(db,user_id)
        return {'items':items,'next_before':rows[29]['id'] if len(rows)>30 else None,'pending_count':pending}


def respond(root,user_id,record_id,raw,library_db,clean_work,register_tags,copy_cover):
    action=raw.get('action')
    if action not in ('want','seen','decline'):raise ValueError('Resposta inválida.')
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE');row=allowed(db,user_id,record_id)
        if row['status']!='pending':return {'status':row['status'],'work_id':row['recipient_work_id'],'already_answered':True}
        if action=='decline':
            reason=raw.get('reason')
            if not isinstance(reason,str) or not 1<=len(reason.strip())<=1000:raise ValueError('Informe um motivo de até 1.000 caracteres.')
            db.execute("UPDATE direct_recommendations SET status='declined',reason=?,answered_at=? WHERE id=?",(reason.strip(),time.time_ns()//1000000,record_id))
            return {'status':'declined'}
        source=json.loads(row['work_json'])
        existing=[dict(w) for w in library_db.execute('SELECT * FROM works')]
        match=next((w for w in existing if spoilers.same_work(w,source)),None)
        # A previous form preparation is safe to retry, even for a manual work without a year.
        if row['recipient_work_id']:
            match=next((w for w in existing if w['id']==row['recipient_work_id'] and (spoilers.same_work(w,source) or all(w.get(k)==source.get(k) for k in ('kind','title','year','source','source_id','isbn','creator')))),match)
        if match:work_id=match['id']
        else:
            source.update(lists='',rating=None,review='',status='quero-assistir')
            source['cover']=copy_cover(row['sender_id'],source.get('cover',''))
            values=clean_work(source);values['genres']=register_tags(library_db,'category',values['genres'])
            work_id=library_db.execute(f"INSERT INTO works ({','.join(values)}) VALUES ({','.join('?' for _ in values)})",list(values.values())).lastrowid
            library_db.execute("UPDATE works SET base_status='quero-assistir' WHERE id=?",(work_id,))
            media_admin.created(library_db,work_id);activity.record(library_db,'work',work_id,status='quero-assistir')
        # Never overwrite an existing work's sessions or latest status.
        library_db.commit()
        db.execute('UPDATE direct_recommendations SET recipient_work_id=? WHERE id=?',(work_id,record_id))
        if action=='want':db.execute("UPDATE direct_recommendations SET status='want',answered_at=? WHERE id=?",(time.time_ns()//1000000,record_id))
        return {'status':'pending-session' if action=='seen' else 'want','work_id':work_id}


def validate_session(root,user_id,record_id,work_id):
    if type(record_id) is not int:raise ValueError('Recomendação inválida.')
    with accounts.connect(root) as db:
        row=allowed(db,user_id,record_id)
        if row['status']!='pending' or row['recipient_work_id']!=work_id:raise ValueError('Esta sessão não corresponde à recomendação pendente.')


def complete(root,user_id,record_id,work_id):
    with accounts.connect(root) as db:
        row=allowed(db,user_id,record_id)
        if row['recipient_work_id']!=work_id:raise ValueError('Sessão de outra obra.')
        db.execute("UPDATE direct_recommendations SET status='seen',answered_at=? WHERE id=? AND status='pending'",(time.time_ns()//1000000,record_id))
