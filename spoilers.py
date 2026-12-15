"""Reconhece a mesma obra entre bibliotecas e compara o progresso do visitante."""
from contextlib import closing
from pathlib import Path
import re
import sqlite3
import unicodedata


def normalized(value):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFKD',str(value or '')) if not unicodedata.combining(c)).casefold().split())


def same_work(first, second):
    if first['kind']!=second['kind']:
        return False
    if all(item.get('source') and item.get('source_id') for item in (first,second)):
        return (normalized(first['source']),str(first['source_id']).strip().casefold())==(normalized(second['source']),str(second['source_id']).strip().casefold())
    if first['kind']=='livro' and first.get('isbn') and second.get('isbn'):
        return re.sub(r'[^0-9X]','',first['isbn'].upper())==re.sub(r'[^0-9X]','',second['isbn'].upper())
    # Without catalog IDs, require both title and year; uncertainty keeps spoilers hidden.
    return bool(first.get('year') and second.get('year') and first['year']==second['year'] and normalized(first['title'])==normalized(second['title']) and (not first.get('creator') or not second.get('creator') or normalized(first['creator'])==normalized(second['creator'])))


class Progress:
    def __init__(self, database):
        self.works=[]
        self.sessions={}
        database=Path(database)
        if not database.is_file():
            return
        with closing(sqlite3.connect(database.resolve().as_uri()+'?mode=ro',uri=True)) as db:
            db.row_factory=sqlite3.Row
            self.works=[dict(row) for row in db.execute('SELECT id,kind,title,year,creator,isbn,source,source_id,status FROM works')]
            for row in db.execute('SELECT work_id,season,episode_end,status FROM sessions'):
                self.sessions.setdefault(row['work_id'],[]).append(dict(row))

    def allows(self, work, session):
        for candidate in self.works:
            if not same_work(candidate,work):
                continue
            sessions=self.sessions.get(candidate['id'],[])
            if work['kind'] in ('serie','anime'):
                threshold=(session['season'] or 1,session['episode_end'] or 1)
                if any((entry['season'] or 1,entry['episode_end'] or 1)>=threshold for entry in sessions):
                    return True
            elif candidate['status']=='concluido' or any(entry['status']=='concluido' for entry in sessions):
                return True
        return False
