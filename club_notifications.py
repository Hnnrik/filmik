"""Avisos persistentes de clubes, restritos ao destinatário e à participação ativa."""
import accounts
import connections


def init_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS club_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,club_id INTEGER NOT NULL,actor_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('suggestion','vote_ended','round_started')),event_key TEXT NOT NULL,
      title TEXT NOT NULL,round_id INTEGER,created_at INTEGER NOT NULL,read_at INTEGER,
      UNIQUE(user_id,event_key))''')
    db.execute('CREATE INDEX IF NOT EXISTS club_notifications_owner ON club_notifications(user_id,read_at,id)')


def emit(db,club_id,actor_id,kind,event_key,title,created_at,round_id=None):
    db.execute('''INSERT OR IGNORE INTO club_notifications(user_id,club_id,actor_id,kind,event_key,title,round_id,created_at)
      SELECT m.user_id,?,?,?,?,?,?,? FROM club_members m JOIN users u ON u.id=m.user_id
      WHERE m.club_id=? AND m.status='member' AND u.active=1 AND m.user_id!=?''',
      (club_id,actor_id,kind,event_key,title,round_id,created_at,club_id,actor_id))


VISIBLE=""" FROM club_notifications n JOIN club_members m ON m.club_id=n.club_id AND m.user_id=n.user_id
 JOIN clubs c ON c.id=n.club_id WHERE n.user_id=? AND m.status='member' """


def unread(db,user_id):return db.execute('SELECT COUNT(*)'+VISIBLE+' AND n.read_at IS NULL',(user_id,)).fetchone()[0]


def listing(root,user_id,before=None):
    if before is not None and (type(before) is not int or not 0<before<2**63):raise ValueError('Página inválida.')
    with accounts.connect(root) as db:
        rows=db.execute('SELECT n.*,c.name AS club_name'+VISIBLE+' AND n.id<? ORDER BY n.id DESC LIMIT 31',(user_id,before or 2**63-1)).fetchall()
        items=[]
        for row in rows[:30]:
            actor=db.execute('SELECT display_name FROM users WHERE id=? AND active=1',(row['actor_id'],)).fetchone()
            items.append({k:row[k] for k in ('id','club_id','club_name','kind','title','round_id','created_at')}|{'actor_name':actor['display_name'] if actor else 'Um membro','read':row['read_at'] is not None})
        return {'items':items,'unread_count':unread(db,user_id),'next_before':rows[29]['id'] if len(rows)>30 else None}


def mark_read(root,user_id,raw,now):
    record_id=raw.get('id');through=raw.get('through_id')
    if (record_id is None)==(through is None):raise ValueError('Informe o aviso ou o limite de leitura.')
    value=record_id if record_id is not None else through
    if type(value) is not int or not 0<value<2**63:raise ValueError('Aviso inválido.')
    with accounts.connect(root) as db:
        if record_id is not None:
            row=db.execute('SELECT n.id'+VISIBLE+' AND n.id=?',(user_id,record_id)).fetchone()
            if not row:raise connections.Forbidden('Aviso indisponível.')
        operator='=' if record_id is not None else '<='
        db.execute(f'UPDATE club_notifications SET read_at=COALESCE(read_at,?) WHERE user_id=? AND id{operator}? AND club_id IN (SELECT club_id FROM club_members WHERE user_id=? AND status=\'member\')',(now,user_id,value,user_id))
        return {'unread_count':unread(db,user_id)}
