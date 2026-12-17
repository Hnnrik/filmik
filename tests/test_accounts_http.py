import base64
import json
import time
import unittest
import tempfile
from pathlib import Path
import urllib.request
from unittest.mock import patch
import server
import accounts
import test_filmik as fixtures


class BootstrapTests(unittest.TestCase):
    def test_first_admin_preserves_existing_library_and_setup_code_is_local_and_single_use(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'DATA', Path(directory)), patch.object(accounts, 'ITERATIONS', 1000):
            context = server._library.set(None)
            try:
                server.init_db()
                with server.connect() as db:
                    db.execute("INSERT INTO works(title,kind) VALUES ('Meu catálogo anterior','livro')")
                    db.execute("INSERT INTO settings VALUES ('tmdb_token','segredo-anterior')")
                root=Path(directory)
                code=(root/'setup-code.txt').read_text().strip()
                self.assertNotIn(code, json.dumps(accounts.status(root,'')))
                credentials={'username':'dono','password':'senha-inicial-123','code':'invalido'}
                with self.assertRaises(ValueError):
                    accounts.setup(root,credentials,'127.0.0.1')
                credentials['code']=code
                user,token=accounts.setup(root,credentials,'127.0.0.1')
                self.assertEqual(user['role'],'admin')
                self.assertEqual(accounts.library(root,accounts.current(root,token)),root)
                self.assertFalse((root/'setup-code.txt').exists())
                with self.assertRaises(ValueError):
                    accounts.setup(root,credentials,'127.0.0.1')
                server.init_db()
                with server.connect() as db:
                    self.assertEqual(db.execute('SELECT title FROM works').fetchone()[0],'Meu catálogo anterior')
                    self.assertEqual(db.execute("SELECT value FROM settings WHERE key='tmdb_token'").fetchone()[0],'segredo-anterior')
            finally:
                server._library.reset(context)


class AccountTests(unittest.TestCase):
    setUp=fixtures.FilmikTests.setUp
    tearDown=fixtures.FilmikTests.tearDown
    request=fixtures.FilmikTests.request
    work=fixtures.FilmikTests.work
    session=fixtures.FilmikTests.session

    def new_user(self, name='amigo', role='user'):
        status,user=self.request('/api/users','POST',{'username':name,'password':'senha-amigo-teste','role':role})
        self.assertEqual(status,200,user)
        return user

    def enter(self,name='amigo',password='senha-amigo-teste'):
        status,result=self.request('/api/auth/login','POST',{'username':name,'password':password},authenticated=False)
        self.assertEqual(status,200,result)
        return self.cookie

    def test_standard_user_cannot_read_or_change_api_configuration_or_accounts(self):
        self.new_user()
        self.enter()
        self.assertEqual(self.request('/api/settings')[0],403)
        self.assertEqual(self.request('/api/settings','POST',{'tmdb_token':'changed'})[0],403)
        self.assertEqual(self.request('/api/users')[0],403)
        self.assertEqual(self.request('/api/users','POST',{'username':'intruso','password':'senha-valida-123','role':'admin'})[0],403)
        self.assertEqual(self.request('/api/users/1','PUT',{'role':'user'})[0],403)
        self.assertEqual(self.request('/api/settings',headers={'X-Filmik':'1','X-Role':'admin'})[0],403)

    def test_bibliotecas_and_ids_are_isolated_for_works_lists_and_sessions(self):
        admin_cookie=self.cookie
        work_id=self.work(title='Segredo do administrador',lists='Minha lista privada')
        self.session(work_id,comment='Sessão privada',rating=4)
        self.new_user()
        friend_cookie=self.enter()
        self.assertEqual(self.request('/api/state')[1]['works'],[])
        self.assertNotIn('Minha lista privada',self.request('/api/state')[1]['lists'])
        self.assertEqual(self.request(f'/api/works/{work_id}','DELETE',{})[0],404)
        friend_id=self.work(title='Livro do amigo',kind='livro',lists='Somente amigo')
        self.session(friend_id,comment='Leitura do amigo',rating=5)
        self.cookie=admin_cookie
        state=self.request('/api/state')[1]
        self.assertEqual([w['title'] for w in state['works']],['Segredo do administrador'])
        self.assertNotIn('Somente amigo',state['lists'])
        self.assertEqual(state['sessions'][0]['comment'],'Sessão privada')
        self.cookie=friend_cookie
        self.assertEqual(self.request('/api/state')[1]['works'][0]['title'],'Livro do amigo')

    def test_private_covers_and_exports_do_not_leak_between_accounts(self):
        admin_cookie=self.cookie
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=')
        cover=self.request('/api/cover','POST',{'data':base64.b64encode(png).decode()})[1]['cover']
        self.work(title='Somente dono',cover=cover)
        self.request('/api/settings','POST',{'tmdb_token':'token-privado','igdb_client_id':'id-privado','igdb_client_secret':'secret-privado'})
        self.new_user()
        self.enter()
        self.assertEqual(self.request(cover)[0],404)
        self.assertEqual(self.request(cover,authenticated=False)[0],401)
        export=self.request('/api/export')[1]
        self.assertEqual(export['works'],[])
        self.assertNotIn('privado',json.dumps(export))
        self.assertNotIn('password_hash',json.dumps(export))
        self.assertNotIn('users',export)
        self.assertEqual(self.request('/api/restore','POST',export)[0],200)
        self.cookie=admin_cookie
        self.assertEqual(self.request('/api/state')[1]['works'][0]['title'],'Somente dono')
        self.assertTrue(self.request('/api/settings')[1]['tmdb_configured'])

    def test_standard_user_can_search_using_server_credentials_without_receiving_them(self):
        self.request('/api/settings','POST',{'tmdb_token':'server-only-token'})
        self.new_user()
        self.enter()
        with patch.object(server,'fetch_json',return_value={'results':[]}) as fetch:
            status,result=self.request('/api/search?kind=filme&q=teste')
            self.assertEqual((status,result),(200,[]))
            self.assertEqual(fetch.call_args.kwargs['headers']['Authorization'],'Bearer server-only-token')

    def test_setup_is_single_use_and_first_admin_inherits_legacy_library(self):
        self.assertFalse((server.DATA/'setup-code.txt').exists())
        self.assertEqual(self.request('/api/auth/setup','POST',{'username':'other','password':'senha-valida-123','code':'fake'})[0],400)
        with accounts.connect(server.DATA) as db:
            user=db.execute('SELECT * FROM users').fetchone()
            self.assertEqual(user['legacy_library'],1)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM users').fetchone()[0],1)
        self.assertEqual(accounts.library(server.DATA,dict(user)),server.DATA)

    def test_logout_invalidates_cookie_and_cookie_is_http_only_and_same_site(self):
        self.enter('admin','senha-admin-teste')
        cookie=self.cookie
        header=self.last_headers.get('Set-Cookie','')
        self.assertIn('HttpOnly',header)
        self.assertIn('SameSite=Strict',header)
        self.assertEqual(self.request('/api/auth/logout','POST',{})[0],200)
        self.cookie=cookie
        self.assertEqual(self.request('/api/state')[0],401)

    def test_secure_cookie_header_and_session_expiry(self):
        self.request('/api/auth/login','POST',{'username':'admin','password':'senha-admin-teste'},headers={'X-Filmik':'1','X-Forwarded-Proto':'https'})
        self.assertIn('Secure',self.last_headers['Set-Cookie'])
        with accounts.connect(server.DATA) as db:
            db.execute('UPDATE login_sessions SET expires=0')
        self.assertEqual(self.request('/api/state')[0],401)

    def test_password_change_revokes_old_sessions_and_does_not_store_plaintext(self):
        old=self.cookie
        self.assertEqual(self.request('/api/auth/password','POST',{'current_password':'wrong','new_password':'nova-senha-123'})[0],400)
        self.assertEqual(self.request('/api/auth/password','POST',{'current_password':'senha-admin-teste','new_password':'nova-senha-123'})[0],200)
        fresh=self.cookie
        self.assertNotEqual(old,fresh)
        self.cookie=old
        self.assertEqual(self.request('/api/state')[0],401)
        self.cookie=fresh
        self.assertEqual(self.request('/api/state')[0],200)
        self.assertEqual(self.request('/api/auth/login','POST',{'username':'admin','password':'senha-admin-teste'},authenticated=False)[0],400)
        self.enter('admin','nova-senha-123')
        with accounts.connect(server.DATA) as db:
            encoded=db.execute('SELECT password_hash FROM users').fetchone()[0]
            self.assertNotIn('nova-senha-123',encoded)

    def test_last_admin_is_protected_and_role_changes_revoke_sessions(self):
        self.assertEqual(self.request('/api/users/1','PUT',{'role':'user'})[0],400)
        self.assertEqual(self.request('/api/users/1','PUT',{'active':False})[0],400)
        friend=self.new_user()
        admin_cookie=self.cookie
        old_friend_cookie=self.enter()
        self.cookie=admin_cookie
        self.assertEqual(self.request('/api/users/'+str(friend['id']),'PUT',{'role':'admin'})[0],200)
        self.cookie=old_friend_cookie
        self.assertEqual(self.request('/api/state')[0],401)
        self.enter()
        self.assertEqual(self.request('/api/settings')[0],200)

    def test_deactivation_and_admin_password_reset_revoke_access(self):
        friend=self.new_user()
        admin_cookie=self.cookie
        old_friend_cookie=self.enter()
        self.cookie=admin_cookie
        self.request('/api/users/'+str(friend['id']),'PUT',{'active':False})
        self.cookie=old_friend_cookie
        self.assertEqual(self.request('/api/state')[0],401)
        self.assertEqual(self.request('/api/auth/login','POST',{'username':'amigo','password':'senha-amigo-teste'},authenticated=False)[0],400)
        self.cookie=admin_cookie
        self.request('/api/users/'+str(friend['id']),'PUT',{'active':True,'password':'senha-nova-amigo'})
        self.enter(password='senha-nova-amigo')

    def test_failed_logins_are_throttled_then_expire(self):
        for _ in range(10):
            self.assertEqual(self.request('/api/auth/login','POST',{'username':'admin','password':'wrong'},authenticated=False)[0],400)
        self.assertEqual(self.request('/api/auth/login','POST',{'username':'admin','password':'senha-admin-teste'},authenticated=False)[0],429)
        now=time.time()
        with patch.object(accounts.time,'time',return_value=now+301):
            self.enter('admin','senha-admin-teste')

    def test_public_static_files_do_not_expose_private_data(self):
        for path in ('/','/app.js','/auth.js','/style.css'):
            with urllib.request.urlopen(self.url+path) as response:
                self.assertEqual(response.status,200)
        self.assertEqual(self.request('/accounts.sqlite3',authenticated=False)[0],401)
        self.assertEqual(self.request('/setup-code.txt',authenticated=False)[0],401)

    def test_pwa_assets_are_public_with_correct_types_but_library_still_requires_login(self):
        with urllib.request.urlopen(self.url+'/manifest.webmanifest') as response:
            self.assertEqual(response.headers.get_content_type(),'application/manifest+json')
            manifest=json.loads(response.read())
        self.assertEqual(manifest['name'],'Intencine')
        self.assertEqual(manifest['display'],'standalone')
        self.assertEqual(manifest['scope'],'/')
        for icon in manifest['icons']+[{'src':'/icons/apple-touch-icon-amber.png','sizes':'180x180'}]:
            with urllib.request.urlopen(self.url+icon['src']) as response:
                content=response.read()
                self.assertEqual(response.headers.get_content_type(),'image/png')
                self.assertEqual(content[:8],b'\x89PNG\r\n\x1a\n')
                expected=int(icon['sizes'].split('x')[0])
                self.assertEqual(int.from_bytes(content[16:20],'big'),expected)
                self.assertEqual(int.from_bytes(content[20:24],'big'),expected)
        for path in ('/pwa.js','/sw.js'):
            with urllib.request.urlopen(self.url+path) as response:
                self.assertIn('javascript',response.headers.get_content_type())
                self.assertEqual(response.headers['Cache-Control'],'no-store')
                self.assertIn("worker-src 'self'",response.headers['Content-Security-Policy'])
            request=urllib.request.Request(self.url+path,method='HEAD')
            with urllib.request.urlopen(request) as response:self.assertEqual(response.status,200)
        self.assertEqual(self.request('/api/state',authenticated=False)[0],401)
        self.assertEqual(self.request('/icons/../accounts.sqlite3',authenticated=False)[0],401)

    def test_password_hash_production_cost_and_random_salts(self):
        with patch.object(accounts,'ITERATIONS',600000):
            first=accounts.password_hash('senha-forte-de-teste')
            second=accounts.password_hash('senha-forte-de-teste')
        self.assertIn('$600000$',first)
        self.assertNotEqual(first,second)
        self.assertTrue(accounts.password_matches('senha-forte-de-teste',first))
        self.assertFalse(accounts.password_matches('outra-senha',first))
