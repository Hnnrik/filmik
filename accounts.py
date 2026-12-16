"""Contas, senhas e sessões do Intencine. Bibliotecas isoladas por diretório."""
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

ITERATIONS = 600000
SESSION_SECONDS = 7 * 24 * 3600


@contextmanager
def connect(root):
    path = Path(root) / 'accounts.sqlite3'
    db = sqlite3.connect(path, timeout=20)
    os.chmod(path, 0o600)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def init(root):
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    with connect(root) as db:
        db.executescript('''
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','user')),
          active INTEGER NOT NULL DEFAULT 1, legacy_library INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS login_sessions (
          token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS auth_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY,count INTEGER NOT NULL,started INTEGER NOT NULL);
        ''')
        db.execute('BEGIN IMMEDIATE')
        if 'avatar_file' not in {row['name'] for row in db.execute('PRAGMA table_info(users)')}:
            db.execute("ALTER TABLE users ADD COLUMN avatar_file TEXT NOT NULL DEFAULT ''")
        if 'profile_code' not in {row['name'] for row in db.execute('PRAGMA table_info(users)')}:
            db.execute('ALTER TABLE users ADD COLUMN profile_code TEXT')
        db.execute('CREATE UNIQUE INDEX IF NOT EXISTS users_profile_code ON users(profile_code)')
        for row in db.execute("SELECT id FROM users WHERE profile_code IS NULL OR profile_code='' ").fetchall():
            db.execute('UPDATE users SET profile_code=? WHERE id=?', (new_profile_code(db), row['id']))
        from connections import init_schema
        init_schema(db)
        from direct_recommendations import init_schema as init_recommendations
        init_recommendations(db)
        from clubs import init_schema as init_clubs
        init_clubs(db)
        if not db.execute('SELECT 1 FROM users LIMIT 1').fetchone() and not db.execute("SELECT 1 FROM auth_meta WHERE key='setup_hash'").fetchone():
            code = secrets.token_urlsafe(24)
            # Local-only bootstrap code: never returned by the HTTP API or printed in logs.
            path = root / 'setup-code.txt'
            with path.open('w', encoding='utf-8') as handle:
                handle.write(code + '\n')
            os.chmod(path, 0o600)
            db.execute("INSERT INTO auth_meta VALUES ('setup_hash',?)", (digest(code),))


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def check_password(value):
    if not isinstance(value, str) or not 10 <= len(value) <= 128:
        raise ValueError('A senha deve ter de 10 a 128 caracteres.')
    return value


def password_hash(value):
    check_password(value)
    salt = secrets.token_hex(16)
    hashed = hashlib.pbkdf2_hmac('sha256', value.encode(), bytes.fromhex(salt), ITERATIONS).hex()
    return f'pbkdf2_sha256${ITERATIONS}${salt}${hashed}'


def password_matches(value, encoded):
    if not isinstance(value, str) or len(value) > 128:
        return False
    try:
        algorithm, iterations, salt, expected = encoded.split('$')
        if algorithm != 'pbkdf2_sha256' or not 1000 <= int(iterations) <= 2000000:
            return False
        actual = hashlib.pbkdf2_hmac('sha256', value.encode(), bytes.fromhex(salt), int(iterations)).hex()
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def username(value):
    if not isinstance(value, str) or not re.fullmatch(r'[a-zA-Z0-9._-]{3,40}', value):
        raise ValueError('Usuário: use de 3 a 40 letras, números, ponto, hífen ou sublinhado.')
    return value.casefold()


def public(user):
    return {**{key: user[key] for key in ('id', 'username', 'display_name', 'role', 'active', 'profile_code')},'avatar_url':avatar_url(user)}


def avatar_url(user):
    name=user['avatar_file'] if 'avatar_file' in user.keys() else ''
    return f"/api/avatars/{user['profile_code']}?v={name[:16]}" if name else ''


def update_display_name(root,user_id,raw):
    if set(raw)!={'display_name'} or not isinstance(raw['display_name'],str):
        raise ValueError('Envie somente o nome de exibição.')
    name=raw['display_name'].strip()
    if not 1<=len(name)<=80 or any(ord(char)<32 or ord(char)==127 for char in name):
        raise ValueError('O nome de exibição deve ter de 1 a 80 caracteres, sem quebras de linha.')
    with connect(root) as db:
        db.execute('UPDATE users SET display_name=? WHERE id=? AND active=1',(name,user_id))
        return {'user':public(db.execute('SELECT * FROM users WHERE id=?',(user_id,)).fetchone())}


def new_profile_code(db):
    for _ in range(100):
        code = ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(8))
        if not db.execute('SELECT 1 FROM users WHERE profile_code=?', (code,)).fetchone():
            return code
    raise ValueError('Não foi possível gerar o código de perfil. Tente novamente.')


def profile(raw):
    name = username(raw.get('username'))
    display = raw.get('display_name') or name
    if not isinstance(display, str) or not display.strip() or len(display) > 80:
        raise ValueError('O nome de exibição deve ter de 1 a 80 caracteres.')
    role = raw.get('role', 'user')
    if role not in ('admin', 'user'):
        raise ValueError('Perfil inválido.')
    return name, display.strip(), role


def issue(db, user_id):
    now = int(time.time())
    token = secrets.token_urlsafe(32)
    db.execute('DELETE FROM login_sessions WHERE expires<=?', (now,))
    db.execute('INSERT INTO login_sessions VALUES (?,?,?)', (digest(token), user_id, now + SESSION_SECONDS))
    db.execute('DELETE FROM login_sessions WHERE user_id=? AND token_hash NOT IN (SELECT token_hash FROM login_sessions WHERE user_id=? ORDER BY expires DESC LIMIT 10)', (user_id, user_id))
    return token


def current(root, token):
    if not token or len(token) > 128:
        return None
    with connect(root) as db:
        row = db.execute('SELECT u.* FROM users u JOIN login_sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires>? AND u.active=1', (digest(token), int(time.time()))).fetchone()
        return dict(row) if row else None


def status(root, token):
    user = current(root, token)
    with connect(root) as db:
        setup = not bool(db.execute('SELECT 1 FROM users LIMIT 1').fetchone())
    return {'user': public(user) if user else None, 'setup_required': setup}


def throttle(db, keys):
    now = int(time.time())
    db.execute('DELETE FROM login_attempts WHERE started<?', (now - 300,))
    for key, maximum in keys:
        row = db.execute('SELECT count FROM login_attempts WHERE key=?', (key,)).fetchone()
        if row and row['count'] >= maximum:
            raise PermissionError('Muitas tentativas. Aguarde cinco minutos e tente novamente.')


def failure(db, keys):
    now = int(time.time())
    for key, _ in keys:
        db.execute('INSERT INTO login_attempts VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1', (key, now))


def setup(root, raw, ip):
    name, display, _ = profile(raw)
    check_password(raw.get('password'))
    keys = [('setup:' + ip, 10)]
    with connect(root) as db:
        db.execute('BEGIN IMMEDIATE')
        throttle(db, keys)
        if db.execute('SELECT 1 FROM users LIMIT 1').fetchone():
            raise ValueError('A configuração inicial já foi concluída. Entre com uma conta existente.')
        row = db.execute("SELECT value FROM auth_meta WHERE key='setup_hash'").fetchone()
        code = raw.get('code', '')
        if not isinstance(code, str) or len(code) > 128 or not row or not hmac.compare_digest(digest(code.strip()), row['value']):
            failure(db, keys)
            db.commit()
            raise ValueError('Código de configuração inválido.')
        encoded = password_hash(raw.get('password'))
        user_id = db.execute('INSERT INTO users(username,display_name,password_hash,role,legacy_library,profile_code) VALUES (?,?,?,?,1,?)', (name, display, encoded, 'admin', new_profile_code(db))).lastrowid
        db.execute("DELETE FROM auth_meta WHERE key='setup_hash'")
        token = issue(db, user_id)
        user = dict(db.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone())
    try:
        (Path(root) / 'setup-code.txt').unlink(missing_ok=True)
    except OSError:
        pass  # The code is already invalidated in the database.
    return public(user), token


def login(root, raw, ip):
    supplied = raw.get('username', '')
    name = supplied.casefold()[:100] if isinstance(supplied, str) else ''
    keys = [('ip:' + ip, 60), ('name:' + digest(name), 10)]
    with connect(root) as db:
        db.execute('BEGIN IMMEDIATE')
        throttle(db, keys)
        row = db.execute('SELECT * FROM users WHERE username=?', (name,)).fetchone()
        # Perform a comparable hash even when the account does not exist.
        dummy = f'pbkdf2_sha256${ITERATIONS}$' + '00' * 16 + '$' + '00' * 32
        valid = password_matches(raw.get('password'), row['password_hash'] if row else dummy)
        if not row or not valid or not row['active']:
            failure(db, keys)
            db.commit()
            raise ValueError('Usuário ou senha inválidos.')
        db.execute('DELETE FROM login_attempts WHERE key=?', (keys[1][0],))
        return public(row), issue(db, row['id'])


def logout(root, token):
    with connect(root) as db:
        db.execute('DELETE FROM login_sessions WHERE token_hash=?', (digest(token or ''),))


def library(root, user):
    return Path(root) if user['legacy_library'] else Path(root) / 'libraries' / str(user['id'])


def create_user(root, raw):
    name, display, role = profile(raw)
    encoded = password_hash(raw.get('password'))
    with connect(root) as db:
        db.execute('BEGIN IMMEDIATE')
        user_id = db.execute('INSERT INTO users(username,display_name,password_hash,role,profile_code) VALUES (?,?,?,?,?)', (name, display, encoded, role, new_profile_code(db))).lastrowid
        return public(db.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone())


def update_user(root, user_id, raw):
    with connect(root) as db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
        if not row:
            raise ValueError('Usuário não encontrado.')
        role = raw.get('role', row['role'])
        active = raw.get('active', bool(row['active']))
        if role not in ('admin', 'user') or type(active) is not bool:
            raise ValueError('Perfil ou estado inválido.')
        if row['role'] == 'admin' and row['active'] and (role != 'admin' or not active):
            if db.execute("SELECT COUNT(*) FROM users WHERE role='admin' AND active=1").fetchone()[0] <= 1:
                raise ValueError('Mantenha pelo menos um administrador ativo.')
        encoded = password_hash(raw['password']) if raw.get('password') else row['password_hash']
        db.execute('UPDATE users SET role=?,active=?,password_hash=? WHERE id=?', (role, int(active), encoded, user_id))
        db.execute('DELETE FROM login_sessions WHERE user_id=?', (user_id,))
        return public(db.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone())


def change_password(root, user_id, raw):
    with connect(root) as db:
        row = db.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
        if not row or not password_matches(raw.get('current_password'), row['password_hash']):
            raise ValueError('Senha atual incorreta.')
        db.execute('UPDATE users SET password_hash=? WHERE id=?', (password_hash(raw.get('new_password')), user_id))
        db.execute('DELETE FROM login_sessions WHERE user_id=?', (user_id,))
        return issue(db, user_id)
