"""Fila administrativa de novos cadastros; edição restrita aos metadados da obra."""
import base64
from contextlib import contextmanager, closing
import hashlib
import json
import re
import secrets
import sqlite3
import time
import accounts
import connections

METADATA_FIELDS=('title','kind','year','genres','synopsis','total_episodes','runtime','source','source_id','creator','publisher','isbn','edition','platform','album_title','total_pages','total_tracks','duration_seconds','tracklist')


class NotFound(ValueError):
    pass


class Conflict(ValueError):
    pass


def init_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS admin_media_events (
      work_id INTEGER PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,
      event_token TEXT NOT NULL, created_at INTEGER NOT NULL,
      reviewed_at INTEGER, reviewed_by INTEGER)''')


def created(db, work_id):
    db.execute('INSERT INTO admin_media_events(work_id,event_token,created_at) VALUES (?,?,?)',(work_id,secrets.token_hex(16),int(time.time())))


def administrator(root, actor):
    with accounts.connect(root) as db:
        if not db.execute("SELECT 1 FROM users WHERE id=? AND active=1 AND role='admin'",(actor,)).fetchone():
            raise connections.Forbidden('Esta função é exclusiva de administradores.')


def owner_for(root, supplied):
    with accounts.connect(root) as db:
        row=db.execute('SELECT id,display_name,profile_code,legacy_library,avatar_file FROM users WHERE profile_code=? AND active=1',(connections.code(supplied),)).fetchone()
        if not row:
            raise NotFound('Cadastro não encontrado.')
        return dict(row)


@contextmanager
def library(root, owner, write=False):
    path=accounts.library(root,owner)/'filmik.sqlite3'
    if not path.is_file():
        raise NotFound('Cadastro não encontrado.')
    with closing(sqlite3.connect(path.resolve().as_uri()+('?mode=rw' if write else '?mode=ro'),uri=True,timeout=20)) as db:
        db.row_factory=sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        with db:
            yield db


def queue(root, actor, include_reviewed=False):
    administrator(root,actor)
    with accounts.connect(root) as db:
        owners=[dict(row) for row in db.execute('SELECT id,display_name,profile_code,legacy_library,avatar_file FROM users WHERE active=1 AND id!=?',(actor,))]
    items=[];pending=0
    for owner in owners:
        if not (accounts.library(root,owner)/'filmik.sqlite3').is_file():
            continue
        with library(root,owner) as db:
            if not db.execute("SELECT 1 FROM sqlite_master WHERE name='admin_media_events' AND type='table'").fetchone():
                continue
            pending+=db.execute('SELECT COUNT(*) FROM admin_media_events e JOIN works w ON w.id=e.work_id WHERE e.reviewed_at IS NULL').fetchone()[0]
            for row in db.execute('SELECT w.id,w.title,w.kind,w.year,e.created_at,e.reviewed_at FROM admin_media_events e JOIN works w ON w.id=e.work_id '+('' if include_reviewed else 'WHERE e.reviewed_at IS NULL ')+'ORDER BY e.created_at DESC,e.work_id DESC LIMIT 200'):
                items.append({**dict(row),'owner':connections.profile(owner)})
    items.sort(key=lambda item:(item['created_at'],item['owner']['profile_code'],item['id']),reverse=True)
    return {'items':items[:200],'pending_count':pending}


def row_for(db, work_id):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name='admin_media_events' AND type='table'").fetchone():
        raise NotFound('Cadastro não encontrado.')
    row=db.execute('SELECT w.*,e.event_token,e.created_at AS submitted_at,e.reviewed_at FROM works w JOIN admin_media_events e ON e.work_id=w.id WHERE w.id=?',(work_id,)).fetchone()
    if not row:
        raise NotFound('Cadastro não encontrado ou removido pelo usuário.')
    return dict(row)


def revision(row):
    snapshot={key:row[key] for key in (*METADATA_FIELDS,'cover','event_token')}
    return hashlib.sha256(json.dumps(snapshot,sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def detail(root, actor, supplied, work_id):
    administrator(root,actor);owner=owner_for(root,supplied)
    with library(root,owner) as db:
        row=row_for(db,work_id)
        work={key:row[key] for key in METADATA_FIELDS}
        cover=row['cover'] or ''
        work['cover']=f"/api/admin/media/{owner['profile_code']}/{work_id}/cover" if re.fullmatch(r'/covers/[a-f0-9]{64}\.(jpg|png|webp)',cover) else ''
        return {'owner':connections.profile(owner),'work':work,'revision':revision(row),'reviewed':row['reviewed_at'] is not None,'kind_locked':bool(db.execute('SELECT 1 FROM sessions WHERE work_id=? LIMIT 1',(work_id,)).fetchone())}


def cover_file(root, actor, supplied, work_id):
    administrator(root,actor);owner=owner_for(root,supplied)
    with library(root,owner) as db:
        cover=row_for(db,work_id)['cover'] or ''
        if not re.fullmatch(r'/covers/[a-f0-9]{64}\.(jpg|png|webp)',cover):
            raise NotFound('Capa não encontrada.')
        path=accounts.library(root,owner)/cover.lstrip('/')
        if not path.is_file() or path.is_symlink() or path.parent.is_symlink():
            raise NotFound('Capa não encontrada.')
        return path


def update(root, actor, supplied, work_id, raw, clean_work, register_tags, save_cover):
    administrator(root,actor);owner=owner_for(root,supplied)
    if set(raw)-{'metadata','revision','cover_data'} or not isinstance(raw.get('metadata'),dict) or set(raw['metadata'])-set(METADATA_FIELDS):
        raise ValueError('A revisão permite apenas os dados de cadastro da obra.')
    with library(root,owner,write=True) as db:
        db.execute('BEGIN IMMEDIATE')
        row=row_for(db,work_id)
        if raw.get('revision')!=revision(row):
            raise Conflict('A ficha foi alterada desde que você a abriu. Reabra a revisão antes de salvar.')
        values=clean_work({**row,**raw['metadata']})
        if values['kind']!=row['kind'] and db.execute('SELECT 1 FROM sessions WHERE work_id=? LIMIT 1',(work_id,)).fetchone():
            raise ValueError('Não altere o tipo de uma obra que já possui sessões.')
        values['genres']=register_tags(db,'category',values['genres'])
        metadata={key:values[key] for key in METADATA_FIELDS}
        if 'cover_data' in raw:
            if not isinstance(raw['cover_data'],str) or len(raw['cover_data'])>7*1024*1024:
                raise ValueError('Capa inválida ou muito grande.')
            try:data=base64.b64decode(raw['cover_data'],validate=True)
            except ValueError:raise ValueError('Capa inválida.')
            metadata['cover']=save_cover(data,accounts.library(root,owner))
        db.execute('UPDATE works SET '+','.join(key+'=?' for key in metadata)+' WHERE id=?',(*metadata.values(),work_id))
        db.execute('UPDATE admin_media_events SET reviewed_at=?,reviewed_by=? WHERE work_id=?',(int(time.time()),actor,work_id))
    return {'ok':True}
