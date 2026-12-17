import unittest
import json
import test_club_voting as fixtures


class ClubNotificationTests(unittest.TestCase):
    setUp=fixtures.ClubVotingTests.setUp
    tearDown=fixtures.ClubVotingTests.tearDown
    request=fixtures.ClubVotingTests.request
    work=fixtures.ClubVotingTests.work
    session=fixtures.ClubVotingTests.session
    viewer=fixtures.ClubVotingTests.viewer
    approve=fixtures.ClubVotingTests.approve
    create=fixtures.ClubVotingTests.create
    invite_accept=fixtures.ClubVotingTests.invite_accept
    group=fixtures.ClubVotingTests.group
    suggestion=fixtures.ClubVotingTests.suggestion
    finish_round=fixtures.ClubVotingTests.finish_round

    def test_suggestion_notifies_other_members_once_and_can_mark_read(self):
        self.group();sid,work=self.suggestion('Obra sugerida',review='RESENHA SECRETA')
        self.assertEqual(self.request('/api/clubs/notifications')[1]['items'],[])
        self.request(self.base+'/suggestions','POST',{'work_id':work})
        self.cookie=self.owner_cookie
        notes=self.request('/api/clubs/notifications')[1]
        self.assertEqual(len(notes['items']),1);self.assertEqual(notes['unread_count'],1)
        note=notes['items'][0];self.assertEqual(note['kind'],'suggestion');self.assertEqual(note['title'],'Obra sugerida');self.assertFalse(note['read'])
        self.assertNotIn('RESENHA SECRETA',json.dumps(notes))
        self.assertEqual(self.request('/api/clubs/summary')[1]['unread_count'],1)
        self.assertEqual(self.request('/api/clubs/notifications/read','POST',{'id':note['id']})[0],200)
        self.assertEqual(self.request('/api/clubs/notifications')[1]['unread_count'],0)

    def test_voting_end_and_new_round_notify_members_but_not_actor(self):
        self.group();sid,_=self.suggestion('Vencedora');self.finish_round();self.cookie=self.owner_cookie
        self.request(self.base+'/vote','PUT',{'suggestion_id':sid})
        import clubs
        result=self.request(self.base+'/voting/start','POST',{'suggestion_id':sid,'release_date':clubs.today()})
        self.assertEqual(result[0],200,result)
        self.cookie=self.viewer_cookie
        notes=self.request('/api/clubs/notifications')[1]
        self.assertEqual({n['kind'] for n in notes['items']},{'vote_ended','round_started'})
        self.assertTrue(all(n['round_id']==result[1]['id'] for n in notes['items']))
        self.assertEqual(notes['unread_count'],2)
        self.request('/api/clubs/notifications/read','POST',{'through_id':max(n['id'] for n in notes['items'])})
        self.assertEqual(self.request('/api/clubs/summary')[1]['unread_count'],0)

    def test_regular_new_round_also_notifies_and_reading_is_private(self):
        self.group();self.finish_round();self.cookie=self.owner_cookie
        import clubs
        result=self.request(self.base+'/rounds','POST',{'work_id':self.original,'release_date':clubs.today()})
        self.assertEqual(result[0],200,result)
        self.cookie=self.viewer_cookie
        note=self.request('/api/clubs/notifications')[1]['items'][0]
        self.assertEqual(note['kind'],'round_started')
        self.cookie=self.owner_cookie
        self.assertEqual(self.request('/api/clubs/notifications/read','POST',{'id':note['id']})[0],403)
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request('/api/clubs/notifications/read','POST',{'id':note['id']},headers={})[0],403)
        self.assertEqual(self.request('/api/clubs/notifications',authenticated=False)[0],401)
        self.request(self.base+'/membership','DELETE',{})
        self.assertEqual(self.request('/api/clubs/notifications')[1]['items'],[])
        self.assertEqual(self.request('/api/clubs/summary')[1]['unread_count'],0)
        self.assertEqual(self.request('/api/clubs/notifications/read','POST',{'id':note['id']})[0],403)

    def test_notifications_paginate_and_bulk_read_leaves_newer_events_unread(self):
        self.group()
        import accounts,server,clubs,club_notifications
        with accounts.connect(server.DATA) as db:
            for index in range(35):
                club_notifications.emit(db,self.club,self.person['id'],'suggestion','test:'+str(index),'Título '+str(index),clubs.now())
        self.cookie=self.owner_cookie
        first=self.request('/api/clubs/notifications')[1]
        second=self.request('/api/clubs/notifications?before='+str(first['next_before']))[1]
        self.assertEqual(len(first['items']),30);self.assertEqual(len(second['items']),5)
        self.assertFalse({n['id'] for n in first['items']} & {n['id'] for n in second['items']})
        cutoff=first['items'][0]['id']
        with accounts.connect(server.DATA) as db:club_notifications.emit(db,self.club,self.person['id'],'suggestion','test:new','Nova',clubs.now())
        self.request('/api/clubs/notifications/read','POST',{'through_id':cutoff})
        self.assertEqual(self.request('/api/clubs/notifications')[1]['unread_count'],1)
        self.assertEqual(self.request('/api/clubs/notifications?before=99999999999999999999999')[0],400)
