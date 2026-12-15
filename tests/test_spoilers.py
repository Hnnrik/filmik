import json
import unittest
import server
import spoilers
import test_filmik as fixtures
import test_shared_profiles as shared_fixtures


class SpoilerTests(unittest.TestCase):
    setUp=fixtures.FilmikTests.setUp
    tearDown=fixtures.FilmikTests.tearDown
    request=fixtures.FilmikTests.request
    work=fixtures.FilmikTests.work
    session=fixtures.FilmikTests.session
    viewer=shared_fixtures.SharedProfileTests.viewer
    approve=shared_fixtures.SharedProfileTests.approve

    def prepare(self):
        work=self.work(kind='filme',source='tmdb',source_id='100',title='Obra com spoiler')
        status,result=self.session(work,contains_spoiler=True,comment='SEGREDO DO FINAL',rating=4,status='concluido')
        self.assertEqual(status,200,result)
        self.viewer();self.approve()
        return result['id']

    def profile(self):
        status,result=self.request(self.url_profile)
        self.assertEqual(status,200,result)
        return result

    def test_spoiler_is_redacted_until_explicit_reveal_and_permission_is_rechecked(self):
        session=self.prepare()
        self.work(kind='filme',source='tmdb',source_id='999',title='Outra obra com mesmo ID local')
        shared=self.profile()
        self.assertTrue(shared['sessions'][0]['spoiler_hidden'])
        self.assertIsNone(shared['sessions'][0]['comment'])
        self.assertNotIn('SEGREDO DO FINAL',json.dumps(shared))
        self.assertEqual(shared['sessions'][0]['rating'],4)
        route=self.url_profile+'/sessions/'+str(session)+'/reveal'
        self.assertEqual(self.request(route,'POST',{})[1]['comment'],'SEGREDO DO FINAL')
        self.assertEqual(self.request(route,'POST',{},headers={})[0],403)
        self.assertEqual(self.request(route,'POST',{},authenticated=False)[0],401)
        self.assertEqual(self.request(route)[0],404)
        self.assertEqual(self.request(self.url_profile+'/sessions/999/reveal','POST',{})[0],404)
        self.cookie=self.owner_cookie
        self.request('/api/connections/friends','DELETE',{'code':self.person['profile_code']})
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request(route,'POST',{})[0],403)

    def test_completed_media_unlocks_and_prior_completion_is_kept_when_rewatching(self):
        self.prepare()
        same=self.work(kind='filme',source='tmdb',source_id='100',title='Nome editado da mesma obra')
        self.assertTrue(self.profile()['sessions'][0]['spoiler_hidden'])
        completed=self.session(same,status='concluido')[1]['id']
        self.session(same,status='assistindo',rewatch=True)
        self.assertFalse(self.profile()['sessions'][0]['spoiler_hidden'])
        self.assertEqual(self.profile()['sessions'][0]['comment'],'SEGREDO DO FINAL')
        self.request('/api/sessions/'+str(completed),'DELETE',{})
        self.assertTrue(self.profile()['sessions'][0]['spoiler_hidden'])

    def test_series_and_anime_unlock_per_season_and_episode_not_merely_completed_status(self):
        entries=[]
        for kind in ('serie','anime'):
            work=self.work(kind=kind,title='História '+kind,source='tmdb',source_id=kind+'-id')
            first=self.session(work,season=1,episode_end=10,contains_spoiler=True,comment='Fim da primeira')[1]['id']
            second=self.session(work,season=2,episode_end=3,contains_spoiler=True,comment='Spoiler da segunda')[1]['id']
            entries.append((kind,first,second))
        self.viewer();self.approve()
        for kind,first,second in entries:
            same=self.work(kind=kind,title='História '+kind,source='tmdb',source_id=kind+'-id')
            self.session(same,season=1,episode_end=5,status='assistindo')
            notes={s['id']:s for s in self.profile()['sessions']}
            self.assertTrue(notes[first]['spoiler_hidden']);self.assertTrue(notes[second]['spoiler_hidden'])
            self.session(same,season=1,episode_end=10,status='assistindo')
            notes={s['id']:s for s in self.profile()['sessions']}
            self.assertFalse(notes[first]['spoiler_hidden']);self.assertTrue(notes[second]['spoiler_hidden'])
            self.session(same,season=2,episode_end=2,status='concluido')
            self.assertTrue(next(s for s in self.profile()['sessions'] if s['id']==second)['spoiler_hidden'])
            self.session(same,season=2,episode_end=3,status='assistindo')
            notes={s['id']:s for s in self.profile()['sessions']}
            self.assertFalse(notes[first]['spoiler_hidden']);self.assertFalse(notes[second]['spoiler_hidden'])

    def test_all_non_serial_media_support_completion_and_only_recommendations_are_shared(self):
        kinds=('filme','livro','jogo','musica','album')
        for kind in kinds:
            work=self.work(kind=kind,title='Obra '+kind,year=2020,creator='Autor',lists='Lista que não compartilho')
            self.session(work,contains_spoiler=True,comment='Final '+kind)
        self.viewer();self.approve()
        shared=self.profile()
        self.assertEqual({w['kind'] for w in shared['works']},set(kinds))
        self.assertTrue(all(s['spoiler_hidden'] for s in shared['sessions']))
        self.assertNotIn('Lista que não compartilho',json.dumps(shared,ensure_ascii=False))
        for kind in kinds:
            same=self.work(kind=kind,title='Obra '+kind,year=2020,creator='Autor')
            self.session(same,status='concluido')
        self.assertTrue(all(not s['spoiler_hidden'] for s in self.profile()['sessions']))

    def test_flag_survives_edit_backup_restore_and_old_backups_default_to_no_spoiler(self):
        work=self.work(kind='filme')
        created=self.session(work,contains_spoiler=True,comment='Texto original')[1]['id']
        raw={'work_id':work,'date':'2026-12-08','comment':'Texto editado'}
        self.assertEqual(self.request('/api/sessions/'+str(created),'PUT',raw)[0],200)
        exported=self.request('/api/export')[1]
        self.assertEqual(exported['sessions'][0]['contains_spoiler'],1)
        self.assertEqual(self.request('/api/restore','POST',exported)[0],200)
        self.assertEqual(self.request('/api/state')[1]['sessions'][0]['contains_spoiler'],1)
        raw['contains_spoiler']=False
        self.assertEqual(self.request('/api/sessions/'+str(created),'PUT',raw)[0],200)
        self.assertEqual(self.request('/api/state')[1]['sessions'][0]['contains_spoiler'],0)
        del exported['sessions'][0]['contains_spoiler']
        self.assertEqual(self.request('/api/restore','POST',exported)[0],200)
        self.assertEqual(self.request('/api/state')[1]['sessions'][0]['contains_spoiler'],0)
        self.assertEqual(self.session(work,contains_spoiler='false')[0],400)

    def test_old_friend_library_without_spoiler_column_still_opens_and_owner_preview_is_visible(self):
        work=self.work(kind='livro')
        self.session(work,comment='Comentário antigo')
        self.viewer();self.approve()
        with server.configuration_db() as db:
            db.execute('ALTER TABLE sessions DROP COLUMN contains_spoiler')
        note=self.profile()['sessions'][0]
        self.assertFalse(note['contains_spoiler'])
        self.assertEqual(note['comment'],'Comentário antigo')
        server.init_db()
        self.cookie=self.owner_cookie
        self.session(work,contains_spoiler=True,comment='Texto do próprio autor')
        own=self.request(self.url_profile)[1]
        self.assertTrue(all(not s['spoiler_hidden'] for s in own['sessions']))


class MatchingTests(unittest.TestCase):
    def test_matching_is_conservative_and_does_not_use_local_ids(self):
        base={'id':1,'kind':'filme','title':'Título','year':2020,'creator':'Autor','source':'tmdb','source_id':'10'}
        self.assertTrue(spoilers.same_work(base,{**base,'id':99,'title':'Nome alterado'}))
        self.assertFalse(spoilers.same_work(base,{**base,'source_id':'11'}))
        self.assertFalse(spoilers.same_work(base,{**base,'kind':'serie'}))
        manual={**base,'source':'','source_id':''}
        self.assertTrue(spoilers.same_work(base,manual))
        self.assertFalse(spoilers.same_work(base,{**manual,'year':None}))
        self.assertFalse(spoilers.same_work(base,{**manual,'creator':'Outro autor'}))
