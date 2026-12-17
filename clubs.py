"""Clubes privados, rodadas e liberação conjunta de sessões."""
import datetime as dt
import hashlib
import json
import re
import sqlite3
import time
from contextlib import closing
import accounts
import connections
import spoilers
import activity
import media_admin

MAX_MEMBERS=20
META=('title','kind','year','genres','synopsis','cover','source','source_id','creator','publisher','isbn','edition','platform','album_title','total_episodes','runtime','total_pages','total_tracks','duration_seconds','tracklist')


def today():return dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).date().isoformat()
def now():return time.time_ns()//1000000


def init_schema(db):
    for sql in (
        '''CREATE TABLE IF NOT EXISTS clubs (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,
          description TEXT NOT NULL,owner_id INTEGER NOT NULL REFERENCES users(id),created_at INTEGER NOT NULL,archived INTEGER NOT NULL DEFAULT 0)''',
        '''CREATE TABLE IF NOT EXISTS club_members (club_id INTEGER NOT NULL REFERENCES clubs(id),user_id INTEGER NOT NULL REFERENCES users(id),
          status TEXT NOT NULL CHECK(status IN ('invited','member','declined','left')),inviter_id INTEGER NOT NULL,
          joined_at INTEGER,PRIMARY KEY(club_id,user_id))''',
        '''CREATE TABLE IF NOT EXISTS club_rounds (id INTEGER PRIMARY KEY AUTOINCREMENT,club_id INTEGER NOT NULL REFERENCES clubs(id),
          number INTEGER NOT NULL,work_json TEXT NOT NULL,release_date TEXT NOT NULL,created_at INTEGER NOT NULL,
          released_at INTEGER,UNIQUE(club_id,number))''',
        '''CREATE TABLE IF NOT EXISTS club_participants (round_id INTEGER NOT NULL REFERENCES club_rounds(id),user_id INTEGER NOT NULL REFERENCES users(id),
          work_id INTEGER,identity TEXT,completed_at INTEGER,left_at INTEGER,PRIMARY KEY(round_id,user_id))''',
        'CREATE INDEX IF NOT EXISTS club_member_user ON club_members(user_id,status)',
        'CREATE INDEX IF NOT EXISTS club_participant_user ON club_participants(user_id,work_id)',
    ):db.execute(sql)
    from club_voting import init_schema as init_voting
    init_voting(db)
    from club_notifications import init_schema as init_notifications
    init_notifications(db)


def init_library(db):
    db.execute('''CREATE TABLE IF NOT EXISTS club_session_rounds (
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,round_id INTEGER NOT NULL,
      PRIMARY KEY(session_id,round_id))''')
    db.execute('CREATE INDEX IF NOT EXISTS club_session_round ON club_session_rounds(round_id,session_id)')
    db.execute('''CREATE TABLE IF NOT EXISTS club_work_imports (
      round_id INTEGER PRIMARY KEY,work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,identity TEXT NOT NULL)''')


def fingerprint(work):
    return hashlib.sha256(json.dumps({k:work.get(k) for k in ('kind','title','year','source','source_id','isbn','creator')},sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def require_member(db,club_id,user_id,owner=False):
    row=db.execute("SELECT c.* FROM clubs c JOIN club_members m ON m.club_id=c.id WHERE c.id=? AND m.user_id=? AND m.status='member'",(club_id,user_id)).fetchone()
    if not row or (owner and row['owner_id']!=user_id):raise connections.Forbidden('Você não pode acessar ou alterar este clube.')
    return row


def get_round(db,club_id,round_id):
    row=db.execute('SELECT * FROM club_rounds WHERE id=? AND club_id=?',(round_id,club_id)).fetchone()
    if not row:raise ValueError('Rodada não encontrada.')
    return row


def roster(db,round_id):
    return db.execute('''SELECT p.*,u.display_name,u.profile_code,u.avatar_file FROM club_participants p
      JOIN club_rounds r ON r.id=p.round_id JOIN club_members m ON m.club_id=r.club_id AND m.user_id=p.user_id
      JOIN users u ON u.id=p.user_id WHERE p.round_id=? AND p.left_at IS NULL AND m.status='member' AND u.active=1 ORDER BY u.id''',(round_id,)).fetchall()


def released(db,row):
    if row['released_at'] is not None:return True
    people=roster(db,row['id'])
    if row['release_date']<=today() and people and all(p['completed_at'] is not None for p in people):
        db.execute('UPDATE club_rounds SET released_at=COALESCE(released_at,?) WHERE id=?',(now(),row['id']))
        return True
    return False


def locked(root,round_ids):
    if not round_ids:return False
    with accounts.connect(root) as db:
        for round_id in round_ids:
            row=db.execute('SELECT * FROM club_rounds WHERE id=?',(round_id,)).fetchone()
            if row is None or not released(db,row):return True
    return False


def session_links(db,session_id):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name='club_session_rounds'").fetchone():return []
    return [r[0] for r in db.execute('SELECT round_id FROM club_session_rounds WHERE session_id=?',(session_id,))]


def validate_links(root,user_id,ids):
    if not isinstance(ids,list) or len(ids)>50 or any(type(i) is not int or not 0<i<2**63 for i in ids):raise ValueError('Vínculo de clube inválido.')
    with accounts.connect(root) as db:
        for round_id in ids:
            if not db.execute('SELECT 1 FROM club_participants WHERE round_id=? AND user_id=?',(round_id,user_id)).fetchone():raise ValueError('A sessão pertence a uma rodada de outro usuário.')


def current_links(root,user_id,work):
    with accounts.connect(root) as db:
        rows=db.execute('''SELECT r.* FROM club_participants p JOIN club_rounds r ON r.id=p.round_id
          JOIN clubs c ON c.id=r.club_id JOIN club_members m ON m.club_id=c.id AND m.user_id=p.user_id
          WHERE p.user_id=? AND p.left_at IS NULL AND m.status='member' AND c.archived=0
          AND r.id=(SELECT MAX(id) FROM club_rounds WHERE club_id=c.id)''',(user_id,)).fetchall()
        ids=[r['id'] for r in rows if not released(db,r) and (spoilers.same_work(work,json.loads(r['work_json'])) or fingerprint(work)==fingerprint(json.loads(r['work_json'])))]
        for round_id in ids:db.execute('UPDATE club_participants SET work_id=? WHERE round_id=? AND user_id=?',(work['id'],round_id,user_id))
        return ids


def validate_session(root,user_id,round_id,work):
    if type(round_id) is not int or round_id<=0:raise ValueError('Rodada inválida.')
    with accounts.connect(root) as db:
        row=db.execute('SELECT * FROM club_rounds WHERE id=?',(round_id,)).fetchone()
        if not row:raise connections.Forbidden('Rodada indisponível.')
        club=require_member(db,row['club_id'],user_id)
        participant=db.execute('SELECT * FROM club_participants WHERE round_id=? AND user_id=? AND left_at IS NULL',(round_id,user_id)).fetchone()
        meta=json.loads(row['work_json'])
        if club['archived'] or not participant or participant['work_id']!=work['id'] or not (spoilers.same_work(work,meta) or fingerprint(work)==fingerprint(meta)):
            raise ValueError('Prepare a obra desta rodada antes de registrar a sessão.')


def record_session(root,user_id,db,session_id,work_id,status,extra_ids=(),auto=True):
    work=dict(db.execute('SELECT * FROM works WHERE id=?',(work_id,)).fetchone())
    ids=(set(current_links(root,user_id,work)) if auto else set())|set(extra_ids)
    for round_id in ids:db.execute('INSERT OR IGNORE INTO club_session_rounds VALUES (?,?)',(session_id,round_id))
    return ids


def complete_from_session(root,user_id,ids):
    with accounts.connect(root) as auth:
        for round_id in ids:auth.execute('UPDATE club_participants SET completed_at=COALESCE(completed_at,?) WHERE round_id=? AND user_id=? AND left_at IS NULL',(now(),round_id,user_id))


def list_clubs(root,user_id):
    with accounts.connect(root) as db:
        rows=db.execute('''SELECT c.*,m.status,u.display_name,u.profile_code FROM clubs c JOIN club_members m ON m.club_id=c.id
          JOIN users u ON u.id=c.owner_id WHERE m.user_id=? AND m.status IN ('member','invited') ORDER BY c.id DESC LIMIT 100''',(user_id,)).fetchall()
        items=[]
        for row in rows:
            current=db.execute('SELECT work_json,release_date FROM club_rounds WHERE club_id=? ORDER BY id DESC LIMIT 1',(row['id'],)).fetchone()
            items.append({'id':row['id'],'name':row['name'],'description':row['description'],'status':row['status'],'archived':bool(row['archived']),
              'owner':{'display_name':row['display_name'],'profile_code':row['profile_code']},'work_title':json.loads(current['work_json'])['title'] if current else '',
              'release_date':current['release_date'] if current else None})
        return {'items':items,'pending_count':sum(i['status']=='invited' and not i['archived'] for i in items)}


def round_public(db,row,user_id):
    work=json.loads(row['work_json']);open_now=released(db,row);people=roster(db,row['id'])
    me=db.execute('SELECT * FROM club_participants WHERE round_id=? AND user_id=?',(row['id'],user_id)).fetchone()
    return {'id':row['id'],'number':row['number'],'release_date':row['release_date'],'released':open_now,
      'work':{**{k:work.get(k) for k in ('title','kind','year','genres','synopsis')},'cover':f"/api/clubs/{row['club_id']}/rounds/{row['id']}/cover" if work.get('cover') else ''},
      'participants':[dict(connections.profile(p),completed=p['completed_at'] is not None,is_me=p['user_id']==user_id) for p in people],
      'participating':bool(me and me['left_at'] is None),'work_id':me['work_id'] if me and me['left_at'] is None else None,
      'completed':bool(me and me['completed_at'] is not None)}


def detail(root,user_id,club_id,before=None):
    with accounts.connect(root) as db:
        club=require_member(db,club_id,user_id)
        rows=db.execute('SELECT * FROM club_rounds WHERE club_id=? AND id<? ORDER BY id DESC LIMIT 11',(club_id,before or 2**63-1)).fetchall()
        current=db.execute('SELECT * FROM club_rounds WHERE club_id=? ORDER BY id DESC LIMIT 1',(club_id,)).fetchone()
        members=db.execute("SELECT u.*,m.status FROM club_members m JOIN users u ON u.id=m.user_id WHERE m.club_id=? AND m.status IN ('member','invited') AND u.active=1 ORDER BY u.id",(club_id,)).fetchall()
        return {'club':{'id':club['id'],'name':club['name'],'description':club['description'],'archived':bool(club['archived']),'is_owner':club['owner_id']==user_id},
          'members':[dict(connections.profile(p),status=p['status'],is_me=p['id']==user_id) for p in members],
          'rounds':[round_public(db,r,user_id) for r in rows[:10]],'current_round_id':current['id'] if current else None,
          'can_start_round':not club['archived'] and (not current or released(db,current)),'next_before':rows[9]['id'] if len(rows)>10 else None}


def source_work(db,raw):
    work_id=raw.get('work_id')
    if type(work_id) is not int:raise ValueError('Escolha uma obra da sua biblioteca.')
    work=db.execute('SELECT * FROM works WHERE id=?',(work_id,)).fetchone()
    if not work:raise ValueError('Obra não encontrada na sua biblioteca.')
    return dict(work)


def release_date(raw):
    try:date=dt.date.fromisoformat(raw.get('release_date','')).isoformat()
    except (ValueError,TypeError):raise ValueError('Informe uma data de liberação válida.')
    if date<today() or date>'2200-12-31':raise ValueError('A data de liberação deve ser hoje ou no futuro (Brasília).')
    return date


def insert_round(db,club_id,metadata,date,previous,actor_id):
    round_id=db.execute('INSERT INTO club_rounds(club_id,number,work_json,release_date,created_at) VALUES (?,?,?,?,?)',
      (club_id,previous['number']+1 if previous else 1,json.dumps(metadata,ensure_ascii=False),date,now())).lastrowid
    db.execute("INSERT INTO club_participants(round_id,user_id) SELECT ?,m.user_id FROM club_members m JOIN users u ON u.id=m.user_id WHERE m.club_id=? AND m.status='member' AND u.active=1",(round_id,club_id))
    import club_notifications
    club_notifications.emit(db,club_id,actor_id,'round_started','round:'+str(round_id),metadata['title'],now(),round_id)
    return round_id


def start_round(root,user_id,club_id,raw,library_db,copy_art):
    work=source_work(library_db,raw);date=release_date(raw)
    metadata={key:work.get(key,'') for key in META};metadata['cover']=copy_art(work.get('cover') or '')
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE');club=require_member(db,club_id,user_id)
        if club['archived']:raise ValueError('Este clube está arquivado.')
        previous=db.execute('SELECT * FROM club_rounds WHERE club_id=? ORDER BY id DESC LIMIT 1',(club_id,)).fetchone()
        if previous and not released(db,previous):raise ValueError('A rodada atual precisa ser liberada antes de iniciar outra.')
        import club_voting
        cycle=previous['id'] if previous else 0
        if club_voting.has_open(db,club_id,cycle):raise ValueError('Há sugestões em votação. Encerre a votação para escolher a próxima obra.')
        round_id=insert_round(db,club_id,metadata,date,previous,user_id)
        db.execute("UPDATE club_suggestions SET status='closed' WHERE club_id=? AND cycle_round_id=? AND status='open'",(club_id,cycle))
        # The selecting member already owns this work; other participants prepare their copy on opening the round.
        db.execute('UPDATE club_participants SET work_id=?,identity=? WHERE round_id=? AND user_id=?',(work['id'],fingerprint(metadata),round_id,user_id))
        return {'id':round_id}


def create(root,user_id,raw):
    name=raw.get('name');description=raw.get('description','')
    if not isinstance(name,str) or not 1<=len(name.strip())<=80 or not isinstance(description,str) or len(description)>1000:raise ValueError('Informe nome de até 80 e descrição de até 1.000 caracteres.')
    with accounts.connect(root) as db:
        connections.charge(db,user_id,'club-create',10)
        if db.execute("SELECT COUNT(*) FROM club_members WHERE user_id=? AND status IN ('member','invited')",(user_id,)).fetchone()[0]>=100:raise ValueError('Você atingiu o limite de clubes.')
        club_id=db.execute('INSERT INTO clubs(name,description,owner_id,created_at) VALUES (?,?,?,?)',(name.strip(),description.strip(),user_id,now())).lastrowid
        db.execute("INSERT INTO club_members VALUES (?,?,'member',?,?)",(club_id,user_id,user_id,now()))
        return {'id':club_id}


def invite(root,user_id,club_id,code):
    target=connections.view_target(root,user_id,code)
    if target['id']==user_id:raise ValueError('Escolha um amigo.')
    with accounts.connect(root) as db:
        connections.charge(db,user_id,'club-invite',30);db.execute('BEGIN IMMEDIATE');club=require_member(db,club_id,user_id)
        if club['archived']:raise ValueError('Este clube está arquivado.')
        old=db.execute('SELECT * FROM club_members WHERE club_id=? AND user_id=?',(club_id,target['id'])).fetchone()
        if old and old['status'] in ('invited','member'):return {'ok':True}
        if db.execute("SELECT COUNT(*) FROM club_members WHERE user_id=? AND status IN ('invited','member')",(target['id'],)).fetchone()[0]>=100:raise ValueError('Esta pessoa atingiu o limite de clubes e convites.')
        if db.execute("SELECT COUNT(*) FROM club_members WHERE club_id=? AND status IN ('invited','member')",(club_id,)).fetchone()[0]>=MAX_MEMBERS:raise ValueError('O clube aceita até 20 pessoas, incluindo convites pendentes.')
        db.execute("INSERT INTO club_members VALUES (?,?,'invited',?,NULL) ON CONFLICT(club_id,user_id) DO UPDATE SET status='invited',inviter_id=excluded.inviter_id,joined_at=NULL",(club_id,target['id'],user_id))
        return {'ok':True}


def answer(root,user_id,club_id,accept):
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE')
        member=db.execute("SELECT m.*,c.archived FROM club_members m JOIN clubs c ON c.id=m.club_id WHERE m.club_id=? AND m.user_id=?",(club_id,user_id)).fetchone()
        if not member or member['status'] not in ('invited','member'):raise connections.Forbidden('Convite indisponível.')
        if member['archived'] and accept:raise ValueError('Este clube está arquivado.')
        if member['status']=='member':return {'ok':True}
        if accept:
            inviter=db.execute("SELECT 1 FROM club_members m JOIN users u ON u.id=m.user_id WHERE m.club_id=? AND m.user_id=? AND m.status='member' AND u.active=1",(club_id,member['inviter_id'])).fetchone()
            if not inviter or not connections.are_friends(db,user_id,member['inviter_id']):raise connections.Forbidden('O convite exige amizade ativa com quem o enviou.')
        db.execute('UPDATE club_members SET status=?,joined_at=? WHERE club_id=? AND user_id=?',('member' if accept else 'declined',now() if accept else None,club_id,user_id))
        current=db.execute('SELECT * FROM club_rounds WHERE club_id=? ORDER BY id DESC LIMIT 1',(club_id,)).fetchone()
        if accept and current:
            released(db,current)  # A previously eligible round stays released for late joiners.
            db.execute('INSERT INTO club_participants(round_id,user_id) VALUES (?,?) ON CONFLICT(round_id,user_id) DO UPDATE SET left_at=NULL,completed_at=NULL',(current['id'],user_id))
        return {'ok':True}


def prepare(root,user_id,club_id,round_id,db,clean_work,register_tags,save_cover):
    with accounts.connect(root) as auth:
        club=require_member(auth,club_id,user_id);row=get_round(auth,club_id,round_id)
        if club['archived']:raise ValueError('Este clube está arquivado.')
        participant=auth.execute('SELECT * FROM club_participants WHERE round_id=? AND user_id=? AND left_at IS NULL',(round_id,user_id)).fetchone()
        if not participant:raise connections.Forbidden('Você não participa desta rodada.')
        metadata=json.loads(row['work_json'])
    db.execute('BEGIN IMMEDIATE');identity=fingerprint(metadata)
    prior=db.execute('SELECT * FROM club_work_imports WHERE round_id=?',(round_id,)).fetchone()
    works=[dict(w) for w in db.execute('SELECT * FROM works')]
    match=next((w for w in works if spoilers.same_work(w,metadata)),None)
    if not match:
        candidate_id=prior['work_id'] if prior else participant['work_id']
        match=next((w for w in works if w['id']==candidate_id and fingerprint(w)==identity),None)
    if match:work_id=match['id']
    else:
        raw=dict(metadata,lists='',rating=None,review='',status='quero-assistir',cover='')
        art=art_file(root,metadata.get('cover'))
        if art:raw['cover']=save_cover(art.read_bytes())
        values=clean_work(raw);values['genres']=register_tags(db,'category',values['genres'])
        work_id=db.execute(f"INSERT INTO works ({','.join(values)}) VALUES ({','.join('?' for _ in values)})",list(values.values())).lastrowid
        db.execute("UPDATE works SET base_status='quero-assistir' WHERE id=?",(work_id,))
        media_admin.created(db,work_id);activity.record(db,'work',work_id,status='quero-assistir')
    db.execute('INSERT OR REPLACE INTO club_work_imports VALUES (?,?,?)',(round_id,work_id,identity));db.commit()
    with accounts.connect(root) as auth:
        require_member(auth,club_id,user_id)
        auth.execute('UPDATE club_participants SET work_id=?,identity=? WHERE round_id=? AND user_id=?',(work_id,identity,round_id,user_id))
    return {'work_id':work_id}


def set_completed(root,user_id,club_id,round_id,value):
    if type(value) is not bool:raise ValueError('Conclusão inválida.')
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE');require_member(db,club_id,user_id);row=get_round(db,club_id,round_id)
        if released(db,row):raise ValueError('Esta rodada já foi liberada.')
        changed=db.execute('UPDATE club_participants SET completed_at=? WHERE round_id=? AND user_id=? AND left_at IS NULL',(now() if value else None,round_id,user_id)).rowcount
        if not changed:raise connections.Forbidden('Você não participa desta rodada.')
        return {'ok':True}


def leave(root,user_id,club_id,code=None):
    with accounts.connect(root) as db:
        club=require_member(db,club_id,user_id,owner=code is not None)
        target=connections.find(db,code)['id'] if code else user_id
        if club['owner_id']==target:raise ValueError('O criador pode arquivar o clube, mas não sair dele.')
        db.execute("UPDATE club_members SET status='left' WHERE club_id=? AND user_id=?",(club_id,target))
        db.execute('UPDATE club_participants SET left_at=? WHERE user_id=? AND round_id IN (SELECT id FROM club_rounds WHERE club_id=?)',(now(),target,club_id))
        return {'ok':True}


def archive(root,user_id,club_id):
    with accounts.connect(root) as db:
        require_member(db,club_id,user_id,owner=True);db.execute('UPDATE clubs SET archived=1 WHERE id=?',(club_id,));return {'ok':True}


def art_file(root,name):
    if not isinstance(name,str) or not re.fullmatch(r'[a-f0-9]{64}\.(?:jpg|png|webp)',name):return None
    file=root/'club-covers'/name
    return file if file.is_file() and not file.is_symlink() and not file.parent.is_symlink() else None


def round_cover(root,user_id,club_id,round_id):
    with accounts.connect(root) as db:
        require_member(db,club_id,user_id);row=get_round(db,club_id,round_id)
        return art_file(root,json.loads(row['work_json']).get('cover'))


def notes(root,user_id,club_id,round_id,before=None):
    if before is not None:
        try:
            if not isinstance(before,list) or len(before)!=3 or type(before[2]) is not int or not 0<before[2]<2**63:raise ValueError()
            dt.date.fromisoformat(before[0]);connections.code(before[1]);before=tuple(before)
        except (ValueError,TypeError):raise ValueError('Página de sessões inválida.')
    with accounts.connect(root) as db:
        require_member(db,club_id,user_id);row=get_round(db,club_id,round_id)
        if not released(db,row):raise connections.Forbidden('Notas e comentários aguardam a data e a conclusão de todos.')
        people=roster(db,round_id)
        users={p['user_id']:dict(db.execute('SELECT * FROM users WHERE id=?',(p['user_id'],)).fetchone()) for p in people}
    result=[]
    for person in people:
        database=accounts.library(root,users[person['user_id']])/'filmik.sqlite3'
        if not database.is_file():continue
        with closing(sqlite3.connect(database.resolve().as_uri()+'?mode=ro',uri=True,timeout=20)) as db:
            db.row_factory=sqlite3.Row
            if not db.execute("SELECT 1 FROM sqlite_master WHERE name='club_session_rounds'").fetchone():continue
            where='';args=[round_id]
            if before:
                if person['profile_code']<before[1]:where=' AND s.date<=?';args.append(before[0])
                elif person['profile_code']>before[1]:where=' AND s.date<?';args.append(before[0])
                else:where=' AND (s.date<? OR (s.date=? AND s.id<?))';args.extend((before[0],before[0],before[2]))
            for record in db.execute('SELECT s.* FROM sessions s JOIN club_session_rounds l ON l.session_id=s.id WHERE l.round_id=?'+where+' ORDER BY s.date DESC,s.id DESC LIMIT 51',args):
                links=session_links(db,record['id'])
                hidden=person['user_id']!=user_id and locked(root,links)
                key=(record['date'],person['profile_code'],record['id'])
                result.append({'id':record['id'],'author':connections.profile(person),'date':record['date'],'rating':record['rating']/2 if record['rating'] is not None and not hidden else None,
                  'comment':None if hidden else record['comment'],'club_locked':hidden,'contains_spoiler':bool(record['contains_spoiler']),
                  **{k:record[k] for k in ('status','season','episode_start','episode_end','unit_start','unit_end','duration_minutes','rewatch')}})
    result.sort(key=lambda r:(r['date'],r['author']['profile_code'],r['id']),reverse=True)
    page=result[:50]
    return {'items':page,'next_before':[page[-1]['date'],page[-1]['author']['profile_code'],page[-1]['id']] if len(result)>50 else None}
