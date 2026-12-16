"""Cópia autorizada de metadados de um amigo para a biblioteca do visitante."""
import hashlib
import json
import re
import sqlite3
from contextlib import closing
import accounts
import connections
import spoilers
import activity
import media_admin


def add(root,user_id,code,work_id,db,fields,clean_work,register_tags,save_cover):
    target=connections.view_target(root,user_id,code)
    if target['id']==user_id:raise ValueError('Esta biblioteca já é sua.')
    library=accounts.library(root,target);database=library/'filmik.sqlite3'
    if not database.is_file():raise ValueError('Obra não encontrada.')
    with closing(sqlite3.connect(database.resolve().as_uri()+'?mode=ro',uri=True,timeout=20)) as source_db:
        source_db.row_factory=sqlite3.Row
        row=source_db.execute('SELECT * FROM works WHERE id=?',(work_id,)).fetchone()
        if not row:raise ValueError('Obra não encontrada.')
        source=dict(row)
    with accounts.connect(root) as auth:connections.charge(auth,user_id,'shared-import',60)
    db.execute('BEGIN IMMEDIATE')
    db.execute('''CREATE TABLE IF NOT EXISTS shared_imports (
      source_user_id INTEGER NOT NULL, source_work_id INTEGER NOT NULL, identity TEXT NOT NULL,
      work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
      PRIMARY KEY(source_user_id,source_work_id,identity))''')
    def fingerprint(work):
        return hashlib.sha256(json.dumps({k:work.get(k) for k in ('kind','title','year','creator','source','source_id','isbn')},sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    identity=fingerprint(source)
    previous=db.execute('SELECT work_id FROM shared_imports WHERE source_user_id=? AND source_work_id=? AND identity=?',(target['id'],work_id,identity)).fetchone()
    works=[dict(w) for w in db.execute('SELECT * FROM works')]
    match=next((w for w in works if spoilers.same_work(w,source)),None)
    if not match and previous:match=next((w for w in works if w['id']==previous['work_id'] and fingerprint(w)==identity),None)
    if match:
        local_id=match['id'];already=True
    else:
        raw={key:source.get(key,'') for key in fields}
        raw.update(lists='',rating=None,review='',status='quero-assistir',cover='')
        cover=source.get('cover') or ''
        if re.fullmatch(r'/covers/[a-f0-9]{64}\.(?:jpg|png|webp)',cover):
            file=library/'covers'/cover.rsplit('/',1)[-1]
            if file.is_file() and not file.is_symlink() and not file.parent.is_symlink() and file.stat().st_size<=5*1024*1024:
                raw['cover']=save_cover(file.read_bytes())
        values=clean_work(raw);values['genres']=register_tags(db,'category',values['genres'])
        local_id=db.execute(f"INSERT INTO works ({','.join(values)}) VALUES ({','.join('?' for _ in values)})",list(values.values())).lastrowid
        db.execute("UPDATE works SET base_status='quero-assistir' WHERE id=?",(local_id,))
        media_admin.created(db,local_id);activity.record(db,'work',local_id,status='quero-assistir');already=False
    db.execute('INSERT OR REPLACE INTO shared_imports VALUES (?,?,?,?)',(target['id'],work_id,identity,local_id))
    return {'work_id':local_id,'already_exists':already}
