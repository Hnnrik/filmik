"""Perfis mínimos e conexões autorizadas. Não acessa bibliotecas ou credenciais."""
import re
import time
import accounts


class Forbidden(ValueError):
    pass


def init_schema(db):
    for sql in (
        '''CREATE TABLE IF NOT EXISTS follow_requests (
          id INTEGER PRIMARY KEY, sender_id INTEGER NOT NULL REFERENCES users(id),
          recipient_id INTEGER NOT NULL REFERENCES users(id),
          status TEXT NOT NULL CHECK(status IN ('pending','accepted','rejected','cancelled')),
          created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
          UNIQUE(sender_id,recipient_id), CHECK(sender_id!=recipient_id))''',
        '''CREATE TABLE IF NOT EXISTS follows (
          follower_id INTEGER NOT NULL REFERENCES users(id), following_id INTEGER NOT NULL REFERENCES users(id),
          created_at INTEGER NOT NULL, PRIMARY KEY(follower_id,following_id), CHECK(follower_id!=following_id))''',
        '''CREATE TABLE IF NOT EXISTS notifications (
          id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
          actor_id INTEGER NOT NULL REFERENCES users(id), request_id INTEGER NOT NULL REFERENCES follow_requests(id),
          kind TEXT NOT NULL CHECK(kind IN ('request','accepted')), created_at INTEGER NOT NULL, read_at INTEGER)''',
        'CREATE INDEX IF NOT EXISTS follow_requests_incoming ON follow_requests(recipient_id,status)',
        'CREATE INDEX IF NOT EXISTS notifications_owner ON notifications(user_id,read_at)',
    ):
        db.execute(sql)
    # Old opposite-direction requests are obsolete once the pair is friends.
    now=int(time.time())
    db.execute("""UPDATE follow_requests SET status='cancelled',updated_at=?
      WHERE status='pending' AND EXISTS (SELECT 1 FROM follows f WHERE
      (f.follower_id=sender_id AND f.following_id=recipient_id) OR
      (f.follower_id=recipient_id AND f.following_id=sender_id))""",(now,))
    db.execute("""UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE kind='request'
      AND request_id IN (SELECT id FROM follow_requests WHERE status!='pending')""",(now,))


def code(value):
    if not isinstance(value, str) or len(value)>32:
        raise ValueError('Informe o código de perfil de 8 caracteres.')
    value=re.sub(r'[\s-]', '', value).upper()
    if not re.fullmatch(r'[A-HJ-NP-Z2-9]{8}', value):
        raise ValueError('Informe o código de perfil de 8 caracteres.')
    return value


def profile(row):
    return {**{key:row[key] for key in ('display_name','profile_code')},'avatar_url':accounts.avatar_url(row)}


def are_friends(db, first, second):
    return bool(db.execute('SELECT 1 FROM follows WHERE (follower_id=? AND following_id=?) OR (follower_id=? AND following_id=?)', (first,second,second,first)).fetchone())


def friend_targets(root,user_id):
    with accounts.connect(root) as db:
        return [dict(row) for row in db.execute('SELECT DISTINCT u.id,u.display_name,u.profile_code,u.avatar_file,u.legacy_library FROM follows f JOIN users u ON (f.follower_id=? AND u.id=f.following_id) OR (f.following_id=? AND u.id=f.follower_id) WHERE u.active=1 ORDER BY u.id',(user_id,user_id))]


def view_target(root, user_id, supplied):
    with accounts.connect(root) as db:
        target=db.execute('SELECT id,display_name,profile_code,legacy_library,avatar_file FROM users WHERE profile_code=? AND active=1',(code(supplied),)).fetchone()
        if not target or (target['id']!=user_id and not are_friends(db,user_id,target['id'])):
            raise Forbidden('Este perfil só está disponível para amigos com pedido aceito.')
        return dict(target)


def find(db, supplied):
    row=db.execute('SELECT id,display_name,profile_code,avatar_file FROM users WHERE profile_code=? AND active=1', (code(supplied),)).fetchone()
    if not row:
        raise ValueError('Perfil não encontrado.')
    return row


def charge(db, user_id, action, maximum):
    keys=[(f'connections:{action}:{user_id}',maximum)]
    db.execute('BEGIN IMMEDIATE')
    accounts.throttle(db,keys)
    accounts.failure(db,keys)
    db.commit()  # Keep the attempt even if the supplied profile is invalid.


def search(root, user_id, supplied):
    with accounts.connect(root) as db:
        charge(db,user_id,'search',60)
        target=find(db,supplied)
        relationship='none'
        if target['id']==user_id:
            relationship='self'
        elif are_friends(db,user_id,target['id']):
            relationship='friend'
        elif db.execute("SELECT 1 FROM follow_requests WHERE sender_id=? AND recipient_id=? AND status='pending'",(user_id,target['id'])).fetchone():
            relationship='pending'
        elif db.execute("SELECT 1 FROM follow_requests WHERE sender_id=? AND recipient_id=? AND status='pending'",(target['id'],user_id)).fetchone():
            relationship='incoming'
        return {'profile':profile(target),'relationship':relationship}


def unread(db, user_id):
    return db.execute('SELECT COUNT(*) FROM notifications n JOIN users u ON u.id=n.actor_id WHERE n.user_id=? AND n.read_at IS NULL AND u.active=1',(user_id,)).fetchone()[0]


def summary(root, user_id):
    with accounts.connect(root) as db:
        return {'unread_count':unread(db,user_id)}


def state(root, user_id):
    with accounts.connect(root) as db:
        me=db.execute('SELECT id,display_name,profile_code,avatar_file FROM users WHERE id=?',(user_id,)).fetchone()
        def requests(column, other):
            return [{'id':row['id'],'profile':profile(row)} for row in db.execute(f"SELECT r.id,u.display_name,u.profile_code,u.avatar_file FROM follow_requests r JOIN users u ON u.id=r.{other} WHERE r.{column}=? AND r.status='pending' AND u.active=1 ORDER BY r.created_at DESC,r.id DESC",(user_id,))]
        def people(column, other):
            return [profile(row) for row in db.execute(f'SELECT u.display_name,u.profile_code,u.avatar_file FROM follows f JOIN users u ON u.id=f.{other} WHERE f.{column}=? AND u.active=1 ORDER BY u.display_name,u.id',(user_id,))]
        notes=[{'id':row['id'],'kind':row['kind'],'request_status':row['status'],'profile':profile(row),'created_at':row['created_at'],'read':row['read_at'] is not None} for row in db.execute('SELECT n.id,n.kind,n.created_at,n.read_at,u.display_name,u.profile_code,u.avatar_file,r.status FROM notifications n JOIN users u ON u.id=n.actor_id JOIN follow_requests r ON r.id=n.request_id WHERE n.user_id=? AND u.active=1 ORDER BY n.id DESC LIMIT 50',(user_id,))]
        friends=[profile(row) for row in db.execute('SELECT DISTINCT u.id,u.display_name,u.profile_code,u.avatar_file FROM follows f JOIN users u ON (f.follower_id=? AND u.id=f.following_id) OR (f.following_id=? AND u.id=f.follower_id) WHERE u.active=1 ORDER BY u.display_name,u.id',(user_id,user_id))]
        return {'profile':profile(me),'friends':friends,'incoming':requests('recipient_id','sender_id'),'outgoing':requests('sender_id','recipient_id'),'following':people('follower_id','following_id'),'followers':people('following_id','follower_id'),'notifications':notes,'unread_count':unread(db,user_id)}


def request_follow(root, user_id, supplied):
    with accounts.connect(root) as db:
        charge(db,user_id,'request',20)
        db.execute('BEGIN IMMEDIATE')
        target=find(db,supplied)
        if target['id']==user_id:
            raise ValueError('Você não pode adicionar o próprio perfil como amigo.')
        if are_friends(db,user_id,target['id']):
            raise ValueError('Vocês já são amigos.')
        old=db.execute('SELECT * FROM follow_requests WHERE sender_id=? AND recipient_id=?',(user_id,target['id'])).fetchone()
        if old and old['status']=='pending':
            return {'id':old['id'],'status':'pending'}
        reverse=db.execute('SELECT * FROM follow_requests WHERE sender_id=? AND recipient_id=?',(target['id'],user_id)).fetchone()
        if reverse and reverse['status']=='pending':
            raise ValueError('Esta pessoa já enviou um pedido de amizade. Responda em Pedidos recebidos.')
        now=int(time.time())
        if any(row and now-row['updated_at']<300 for row in (old,reverse)):
            raise ValueError('Aguarde cinco minutos antes de solicitar novamente a este perfil.')
        if old:
            request_id=old['id']
            db.execute("UPDATE follow_requests SET status='pending',created_at=?,updated_at=? WHERE id=?",(now,now,request_id))
            db.execute('UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE request_id=?',(now,request_id))
        else:
            request_id=db.execute("INSERT INTO follow_requests(sender_id,recipient_id,status,created_at,updated_at) VALUES (?,?,'pending',?,?)",(user_id,target['id'],now,now)).lastrowid
        db.execute("INSERT INTO notifications(user_id,actor_id,request_id,kind,created_at) VALUES (?,?,?,'request',?)",(target['id'],user_id,request_id,now))
        return {'id':request_id,'status':'pending'}


def respond(root, user_id, request_id, action):
    if action not in ('accept','reject','cancel'):
        raise ValueError('Ação inválida.')
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE')
        request=db.execute('SELECT * FROM follow_requests WHERE id=?',(request_id,)).fetchone()
        owner='sender_id' if action=='cancel' else 'recipient_id'
        if not request or request[owner]!=user_id:
            raise Forbidden('Você não pode alterar esta solicitação.')
        if request['status']!='pending':
            raise ValueError('Esta solicitação já foi respondida ou cancelada.')
        if db.execute('SELECT COUNT(*) FROM users WHERE id IN (?,?) AND active=1',(request['sender_id'],request['recipient_id'])).fetchone()[0]!=2:
            raise ValueError('Um dos perfis não está disponível.')
        now=int(time.time())
        status={'accept':'accepted','reject':'rejected','cancel':'cancelled'}[action]
        db.execute('UPDATE follow_requests SET status=?,updated_at=? WHERE id=?',(status,now,request_id))
        db.execute("UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE request_id=? AND kind='request'",(now,request_id))
        if action=='accept':
            db.execute('INSERT OR IGNORE INTO follows VALUES (?,?,?)',(request['sender_id'],request['recipient_id'],now))
            db.execute("UPDATE follow_requests SET status='cancelled',updated_at=? WHERE sender_id=? AND recipient_id=? AND status='pending'",(now,request['recipient_id'],request['sender_id']))
            db.execute("UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE kind='request' AND request_id IN (SELECT id FROM follow_requests WHERE sender_id=? AND recipient_id=? AND status='cancelled')",(now,request['recipient_id'],request['sender_id']))
            db.execute("INSERT INTO notifications(user_id,actor_id,request_id,kind,created_at) VALUES (?,?,?,'accepted',?)",(request['sender_id'],user_id,request_id,now))
        return {'ok':True,'status':status}


def remove(root, user_id, supplied, follower=False):
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE')
        target=find(db,supplied)
        pair=(user_id,target['id'],target['id'],user_id)
        db.execute('DELETE FROM follows WHERE (follower_id=? AND following_id=?) OR (follower_id=? AND following_id=?)',pair)
        now=int(time.time())
        db.execute("UPDATE follow_requests SET status='cancelled',updated_at=? WHERE ((sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?)) AND status IN ('accepted','pending')",(now,*pair))
        db.execute("UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE kind='request' AND request_id IN (SELECT id FROM follow_requests WHERE (sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?))",(now,*pair))
        return {'ok':True}


def mark_read(root, user_id):
    with accounts.connect(root) as db:
        db.execute('UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE user_id=?',(int(time.time()),user_id))
        return {'ok':True}
