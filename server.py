"""Intencine: biblioteca pessoal. Python 3.12+, sem dependências externas."""
import base64
from contextlib import contextmanager, closing
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import sqlite3
import urllib.error
import urllib.parse
import urllib.request
import unicodedata
import threading
from contextvars import ContextVar
from http.cookies import SimpleCookie, CookieError
import accounts
import connections
import spoilers
import media_admin
import avatars
import activity
import feed_social
import social_graph
import shared_media
import clubs
import club_voting
import club_notifications
import direct_recommendations
import catalogs
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('FILMIK_DATA', ROOT / 'data'))
KINDS = ('filme', 'serie', 'anime', 'livro', 'jogo', 'musica', 'album')
STATUSES = ('quero-assistir', 'assistindo', 'pausado', 'concluido', 'abandonado')
RECOMMENDATIONS = 'Recomendados por mim'
FIELDS = ('title', 'kind', 'year', 'genres', 'synopsis', 'cover', 'status', 'rating', 'review', 'total_episodes', 'runtime', 'lists', 'source', 'source_id')
EXTRA_COLUMNS = {'creator': 'TEXT DEFAULT ""', 'publisher': 'TEXT DEFAULT ""', 'isbn': 'TEXT DEFAULT ""',
                 'edition': 'TEXT DEFAULT ""', 'platform': 'TEXT DEFAULT ""', 'album_title': 'TEXT DEFAULT ""',
                 'total_pages': 'INTEGER DEFAULT 0', 'total_tracks': 'INTEGER DEFAULT 0', 'duration_seconds': 'INTEGER DEFAULT 0', 'tracklist': 'TEXT DEFAULT ""'}
FIELDS += tuple(EXTRA_COLUMNS)
PUBLIC_FILES = frozenset(('/icon-amber.svg', '/icons/icon-amber-192.png', '/icons/icon-amber-512.png', '/icons/icon-amber-maskable-512.png', '/icons/apple-touch-icon-amber.png', '/', '/index.html', '/style.css', '/fonts.css', '/app.js', '/auth.js', '/clubs.js', '/icon.svg', '/pwa.js', '/sw.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png'))


_library = ContextVar('filmik_library', default=None)
_initialized_libraries = set()
_library_lock = threading.Lock()


def data_dir():
    return _library.get() or DATA


@contextmanager
def configuration_db():
    token = _library.set(DATA)
    try:
        with connect() as db:
            yield db
    finally:
        _library.reset(token)


@contextmanager
def connect():
    db = sqlite3.connect(data_dir() / 'filmik.sqlite3', timeout=20)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    try:
        with db:
            yield db
    finally:
        db.close()


def init_db():
    accounts.init(DATA)
    data_dir().mkdir(parents=True, exist_ok=True)
    (data_dir() / 'covers').mkdir(exist_ok=True)
    with connect() as db:
        db.executescript('''
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS works (
          id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL,
          year INTEGER, genres TEXT DEFAULT '', synopsis TEXT DEFAULT '', cover TEXT DEFAULT '',
          status TEXT DEFAULT 'quero-assistir', rating REAL, review TEXT DEFAULT '',
          total_episodes INTEGER DEFAULT 0, runtime INTEGER DEFAULT 0, lists TEXT DEFAULT '',
          source TEXT DEFAULT '', source_id TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE UNIQUE INDEX IF NOT EXISTS source_unique ON works(source, source_id, kind)
          WHERE source != '' AND source_id != '';
        CREATE TABLE IF NOT EXISTS sessions (
          id INTEGER PRIMARY KEY, work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
          date TEXT NOT NULL, season INTEGER DEFAULT 1, episode_start INTEGER DEFAULT 1,
          episode_end INTEGER DEFAULT 1, rating REAL, comment TEXT DEFAULT '',
          rewatch INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS tag_catalog (
          kind TEXT NOT NULL CHECK(kind IN ('category', 'list')),
          name TEXT NOT NULL, name_key TEXT NOT NULL,
          PRIMARY KEY(kind, name_key));
        ''')
        media_admin.init_schema(db)
        session_columns = {r['name'] for r in db.execute('PRAGMA table_info(sessions)')}
        for name, definition in {'unit_start': 'INTEGER', 'unit_end': 'INTEGER', 'duration_minutes': 'REAL', 'contains_spoiler': 'INTEGER NOT NULL DEFAULT 0'}.items():
            if name not in session_columns:
                db.execute(f'ALTER TABLE sessions ADD COLUMN {name} {definition}')
        work_columns = {r['name'] for r in db.execute('PRAGMA table_info(works)')}
        for name, definition in EXTRA_COLUMNS.items():
            if name not in work_columns:
                db.execute(f'ALTER TABLE works ADD COLUMN {name} {definition}')
        if 'status' not in session_columns:
            db.execute('ALTER TABLE sessions ADD COLUMN status TEXT')
        if 'status_order' not in session_columns:
            db.execute('ALTER TABLE sessions ADD COLUMN status_order INTEGER NOT NULL DEFAULT 0')
        if 'base_status' not in {r['name'] for r in db.execute('PRAGMA table_info(works)')}:
            db.execute('ALTER TABLE works ADD COLUMN base_status TEXT')
        db.execute('UPDATE works SET base_status=status WHERE base_status IS NULL')
        activity.init_schema(db)
        clubs.init_library(db)
        seed_categories(db)
        # Register legacy comma-separated values, preserving existing works and sessions.
        for row in db.execute('SELECT id, genres, lists FROM works').fetchall():
            genres = register_tags(db, 'category', row['genres'])
            lists = register_tags(db, 'list', row['lists'])
            db.execute('UPDATE works SET genres=?, lists=? WHERE id=?', (genres, lists, row['id']))
        # Seed once: keep an existing list, and respect intentional deletion on later restarts.
        if not db.execute("SELECT 1 FROM settings WHERE key='recommendations_seeded'").fetchone():
            register_tag(db, 'list', RECOMMENDATIONS)
            db.execute("INSERT INTO settings VALUES ('recommendations_seeded', '1')")

    _initialized_libraries.add(str(data_dir()))


def tag_key(name):
    return ''.join(c for c in unicodedata.normalize('NFKD', name.casefold()) if not unicodedata.combining(c))


CATEGORY_ALIASES = {
    'action': 'Ação', 'adventure': 'Aventura', 'animation': 'Animação', 'comedy': 'Comédia',
    'drama': 'Drama', 'fantasy': 'Fantasia', 'horror': 'Terror', 'mystery': 'Mistério',
    'sci-fi': 'Ficção científica', 'science fiction': 'Ficção científica', 'sci-fi & fantasy': 'Ficção científica',
    'romance': 'Romance', 'sports': 'Esporte', 'supernatural': 'Sobrenatural', 'thriller': 'Suspense',
    'psychological': 'Psicológico', 'music': 'Música', 'family': 'Família', 'western': 'Faroeste',
    'history': 'História', 'war': 'Guerra', 'documentary': 'Documentário', 'martial arts': 'Artes marciais',
}


def clean_tag(name):
    if not isinstance(name, str):
        raise ValueError('Nome de categoria ou lista inválido.')
    name = ' '.join(name.split())
    if not name or len(name) > 80 or ',' in name or any(ord(c) < 32 for c in name):
        raise ValueError('Use um nome de 1 a 80 caracteres, sem vírgulas.')
    return name


def register_tag(db, kind, name):
    if kind not in ('category', 'list'):
        raise ValueError('Tipo de tag inválido.')
    name = clean_tag(name)
    if kind == 'category':
        name = CATEGORY_ALIASES.get(tag_key(name), name)
    key = tag_key(name)
    db.execute('INSERT OR IGNORE INTO tag_catalog (kind,name,name_key) VALUES (?,?,?)', (kind, name, key))
    return db.execute('SELECT name FROM tag_catalog WHERE kind=? AND name_key=?', (kind, key)).fetchone()['name']


def register_tags(db, kind, text):
    names = []
    for value in text.split(','):
        if value.strip():
            name = register_tag(db, kind, value)
            if name not in names:
                names.append(name)
    result = ', '.join(names)
    if len(result) > 1000:
        raise ValueError('Seleção de tags muito longa.')
    return result


def seed_categories(db):
    for name in (ROOT / 'categories.txt').read_text(encoding='utf-8-sig').splitlines():
        if name.strip():
            register_tag(db, 'category', name)


def catalog_names(db, kind):
    return sorted((r['name'] for r in db.execute('SELECT name FROM tag_catalog WHERE kind=?', (kind,))), key=tag_key)


def number(value, label, low, high, nullable=False, integer=False):
    if value in (None, '') and nullable:
        return None
    try:
        n = float(value)
        if not low <= n <= high or (integer and n != int(n)):
            raise ValueError()
        return int(n) if integer else n
    except (TypeError, ValueError):
        raise ValueError(f'{label}: informe um valor entre {low} e {high}.')


def clean_work(raw):
    w = {k: raw.get(k, '') for k in FIELDS}
    for key in ('title', 'genres', 'synopsis', 'cover', 'review', 'lists', 'source', 'source_id', 'creator', 'publisher', 'isbn', 'edition', 'platform', 'album_title', 'tracklist'):
        if not isinstance(w[key], str):
            raise ValueError('Campo de texto inválido: ' + key)
        w[key] = w[key].strip()
        if len(w[key]) > (50000 if key in ('review', 'synopsis', 'tracklist') else 1000):
            raise ValueError('Texto muito longo: ' + key)
    if not w['title'] or w['kind'] not in KINDS:
        raise ValueError('Informe o título e um tipo válido.')
    w['status'] = raw.get('status', 'quero-assistir')
    if w['status'] not in STATUSES:
        raise ValueError('Status inválido.')
    w['year'] = number(raw.get('year'), 'Ano', 1, 2200, True, True)
    w['rating'] = number(raw.get('rating'), 'Nota', 0, 10, True)
    w['total_episodes'] = number(raw.get('total_episodes') or 0, 'Episódios', 0, 100000, integer=True)
    w['runtime'] = number(raw.get('runtime') or 0, 'Duração', 0, 10000, integer=True)
    for key in ('total_pages', 'total_tracks', 'duration_seconds'):
        w[key] = number(raw.get(key) or 0, key, 0, 1000000, integer=True)
    if w['cover'] and not re.fullmatch(r'/covers/[a-f0-9]{64}\.(jpg|png|webp)', w['cover']):
        raise ValueError('Capa inválida. Use o envio de imagem ou a importação.')
    return w


def clean_session(raw, rating_scale=5):
    try:
        date = dt.date.fromisoformat(raw.get('date', ''))
    except (ValueError, TypeError):
        raise ValueError('Data inválida.')
    start = number(raw.get('episode_start', 1), 'Episódio inicial', 1, 100000, integer=True)
    end = number(raw.get('episode_end', start), 'Episódio final', start, 100000, integer=True)
    if end - start > 10000:
        raise ValueError('Registre no máximo 10 mil episódios por sessão.')
    comment = raw.get('comment', '')
    if not isinstance(comment, str) or len(comment) > 50000:
        raise ValueError('Comentário inválido.')
    contains_spoiler=raw.get('contains_spoiler',False)
    if type(contains_spoiler) not in (bool,int) or contains_spoiler not in (0,1):
        raise ValueError('A marcação de spoiler deve ser verdadeira ou falsa.')
    if rating_scale not in (5, 10):
        raise ValueError('Escala de avaliação inválida.')
    rating = number(raw.get('rating'), 'Nota', 0, rating_scale, True)
    status = raw.get('status')
    if status is not None and status not in STATUSES:
        raise ValueError('Status da sessão inválido.')
    unit_start = number(raw.get('unit_start'), 'Início do intervalo', 1, 1000000, True, True)
    unit_end = number(raw.get('unit_end'), 'Fim do intervalo', 1, 1000000, True, True)
    if (unit_start is None) != (unit_end is None) or (unit_start is not None and not unit_start <= unit_end <= unit_start + 9999):
        raise ValueError('Informe os dois extremos do intervalo, em ordem crescente (máximo 10 mil unidades).')
    return dict(work_id=number(raw.get('work_id'), 'Obra', 1, 2**31, integer=True), date=str(date),
                season=number(raw.get('season', 1), 'Temporada', 1, 10000, integer=True),
                episode_start=start, episode_end=end, rating=rating * 10 / rating_scale if rating is not None else None,
                comment=comment.strip(), contains_spoiler=int(contains_spoiler), rewatch=int(bool(raw.get('rewatch', False))), status=status,
                status_order=number(raw.get('status_order', 0), 'Ordem do status', 0, 2**53, integer=True),
                unit_start=unit_start, unit_end=unit_end,
                duration_minutes=number(raw.get('duration_minutes'), 'Tempo da sessão em minutos', 0, 100000, True))


def sync_status(db, work_id):
    last = db.execute('SELECT status FROM sessions WHERE work_id=? AND status IS NOT NULL ORDER BY status_order DESC, id DESC LIMIT 1', (work_id,)).fetchone()
    if last:
        db.execute('UPDATE works SET status=? WHERE id=?', (last['status'], work_id))
    else:
        db.execute("UPDATE works SET status=COALESCE(base_status, 'quero-assistir') WHERE id=?", (work_id,))


def state(db):
    works = [dict(r) for r in db.execute('SELECT * FROM works ORDER BY created_at DESC, id DESC')]
    sessions = [dict(r) for r in db.execute('SELECT * FROM sessions ORDER BY date DESC, id DESC')]
    for session in sessions:
        ids=clubs.session_links(db,session['id'])
        if ids:session['club_round_ids']=ids
    # Keep the legacy database scale; API and UI use 0–5, including old sessions.
    for session in sessions:
        if session['rating'] is not None:
            session['rating'] /= 2
    progress = {}
    units = {}
    minutes = {}
    for s in sessions:
        minutes[s['work_id']] = minutes.get(s['work_id'], 0) + (s['duration_minutes'] or 0)
        if not s['rewatch']:
            progress.setdefault(s['work_id'], set()).update((s['season'], e) for e in range(s['episode_start'], s['episode_end'] + 1))
            if s['unit_start'] is not None:
                units.setdefault(s['work_id'], set()).update(range(s['unit_start'], s['unit_end'] + 1))
    for w in works:
        w['progress'] = len(units.get(w['id'], set())) if w['kind'] in ('livro', 'album') else len(progress.get(w['id'], set())) if w['kind'] in ('serie', 'anime') else 0
        w['minutes_logged'] = minutes.get(w['id'], 0)
    return dict(works=works, sessions=sessions, categories=catalog_names(db, 'category'), lists=catalog_names(db, 'list'))


def shared_profile(target, cover_name=None, viewer_id=None, viewer_library=None, reveal_session_id=None, scope_work_ids=None, scope_session_ids=None, viewer_progress=None):
    """Whitelist for friends. No library context switch or write access."""
    library=accounts.library(DATA,target)
    database=library/'filmik.sqlite3'
    result={'profile':connections.profile(target),'works':[],'sessions':[],'recommendations':[]}
    if not database.is_file():
        return None if cover_name or reveal_session_id else result
    fields=('id','title','kind','year','genres','synopsis','status','runtime','creator','total_episodes','total_pages','total_tracks','duration_seconds','platform','album_title')
    with closing(sqlite3.connect(database.resolve().as_uri()+'?mode=ro',uri=True,timeout=20)) as db:
        db.row_factory=sqlite3.Row
        work_where='' if scope_work_ids is None else ' WHERE id IN ('+','.join('?' for _ in scope_work_ids)+')'
        rows=db.execute('SELECT '+','.join(fields)+',cover,lists,source,source_id,isbn FROM works'+work_where+' ORDER BY created_at DESC,id DESC',() if scope_work_ids is None else tuple(scope_work_ids)).fetchall()
        works_by_id={row['id']:dict(row) for row in rows}
        for row in rows:
            recommended=any(tag_key(name.strip())==tag_key(RECOMMENDATIONS) for name in (row['lists'] or '').split(',') if name.strip())
            valid_cover=re.fullmatch(r'/covers/([a-f0-9]{64}\.(?:jpg|png|webp))',row['cover'] or '')
            if cover_name:
                if valid_cover and valid_cover[1]==cover_name:
                    cover=library/'covers'/cover_name
                    if cover.is_file() and not cover.is_symlink() and not (library/'covers').is_symlink():
                        return cover
                continue
            work={key:row[key] for key in fields}
            work['cover']=f"/api/profiles/{target['profile_code']}/covers/{valid_cover[1]}" if valid_cover else ''
            result['works'].append(work)
            if recommended:
                result['recommendations'].append(work)
        if cover_name:
            return None
        columns={row['name'] for row in db.execute('PRAGMA table_info(sessions)')}
        spoiler_field='contains_spoiler' if 'contains_spoiler' in columns else '0 AS contains_spoiler'
        session_fields='id,work_id,date,rating,comment,status,season,episode_start,episode_end,unit_start,unit_end,duration_minutes,rewatch,'+spoiler_field
        if reveal_session_id is not None:
            row=db.execute('SELECT '+session_fields+' FROM sessions WHERE id=?',(reveal_session_id,)).fetchone()
            if row and viewer_id!=target['id'] and clubs.locked(DATA,clubs.session_links(db,row['id'])):
                raise connections.Forbidden('Esta sessão aguarda a data e a conclusão de todos no clube.')
            return {'id':row['id'],'comment':row['comment']} if row and row['work_id'] in works_by_id else None
        progress=viewer_progress if viewer_progress is not None else spoilers.Progress(viewer_library/'filmik.sqlite3') if viewer_id!=target['id'] and viewer_library else None
        session_where='' if scope_session_ids is None else ' WHERE id IN ('+','.join('?' for _ in scope_session_ids)+')'
        session_args=() if scope_session_ids is None else tuple(scope_session_ids)
        if scope_session_ids is None and scope_work_ids is not None:
            session_where=' WHERE work_id IN ('+','.join('?' for _ in scope_work_ids)+')';session_args=tuple(scope_work_ids)
        for row in db.execute('SELECT '+session_fields+' FROM sessions'+session_where+' ORDER BY date DESC,id DESC',session_args):
            if row['work_id'] not in works_by_id:
                continue
            entry=dict(row)
            if entry['rating'] is not None:
                entry['rating']/=2
            entry['contains_spoiler']=bool(entry['contains_spoiler'])
            hidden=bool(entry['comment'] and entry['contains_spoiler'] and viewer_id!=target['id'] and (progress is None or not progress.allows(works_by_id[row['work_id']],entry)))
            entry['spoiler_hidden']=hidden
            if hidden:
                entry['comment']=None
            if viewer_id!=target['id'] and clubs.locked(DATA,clubs.session_links(db,row['id'])):
                entry.update(comment=None,rating=None,club_locked=True,spoiler_hidden=False)
            result['sessions'].append(entry)
    return result


def friends_feed(viewer_id,viewer_library,cursor=None,limit=20,own=False):
    before=activity.decode_cursor(cursor);items=[]
    progress=spoilers.Progress(viewer_library/'filmik.sqlite3')
    targets=connections.friend_targets(DATA,viewer_id)
    if own:
        with accounts.connect(DATA) as db:
            targets=[dict(db.execute('SELECT profile_code FROM users WHERE id=? AND active=1',(viewer_id,)).fetchone())]
    for friend in targets:
        try:target=connections.view_target(DATA,viewer_id,friend['profile_code'])
        except connections.Forbidden:continue
        database=accounts.library(DATA,target)/'filmik.sqlite3'
        if not database.is_file():continue
        with closing(sqlite3.connect(database.resolve().as_uri()+'?mode=ro',uri=True,timeout=20)) as db:
            db.row_factory=sqlite3.Row
            events=activity.events(db,target['profile_code'],before,limit+1)
        if not events:continue
        shared=shared_profile(target,viewer_id=viewer_id,viewer_library=viewer_library,scope_work_ids={event['work_id'] for event in events},scope_session_ids={event['session_id'] for event in events if event['session_id'] is not None},viewer_progress=progress)
        works={work['id']:work for work in shared['works']};sessions={entry['id']:entry for entry in shared['sessions']}
        for event in events:
            work=works.get(event['work_id']);session=sessions.get(event['session_id'])
            if not work or (event['kind']=='session' and session is None):continue
            items.append({'event_key':event['event_key'],'occurred_at':event['occurred_at'],'kind':event['kind'],'actor':shared['profile'],'work':work,'status':session['status'] if session else event['status'],'session':session})
    items.sort(key=lambda item:(item['occurred_at'],item['actor']['profile_code'],item['event_key']),reverse=True)
    page=items[:limit]
    return {'items':page,'next_cursor':activity.cursor(page[-1]) if len(items)>limit else None}


def fetch_json(url, payload=None, headers=None):
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(url, data=data, headers={'User-Agent': 'Intencine/0.28.0', 'Content-Type': 'application/json', **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code in (401, 403):
            raise ValueError('A fonte recusou a consulta. Confira o token TMDB nas configurações.')
        if error.code == 429:
            raise ValueError('Limite de consultas atingido. Aguarde e tente novamente.')
        raise ValueError('O catálogo externo está indisponível. Tente novamente mais tarde.')
    except (urllib.error.URLError, TimeoutError):
        raise ValueError('Não foi possível conectar ao catálogo externo.')


def search(db, query, kind):
    if kind not in KINDS or not query.strip():
        raise ValueError('Informe um título e um tipo válido.')
    if kind in ('livro', 'jogo', 'musica', 'album'):
        return catalogs.search(db, query, kind)
    if kind == 'anime':
        result = fetch_json('https://graphql.anilist.co', {'query': '''query ($q:String) {
          Page(perPage:12) { media(search:$q,type:ANIME) {
            id title { romaji english native } description(asHtml:false) startDate { year }
            episodes duration genres coverImage { large }
          } } }''', 'variables': {'q': query[:200]}})
        if result.get('errors'):
            raise ValueError('O AniList não conseguiu concluir a busca.')
        return [dict(title=m['title'].get('romaji') or m['title'].get('english') or m['title'].get('native'),
                     kind=kind, year=m.get('startDate', {}).get('year'), genres=', '.join(m.get('genres') or []),
                     synopsis=re.sub('<[^>]+>', '', m.get('description') or ''),
                     total_episodes=m.get('episodes') or 0, runtime=m.get('duration') or 0,
                     remote_cover=(m.get('coverImage') or {}).get('large', ''), source='anilist', source_id=str(m['id']))
                for m in result['data']['Page']['media']]
    token = os.environ.get('TMDB_TOKEN', '') or (db.execute("SELECT value FROM settings WHERE key='tmdb_token'").fetchone() or [''])[0]
    if not token:
        raise ValueError('Configure o API Read Access Token do TMDB em Configurações. Animes e cadastro manual já funcionam sem token.')
    media = 'movie' if kind == 'filme' else 'tv'
    params = urllib.parse.urlencode({'query': query[:200], 'language': 'pt-BR', 'include_adult': 'false'})
    result = fetch_json(f'https://api.themoviedb.org/3/search/{media}?{params}', headers={'Authorization': 'Bearer ' + token})
    return [dict(title=m.get('title') or m.get('name'), kind=kind,
                 year=int((m.get('release_date') or m.get('first_air_date') or '0')[:4]) or None,
                 synopsis=m.get('overview') or '', remote_cover='https://image.tmdb.org/t/p/w500' + m['poster_path'] if m.get('poster_path') else '',
                 source='tmdb', source_id=str(m['id'])) for m in result.get('results', [])[:12]]


def catalog_details(db, kind, source_id):
    if kind in ('livro', 'jogo', 'musica', 'album'):
        return catalogs.details(db, kind, source_id)
    if kind not in ('filme', 'serie') or not re.fullmatch(r'\d{1,12}', source_id):
        raise ValueError('Referência de catálogo inválida.')
    token = os.environ.get('TMDB_TOKEN', '') or (db.execute("SELECT value FROM settings WHERE key='tmdb_token'").fetchone() or [''])[0]
    if not token:
        raise ValueError('Configure o token do TMDB.')
    media = 'movie' if kind == 'filme' else 'tv'
    m = fetch_json(f'https://api.themoviedb.org/3/{media}/{source_id}?language=pt-BR', headers={'Authorization': 'Bearer ' + token})
    durations = m.get('episode_run_time') or []
    return {'genres': ', '.join(g['name'] for g in m.get('genres', [])),
            'remote_cover': 'https://image.tmdb.org/t/p/w500' + m['poster_path'] if m.get('poster_path') else '',
            'runtime': m.get('runtime') or (durations[0] if durations else 0),
            'total_episodes': m.get('number_of_episodes') or 0}


def save_cover(data, library=None):
    if len(data) > 5 * 1024 * 1024:
        raise ValueError('A capa deve ter no máximo 5 MB.')
    if data.startswith(b'\xff\xd8\xff'):
        ext = 'jpg'
    elif data.startswith(b'\x89PNG\r\n\x1a\n'):
        ext = 'png'
    elif data.startswith(b'RIFF') and data[8:12] == b'WEBP':
        ext = 'webp'
    else:
        raise ValueError('Use uma imagem JPG, PNG ou WebP.')
    name = hashlib.sha256(data).hexdigest() + '.' + ext
    ((library if library is not None else data_dir()) / 'covers' / name).write_bytes(data)
    return '/covers/' + name


def validate_cover_url(url):
    parsed = urllib.parse.urlsplit(url)
    allowed = parsed.hostname in ('image.tmdb.org', 's4.anilist.co', 'covers.openlibrary.org', 'images.igdb.com', 'coverartarchive.org', 'archive.org') or (parsed.hostname or '').endswith('.archive.org')
    if parsed.scheme != 'https' or not allowed or parsed.port not in (None, 443) or parsed.username:
        raise ValueError('Endereço de capa não permitido.')
    return url


def remote_cover(url):
    validate_cover_url(url)
    class SafeRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            if newurl.startswith('http://'):
                newurl = 'https://' + newurl[7:]
            validate_cover_url(newurl)
            return super().redirect_request(req, fp, code, msg, headers, newurl)
    try:
        request = urllib.request.Request(url, headers={'User-Agent': 'Intencine/0.28.0', 'Accept': 'image/jpeg,image/png,image/webp'})
        with urllib.request.build_opener(SafeRedirect()).open(request, timeout=20) as response:
            return save_cover(response.read(5 * 1024 * 1024 + 1))
    except (urllib.error.URLError, TimeoutError):
        raise ValueError('Não foi possível baixar a capa. Você pode cadastrar sem ela e enviar uma imagem depois.')


def source_cover(db, work):
    with configuration_db() as config:
        return _source_cover(config, work)


def _source_cover(db, work):
    sources = {'livro': 'openlibrary', 'jogo': 'igdb', 'musica': 'musicbrainz', 'album': 'musicbrainz'}
    if work['kind'] in sources and work['source'] == sources[work['kind']]:
        return catalogs.details(db, work['kind'], work['source_id']).get('remote_cover', '')
    if work['source'] == 'tmdb':
        return catalog_details(db, work['kind'], work['source_id'])['remote_cover']
    if work['source'] == 'anilist' and re.fullmatch(r'\d{1,12}', work['source_id']):
        result = fetch_json('https://graphql.anilist.co', {'query': 'query($id:Int){Media(id:$id,type:ANIME){coverImage{large}}}', 'variables': {'id': int(work['source_id'])}})
        return ((result.get('data') or {}).get('Media') or {}).get('coverImage', {}).get('large', '')
    raise ValueError('Esta obra não tem referência de catálogo. Envie uma imagem na ficha.')


def copy_club_art(cover):
    if not re.fullmatch(r'/covers/[a-f0-9]{64}\.(?:jpg|png|webp)',cover):return ''
    file=data_dir()/'covers'/Path(cover).name
    if not file.is_file() or file.is_symlink() or file.parent.is_symlink() or file.stat().st_size>5*1024*1024:return ''
    content=file.read_bytes()
    if hashlib.sha256(content).hexdigest()!=file.stem:return ''
    folder=DATA/'club-covers';folder.mkdir(exist_ok=True)
    (folder/file.name).write_bytes(content);return file.name


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.webmanifest': 'application/manifest+json'}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / 'static'), **kwargs)

    def end_headers(self):
        if getattr(self, '_cookie', None):
            self.send_header('Set-Cookie', self._cookie)
            self._cookie = None
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob: https://image.tmdb.org https://s4.anilist.co https://covers.openlibrary.org https://images.igdb.com https://coverartarchive.org https://archive.org https://*.archive.org; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'self'; base-uri 'none'")
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def session_token(self):
        try:
            cookie = SimpleCookie()
            cookie.load(self.headers.get('Cookie', ''))
            return cookie['filmik_session'].value if 'filmik_session' in cookie else ''
        except CookieError:
            return ''

    def session_cookie(self, token):
        secure = os.environ.get('FILMIK_SECURE_COOKIE') == '1' or self.headers.get('X-Forwarded-Proto', '').split(',')[0].strip() == 'https'
        self._cookie = 'filmik_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + str(accounts.SESSION_SECONDS if token else 0) + ('; Secure' if secure else '')

    def authorized(self, admin=False):
        self.user = accounts.current(DATA, self.session_token())
        if not self.user:
            self.reply({'error': 'Entre na sua conta para continuar.'}, 401)
            return False
        if admin and self.user['role'] != 'admin':
            self.reply({'error': 'Esta função é exclusiva de administradores.'}, 403)
            return False
        path = accounts.library(DATA, self.user)
        _library.set(path)
        if str(path) not in _initialized_libraries:
            with _library_lock:
                if str(path) not in _initialized_libraries:
                    init_db()
        return True

    def reply(self, value, status=200):
        body = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/healthz':
            return self.reply({'ok': True})
        path = urllib.parse.urlsplit(self.path).path
        if path in PUBLIC_FILES:
            return super().do_GET()
        if path == '/api/auth/me':
            return self.reply(accounts.status(DATA, self.session_token()))
        if not self.authorized(admin=path in ('/api/settings', '/api/users') or path.startswith('/api/admin/')):
            return
        try:
            if path=='/api/clubs':return self.reply(clubs.list_clubs(DATA,self.user['id']))
            if path=='/api/clubs/summary':
                with accounts.connect(DATA) as db:
                    count=db.execute("SELECT COUNT(*) FROM club_members m JOIN clubs c ON c.id=m.club_id WHERE m.user_id=? AND m.status='invited' AND c.archived=0",(self.user['id'],)).fetchone()[0]
                    unread=club_notifications.unread(db,self.user['id'])
                return self.reply({'pending_count':count,'unread_count':unread})
            if path=='/api/clubs/notifications':
                value=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get('before',[None])[0]
                return self.reply(club_notifications.listing(DATA,self.user['id'],int(value) if value is not None else None))
            vote_match=re.fullmatch(r'/api/clubs/([1-9][0-9]{0,17})/voting',path)
            if vote_match:return self.reply(club_voting.result(DATA,self.user['id'],int(vote_match[1])))
            proposal_cover=re.fullmatch(r'/api/clubs/([1-9][0-9]{0,17})/suggestions/([1-9][0-9]{0,17})/cover',path)
            if proposal_cover:
                file=club_voting.cover(DATA,self.user['id'],int(proposal_cover[1]),int(proposal_cover[2]))
                if not file:return self.reply({'error':'Capa não encontrada.'},404)
                content=file.read_bytes();self.send_response(200);self.send_header('Content-Type',self.guess_type(str(file)));self.send_header('Content-Length',str(len(content)));self.end_headers();self.wfile.write(content);return
            club_match=re.fullmatch(r'/api/clubs/([1-9][0-9]{0,17})',path)
            if club_match:
                query=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query);before=int(query.get('before',[str(2**63-1)])[0])
                if not 0<before<2**63:raise ValueError('Página inválida.')
                return self.reply(clubs.detail(DATA,self.user['id'],int(club_match[1]),before))
            club_round_match=re.fullmatch(r'/api/clubs/([1-9][0-9]{0,17})/rounds/([1-9][0-9]{0,17})(?:/(cover|sessions))?',path)
            if club_round_match:
                club_id,round_id=int(club_round_match[1]),int(club_round_match[2]);part=club_round_match[3]
                if part=='cover':
                    file=clubs.round_cover(DATA,self.user['id'],club_id,round_id)
                    if not file:return self.reply({'error':'Capa não encontrada.'},404)
                    content=file.read_bytes();self.send_response(200);self.send_header('Content-Type',self.guess_type(str(file)));self.send_header('Content-Length',str(len(content)));self.end_headers();self.wfile.write(content);return
                if part=='sessions':
                    value=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get('before',[''])[0]
                    if len(value)>256:raise ValueError('Página inválida.')
                    return self.reply(clubs.notes(DATA,self.user['id'],club_id,round_id,json.loads(value) if value else None))
                with accounts.connect(DATA) as db:
                    clubs.require_member(db,club_id,self.user['id']);row=clubs.get_round(db,club_id,round_id)
                    return self.reply(clubs.round_public(db,row,self.user['id']))
            if path=='/api/social/graph':
                return self.reply(social_graph.build(DATA,self.user['id'],data_dir(),urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)))
            if path=='/api/recommendations':
                return self.reply(direct_recommendations.listing(DATA,self.user['id'],urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)))
            if path=='/api/recommendations/summary':
                return self.reply(direct_recommendations.summary(DATA,self.user['id']))
            shared_work_match=re.fullmatch(r'/api/profiles/([^/]+)/works/([1-9][0-9]{0,17})',path)
            if shared_work_match:
                target=connections.view_target(DATA,self.user['id'],shared_work_match[1])
                shared=shared_profile(target,viewer_id=self.user['id'],viewer_library=data_dir(),scope_work_ids={int(shared_work_match[2])})
                return self.reply(shared if shared['works'] else {'error':'Obra não encontrada.'},200 if shared['works'] else 404)
            social_match=re.fullmatch(r'/api/feed/([^/]+)/(work:[1-9][0-9]{0,17}|session:[1-9][0-9]{0,17})',path)
            if social_match:
                params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                before=params.get('before',[None])[0]
                return self.reply(feed_social.interact(DATA,self.user['id'],*social_match.groups(),raw={'before':int(before) if before is not None else None}))
            if path=='/api/feed':
                params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                return self.reply(friends_feed(self.user['id'],data_dir(),params.get('cursor',[''])[0],own=params.get('own',[''])[0]=='1'))
            avatar_match=re.fullmatch(r'/api/avatars/([A-Za-z2-9]{8})',path)
            if avatar_match:
                photo=avatars.read(DATA,avatar_match[1])
                if photo is None:return self.reply({'error':'Foto não encontrada.'},404)
                body=photo.read_bytes();self.send_response(200)
                self.send_header('Content-Type','image/png');self.send_header('Content-Length',str(len(body)))
                self.end_headers();self.wfile.write(body);return
            if path in ('/api/admin/media','/api/admin/media/summary'):
                params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                queue=media_admin.queue(DATA,self.user['id'],params.get('status',['pending'])[0]=='all')
                return self.reply({'pending_count':queue['pending_count']} if path.endswith('/summary') else queue)
            admin_media_match=re.fullmatch(r'/api/admin/media/([^/]+)/(\d{1,18})(/cover)?',path)
            if admin_media_match:
                if admin_media_match[3]:
                    cover=media_admin.cover_file(DATA,self.user['id'],admin_media_match[1],int(admin_media_match[2]))
                    body=cover.read_bytes()
                    self.send_response(200)
                    self.send_header('Content-Type',{'.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp'}[cover.suffix])
                    self.send_header('Content-Length',str(len(body)))
                    self.end_headers();self.wfile.write(body)
                    return
                return self.reply(media_admin.detail(DATA,self.user['id'],admin_media_match[1],int(admin_media_match[2])))
            if path == '/api/connections':
                return self.reply(connections.state(DATA, self.user['id']))
            if path == '/api/connections/summary':
                return self.reply(connections.summary(DATA, self.user['id']))
            if path == '/api/profiles':
                params = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                return self.reply(connections.search(DATA, self.user['id'], params.get('code', [''])[0]))
            shared_match=re.fullmatch(r'/api/profiles/([^/]+)(?:/covers/([a-f0-9]{64}\.(?:jpg|png|webp)))?',path)
            if shared_match:
                target=connections.view_target(DATA,self.user['id'],shared_match[1])
                shared=shared_profile(target,shared_match[2],viewer_id=self.user['id'],viewer_library=data_dir())
                if shared_match[2]:
                    if shared is None:
                        return self.reply({'error':'Capa não encontrada.'},404)
                    body=shared.read_bytes()
                    self.send_response(200)
                    self.send_header('Content-Type',{'.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp'}[shared.suffix])
                    self.send_header('Content-Length',str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return
                return self.reply(shared)
            with connect() as db:
                if path == '/api/state':
                    return self.reply(state(db))
                if path == '/api/users':
                    with accounts.connect(DATA) as auth_db:
                        return self.reply([accounts.public(row) for row in auth_db.execute('SELECT * FROM users ORDER BY id')])
                if path == '/api/settings':
                    with configuration_db() as config:
                        configured = bool(os.environ.get('TMDB_TOKEN') or config.execute("SELECT 1 FROM settings WHERE key='tmdb_token' AND value!=''").fetchone())
                        return self.reply({'tmdb_configured': configured, 'igdb_configured': bool(catalogs.setting(config, 'igdb_client_id') and catalogs.setting(config, 'igdb_client_secret'))})
                if path == '/api/search':
                    params = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                    with configuration_db() as config:
                        return self.reply(search(config, params.get('q', [''])[0], params.get('kind', ['filme'])[0]))
                if path == '/api/catalog':
                    params = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                    with configuration_db() as config:
                        return self.reply(catalog_details(config, params.get('kind', [''])[0], params.get('id', [''])[0]))
                if path == '/api/export':
                    data = state(db)
                    data['version'] = 1
                    data['rating_scale'] = 5
                    data['covers'] = {w['cover']: base64.b64encode((data_dir() / w['cover'].lstrip('/')).read_bytes()).decode() for w in data['works'] if w['cover'] and (data_dir() / w['cover'].lstrip('/')).is_file()}
                    return self.reply(data)
            if path.startswith('/api/'):
                return self.reply({'error': 'Endereço não encontrado.'}, 404)
            if path.startswith('/covers/'):
                if not re.fullmatch(r'/covers/[a-f0-9]{64}\.(jpg|png|webp)', path):
                    return self.send_error(404)
                cover = data_dir() / path.lstrip('/')
                if not cover.is_file():
                    return self.send_error(404)
                body = cover.read_bytes()
                self.send_response(200)
                self.send_header('Content-Type', {'.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'}[cover.suffix])
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            return self.reply({'error': 'Endereço não encontrado.'}, 404)
        except media_admin.NotFound as error:
            self.reply({'error':str(error)},404)
        except connections.Forbidden as error:
            self.reply({'error': str(error)}, 403)
        except PermissionError as error:
            self.reply({'error': str(error)}, 429)
        except ValueError as error:
            self.reply({'error': str(error)}, 400)
        except Exception:
            self.log_error('Falha ao processar GET %s', path)
            self.reply({'error': 'Não foi possível processar a solicitação.'}, 500)

    def do_HEAD(self):
        path = urllib.parse.urlsplit(self.path).path
        if path in PUBLIC_FILES:
            super().do_HEAD()
        else:
            self.reply({'error': 'Método não disponível.'}, 405)

    def mutate(self):
        if self.headers.get('X-Filmik') != '1':
            return self.reply({'error': 'Solicitação inválida.'}, 403)
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if urllib.parse.urlsplit(self.path).path=='/api/account/avatar' and length>3*1024*1024:
                return self.reply({'error':'Foto muito grande.'},413)
            if not 0 <= length <= 50 * 1024 * 1024:
                return self.reply({'error': 'Arquivo muito grande (máximo 50 MB).'}, 413)
            raw = json.loads(self.rfile.read(length) or b'{}')
            if not isinstance(raw, dict):
                raise ValueError('Dados inválidos.')
            path = urllib.parse.urlsplit(self.path).path
            if path.startswith('/api/auth/'):
                if length > 8192 or self.command != 'POST':
                    return self.reply({'error': 'Solicitação inválida.'}, 400)
                return self.auth_action(path, raw)
            if not self.authorized(admin=path == '/api/settings' or path.startswith('/api/users') or path.startswith('/api/admin/')):
                return
            if path=='/api/clubs' and self.command=='POST':
                with connect() as db:
                    clubs.source_work(db,raw);clubs.release_date(raw)
                    result=clubs.create(DATA,self.user['id'],raw)
                    round_result=clubs.start_round(DATA,self.user['id'],result['id'],raw,db,copy_club_art)
                    clubs.prepare(DATA,self.user['id'],result['id'],round_result['id'],db,clean_work,register_tags,save_cover)
                return self.reply(result)
            if path=='/api/clubs/notifications/read' and self.command=='POST':
                return self.reply(club_notifications.mark_read(DATA,self.user['id'],raw,clubs.now()))
            vote_action=re.fullmatch(r'/api/clubs/([1-9][0-9]{0,17})/(suggestions|vote|voting/start)(?:/([1-9][0-9]{0,17}))?',path)
            if vote_action:
                club_id=int(vote_action[1]);action=vote_action[2];sid=vote_action[3]
                if action=='suggestions' and not sid and self.command=='POST':
                    with connect() as db:result=club_voting.suggest(DATA,self.user['id'],club_id,raw,db,copy_club_art)
                    return self.reply(result)
                if action=='suggestions' and sid and self.command=='DELETE':return self.reply(club_voting.withdraw(DATA,self.user['id'],club_id,int(sid)))
                if action=='vote' and not sid and self.command in ('PUT','DELETE'):return self.reply(club_voting.vote(DATA,self.user['id'],club_id,raw,remove=self.command=='DELETE'))
                if action=='voting/start' and not sid and self.command=='POST':
                    result=club_voting.start(DATA,self.user['id'],club_id,raw)
                    with connect() as db:clubs.prepare(DATA,self.user['id'],club_id,result['id'],db,clean_work,register_tags,save_cover)
                    return self.reply(result)
                return self.reply({'error':'Método inválido.'},405)
            club_action=re.fullmatch(r'/api/clubs/([1-9][0-9]{0,17})/(members|membership|rounds|archive)',path)
            if club_action:
                club_id=int(club_action[1]);action=club_action[2]
                if action=='members' and self.command=='POST':return self.reply(clubs.invite(DATA,self.user['id'],club_id,raw.get('code')))
                if action=='members' and self.command=='DELETE':return self.reply(clubs.leave(DATA,self.user['id'],club_id,raw.get('code')))
                if action=='membership' and self.command=='DELETE':return self.reply(clubs.leave(DATA,self.user['id'],club_id))
                if action=='membership' and self.command=='POST':
                    if raw.get('action') not in ('accept','decline'):raise ValueError('Resposta inválida.')
                    result=clubs.answer(DATA,self.user['id'],club_id,raw['action']=='accept')
                    if raw['action']=='accept':
                        info=clubs.detail(DATA,self.user['id'],club_id)
                        if info['rounds'] and info['rounds'][0]['participating']:
                            with connect() as db:clubs.prepare(DATA,self.user['id'],club_id,info['rounds'][0]['id'],db,clean_work,register_tags,save_cover)
                    return self.reply(result)
                if action=='rounds' and self.command=='POST':
                    with connect() as db:
                        result=clubs.start_round(DATA,self.user['id'],club_id,raw,db,copy_club_art)
                        clubs.prepare(DATA,self.user['id'],club_id,result['id'],db,clean_work,register_tags,save_cover)
                    return self.reply(result)
                if action=='archive' and self.command=='PUT':return self.reply(clubs.archive(DATA,self.user['id'],club_id))
                return self.reply({'error':'Método inválido.'},405)
            round_action=re.fullmatch(r'/api/clubs/([1-9][0-9]{0,17})/rounds/([1-9][0-9]{0,17})/(prepare|complete)',path)
            if round_action:
                club_id,round_id=int(round_action[1]),int(round_action[2])
                if round_action[3]=='complete' and self.command=='PUT':return self.reply(clubs.set_completed(DATA,self.user['id'],club_id,round_id,raw.get('completed')))
                if round_action[3]=='prepare' and self.command=='POST':
                    with connect() as db:result=clubs.prepare(DATA,self.user['id'],club_id,round_id,db,clean_work,register_tags,save_cover)
                    return self.reply(result)
                return self.reply({'error':'Método inválido.'},405)
            if path=='/api/recommendations' and self.command=='POST':
                work_id=number(raw.get('work_id'),'Obra',1,2**31,integer=True)
                with connect() as db:
                    work=db.execute('SELECT * FROM works WHERE id=?',(work_id,)).fetchone()
                    return self.reply(direct_recommendations.send(DATA,self.user['id'],raw,dict(work) if work else None))
            import_match=re.fullmatch(r'/api/profiles/([^/]+)/works/([1-9][0-9]{0,17})/add',path)
            if import_match and self.command=='POST':
                with connect() as db:
                    result=shared_media.add(DATA,self.user['id'],import_match[1],int(import_match[2]),db,FIELDS,clean_work,register_tags,save_cover)
                return self.reply(result)
            recommendation_match=re.fullmatch(r'/api/recommendations/([1-9][0-9]{0,17})/respond',path)
            if recommendation_match and self.command=='POST':
                def copy_recommended_cover(sender_id,cover):
                    if not re.fullmatch(r'/covers/[a-f0-9]{64}\.(jpg|png|webp)',cover):return ''
                    with accounts.connect(DATA) as auth:
                        owner=dict(auth.execute('SELECT * FROM users WHERE id=?',(sender_id,)).fetchone())
                    file=accounts.library(DATA,owner)/'covers'/Path(cover).name
                    return save_cover(file.read_bytes()) if file.is_file() else ''
                with connect() as db:
                    return self.reply(direct_recommendations.respond(DATA,self.user['id'],int(recommendation_match[1]),raw,db,clean_work,register_tags,copy_recommended_cover))
            social_match=re.fullmatch(r'/api/feed/([^/]+)/(work:[1-9][0-9]{0,17}|session:[1-9][0-9]{0,17})/(like|comments|reveal)',path)
            if social_match:
                return self.reply(feed_social.interact(DATA,self.user['id'],social_match[1],social_match[2],self.command,social_match[3],raw))
            if path=='/api/account/avatar' and self.command in ('POST','DELETE'):
                return self.reply(avatars.update(DATA,self.user['id'],raw,remove=self.command=='DELETE'))
            if path=='/api/account/profile' and self.command=='PUT':
                return self.reply(accounts.update_display_name(DATA,self.user['id'],raw))
            admin_media_match=re.fullmatch(r'/api/admin/media/([^/]+)/(\d{1,18})',path)
            if admin_media_match and self.command=='PUT':
                return self.reply(media_admin.update(DATA,self.user['id'],admin_media_match[1],int(admin_media_match[2]),raw,clean_work,register_tags,save_cover))
            reveal_match=re.fullmatch(r'/api/profiles/([^/]+)/sessions/(\d{1,18})/reveal',path)
            if reveal_match and self.command=='POST':
                target=connections.view_target(DATA,self.user['id'],reveal_match[1])
                revealed=shared_profile(target,viewer_id=self.user['id'],viewer_library=data_dir(),reveal_session_id=int(reveal_match[2]))
                return self.reply(revealed if revealed else {'error':'Sessão não encontrada.'},200 if revealed else 404)
            if path == '/api/connections/requests' and self.command == 'POST':
                return self.reply(connections.request_follow(DATA, self.user['id'], raw.get('code')))
            connection_match = re.fullmatch(r'/api/connections/requests/(\d{1,18})', path)
            if connection_match and self.command == 'PUT':
                return self.reply(connections.respond(DATA, self.user['id'], int(connection_match[1]), raw.get('action')))
            if path in ('/api/connections/friends', '/api/connections/following', '/api/connections/followers') and self.command == 'DELETE':
                return self.reply(connections.remove(DATA, self.user['id'], raw.get('code'), follower=path.endswith('/followers')))
            if path == '/api/connections/notifications/read' and self.command == 'POST':
                return self.reply(connections.mark_read(DATA, self.user['id']))
            if path == '/api/users' and self.command == 'POST':
                return self.reply(accounts.create_user(DATA, raw))
            user_match = re.fullmatch(r'/api/users/(\d+)', path)
            if user_match and self.command == 'PUT':
                return self.reply(accounts.update_user(DATA, int(user_match[1]), raw))
            with connect() as db:
                cover_match = re.fullmatch(r'/api/works/(\d+)/cover', path)
                if cover_match and self.command == 'POST':
                    work = db.execute('SELECT * FROM works WHERE id=?', (cover_match[1],)).fetchone()
                    if not work:
                        return self.reply({'error': 'Obra não encontrada.'}, 404)
                    url = source_cover(db, work)
                    if not url:
                        raise ValueError('O catálogo não tem uma capa para esta obra. Você pode enviar uma imagem na ficha.')
                    cover = remote_cover(url)
                    db.execute('UPDATE works SET cover=? WHERE id=?', (cover, work['id']))
                    db.commit()
                    return self.reply({'cover': cover})
                if path == '/api/tags' and self.command == 'POST':
                    kind = raw.get('type')
                    name = register_tag(db, kind, raw.get('name'))
                    db.commit()
                    return self.reply({'name': name, 'type': kind})
                if path == '/api/lists/member' and self.command == 'POST':
                    name = clean_tag(raw.get('name'))
                    work_id = number(raw.get('work_id'), 'Obra', 1, 2**31, integer=True)
                    db.execute('BEGIN IMMEDIATE')
                    work = db.execute('SELECT lists FROM works WHERE id=?', (work_id,)).fetchone()
                    if not work:
                        return self.reply({'error': 'Obra não encontrada.'}, 404)
                    name = register_tag(db, 'list', name)
                    names = [n.strip() for n in work['lists'].split(',') if n.strip()]
                    if not any(tag_key(n) == tag_key(name) for n in names):
                        names.append(name)
                    text = ', '.join(names)
                    if len(text) > 1000:
                        raise ValueError('Esta obra já tem listas demais.')
                    db.execute('UPDATE works SET lists=? WHERE id=?', (text, work_id))
                    db.commit()
                    return self.reply({'ok': True, 'name': name})
                if path == '/api/lists/members' and self.command == 'PUT':
                    name = clean_tag(raw.get('name'))
                    record = db.execute("SELECT name FROM tag_catalog WHERE kind='list' AND name_key=?", (tag_key(name),)).fetchone()
                    if not record:
                        raise ValueError('Lista não encontrada.')
                    name = record['name']
                    ids = raw.get('work_ids')
                    if not isinstance(ids, list) or any(type(i) is not int for i in ids):
                        raise ValueError('Seleção de obras inválida.')
                    ids = set(ids)
                    works = db.execute('SELECT id, lists FROM works').fetchall()
                    if not ids.issubset({w['id'] for w in works}):
                        raise ValueError('Uma das obras não foi encontrada. Atualize a página.')
                    for work in works:
                        names = [n.strip() for n in work['lists'].split(',') if n.strip() and tag_key(n.strip()) != tag_key(name)]
                        if work['id'] in ids:
                            names.append(name)
                        value = ', '.join(names)
                        if len(value) > 1000:
                            raise ValueError('Uma das obras já tem listas demais.')
                        db.execute('UPDATE works SET lists=? WHERE id=?', (value, work['id']))
                    db.commit()
                    return self.reply({'ok': True})
                if path in ('/api/lists', '/api/lists/member') and self.command == 'DELETE':
                    name = clean_tag(raw.get('name'))
                    key = tag_key(name)
                    if not db.execute("SELECT 1 FROM tag_catalog WHERE kind='list' AND name_key=?", (key,)).fetchone():
                        return self.reply({'error': 'Lista não encontrada.'}, 404)
                    if path == '/api/lists/member':
                        work_id = number(raw.get('work_id'), 'Obra', 1, 2**31, integer=True)
                        works = db.execute('SELECT id, lists FROM works WHERE id=?', (work_id,)).fetchall()
                        if not works:
                            return self.reply({'error': 'Obra não encontrada.'}, 404)
                    else:
                        works = db.execute('SELECT id, lists FROM works').fetchall()
                    for work in works:
                        names = [n.strip() for n in work['lists'].split(',') if n.strip() and tag_key(n.strip()) != key]
                        db.execute('UPDATE works SET lists=? WHERE id=?', (', '.join(names), work['id']))
                    if path == '/api/lists':
                        db.execute("DELETE FROM tag_catalog WHERE kind='list' AND name_key=?", (key,))
                    db.commit()
                    return self.reply({'ok': True})
                if path == '/api/settings' and self.command == 'POST':
                    credentials = {}
                    for key in ('tmdb_token', 'igdb_client_id', 'igdb_client_secret'):
                        if key not in raw:
                            continue
                        token = str(raw[key]).strip()
                        if len(token) > 2000 or '\n' in token or '\r' in token:
                            raise ValueError('Credencial inválida.')
                        credentials[key] = token
                    with configuration_db() as config:
                        config.executemany('INSERT OR REPLACE INTO settings VALUES (?,?)', credentials.items())
                    return self.reply({'ok': True})
                if path == '/api/cover' and self.command == 'POST':
                    try:
                        cover = save_cover(base64.b64decode(raw.get('data', ''), validate=True)) if 'data' in raw else remote_cover(raw.get('url', ''))
                    except (TypeError, base64.binascii.Error):
                        raise ValueError('Imagem inválida.')
                    return self.reply({'cover': cover})
                if path == '/api/restore' and self.command == 'POST':
                    if raw.get('version') != 1 or not isinstance(raw.get('works'), list) or not isinstance(raw.get('sessions'), list):
                        raise ValueError('Backup Intencine inválido.')
                    catalogs = {kind: raw.get(field, []) for kind, field in (('category', 'categories'), ('list', 'lists'))}
                    for names in catalogs.values():
                        if not isinstance(names, list) or len(names) > 10000:
                            raise ValueError('Catálogo de tags inválido.')
                        for name in names:
                            clean_tag(name)
                    works = [(number(w.get('id'), 'ID', 1, 2**31, integer=True), clean_work(w)) for w in raw['works']]
                    base_statuses = {w['id']: w.get('base_status') or w.get('status', 'quero-assistir') for w in raw['works']}
                    if any(value not in STATUSES for value in base_statuses.values()):
                        raise ValueError('Status original da obra inválido.')
                    sessions = [clean_session(s, raw.get('rating_scale', 10)) for s in raw['sessions']]
                    for original in raw['sessions']:
                        clubs.validate_links(DATA,self.user['id'],original.get('club_round_ids',[]))
                    covers = raw.get('covers', {})
                    if not isinstance(covers, dict):
                        raise ValueError('Capas inválidas.')
                    for name, encoded in covers.items():
                        if save_cover(base64.b64decode(encoded, validate=True)) != name:
                            raise ValueError('Capa do backup inválida.')
                    # Keep a database snapshot before replacing the library.
                    snapshot = data_dir() / ('antes-restauracao-' + dt.datetime.now().strftime('%Y%m%d-%H%M%S') + '-' + secrets.token_hex(3) + '.sqlite3')
                    with closing(sqlite3.connect(snapshot)) as backup:
                        db.backup(backup)
                    db.execute('DELETE FROM sessions')
                    db.execute('DELETE FROM works')
                    db.execute('DELETE FROM tag_catalog')
                    seed_categories(db)
                    for kind, names in catalogs.items():
                        for name in names:
                            register_tag(db, kind, name)
                    for work_id, w in works:
                        w['genres'] = register_tags(db, 'category', w['genres'])
                        w['lists'] = register_tags(db, 'list', w['lists'])
                        db.execute(f"INSERT INTO works (id,{','.join(FIELDS)}) VALUES ({','.join('?' for _ in range(len(FIELDS)+1))})", [work_id, *w.values()])
                        db.execute('UPDATE works SET base_status=? WHERE id=?', (base_statuses[work_id], work_id))
                    for s,original in zip(sessions,raw['sessions']):
                        restored_id=db.execute(f"INSERT INTO sessions ({','.join(s)}) VALUES ({','.join('?' for _ in s)})", list(s.values())).lastrowid
                        for round_id in original.get('club_round_ids',[]):db.execute('INSERT OR IGNORE INTO club_session_rounds VALUES (?,?)',(restored_id,round_id))
                    for work_id, _ in works:
                        sync_status(db, work_id)
                    activity.backfill(db)
                    db.commit()
                    return self.reply({'ok': True})
                match = re.fullmatch(r'/api/(works|sessions)(?:/(\d+))?', path)
                if not match:
                    return self.reply({'error': 'Endereço não encontrado.'}, 404)
                table, record_id = match.groups()
                old_session = None
                if table == 'sessions':
                    db.execute('BEGIN IMMEDIATE')
                    if record_id:
                        old_session = db.execute('SELECT * FROM sessions WHERE id=?', (record_id,)).fetchone()
                if self.command == 'DELETE' and record_id:
                    changed = db.execute(f'DELETE FROM {table} WHERE id=?', (record_id,)).rowcount
                    if old_session:
                        sync_status(db, old_session['work_id'])
                    db.commit()
                    return self.reply({'ok': bool(changed)}, 200 if changed else 404)
                if self.command not in ('POST', 'PUT') or (self.command == 'PUT' and not record_id) or (self.command == 'POST' and record_id):
                    return self.reply({'error': 'Método inválido.'}, 405)
                if table == 'works' and record_id:
                    previous = db.execute('SELECT * FROM works WHERE id=?', (record_id,)).fetchone()
                    if previous:
                        raw = {**dict(previous), **raw}
                        raw['status'] = previous['status']
                if table == 'works' and not record_id:
                    raw['status'] = 'quero-assistir'
                values = clean_work(raw) if table == 'works' else clean_session(raw)
                if table == 'works':
                    if record_id and previous and previous['kind'] != values['kind'] and db.execute('SELECT 1 FROM sessions WHERE work_id=? LIMIT 1', (record_id,)).fetchone():
                        raise ValueError('Uma obra com sessões não pode mudar de tipo. Cadastre uma nova obra para preservar o histórico.')
                    if raw.get('fetch_cover') and not values['cover']:
                        url = raw.get('remote_cover') or source_cover(db, values)
                        if not url:
                            raise ValueError('O catálogo não possui capa. Marque Salvar sem capa ou envie uma imagem.')
                        values['cover'] = remote_cover(url)
                    values['genres'] = register_tags(db, 'category', values['genres'])
                    values['lists'] = register_tags(db, 'list', values['lists'])
                if table == 'sessions' and 'recommendation_id' in raw:
                    direct_recommendations.validate_session(DATA,self.user['id'],raw['recommendation_id'],values['work_id'])
                if table=='sessions' and old_session and clubs.session_links(db,int(record_id)) and old_session['work_id']!=values['work_id']:
                    raise ValueError('Uma sessão vinculada a um clube não pode mudar de obra.')
                if table == 'sessions':
                    work = db.execute('SELECT * FROM works WHERE id=?', (values['work_id'],)).fetchone()
                    if not work:
                        raise ValueError('Obra não encontrada.')
                    if 'club_round_id' in raw:clubs.validate_session(DATA,self.user['id'],raw['club_round_id'],dict(work))
                    if old_session and 'contains_spoiler' not in raw:
                        values['contains_spoiler']=old_session['contains_spoiler']
                    if values['status'] is None:
                        values['status'] = old_session['status'] if old_session and old_session['status'] else work['status']
                    values['status_order'] = db.execute('SELECT COALESCE(MAX(status_order),0)+1 FROM sessions').fetchone()[0]
                    if work['kind'] not in ('serie', 'anime'):
                        values.update(season=1, episode_start=1, episode_end=1)
                    if work['kind'] not in ('livro', 'album'):
                        values.update(unit_start=None, unit_end=None)
                    elif values['unit_end'] is not None:
                        total = work['total_pages'] if work['kind'] == 'livro' else work['total_tracks']
                        if total and values['unit_end'] > total:
                            raise ValueError('O intervalo ultrapassa o total de páginas ou faixas da obra.')
                if record_id:
                    changed = db.execute(f"UPDATE {table} SET {','.join(k+'=?' for k in values)} WHERE id=?", [*values.values(), record_id]).rowcount
                    if not changed:
                        return self.reply({'error': 'Registro não encontrado.'}, 404)
                else:
                    record_id = db.execute(f"INSERT INTO {table} ({','.join(values)}) VALUES ({','.join('?' for _ in values)})", list(values.values())).lastrowid
                    if table=='works':
                        media_admin.created(db,record_id)
                        activity.record(db,'work',record_id,status=values['status'])
                club_round_ids=[]
                if table == 'sessions':
                    existing_rounds=clubs.session_links(db,int(record_id))
                    club_round_ids=clubs.record_session(DATA,self.user['id'],db,int(record_id),values['work_id'],values['status'],existing_rounds+([raw['club_round_id']] if 'club_round_id' in raw else []),auto=old_session is None)
                    activity.record(db,'session',record_id,work_id=values['work_id'])
                    sync_status(db, values['work_id'])
                    if old_session and old_session['work_id'] != values['work_id']:
                        sync_status(db, old_session['work_id'])
                else:
                    db.execute("UPDATE works SET base_status=COALESCE(base_status, 'quero-assistir') WHERE id=?", (record_id,))
                db.commit()
                if table=='sessions' and values['status']=='concluido' and club_round_ids:
                    clubs.complete_from_session(DATA,self.user['id'],club_round_ids)
                if table=='sessions' and 'recommendation_id' in raw:
                    direct_recommendations.complete(DATA,self.user['id'],raw['recommendation_id'],values['work_id'])
                return self.reply({'id': int(record_id)})
        except media_admin.NotFound as error:
            self.reply({'error':str(error)},404)
        except media_admin.Conflict as error:
            self.reply({'error':str(error)},409)
        except connections.Forbidden as error:
            self.reply({'error': str(error)}, 403)
        except sqlite3.IntegrityError:
            self.reply({'error': 'Registro ou usuário já cadastrado, ou referência inválida.'}, 409)
        except PermissionError as error:
            self.reply({'error': str(error)}, 429)
        except (ValueError, TypeError, KeyError) as error:
            self.reply({'error': str(error) or 'Dados inválidos.'}, 400)
        except Exception:
            self.log_error('Falha ao salvar dados')
            self.reply({'error': 'Não foi possível salvar. Confira o espaço e as permissões do armazenamento.'}, 500)

    def auth_action(self, path, raw):
        if path in ('/api/auth/setup', '/api/auth/login'):
            action = accounts.setup if path.endswith('/setup') else accounts.login
            user, token = action(DATA, raw, self.client_address[0])
            self.session_cookie(token)
            return self.reply({'user': user})
        if not self.authorized():
            return
        if path == '/api/auth/logout':
            accounts.logout(DATA, self.session_token())
            self.session_cookie('')
            return self.reply({'ok': True})
        if path == '/api/auth/password':
            token = accounts.change_password(DATA, self.user['id'], raw)
            self.session_cookie(token)
            return self.reply({'ok': True})
        return self.reply({'error': 'Endereço não encontrado.'}, 404)

    do_POST = mutate
    do_PUT = mutate
    do_DELETE = mutate


if __name__ == '__main__':
    init_db()
    host = os.environ.get('FILMIK_HOST', '127.0.0.1')
    port = int(os.environ.get('PORT', '3080'))
    print(f'Intencine disponível em http://{host}:{port}', flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
