import base64
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
import server


class FilmikTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.old_data, self.old_password = server.DATA, server.PASSWORD
        server.DATA = Path(self.directory.name)
        server.PASSWORD = ''
        server.init_db()
        self.http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        self.thread = threading.Thread(target=self.http.serve_forever, daemon=True)
        self.thread.start()
        self.url = 'http://127.0.0.1:' + str(self.http.server_port)

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()
        self.thread.join()
        server.DATA, server.PASSWORD = self.old_data, self.old_password
        self.directory.cleanup()

    def request(self, path, method='GET', body=None, headers=None):
        req = urllib.request.Request(self.url + path, data=json.dumps(body).encode() if body is not None else None,
                                     method=method, headers=headers if headers is not None else {'X-Filmik':'1'})
        try:
            with urllib.request.urlopen(req) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as error:
            body = error.read()
            error.close()
            try:
                result = json.loads(body or '{}')
            except ValueError:
                result = {'error': body.decode(errors='replace')}
            return error.code, result

    def work(self, **extra):
        status, result = self.request('/api/works', 'POST', {'title':'Steins;Gate', 'kind':'anime', 'total_episodes':24, **extra})
        self.assertEqual(status, 200, result)
        return result['id']

    def session(self, work_id, **extra):
        return self.request('/api/sessions', 'POST', {'work_id':work_id, 'date':'2026-12-08', 'episode_start':1, 'episode_end':3, **extra})

    def test_progress_uses_unique_episodes_and_ignores_rewatches(self):
        work_id = self.work()
        self.assertEqual(self.session(work_id)[0], 200)
        self.session(work_id, episode_start=2, episode_end=4)
        self.session(work_id, episode_start=5, episode_end=7, rewatch=True)
        self.session(work_id, season=2, episode_start=1, episode_end=2)
        state = self.request('/api/state')[1]
        self.assertEqual(state['works'][0]['progress'], 6)
        self.assertEqual(len(state['sessions']), 4)

    def test_edit_delete_session_recalculates_progress(self):
        work_id = self.work()
        session_id = self.session(work_id)[1]['id']
        self.request('/api/sessions/'+str(session_id), 'PUT', {'work_id':work_id,'date':'2026-12-08','episode_start':2,'episode_end':2})
        self.assertEqual(self.request('/api/state')[1]['works'][0]['progress'], 1)
        self.request('/api/sessions/'+str(session_id), 'DELETE', {})
        self.assertEqual(self.request('/api/state')[1]['works'][0]['progress'], 0)

    def test_deleting_work_removes_related_sessions(self):
        work_id = self.work()
        self.session(work_id)
        self.request('/api/works/'+str(work_id), 'DELETE', {})
        self.assertEqual(self.request('/api/state')[1], {'works':[], 'sessions':[]})

    def test_validation_and_duplicate_import(self):
        self.work(source='anilist', source_id='9253')
        self.assertEqual(self.request('/api/works','POST',{'title':'Duplicate','kind':'anime','source':'anilist','source_id':'9253'})[0],409)
        for rating in (-1, 11, 'NaN'):
            self.assertEqual(self.request('/api/works','POST',{'title':'Title','kind':'filme','rating':rating})[0],400)
        self.assertEqual(self.session(999)[0],400)
        self.assertEqual(self.session(1,date='2026-02-30')[0],400)

    def test_movie_session_is_one_viewing(self):
        work_id=self.work(kind='filme')
        self.session(work_id,season=8,episode_start=10,episode_end=20)
        saved=self.request('/api/state')[1]['sessions'][0]
        self.assertEqual((saved['season'],saved['episode_start'],saved['episode_end']),(1,1,1))

    def test_csrf_and_authentication(self):
        self.assertEqual(self.request('/api/works','POST',{},headers={})[0],403)
        server.PASSWORD='senha-de-teste'
        self.assertEqual(self.request('/api/state')[0],401)
        token=base64.b64encode(b'filmik:senha-de-teste').decode()
        self.assertEqual(self.request('/api/state',headers={'Authorization':'Basic '+token})[0],200)
        self.assertEqual(self.request('/healthz')[0],200)

    def test_backup_roundtrip_with_cover_without_token(self):
        # A real tiny PNG, not a network fixture.
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=')
        cover=self.request('/api/cover','POST',{'data':base64.b64encode(png).decode()})[1]['cover']
        work_id=self.work(cover=cover, review='Minha resenha', rating=0, lists='Favoritos, Anime')
        self.session(work_id)
        self.request('/api/settings','POST',{'tmdb_token':'token-secreto'})
        backup=self.request('/api/export')[1]
        self.assertNotIn('token-secreto',json.dumps(backup))
        self.request('/api/works/'+str(work_id),'DELETE',{})
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        restored=self.request('/api/state')[1]
        self.assertEqual(restored['works'][0]['review'],'Minha resenha')
        self.assertEqual(restored['works'][0]['rating'],0)
        self.assertEqual(restored['works'][0]['progress'],3)
        self.assertTrue(list(server.DATA.glob('antes-restauracao-*.sqlite3')))

    def test_restore_failure_rolls_back_library(self):
        self.work()
        backup={'version':1,'works':[{'id':2,'title':'Other','kind':'anime'}], 'sessions':[{'work_id':999,'date':'2026-12-08'}]}
        self.assertEqual(self.request('/api/restore','POST',backup)[0],409)
        self.assertEqual(self.request('/api/state')[1]['works'][0]['title'],'Steins;Gate')

    def test_cover_allowlist_and_reject_svg(self):
        self.assertEqual(self.request('/api/cover','POST',{'url':'http://127.0.0.1/private'})[0],400)
        self.assertEqual(self.request('/api/cover','POST',{'data':base64.b64encode(b'<svg/>').decode()})[0],400)
        self.assertEqual(self.request('/covers/../../server.py')[0],404)

    def test_storage_persists_and_secrets_not_in_settings(self):
        self.work()
        server.init_db()
        self.assertEqual(len(self.request('/api/state')[1]['works']),1)
        self.request('/api/settings','POST',{'tmdb_token':'secret'})
        self.assertEqual(self.request('/api/settings')[1],{'tmdb_configured':True})


if __name__ == '__main__':
    unittest.main()
