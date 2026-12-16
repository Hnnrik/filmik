"""Atividades vinculadas às obras e sessões atuais; não duplica opiniões privadas."""
import base64
import datetime as dt
import json
import re
import time


def historical_time(value):
    try:
        text=str(value or '')
        parsed=dt.datetime.fromisoformat(text+('T12:00:00' if len(text)==10 else ''))
        return max(0,int(parsed.replace(tzinfo=dt.timezone.utc).timestamp()*1000))
    except (ValueError,OverflowError):
        return 0


def init_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS activity_events (
      event_key TEXT PRIMARY KEY, work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
      session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('work','session')), occurred_at INTEGER NOT NULL, status TEXT)''')
    db.execute('CREATE INDEX IF NOT EXISTS activity_order ON activity_events(occurred_at,event_key)')
    db.execute('''CREATE TABLE IF NOT EXISTS activity_likes (
      event_key TEXT NOT NULL REFERENCES activity_events(event_key) ON DELETE CASCADE,
      user_id INTEGER NOT NULL, PRIMARY KEY(event_key,user_id))''')
    db.execute('''CREATE TABLE IF NOT EXISTS activity_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_key TEXT NOT NULL REFERENCES activity_events(event_key) ON DELETE CASCADE,
      user_id INTEGER NOT NULL, text TEXT NOT NULL, spoiler INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL)''')
    db.execute('CREATE INDEX IF NOT EXISTS activity_comments_event ON activity_comments(event_key,id)')
    if not db.execute("SELECT 1 FROM settings WHERE key='activity_seeded'").fetchone():
        backfill(db)
        db.execute("INSERT INTO settings VALUES ('activity_seeded','1')")


def backfill(db):
    for row in historical(db):
        db.execute('INSERT OR IGNORE INTO activity_events VALUES (?,?,?,?,?,?)',(row['event_key'],row['work_id'],row['session_id'],row['kind'],row['occurred_at'],row['status']))


def historical(db):
    result=[]
    for row in db.execute('SELECT id,created_at,base_status FROM works'):
        result.append({'event_key':'work:'+str(row['id']),'work_id':row['id'],'session_id':None,'kind':'work','occurred_at':historical_time(row['created_at']),'status':row['base_status'] or 'quero-assistir'})
    for row in db.execute('SELECT id,work_id,date FROM sessions'):
        result.append({'event_key':'session:'+str(row['id']),'work_id':row['work_id'],'session_id':row['id'],'kind':'session','occurred_at':historical_time(row['date']),'status':None})
    return result


def record(db, kind, record_id, work_id=None, status=None):
    db.execute('''INSERT INTO activity_events VALUES (?,?,?,?,?,?) ON CONFLICT(event_key) DO UPDATE SET
      work_id=excluded.work_id,occurred_at=excluded.occurred_at,status=excluded.status''',
      (kind+':'+str(record_id),work_id if work_id is not None else record_id,record_id if kind=='session' else None,kind,time.time_ns()//1000000,status))


def decode_cursor(value):
    if not value:return None
    try:
        if len(value)>256:raise ValueError()
        result=json.loads(base64.urlsafe_b64decode(value+'='*((-len(value))%4)))
        if not isinstance(result,list) or len(result)!=3 or type(result[0]) is not int or not 0<=result[0]<2**63 or not isinstance(result[1],str) or not re.fullmatch(r'[A-HJ-NP-Z2-9]{8}',result[1]) or not isinstance(result[2],str) or not re.fullmatch(r'(work|session):[1-9][0-9]{0,17}',result[2]):raise ValueError()
        return tuple(result)
    except (ValueError,TypeError,UnicodeError):
        raise ValueError('Página de atividades inválida. Atualize o feed.')


def cursor(item):
    return base64.urlsafe_b64encode(json.dumps([item['occurred_at'],item['actor']['profile_code'],item['event_key']]).encode()).decode().rstrip('=')


def events(db, profile_code, before, limit):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='activity_events'").fetchone():
        rows=historical(db)
        rows=[row for row in rows if before is None or (row['occurred_at'],profile_code,row['event_key'])<before]
        return sorted(rows,key=lambda row:(row['occurred_at'],row['event_key']),reverse=True)[:limit]
    where='';args=[]
    if before:
        if profile_code<before[1]:where='WHERE occurred_at<=?';args=[before[0]]
        elif profile_code>before[1]:where='WHERE occurred_at<?';args=[before[0]]
        else:where='WHERE occurred_at<? OR (occurred_at=? AND event_key<?)';args=[before[0],before[0],before[2]]
    return [dict(row) for row in db.execute('SELECT * FROM activity_events '+where+' ORDER BY occurred_at DESC,event_key DESC LIMIT ?',(*args,limit))]
