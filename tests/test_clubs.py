import json
import unittest
from unittest.mock import patch
import clubs
import test_social_discovery as fixtures


class ClubTests(unittest.TestCase):
    setUp=fixtures.DiscoveryTests.setUp
    tearDown=fixtures.DiscoveryTests.tearDown
    request=fixtures.DiscoveryTests.request
    work=fixtures.DiscoveryTests.work
    session=fixtures.DiscoveryTests.session
    viewer=fixtures.DiscoveryTests.viewer
    approve=fixtures.DiscoveryTests.approve

    def create(self,work,date=None,name='Clube de amigos'):
        status,result=self.request('/api/clubs','POST',{'name':name,'description':'Vamos acompanhar juntos','work_id':work,'release_date':date or clubs.today()})
        self.assertEqual(status,200,result);club_id=result['id']
        round_id=self.request('/api/clubs/'+str(club_id))[1]['rounds'][0]['id']
        return club_id,round_id

    def invite_accept(self,club_id):
        self.cookie=self.owner_cookie
        status,result=self.request(f'/api/clubs/{club_id}/members','POST',{'code':self.person['profile_code']});self.assertEqual(status,200,result)
        self.cookie=self.viewer_cookie
        status,result=self.request(f'/api/clubs/{club_id}/membership','POST',{'action':'accept'});self.assertEqual(status,200,result)

    def test_invite_accept_adds_work_and_existing_members_keep_private_data(self):
        work=self.work(title='Livro escolhido',kind='livro',source='openlibrary',source_id='OL1',lists='Lista privada',review='REVIEW PRIVADA')
        club_id,round_id=self.create(work)
        self.viewer();self.approve()
        self.cookie=self.owner_cookie
        self.assertEqual(self.request(f'/api/clubs/{club_id}/members','POST',{'code':self.person['profile_code']})[0],200)
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request('/api/clubs/summary')[1]['pending_count'],1)
        self.assertEqual(self.request(f'/api/clubs/{club_id}')[0],403)
        self.assertEqual(self.request(f'/api/clubs/{club_id}/membership','POST',{'action':'accept'})[0],200)
        state=self.request('/api/state')[1]
        self.assertEqual(len(state['works']),1);self.assertEqual(state['works'][0]['status'],'quero-assistir');self.assertEqual(state['works'][0]['lists'],'');self.assertEqual(state['sessions'],[])
        self.assertNotIn('REVIEW PRIVADA',json.dumps(state))
        self.request(f'/api/clubs/{club_id}/membership','POST',{'action':'accept'})
        self.assertEqual(len(self.request('/api/state')[1]['works']),1)
        self.assertEqual(self.request('/api/clubs/summary')[1]['pending_count'],0)

    def test_date_and_everyone_complete_gate_profile_feed_reveal_and_club_notes(self):
        with patch.object(clubs,'today',return_value='2026-12-16'):
            work=self.work(title='Filme do clube',kind='filme',source='tmdb',source_id='4')
            club_id,round_id=self.create(work,'2026-12-20')
            self.viewer();self.approve();self.invite_accept(club_id)
            mine=self.request('/api/state')[1]['works'][0]['id']
            self.cookie=self.owner_cookie
            session=self.session(work,status='concluido',rating=5,comment='SEGREDO DO CLUBE',contains_spoiler=True,club_round_id=round_id)[1]['id']
            self.cookie=self.viewer_cookie
            endpoint=f'/api/clubs/{club_id}/rounds/{round_id}'
            self.assertEqual(self.request(endpoint+'/sessions')[0],403)
            shared=self.request(self.url_profile)[1]
            note=next(s for s in shared['sessions'] if s['id']==session)
            self.assertTrue(note['club_locked']);self.assertIsNone(note['rating']);self.assertIsNone(note['comment'])
            self.assertNotIn('SEGREDO DO CLUBE',json.dumps(self.request('/api/feed')[1]))
            self.assertEqual(self.request(self.url_profile+f'/sessions/{session}/reveal','POST',{})[0],403)
            # A regular diary session is automatically associated, without requiring the club UI.
            status,result=self.session(mine,status='concluido',rating=4,comment='Minha opinião');self.assertEqual(status,200,result)
            state=self.request('/api/state')[1];self.assertIn(round_id,state['sessions'][0]['club_round_ids'])
            self.assertFalse(self.request(endpoint)[1]['released'])  # Everyone done, but date not reached.
        with patch.object(clubs,'today',return_value='2026-12-20'):
            self.assertTrue(self.request(endpoint)[1]['released'])
            status,notes=self.request(endpoint+'/sessions');self.assertEqual(status,200,notes)
            self.assertEqual({s['comment'] for s in notes['items']},{'SEGREDO DO CLUBE','Minha opinião'})
            profile=self.request(self.url_profile)[1]
            self.assertEqual(next(s for s in profile['sessions'] if s['id']==session)['rating'],5)

    def test_reaching_date_alone_does_not_unlock_and_next_round_reuses_club(self):
        work=self.work(title='Primeira obra',kind='jogo')
        club_id,round_id=self.create(work)
        self.viewer();self.approve();self.invite_accept(club_id)
        endpoint=f'/api/clubs/{club_id}/rounds/{round_id}'
        self.assertFalse(self.request(endpoint)[1]['released'])
        self.assertEqual(self.request(endpoint+'/complete','PUT',{'completed':True})[0],200)
        self.assertFalse(self.request(endpoint)[1]['released'])
        second=self.work(title='Próxima obra',kind='album')
        self.assertEqual(self.request(f'/api/clubs/{club_id}/rounds','POST',{'work_id':second,'release_date':clubs.today()})[0],400)
        self.cookie=self.owner_cookie
        self.request(endpoint+'/complete','PUT',{'completed':True})
        self.assertTrue(self.request(endpoint)[1]['released'])
        self.cookie=self.viewer_cookie
        status,result=self.request(f'/api/clubs/{club_id}/rounds','POST',{'work_id':second,'release_date':clubs.today()})
        self.assertEqual(status,200,result);self.assertNotEqual(result['id'],round_id)
        current=self.request(f'/api/clubs/{club_id}')[1]
        self.assertEqual(len(current['rounds']),2);self.assertEqual(len(current['rounds'][0]['participants']),2)
        self.cookie=self.owner_cookie
        new_round=result['id'];self.request(f'/api/clubs/{club_id}/rounds/{new_round}/prepare','POST',{})
        self.assertTrue(any(w['title']=='Próxima obra' for w in self.request('/api/state')[1]['works']))

    def test_permissions_decline_leave_and_owner_moderation(self):
        work=self.work(title='Obra',kind='anime');club_id,round_id=self.create(work)
        self.viewer()
        self.assertEqual(self.request(f'/api/clubs/{club_id}')[0],403)
        self.assertEqual(self.request(f'/api/clubs/{club_id}/rounds/{round_id}/sessions')[0],403)
        self.cookie=self.owner_cookie
        self.assertEqual(self.request(f'/api/clubs/{club_id}/members','POST',{'code':self.person['profile_code']})[0],403)
        self.approve();self.invite_accept(club_id)
        self.assertEqual(self.request(f'/api/clubs/{club_id}/archive','PUT',{})[0],403)
        self.assertEqual(self.request(f'/api/clubs/{club_id}/membership','DELETE',{})[0],200)
        self.assertEqual(self.request(f'/api/clubs/{club_id}')[0],403)
        self.cookie=self.owner_cookie
        self.assertEqual(self.request(f'/api/clubs/{club_id}/membership','DELETE',{})[0],400)
        self.request(f'/api/clubs/{club_id}/members','POST',{'code':self.person['profile_code']})
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request(f'/api/clubs/{club_id}/membership','POST',{'action':'decline'})[0],200)
        self.assertEqual(self.request('/api/clubs')[1]['items'],[])
        self.assertEqual(self.request('/api/clubs',authenticated=False)[0],401)
        self.assertEqual(self.request('/api/clubs','POST',{},headers={})[0],403)

    def test_session_scope_cannot_be_changed_and_export_restore_preserves_gate(self):
        work=self.work(title='Obra',kind='filme');club_id,round_id=self.create(work)
        session=self.session(work,status='assistindo',rating=4,comment='CLUBE FECHADO',club_round_id=round_id)[1]['id']
        other=self.work(title='Outra',kind='livro')
        self.assertEqual(self.request(f'/api/sessions/{session}','PUT',{'work_id':other,'date':'2026-12-16'})[0],400)
        backup=self.request('/api/export')[1]
        self.assertEqual(backup['sessions'][0]['club_round_ids'],[round_id])
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        restored=self.request('/api/state')[1]['sessions'][0];self.assertEqual(restored['club_round_ids'],[round_id])
        self.viewer();self.approve()
        note=self.request(self.url_profile)[1]['sessions'][0]
        self.assertTrue(note['club_locked']);self.assertIsNone(note['comment'])

    def test_multiple_clubs_require_all_gates_and_existing_work_is_not_reset(self):
        work=self.work(title='Uma obra',kind='filme',source='tmdb',source_id='99')
        first,one=self.create(work,name='Primeiro');second,two=self.create(work,name='Segundo')
        self.viewer();self.approve()
        mine=self.work(title='Minha edição',kind='filme',source='tmdb',source_id='99',lists='Minha lista')
        self.session(mine,status='concluido',rating=5)
        self.invite_accept(first);self.invite_accept(second)
        state=self.request('/api/state')[1];self.assertEqual(len(state['works']),1);self.assertEqual(state['works'][0]['status'],'concluido')
        self.assertEqual(state['works'][0]['lists'],'Minha lista')
        # Old personal session remains outside the clubs.
        self.assertNotIn('club_round_ids',state['sessions'][0])
        self.cookie=self.owner_cookie
        session=self.session(work,status='concluido',rating=3,comment='SEGREDO DOS DOIS')[1]['id']
        self.cookie=self.viewer_cookie
        self.request(f'/api/clubs/{first}/rounds/{one}/complete','PUT',{'completed':True})
        self.assertTrue(self.request(f'/api/clubs/{first}/rounds/{one}')[1]['released'])
        notes=self.request(f'/api/clubs/{first}/rounds/{one}/sessions')[1]['items']
        self.assertIsNone(next(n for n in notes if n['id']==session)['comment'])
        self.assertEqual(self.request(self.url_profile+f'/sessions/{session}/reveal','POST',{})[0],403)

    def test_cover_snapshot_survives_source_deletion_and_late_join(self):
        import base64,urllib.request
        encoded='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII='
        cover=self.request('/api/cover','POST',{'data':encoded})[1]['cover']
        work=self.work(title='Capa do clube',kind='album',cover=cover)
        club_id,round_id=self.create(work)
        self.request(f'/api/clubs/{club_id}/rounds/{round_id}/complete','PUT',{'completed':True})
        self.assertTrue(self.request(f'/api/clubs/{club_id}/rounds/{round_id}')[1]['released'])
        self.viewer();self.approve();self.cookie=self.owner_cookie
        self.request(f'/api/clubs/{club_id}/members','POST',{'code':self.person['profile_code']})
        self.request(f'/api/works/{work}','DELETE',{})
        self.cookie=self.viewer_cookie
        path=f'/api/clubs/{club_id}/rounds/{round_id}/cover'
        self.assertEqual(self.request(path)[0],403)
        self.request(f'/api/clubs/{club_id}/membership','POST',{'action':'accept'})
        state=self.request('/api/state')[1];self.assertEqual(state['works'][0]['title'],'Capa do clube');self.assertEqual(state['works'][0]['cover'],cover)
        with urllib.request.urlopen(urllib.request.Request(self.url+path,headers={'Cookie':self.cookie})) as response:
            self.assertEqual(response.read(),base64.b64decode(encoded));self.assertEqual(response.headers['Cache-Control'],'no-store')
        self.assertTrue(self.request(f'/api/clubs/{club_id}/rounds/{round_id}')[1]['released'])

    def test_round_notes_paginate_and_other_sessions_are_excluded(self):
        import server,urllib.parse
        work=self.work(title='Obra',kind='filme');club_id,round_id=self.create(work)
        with server.connect() as db:
            for index in range(55):
                session_id=db.execute("INSERT INTO sessions(work_id,date,status,comment,status_order) VALUES (?,'2026-12-16','concluido',?,?)",(work,str(index),index)).lastrowid
                db.execute('INSERT INTO club_session_rounds VALUES (?,?)',(session_id,round_id))
            db.execute("INSERT INTO sessions(work_id,date,comment) VALUES (?,'2026-12-16','FORA DO CLUBE')",(work,))
        self.request(f'/api/clubs/{club_id}/rounds/{round_id}/complete','PUT',{'completed':True})
        endpoint=f'/api/clubs/{club_id}/rounds/{round_id}/sessions'
        first=self.request(endpoint)[1]
        second=self.request(endpoint+'?before='+urllib.parse.quote(json.dumps(first['next_before'])))[1]
        self.assertEqual(len(first['items']),50);self.assertEqual(len(second['items']),5)
        self.assertFalse({r['id'] for r in first['items']} & {r['id'] for r in second['items']})
        self.assertNotIn('FORA DO CLUBE',json.dumps(first)+json.dumps(second))
        self.assertEqual(self.request(endpoint+'?before=%7B%7D')[0],400)

    def test_existing_sessions_link_after_new_round_before_preparing(self):
        work=self.work(title='Mesma obra',kind='filme',source='tmdb',source_id='22')
        club_id,round_id=self.create(work)
        self.viewer();self.approve();self.invite_accept(club_id)
        mine=self.request('/api/state')[1]['works'][0]['id']
        self.request(f'/api/clubs/{club_id}/rounds/{round_id}/complete','PUT',{'completed':True})
        self.cookie=self.owner_cookie;self.request(f'/api/clubs/{club_id}/rounds/{round_id}/complete','PUT',{'completed':True})
        second=self.request(f'/api/clubs/{club_id}/rounds','POST',{'work_id':work,'release_date':clubs.today()})[1]['id']
        self.cookie=self.viewer_cookie;self.session(mine,status='assistindo',comment='NOTA NOVA')
        note=self.request('/api/state')[1]['sessions'][0];self.assertIn(second,note['club_round_ids'])
        self.request('/api/connections/friends','DELETE',{'code':self.owner['profile_code']})
        self.assertEqual(self.request(f'/api/clubs/{club_id}')[0],200)

    def test_archive_keeps_pending_completion_and_allows_declining_old_invite(self):
        work=self.work(title='Obra',kind='filme');club_id,round_id=self.create(work)
        self.viewer();self.approve();self.cookie=self.owner_cookie
        self.request(f'/api/clubs/{club_id}/members','POST',{'code':self.person['profile_code']})
        self.assertEqual(self.request(f'/api/clubs/{club_id}/archive','PUT',{})[0],200)
        self.assertEqual(self.request(f'/api/clubs/{club_id}/rounds/{round_id}/prepare','POST',{})[0],400)
        self.assertEqual(self.request(f'/api/clubs/{club_id}/rounds/{round_id}/complete','PUT',{'completed':True})[0],200)
        self.assertFalse(self.request(f'/api/clubs/{club_id}')[1]['can_start_round'])
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request(f'/api/clubs/{club_id}/membership','POST',{'action':'accept'})[0],400)
        self.assertEqual(self.request(f'/api/clubs/{club_id}/membership','POST',{'action':'decline'})[0],200)
        self.assertEqual(self.request('/api/clubs')[1]['items'],[])
