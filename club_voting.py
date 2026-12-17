"""Sugestões e um voto por membro para a próxima rodada do clube."""
import json
import accounts
import clubs
import connections
import spoilers
import club_notifications


def init_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS club_suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,club_id INTEGER NOT NULL REFERENCES clubs(id),cycle_round_id INTEGER NOT NULL,
      author_id INTEGER NOT NULL REFERENCES users(id),source_work_id INTEGER NOT NULL,work_json TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'open',selected_round_id INTEGER)''')
    db.execute('''CREATE TABLE IF NOT EXISTS club_votes (
      club_id INTEGER NOT NULL,cycle_round_id INTEGER NOT NULL,user_id INTEGER NOT NULL REFERENCES users(id),
      suggestion_id INTEGER NOT NULL REFERENCES club_suggestions(id),created_at INTEGER NOT NULL,
      PRIMARY KEY(club_id,cycle_round_id,user_id))''')
    db.execute('''CREATE TABLE IF NOT EXISTS club_vote_results (
      club_id INTEGER NOT NULL,cycle_round_id INTEGER NOT NULL,round_id INTEGER NOT NULL,
      result_json TEXT NOT NULL,closed_at INTEGER NOT NULL,PRIMARY KEY(club_id,cycle_round_id))''')
    db.execute('CREATE INDEX IF NOT EXISTS club_suggestion_cycle ON club_suggestions(club_id,cycle_round_id,status)')


def current(db,club_id):
    return db.execute('SELECT * FROM club_rounds WHERE club_id=? ORDER BY id DESC LIMIT 1',(club_id,)).fetchone()


def proposals(db,club_id,cycle):
    return db.execute('''SELECT s.*,u.display_name,u.profile_code,u.avatar_file FROM club_suggestions s
      JOIN club_members m ON m.club_id=s.club_id AND m.user_id=s.author_id JOIN users u ON u.id=s.author_id
      WHERE s.club_id=? AND s.cycle_round_id=? AND s.status='open' AND m.status='member' AND u.active=1 ORDER BY s.id''',(club_id,cycle)).fetchall()


def has_open(db,club_id,cycle):return bool(proposals(db,club_id,cycle))


def tally(db,club_id,cycle,items):
    counts={s['id']:0 for s in items}
    rows=db.execute('''SELECT v.user_id,v.suggestion_id FROM club_votes v JOIN club_members m ON m.club_id=v.club_id AND m.user_id=v.user_id
      JOIN users u ON u.id=v.user_id WHERE v.club_id=? AND v.cycle_round_id=? AND m.status='member' AND u.active=1''',(club_id,cycle)).fetchall()
    for row in rows:
        if row['suggestion_id'] in counts:counts[row['suggestion_id']]+=1
    return counts,{r['user_id']:r['suggestion_id'] for r in rows if r['suggestion_id'] in counts}


def result(root,user_id,club_id):
    with accounts.connect(root) as db:
        club=clubs.require_member(db,club_id,user_id);round= current(db,club_id);cycle=round['id'] if round else 0
        rows=proposals(db,club_id,cycle);counts,votes=tally(db,club_id,cycle,rows)
        maximum=max(counts.values(),default=0);leaders=[sid for sid,count in counts.items() if count==maximum] if maximum else []
        winner=leaders[0] if len(leaders)==1 else None
        ready=not club['archived'] and (not round or clubs.released(db,round))
        items=[]
        for row in rows:
            work=json.loads(row['work_json'])
            items.append({'id':row['id'],'work':{k:work.get(k) for k in ('title','kind','year','genres','synopsis')},
              'cover':f"/api/clubs/{club_id}/suggestions/{row['id']}/cover" if work.get('cover') else '',
              'author':connections.profile(row),'reason':row['reason'],'votes':counts[row['id']],
              'my_vote':votes.get(user_id)==row['id'],'can_remove':not club['archived'] and (row['author_id']==user_id or club['owner_id']==user_id)})
        items.sort(key=lambda r:(-r['votes'],r['id']))
        eligible=db.execute("SELECT COUNT(*) FROM club_members m JOIN users u ON u.id=m.user_id WHERE m.club_id=? AND m.status='member' AND u.active=1",(club_id,)).fetchone()[0]
        previous=db.execute('SELECT result_json FROM club_vote_results WHERE club_id=? ORDER BY round_id DESC LIMIT 1',(club_id,)).fetchone()
        return {'items':items,'cycle_round_id':cycle,'winner_id':winner,'tied':len(leaders)>1,'voted_count':len(votes),'member_count':eligible,
          'can_finalize':club['owner_id']==user_id and ready and winner is not None,'round_ready':ready,'last_result':json.loads(previous['result_json']) if previous else None}


def suggest(root,user_id,club_id,raw,library_db,copy_art):
    source=clubs.source_work(library_db,raw);reason=raw.get('reason','')
    if not isinstance(reason,str) or len(reason.strip())>1000:raise ValueError('Use até 1.000 caracteres para explicar a sugestão.')
    with accounts.connect(root) as db:
        connections.charge(db,user_id,'club-suggestion',30);db.execute('BEGIN IMMEDIATE');club=clubs.require_member(db,club_id,user_id)
        if club['archived']:raise ValueError('Este clube está arquivado.')
        round=current(db,club_id);cycle=round['id'] if round else 0;items=proposals(db,club_id,cycle)
        for row in items:
            old=json.loads(row['work_json'])
            if spoilers.same_work(source,old) or (row['author_id']==user_id and row['source_work_id']==source['id'] and clubs.fingerprint(source)==clubs.fingerprint(old)):
                return {'id':row['id'],'existing':True}
        if len(items)>=30 or sum(s['author_id']==user_id for s in items)>=5:raise ValueError('Limite de sugestões: cinco por pessoa e 30 por votação.')
        work={k:source.get(k,'') for k in clubs.META};work['cover']=copy_art(source.get('cover') or '')
        sid=db.execute('INSERT INTO club_suggestions(club_id,cycle_round_id,author_id,source_work_id,work_json,reason,created_at) VALUES (?,?,?,?,?,?,?)',
          (club_id,cycle,user_id,source['id'],json.dumps(work,ensure_ascii=False),reason.strip(),clubs.now())).lastrowid
        club_notifications.emit(db,club_id,user_id,'suggestion','suggestion:'+str(sid),work['title'],clubs.now())
        return {'id':sid,'existing':False}


def vote(root,user_id,club_id,raw,remove=False):
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE');club=clubs.require_member(db,club_id,user_id)
        if club['archived']:raise ValueError('Este clube está arquivado.')
        round=current(db,club_id);cycle=round['id'] if round else 0
        if remove:
            db.execute('DELETE FROM club_votes WHERE club_id=? AND cycle_round_id=? AND user_id=?',(club_id,cycle,user_id));return {'ok':True}
        sid=raw.get('suggestion_id')
        if type(sid) is not int or not any(s['id']==sid for s in proposals(db,club_id,cycle)):raise ValueError('Esta sugestão não está disponível nesta votação.')
        db.execute('INSERT INTO club_votes VALUES (?,?,?,?,?) ON CONFLICT(club_id,cycle_round_id,user_id) DO UPDATE SET suggestion_id=excluded.suggestion_id,created_at=excluded.created_at',
          (club_id,cycle,user_id,sid,clubs.now()))
        return {'ok':True}


def withdraw(root,user_id,club_id,sid):
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE');club=clubs.require_member(db,club_id,user_id)
        if club['archived']:raise ValueError('Este clube está arquivado.')
        round=current(db,club_id);cycle=round['id'] if round else 0
        row=db.execute("SELECT * FROM club_suggestions WHERE id=? AND club_id=? AND cycle_round_id=? AND status='open'",(sid,club_id,cycle)).fetchone()
        if not row or (row['author_id']!=user_id and club['owner_id']!=user_id):raise connections.Forbidden('Você não pode retirar esta sugestão.')
        db.execute("UPDATE club_suggestions SET status='withdrawn' WHERE id=?",(sid,));return {'ok':True}


def start(root,user_id,club_id,raw):
    date=clubs.release_date(raw)
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE');club=clubs.require_member(db,club_id,user_id,owner=True)
        if club['archived']:raise ValueError('Este clube está arquivado.')
        previous=current(db,club_id);cycle=previous['id'] if previous else 0
        if previous and not clubs.released(db,previous):raise ValueError('A rodada atual ainda não foi liberada.')
        rows=proposals(db,club_id,cycle);counts,votes=tally(db,club_id,cycle,rows);maximum=max(counts.values(),default=0)
        leaders=[s for s in rows if counts[s['id']]==maximum] if maximum else []
        if not leaders:raise ValueError('A votação precisa de pelo menos um voto válido.')
        if len(leaders)!=1:raise ValueError('Há um empate. O grupo precisa desempatar antes de iniciar a rodada.')
        winner=leaders[0]
        if type(raw.get('suggestion_id')) is not int or raw['suggestion_id']!=winner['id']:raise ValueError('A votação mudou. Atualize o clube e confira a obra mais votada.')
        metadata=json.loads(winner['work_json']);round_id=clubs.insert_round(db,club_id,metadata,date,previous,user_id)
        db.execute("UPDATE club_suggestions SET status=CASE WHEN id=? THEN 'selected' ELSE 'closed' END,selected_round_id=? WHERE club_id=? AND cycle_round_id=? AND status='open'",(winner['id'],round_id,club_id,cycle))
        summary={'title':metadata['title'],'kind':metadata['kind'],'votes':maximum,'voted_count':len(votes),'round_id':round_id}
        db.execute('INSERT INTO club_vote_results VALUES (?,?,?,?,?)',(club_id,cycle,round_id,json.dumps(summary,ensure_ascii=False),clubs.now()))
        club_notifications.emit(db,club_id,user_id,'vote_ended','vote:'+str(club_id)+':'+str(cycle),metadata['title'],clubs.now(),round_id)
        return {'id':round_id}


def cover(root,user_id,club_id,sid):
    with accounts.connect(root) as db:
        clubs.require_member(db,club_id,user_id)
        row=db.execute('SELECT work_json FROM club_suggestions WHERE club_id=? AND id=?',(club_id,sid)).fetchone()
        return clubs.art_file(root,json.loads(row['work_json']).get('cover')) if row else None
