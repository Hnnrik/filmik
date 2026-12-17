"""Fontes gratuitas de metadados; consultas públicas e credenciais só no servidor."""
import hashlib
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

USER_AGENT = 'Intencine/0.27.0 (https://github.com/Hnnrik/filmik)'
_locks = {name: threading.Lock() for name in ('openlibrary', 'musicbrainz', 'igdb')}
_last = {}
_tokens = {}


def request_json(url, data=None, headers=None, service=None):
    if service:
        with _locks[service]:
            gap = .3 if service == 'igdb' else 1.1
            delay = gap - (time.monotonic() - _last.get(service, 0))
            if delay > 0:
                time.sleep(delay)
            _last[service] = time.monotonic()
    req = urllib.request.Request(url, data=data, headers={'User-Agent': USER_AGENT, 'Accept': 'application/json', **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        code = error.code
        error.close()
        if code in (401, 403):
            raise ValueError('A fonte recusou o acesso. Para jogos, confira o Client ID e o Client Secret da IGDB/Twitch.') from None
        if code in (429, 503):
            raise ValueError('A fonte está ocupada ou limitou as consultas. Aguarde alguns segundos e tente novamente.') from None
        if code == 404:
            raise ValueError('O catálogo não encontrou esse registro ou imagem.') from None
        raise ValueError('O catálogo externo está indisponível no momento.') from None
    except (urllib.error.URLError, TimeoutError, ValueError):
        raise ValueError('Não foi possível obter os dados do catálogo. Tente novamente mais tarde.') from None


def setting(db, key):
    value = os.environ.get(key.upper(), '')
    if value:
        return value
    row = db.execute('SELECT value FROM settings WHERE key=?', (key,)).fetchone()
    return row['value'] if row else ''


def igdb_token(db):
    client = setting(db, 'igdb_client_id')
    secret = setting(db, 'igdb_client_secret')
    if not client or not secret:
        raise ValueError('Configure o Client ID e o Client Secret da IGDB/Twitch em Configurações. O cadastro manual de jogos funciona sem credenciais.')
    key = hashlib.sha256((client + ':' + secret).encode()).hexdigest()
    cached = _tokens.get(key)
    if cached and cached[1] > time.monotonic():
        return client, cached[0]
    payload = urllib.parse.urlencode({'client_id': client, 'client_secret': secret, 'grant_type': 'client_credentials'}).encode()
    result = request_json('https://id.twitch.tv/oauth2/token', payload, {'Content-Type': 'application/x-www-form-urlencoded'})
    token = result.get('access_token')
    if not token:
        raise ValueError('A Twitch não retornou um token válido. Confira as credenciais.')
    if len(_tokens) > 8:
        _tokens.clear()
    _tokens[key] = (token, time.monotonic() + max(0, result.get('expires_in', 0) - 120))
    return client, token


def year(value):
    match = re.search(r'\b(\d{4})\b', str(value or ''))
    return int(match[0]) if match and 1 <= int(match[0]) <= 2200 else None


def image_igdb(image_id):
    return 'https://images.igdb.com/igdb/image/upload/t_cover_big/' + image_id + '.jpg' if re.fullmatch(r'[A-Za-z0-9_-]+', image_id or '') else ''


def game_query(db, body):
    client, token = igdb_token(db)
    headers = {'Client-ID': client, 'Authorization': 'Bearer ' + token, 'Content-Type': 'text/plain'}
    try:
        return request_json('https://api.igdb.com/v4/games', body.encode(), headers, 'igdb')
    except ValueError as error:
        if 'recusou' not in str(error):
            raise
        _tokens.clear()
        client, token = igdb_token(db)
        headers['Authorization'] = 'Bearer ' + token
        return request_json('https://api.igdb.com/v4/games', body.encode(), headers, 'igdb')


GAME_FIELDS = 'name,summary,first_release_date,cover.image_id,genres.name,platforms.name,involved_companies.company.name,involved_companies.developer,involved_companies.publisher'


def game_work(item):
    companies = item.get('involved_companies', [])
    return dict(title=item['name'], kind='jogo', source='igdb', source_id=str(item['id']),
                year=datetime.fromtimestamp(item['first_release_date'], timezone.utc).year if item.get('first_release_date') else None,
                synopsis=item.get('summary', ''), genres=', '.join(g['name'] for g in item.get('genres', [])),
                creator=', '.join(c['company']['name'] for c in companies if c.get('developer')),
                publisher=', '.join(c['company']['name'] for c in companies if c.get('publisher')),
                platform=', '.join(p['name'] for p in item.get('platforms', [])),
                remote_cover=image_igdb(item.get('cover', {}).get('image_id', '')))


def artist_credit(item):
    return ''.join((c.get('name') or c.get('artist', {}).get('name', '')) + c.get('joinphrase', '') for c in item.get('artist-credit', [])) or ''


def music_work(item, kind):
    if kind == 'album':
        release_id = item['id']
        cover = f'https://coverartarchive.org/release/{release_id}/front-500'
        duration = sum(t.get('length') or 0 for medium in item.get('media', []) for t in medium.get('tracks', []))
        return dict(title=item['title'], kind=kind, creator=artist_credit(item), year=year(item.get('date')),
                    edition=' · '.join(filter(None, [item.get('country'), *(m.get('format') for m in item.get('media', []))])),
                    publisher=', '.join(label['label']['name'] for label in item.get('label-info', []) if label.get('label', {}).get('name')),
                    total_tracks=sum(m.get('track-count', 0) for m in item.get('media', [])), duration_seconds=round(duration / 1000),
                    tracklist='\n'.join(f"{disc}.{t.get('number', n)} · {t.get('title') or t.get('recording', {}).get('title', '')}" for disc, medium in enumerate(item.get('media', []), 1) for n, t in enumerate(medium.get('tracks', []), 1)),
                    source='musicbrainz', source_id=release_id, remote_cover=cover,
                    genres=', '.join(g['name'] for g in item.get('genres', [])))
    releases = item.get('releases', [])
    release = releases[0] if releases else {}
    return dict(title=item['title'], kind='musica', creator=artist_credit(item),
                album_title=release.get('title', ''), year=year(item.get('first-release-date') or release.get('date')),
                duration_seconds=round((item.get('length') or 0) / 1000),
                genres=', '.join(g['name'] for g in item.get('genres', [])),
                source='musicbrainz', source_id=item['id'],
                remote_cover=f"https://coverartarchive.org/release/{release['id']}/front-500" if release.get('id') else '')


def openlibrary_details(source_id):
    if not re.fullmatch(r'OL\d+[WM]', source_id):
        raise ValueError('Identificador Open Library inválido.')
    entity = 'works' if source_id.endswith('W') else 'books'
    item = request_json(f'https://openlibrary.org/{entity}/{source_id}.json', service='openlibrary')
    description = item.get('description', '')
    if isinstance(description, dict):
        description = description.get('value', '')
    result = dict(synopsis=description, remote_cover='', source='openlibrary', source_id=source_id)
    edition = item
    if entity == 'works':
        editions = request_json(f'https://openlibrary.org/works/{source_id}/editions.json?limit=20', service='openlibrary').get('entries', [])
        def edition_score(entry):
            return (4 if any(l.get('key') == '/languages/por' for l in entry.get('languages', [])) else 0) + (2 if entry.get('number_of_pages') else 0) + (1 if entry.get('covers') else 0)
        edition = max(editions, key=edition_score) if editions else {}
        if edition.get('key'):
            result['source_id'] = edition['key'].rsplit('/', 1)[-1]
    covers = edition.get('covers') or item.get('covers') or []
    cover = next((c for c in covers if isinstance(c, int) and c > 0), None)
    if cover:
        result['remote_cover'] = f'https://covers.openlibrary.org/b/id/{cover}-L.jpg?default=false'
    result.update(total_pages=edition.get('number_of_pages') or 0, isbn=(edition.get('isbn_13') or edition.get('isbn_10') or [''])[0],
                  publisher=', '.join(edition.get('publishers') or []), edition=edition.get('edition_name', ''), year=year(edition.get('publish_date')))
    return result


def search(db, query, kind):
    query = query.strip()[:200]
    if kind == 'livro':
        params = urllib.parse.urlencode({'q': query, 'lang': 'pt', 'limit': 12, 'fields': 'key,title,author_name,first_publish_year,cover_i'})
        result = request_json('https://openlibrary.org/search.json?' + params, service='openlibrary')
        return [dict(title=item['title'], kind='livro', creator=', '.join(item.get('author_name', [])), year=item.get('first_publish_year'),
                     source='openlibrary', source_id=item['key'].rsplit('/', 1)[-1],
                     remote_cover=f"https://covers.openlibrary.org/b/id/{item['cover_i']}-L.jpg?default=false" if item.get('cover_i') else '') for item in result.get('docs', [])]
    if kind == 'jogo':
        return [game_work(item) for item in game_query(db, f'search {json.dumps(query, ensure_ascii=False)}; fields {GAME_FIELDS}; limit 12;')]
    if kind in ('musica', 'album'):
        entity = 'release' if kind == 'album' else 'recording'
        term = re.sub(r'[+\-!(){}\[\]^"~*?:\\/]', ' ', query).strip()
        params = urllib.parse.urlencode({'query': f'{entity}:"{term}"', 'limit': 12, 'fmt': 'json'})
        result = request_json(f'https://musicbrainz.org/ws/2/{entity}/?' + params, service='musicbrainz')
        items = result.get('releases' if kind == 'album' else 'recordings', [])
        items.sort(key=lambda item: item.get('title', '').casefold() != query.casefold())
        return [music_work(item, kind) for item in items]
    raise ValueError('Tipo de catálogo inválido.')


def details(db, kind, source_id):
    if kind == 'livro':
        return openlibrary_details(source_id)
    if kind == 'jogo':
        if not re.fullmatch(r'\d{1,12}', source_id):
            raise ValueError('Identificador IGDB inválido.')
        items = game_query(db, f'where id = {source_id}; fields {GAME_FIELDS}; limit 1;')
        if not items:
            raise ValueError('Jogo não encontrado.')
        return game_work(items[0])
    if kind in ('album', 'musica'):
        if not re.fullmatch(r'[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}', source_id):
            raise ValueError('Identificador MusicBrainz inválido.')
        entity = 'release' if kind == 'album' else 'recording'
        inc = 'artists+recordings+genres+labels' if kind == 'album' else 'artists+releases+genres'
        result = request_json(f'https://musicbrainz.org/ws/2/{entity}/{source_id}?inc={inc}&fmt=json', service='musicbrainz')
        return music_work(result, kind)
    raise ValueError('Tipo de catálogo inválido.')
