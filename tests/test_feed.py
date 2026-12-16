import json
import unittest
from unittest.mock import patch
import accounts
import activity
import server
import test_filmik as fixtures
import test_shared_profiles as shared_fixtures


class FeedTests(unittest.TestCase):
    setUp=fixtures.FilmikTests.setUp
    tearDown=fixtures.FilmikTests.tearDown
    request=fixtures.FilmikTests.request
    work=fixtures.FilmikTests.work
    session=fixtures.FilmikTests.session
    viewer=shared_fixtures.SharedProfileTests.viewer
    approve=shared_fixtures.SharedProfileTests.approve

    def feed(self,path='/api/feed'):
        status,result=self.request(path);self.assertEqual(status,200,result);return result

    def test_feed_only_contains_accepted_friends_and_preserves_status_and_opinion(self):
        work=self.work(kind='filme',title='Obra do amigo',lists='Lista particular')
        self.session(work,status='assistindo',comment='Estou gostando',rating=4)
        self.session(work,status='concluido',comment='Excelente final',rating=5)
        self.viewer();self.work(kind='filme',title='Minha própria obra')
        self.assertEqual(self.feed()['items'],[])
        self.approve()
        feed=self.feed();self.assertEqual(len(feed['items']),3)
        self.assertEqual({item['status'] for item in feed['items']},{'quero-assistir','assistindo','concluido'})
        self.assertEqual({item['actor']['profile_code'] for item in feed['items']},{self.owner['profile_code']})
        self.assertNotIn('Lista particular',json.dumps(feed))
        self.assertNotIn('Minha própria obra',json.dumps(feed,ensure_ascii=False))
        self.assertEqual({item['session']['comment'] for item in feed['items'] if item['session']},{'Estou gostando','Excelente final'})
        self.assertEqual(self.request('/api/feed',authenticated=False)[0],401)
        self.request('/api/connections/friends','DELETE',{'code':self.owner['profile_code']})
        self.assertEqual(self.feed()['items'],[])

    def test_feed_spoilers_are_redacted_and_unlocked_using_viewers_progress(self):
        work=self.work(kind='serie',title='Série',source='tmdb',source_id='10')
        session=self.session(work,season=1,episode_end=10,status='assistindo',contains_spoiler=True,comment='SEGREDO DO EPISÓDIO')[1]['id']
        self.viewer();self.approve()
        note=next(item['session'] for item in self.feed()['items'] if item['kind']=='session')
        self.assertTrue(note['spoiler_hidden']);self.assertIsNone(note['comment'])
        self.assertNotIn('SEGREDO DO EPISÓDIO',json.dumps(self.feed(),ensure_ascii=False))
        reveal='/api/profiles/'+self.owner['profile_code']+'/sessions/'+str(session)+'/reveal'
        self.assertEqual(self.request(reveal,'POST',{})[1]['comment'],'SEGREDO DO EPISÓDIO')
        same=self.work(kind='serie',title='Série',source='tmdb',source_id='10')
        self.session(same,season=1,episode_end=10)
        note=next(item['session'] for item in self.feed()['items'] if item['kind']=='session')
        self.assertFalse(note['spoiler_hidden']);self.assertEqual(note['comment'],'SEGREDO DO EPISÓDIO')

    def test_edit_moves_same_session_without_duplicating_and_deletion_removes_activity(self):
        work=self.work(kind='livro',title='Livro')
        session=self.session(work,status='assistindo',comment='Comentário inicial')[1]['id']
        self.viewer();self.approve()
        self.assertEqual(len(self.feed()['items']),2)
        self.cookie=self.owner_cookie
        self.request('/api/sessions/'+str(session),'PUT',{'work_id':work,'date':'2026-12-08','status':'concluido','comment':'Comentário atualizado'})
        self.cookie=self.viewer_cookie
        feed=self.feed();self.assertEqual(len(feed['items']),2)
        self.assertEqual(feed['items'][0]['session']['comment'],'Comentário atualizado')
        self.assertEqual(feed['items'][0]['status'],'concluido')
        self.cookie=self.owner_cookie;self.request('/api/sessions/'+str(session),'DELETE',{})
        self.cookie=self.viewer_cookie;self.assertEqual(len(self.feed()['items']),1)
        self.cookie=self.owner_cookie;self.request('/api/works/'+str(work),'DELETE',{})
        self.cookie=self.viewer_cookie;self.assertEqual(self.feed()['items'],[])

    def test_pagination_handles_equal_times_across_friends_without_duplicates(self):
        with patch.object(activity.time,'time_ns',return_value=1700000000000000000):
            for index in range(15):self.work(kind='filme',title='Primeiro '+str(index))
        self.viewer();self.approve()
        self.cookie=self.owner_cookie
        other=self.request('/api/users','POST',{'username':'outro','password':'senha-do-outro-123'})[1]
        self.request('/api/auth/login','POST',{'username':'outro','password':'senha-do-outro-123'},authenticated=False)
        with patch.object(activity.time,'time_ns',return_value=1700000000000000000):
            for index in range(15):self.work(kind='jogo',title='Segundo '+str(index))
        with accounts.connect(server.DATA) as db:db.execute('INSERT INTO follows VALUES (?,?,0)',(other['id'],self.person['id']))
        self.cookie=self.viewer_cookie
        first=self.feed();self.assertEqual(len(first['items']),20);self.assertTrue(first['next_cursor'])
        second=self.feed('/api/feed?cursor='+first['next_cursor']);self.assertEqual(len(second['items']),10);self.assertIsNone(second['next_cursor'])
        keys=[(item['actor']['profile_code'],item['event_key']) for item in first['items']+second['items']]
        self.assertEqual(len(set(keys)),30)
        self.assertEqual(self.request('/api/feed?cursor=invalid')[0],400)

    def test_legacy_library_without_activity_table_has_history_and_inactive_friend_is_hidden(self):
        work=self.work(kind='album',title='Álbum antigo');self.session(work,status='concluido',comment='Ótimo álbum')
        self.viewer();self.approve()
        with server.configuration_db() as db:db.execute('DROP TABLE activity_events')
        self.assertEqual(len(self.feed()['items']),2)
        self.cookie=self.owner_cookie
        self.request('/api/users','POST',{'username':'admin2','password':'senha-do-admin-123','role':'admin'})
        self.request('/api/auth/login','POST',{'username':'admin2','password':'senha-do-admin-123'},authenticated=False)
        self.request('/api/users/'+str(self.owner['id']),'PUT',{'active':False})
        self.cookie=self.viewer_cookie;self.assertEqual(self.feed()['items'],[])

    def test_display_name_changes_self_only_and_updates_friend_feed_without_changing_login(self):
        self.work(kind='filme',title='Obra');self.viewer();self.approve()
        self.cookie=self.owner_cookie
        before=self.request('/api/auth/me')[1]['user'];cookie=self.cookie
        status,result=self.request('/api/account/profile','PUT',{'display_name':'Novo nome público'})
        self.assertEqual(status,200,result)
        self.assertEqual(self.cookie,cookie)
        for key in ('id','username','role','active','profile_code','avatar_url'):self.assertEqual(result['user'][key],before[key])
        for invalid in ({'display_name':''},{'display_name':' '*3},{'display_name':'x'*81},{'display_name':'nome\nquebra'},{'display_name':'Nome','user_id':self.person['id']},{'display_name':'Nome','role':'admin'}):
            self.assertEqual(self.request('/api/account/profile','PUT',invalid)[0],400)
        self.assertEqual(self.request('/api/account/profile','PUT',{'display_name':'Nome'},headers={})[0],403)
        self.assertEqual(self.request('/api/account/profile','PUT',{'display_name':'Nome'},authenticated=False)[0],401)
        self.cookie=self.viewer_cookie
        self.assertEqual(self.feed()['items'][0]['actor']['display_name'],'Novo nome público')
        self.assertNotEqual(self.request('/api/auth/me')[1]['user']['display_name'],'Novo nome público')
