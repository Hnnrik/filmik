import base64
import json
import tempfile
import threading
import unittest
from unittest.mock import patch, MagicMock
import urllib.error
import urllib.request
from pathlib import Path
import server


class FilmikTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.old_data = server.DATA
        server.DATA = Path(self.directory.name)
        self.auth_iterations=patch.object(server.accounts,'ITERATIONS',1000)
        self.auth_iterations.start()
        self.cookie=''
        server.init_db()
        self.http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        self.thread = threading.Thread(target=self.http.serve_forever, daemon=True)
        self.thread.start()
        self.url = 'http://127.0.0.1:' + str(self.http.server_port)
        code=(server.DATA/'setup-code.txt').read_text().strip()
        self.assertEqual(self.request('/api/auth/setup','POST',{'code':code,'username':'admin','password':'senha-admin-teste'})[0],200)

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()
        self.thread.join()
        server.DATA = self.old_data
        self.directory.cleanup()
        self.auth_iterations.stop()

    def request(self, path, method='GET', body=None, headers=None, authenticated=True):
        request_headers=dict(headers if headers is not None else {'X-Filmik':'1'})
        if authenticated and self.cookie and 'Cookie' not in request_headers:
            request_headers['Cookie']=self.cookie
        req = urllib.request.Request(self.url + path, data=json.dumps(body).encode() if body is not None else None,
                                     method=method, headers=request_headers)
        try:
            with urllib.request.urlopen(req) as response:
                self.last_headers=dict(response.headers)
                if response.headers.get('Set-Cookie'):
                    self.cookie=response.headers['Set-Cookie'].split(';')[0]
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
        state = self.request('/api/state')[1]
        self.assertEqual(state['works'], [])
        self.assertEqual(state['sessions'], [])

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
        self.assertEqual(self.request('/api/state',authenticated=False)[0],401)
        self.assertEqual(self.request('/api/state')[0],200)
        self.assertEqual(self.request('/healthz',authenticated=False)[0],200)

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
        self.assertTrue(self.request('/api/settings')[1]['tmdb_configured'])

    def test_seeded_categories_custom_tags_and_empty_lists_persist(self):
        state=self.request('/api/state')[1]
        for name in ('Ação','Aventura','Mistério','Ficção científica','Drama','Terror'):
            self.assertIn(name,state['categories'])
        self.assertGreaterEqual(len(state['categories']),40)
        status,result=self.request('/api/tags','POST',{'type':'category','name':'  acao  '})
        self.assertEqual((status,result['name']),(200,'Ação'))
        self.request('/api/tags','POST',{'type':'category','name':'Cinema brasileiro'})
        self.request('/api/tags','POST',{'type':'list','name':'Fim de semana'})
        self.request('/api/tags','POST',{'type':'list','name':'FIM DE SEMANA'})
        server.init_db()
        state=self.request('/api/state')[1]
        self.assertIn('Cinema brasileiro',state['categories'])
        self.assertEqual(state['lists'],['Fim de semana',server.RECOMMENDATIONS])
        self.assertEqual(state['works'],[])

    def test_tag_validation(self):
        for tag in ('', 'Nome, com vírgula', 'a'*81, 123):
            self.assertEqual(self.request('/api/tags','POST',{'type':'list','name':tag})[0],400)
        self.assertEqual(self.request('/api/tags','POST',{'type':'unknown','name':'Teste'})[0],400)

    def test_manage_list_memberships_preserves_other_lists_and_work_data(self):
        first=self.work(lists='Favoritos, Rever', genres='Ação', review='Resenha original',rating=8.5)
        second=self.work(title='Outro filme',kind='filme',lists='Rever')
        self.session(first)
        self.assertEqual(self.request('/api/lists/members','PUT',{'name':'favoritos','work_ids':[second]})[0],200)
        state=self.request('/api/state')[1]
        works={w['id']:w for w in state['works']}
        self.assertEqual(works[first]['lists'],'Rever')
        self.assertEqual(works[second]['lists'],'Rever, Favoritos')
        self.assertEqual((works[first]['review'],works[first]['rating'],works[first]['progress']),('Resenha original',8.5,3))
        self.assertEqual(self.request('/api/lists/members','PUT',{'name':'Favoritos','work_ids':[]})[0],200)
        self.assertIn('Favoritos',self.request('/api/state')[1]['lists'])

    def test_invalid_list_selection_rolls_back(self):
        work_id=self.work(lists='Favoritos')
        self.assertEqual(self.request('/api/lists/members','PUT',{'name':'Favoritos','work_ids':[999]})[0],400)
        self.assertEqual(self.request('/api/state')[1]['works'][0]['lists'],'Favoritos')
        self.assertEqual(self.request('/api/lists/members','PUT',{'name':'Inexistente','work_ids':[work_id]})[0],400)

    def test_upgrade_from_legacy_keeps_sessions_lists_and_watched_status(self):
        work_id=self.work(status='concluido',review='Preservada')
        self.session(work_id)
        with server.connect() as db:
            db.execute("UPDATE works SET status='concluido', base_status='concluido' WHERE id=?", (work_id,))
            db.execute('UPDATE sessions SET status=NULL, status_order=0')
            db.execute('DROP TABLE tag_catalog')
            db.execute('UPDATE works SET genres=?, lists=? WHERE id=?',('Action, Mistério','Meus favoritos',work_id))
        server.init_db()
        state=self.request('/api/state')[1]
        work=state['works'][0]
        self.assertEqual((work['id'],work['status'],work['review'],work['progress']),(work_id,'concluido','Preservada',3))
        self.assertEqual(work['genres'],'Ação, Mistério')
        self.assertIn('Meus favoritos',state['lists'])
        self.assertEqual(len(state['sessions']),1)

    def test_new_backup_restores_empty_lists_and_custom_categories(self):
        self.request('/api/tags','POST',{'type':'list','name':'Minha lista vazia'})
        self.request('/api/tags','POST',{'type':'category','name':'Cult nacional'})
        backup=self.request('/api/export')[1]
        self.request('/api/tags','POST',{'type':'list','name':'Descartar ao restaurar'})
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        state=self.request('/api/state')[1]
        self.assertIn('Minha lista vazia',state['lists'])
        self.assertNotIn('Descartar ao restaurar',state['lists'])
        self.assertIn('Cult nacional',state['categories'])

    def test_legacy_backup_without_catalogs_is_supported(self):
        self.work(lists='Lista antiga',genres='Mystery, Sci-Fi',status='concluido')
        backup=self.request('/api/export')[1]
        del backup['lists']
        del backup['categories']
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        state=self.request('/api/state')[1]
        self.assertIn('Lista antiga',state['lists'])
        self.assertEqual(state['works'][0]['genres'],'Mistério, Ficção científica')

    def test_session_stars_zero_five_and_unrated_are_distinct(self):
        work_id=self.work()
        for rating in (0, 5, None, 2.5):
            self.assertEqual(self.session(work_id,rating=rating)[0],200)
        ratings=[s['rating'] for s in self.request('/api/state')[1]['sessions']]
        self.assertEqual(ratings,[2.5,None,5,0])
        self.assertEqual(self.session(work_id,rating=5.1)[0],400)
        self.assertEqual(self.session(work_id,rating=-1)[0],400)

    def test_old_session_rating_and_new_backup_keep_same_proportion(self):
        work_id=self.work()
        self.session(work_id,rating=4)
        with server.connect() as db:
            self.assertEqual(db.execute('SELECT rating FROM sessions').fetchone()[0],8)
        backup=self.request('/api/export')[1]
        self.assertEqual(backup['rating_scale'],5)
        self.assertEqual(backup['sessions'][0]['rating'],4)
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        self.assertEqual(self.request('/api/state')[1]['sessions'][0]['rating'],4)
        del backup['rating_scale']
        backup['sessions'][0]['rating']=9
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        self.assertEqual(self.request('/api/state')[1]['sessions'][0]['rating'],4.5)

    def test_edit_metadata_preserves_previous_review_rating_and_lists(self):
        work_id=self.work(review='Resenha antiga',rating=8,lists='Favoritos')
        self.assertEqual(self.request('/api/works/'+str(work_id),'PUT',{'title':'Novo título','kind':'anime'})[0],200)
        saved=self.request('/api/state')[1]['works'][0]
        self.assertEqual((saved['review'],saved['rating'],saved['lists']),('Resenha antiga',8,'Favoritos'))

    def test_import_saves_cover_and_retry_repairs_existing_work(self):
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=')
        cover=server.save_cover(png)
        url='https://image.tmdb.org/t/p/w500/example.jpg'
        with patch.object(server,'remote_cover',return_value=cover) as download:
            work_id=self.work(source='tmdb',source_id='157336',fetch_cover=True,remote_cover=url)
            download.assert_called_once_with(url)
        self.assertEqual(self.request('/api/state')[1]['works'][0]['cover'],cover)
        with patch.object(server,'catalog_details',return_value={'remote_cover':url}), patch.object(server,'remote_cover',return_value=cover):
            self.assertEqual(self.request(f'/api/works/{work_id}/cover','POST',{})[0],200)
        with patch.object(server,'remote_cover',side_effect=ValueError('Falha no download')):
            self.assertEqual(self.request('/api/works','POST',{'title':'Não salvar silenciosamente sem capa','kind':'filme','source':'tmdb','source_id':'123','fetch_cover':True,'remote_cover':url})[0],400)
        self.assertEqual(len(self.request('/api/state')[1]['works']),1)

    def test_cover_download_headers_and_redirects_stay_on_allowed_hosts(self):
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=')
        opener=MagicMock()
        opener.open.return_value.__enter__.return_value.read.return_value=png
        with patch.object(server.urllib.request,'build_opener',return_value=opener) as build:
            cover=server.remote_cover('https://image.tmdb.org/t/p/w500/example.jpg')
            self.assertTrue((server.DATA/cover.lstrip('/')).exists())
            request=opener.open.call_args.args[0]
            self.assertIn('image/jpeg',request.get_header('Accept'))
            redirect=build.call_args.args[0]
            with self.assertRaises(ValueError):
                redirect.redirect_request(request,None,302,'Redirect',{},'http://127.0.0.1/private')
            redirected=redirect.redirect_request(request,None,302,'Redirect',{},'https://image.tmdb.org/t/p/original/example.jpg')
            self.assertEqual(redirected.host,'image.tmdb.org')

    def test_new_work_always_starts_in_watchlist(self):
        work_id=self.work(status='concluido')
        work=self.request('/api/state')[1]['works'][0]
        self.assertEqual((work['status'],work['base_status']),('quero-assistir','quero-assistir'))
        self.request('/api/works/'+str(work_id),'PUT',{'title':'Título alterado','kind':'anime','status':'abandonado'})
        self.assertEqual(self.request('/api/state')[1]['works'][0]['status'],'quero-assistir')

    def test_session_status_snapshot_last_saved_wins_even_for_backdated_session(self):
        work_id=self.work()
        first=self.session(work_id,status='assistindo')[1]['id']
        second=self.session(work_id,date='2026-01-01',status='pausado')[1]['id']
        state=self.request('/api/state')[1]
        self.assertEqual(state['works'][0]['status'],'pausado')
        self.assertEqual({s['id']:s['status'] for s in state['sessions']},{first:'assistindo',second:'pausado'})
        self.request('/api/sessions/'+str(first),'PUT',{'work_id':work_id,'date':'2026-12-08','status':'concluido'})
        self.assertEqual(self.request('/api/state')[1]['works'][0]['status'],'concluido')
        self.request('/api/sessions/'+str(first),'DELETE',{})
        self.assertEqual(self.request('/api/state')[1]['works'][0]['status'],'pausado')
        self.request('/api/sessions/'+str(second),'DELETE',{})
        self.assertEqual(self.request('/api/state')[1]['works'][0]['status'],'quero-assistir')

    def test_status_validation_and_backup_keep_save_order(self):
        work_id=self.work()
        self.assertEqual(self.session(work_id,status='invalid')[0],400)
        self.session(work_id,status='assistindo')
        self.session(work_id,date='2020-01-01',status='abandonado')
        backup=self.request('/api/export')[1]
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        state=self.request('/api/state')[1]
        self.assertEqual(state['works'][0]['status'],'abandonado')
        server.init_db()
        self.assertEqual(self.request('/api/state')[1]['works'][0]['status'],'abandonado')

    def test_removing_member_and_deleting_list_preserve_works_sessions_other_lists(self):
        first=self.work(lists='Favoritos, Rever',rating=9,review='Resenha')
        second=self.work(title='Segunda obra',lists='Favoritos')
        self.session(first,status='concluido',rating=4)
        self.assertEqual(self.request('/api/lists/member','DELETE',{'name':'favoritos','work_id':first})[0],200)
        state=self.request('/api/state')[1]
        self.assertEqual(next(w for w in state['works'] if w['id']==first)['lists'],'Rever')
        self.assertIn('Favoritos',state['lists'])
        self.assertEqual(self.request('/api/lists','DELETE',{'name':'Favoritos'})[0],200)
        server.init_db()
        state=self.request('/api/state')[1]
        self.assertEqual(len(state['works']),2)
        self.assertEqual(len(state['sessions']),1)
        self.assertNotIn('Favoritos',state['lists'])
        self.assertIn('Rever',state['lists'])
        self.assertEqual(next(w for w in state['works'] if w['id']==second)['lists'],'')
        self.assertEqual(state['sessions'][0]['status'],'concluido')

    def test_upgrade_does_not_invent_status_for_old_sessions(self):
        work_id=self.work()
        self.session(work_id)
        with server.connect() as db:
            db.execute('ALTER TABLE sessions DROP COLUMN status')
            db.execute('ALTER TABLE sessions DROP COLUMN status_order')
            db.execute('ALTER TABLE works DROP COLUMN base_status')
            db.execute("UPDATE works SET status='pausado'")
        server.init_db()
        state=self.request('/api/state')[1]
        self.assertIsNone(state['sessions'][0]['status'])
        self.assertEqual(state['works'][0]['status'],'pausado')
        session_id=self.session(work_id,status='concluido')[1]['id']
        self.request('/api/sessions/'+str(session_id),'DELETE',{})
        self.assertEqual(self.request('/api/state')[1]['works'][0]['status'],'pausado')

    def test_moving_a_session_recalculates_both_works(self):
        first=self.work()
        second=self.work(title='Outra')
        session_id=self.session(first,status='assistindo')[1]['id']
        self.request('/api/sessions/'+str(session_id),'PUT',{'work_id':second,'date':'2026-12-09','status':'concluido'})
        statuses={w['id']:w['status'] for w in self.request('/api/state')[1]['works']}
        self.assertEqual(statuses,{first:'quero-assistir',second:'concluido'})

    def test_books_games_music_and_albums_share_lists_sessions_and_backups(self):
        book=self.work(title='Livro',kind='livro',creator='Autora',isbn='9781234567890',total_pages=120,lists='Favoritos',year=1605)
        game=self.work(title='Jogo',kind='jogo',creator='Estúdio',platform='PC',lists='Favoritos')
        music=self.work(title='Música',kind='musica',creator='Artista',album_title='Disco',duration_seconds=240)
        album=self.work(title='Álbum',kind='album',total_tracks=4,tracklist='1.1 · Faixa um',duration_seconds=1200)
        self.session(book,unit_start=1,unit_end=10,rating=5,status='assistindo')
        self.session(book,unit_start=5,unit_end=15,rating=0)
        self.session(book,unit_start=16,unit_end=20,rewatch=True)
        self.session(game,duration_minutes=90,rating=4,status='concluido')
        self.session(music,rating=3)
        self.session(album,unit_start=1,unit_end=4,duration_minutes=20,status='concluido')
        works={w['id']:w for w in self.request('/api/state')[1]['works']}
        self.assertEqual(works[book]['progress'],15)
        self.assertEqual(works[album]['progress'],4)
        self.assertEqual(works[game]['minutes_logged'],90)
        self.assertEqual(works[music]['progress'],0)
        backup=self.request('/api/export')[1]
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        works={w['id']:w for w in self.request('/api/state')[1]['works']}
        self.assertEqual(works[book]['isbn'],'9781234567890')
        self.assertEqual(works[album]['tracklist'],'1.1 · Faixa um')
        self.assertEqual(works[game]['platform'],'PC')
        self.assertEqual(works[music]['duration_seconds'],240)

    def test_page_and_track_limits_and_type_change_protect_history(self):
        book=self.work(kind='livro',total_pages=20)
        self.assertEqual(self.session(book,unit_start=1,unit_end=21)[0],400)
        self.assertEqual(self.session(book,unit_start=4,unit_end=2)[0],400)
        self.assertEqual(self.session(book,unit_start=1)[0],400)
        self.assertEqual(self.session(book,unit_start=1,unit_end=5)[0],200)
        self.assertEqual(self.request(f'/api/works/{book}','PUT',{'title':'Outro','kind':'jogo'})[0],400)
        self.assertEqual(self.request('/api/state')[1]['works'][0]['kind'],'livro')

    def test_game_credentials_never_leave_server_and_settings_do_not_overwrite_each_other(self):
        self.request('/api/settings','POST',{'igdb_client_id':'id-teste','igdb_client_secret':'segredo-igdb'})
        self.request('/api/settings','POST',{'tmdb_token':'segredo-tmdb'})
        response=self.request('/api/settings')[1]
        self.assertEqual(response,{'tmdb_configured':True,'igdb_configured':True})
        self.assertNotIn('segredo',json.dumps(self.request('/api/export')[1]))
        self.request('/api/settings','POST',{'igdb_client_id':'','igdb_client_secret':''})
        self.assertTrue(self.request('/api/settings')[1]['tmdb_configured'])

    def test_new_search_sources_dispatch_and_cover_hosts_are_restricted(self):
        for kind in ('livro','jogo','musica','album'):
            with patch.object(server.catalogs,'search',return_value=[{'title':'Teste','kind':kind}]) as search:
                status,result=self.request('/api/search?q=teste&kind='+kind)
                self.assertEqual(status,200)
                self.assertEqual(result[0]['kind'],kind)
                self.assertEqual(search.call_args.args[2],kind)
        for url in ('https://images.igdb.com/igdb/image/upload/t_cover_big/test.jpg','https://covers.openlibrary.org/b/id/1-L.jpg','https://coverartarchive.org/release/example/front-500','https://ia800000.us.archive.org/example.jpg'):
            self.assertEqual(server.validate_cover_url(url),url)
        with self.assertRaises(ValueError):
            server.validate_cover_url('https://archive.org.attacker.example/private')

    def test_new_media_columns_upgrade_preserves_existing_film_and_session(self):
        work_id=self.work(kind='filme',title='Filme antigo',review='Resenha anterior',lists='Favoritos')
        self.session(work_id,rating=4,status='concluido',comment='Sessão antiga')
        with server.connect() as db:
            for name in server.EXTRA_COLUMNS:
                db.execute(f'ALTER TABLE works DROP COLUMN {name}')
            for name in ('unit_start','unit_end','duration_minutes'):
                db.execute(f'ALTER TABLE sessions DROP COLUMN {name}')
        server.init_db()
        state=self.request('/api/state')[1]
        self.assertEqual((state['works'][0]['id'],state['works'][0]['title'],state['works'][0]['lists']),(work_id,'Filme antigo','Favoritos'))
        self.assertEqual(state['works'][0]['review'],'Resenha anterior')
        self.assertEqual(state['works'][0]['total_pages'],0)
        self.assertEqual(state['sessions'][0]['comment'],'Sessão antiga')
        self.assertEqual(state['sessions'][0]['rating'],4)
        self.assertEqual(state['works'][0]['status'],'concluido')

    def test_default_recommendations_list_is_seeded_once_without_duplicates(self):
        self.assertIn(server.RECOMMENDATIONS,self.request('/api/state')[1]['lists'])
        server.init_db()
        self.assertEqual(self.request('/api/state')[1]['lists'].count(server.RECOMMENDATIONS),1)
        self.request('/api/lists','DELETE',{'name':server.RECOMMENDATIONS})
        server.init_db()
        self.assertNotIn(server.RECOMMENDATIONS,self.request('/api/state')[1]['lists'])

    def test_quick_recommendation_preserves_other_lists_sessions_and_is_idempotent(self):
        work_id=self.work(kind='filme',lists='Favoritos, Rever',review='Anterior')
        self.session(work_id,rating=4,status='concluido')
        for _ in range(2):
            self.assertEqual(self.request('/api/lists/member','POST',{'name':server.RECOMMENDATIONS,'work_id':work_id})[0],200)
        state=self.request('/api/state')[1]
        self.assertEqual(state['works'][0]['lists'],'Favoritos, Rever, '+server.RECOMMENDATIONS)
        self.assertEqual(state['works'][0]['review'],'Anterior')
        self.assertEqual(state['sessions'][0]['rating'],4)
        self.assertEqual(state['works'][0]['status'],'concluido')
        self.request('/api/lists/member','DELETE',{'name':server.RECOMMENDATIONS,'work_id':work_id})
        self.assertEqual(self.request('/api/state')[1]['works'][0]['lists'],'Favoritos, Rever')
        self.request('/api/lists','DELETE',{'name':server.RECOMMENDATIONS})
        self.request('/api/lists/member','POST',{'name':server.RECOMMENDATIONS,'work_id':work_id})
        self.assertIn(server.RECOMMENDATIONS,self.request('/api/state')[1]['lists'])

    def test_recommendations_are_preserved_by_backup_and_missing_work_does_not_create_list(self):
        self.request('/api/lists','DELETE',{'name':server.RECOMMENDATIONS})
        self.assertEqual(self.request('/api/lists/member','POST',{'name':server.RECOMMENDATIONS,'work_id':9999})[0],404)
        self.assertNotIn(server.RECOMMENDATIONS,self.request('/api/state')[1]['lists'])
        work_id=self.work(kind='filme')
        self.request('/api/lists/member','POST',{'name':server.RECOMMENDATIONS,'work_id':work_id})
        backup=self.request('/api/export')[1]
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        self.assertIn(server.RECOMMENDATIONS,self.request('/api/state')[1]['works'][0]['lists'])


if __name__ == '__main__':
    unittest.main()
