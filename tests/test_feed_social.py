import unittest
import test_feed as fixtures


class SocialTests(unittest.TestCase):
    setUp=fixtures.FeedTests.setUp
    tearDown=fixtures.FeedTests.tearDown
    request=fixtures.FeedTests.request
    work=fixtures.FeedTests.work
    viewer=fixtures.FeedTests.viewer
    approve=fixtures.FeedTests.approve

    def prepare(self):
        work=self.work(title='Atividade social')
        self.viewer()
        self.url_social='/api/feed/'+self.owner['profile_code']+'/work:'+str(work)
        return work

    def test_like_idempotent_comment_spoiler_and_owner_moderation(self):
        self.prepare();self.approve();url=self.url_social
        self.assertEqual(self.request(url+'/like','PUT',{})[1]['likes'],1)
        self.assertEqual(self.request(url+'/like','PUT',{})[1]['likes'],1)
        self.assertTrue(self.request(url)[1]['liked'])
        self.assertEqual(self.request(url+'/like','DELETE',{})[1]['likes'],0)
        result=self.request(url+'/comments','POST',{'text':'<script>opinião</script>','spoiler':True})
        self.assertEqual(result[0],200,result)
        comment=result[1]['comments'][0];self.assertTrue(comment['can_delete'])
        self.cookie=self.owner_cookie
        note=self.request(url)[1]['comments'][0]
        self.assertIsNone(note['text']);self.assertTrue(note['spoiler_hidden'])
        self.assertEqual(self.request(url+'/reveal','POST',{'id':comment['id']})[1]['comments'][0]['text'],'<script>opinião</script>')
        own=self.request('/api/feed?own=1')[1]['items'];self.assertEqual(len(own),1)
        self.assertEqual(self.request(url+'/comments','DELETE',{'id':comment['id']})[1]['comments'],[])

    def test_authorization_validation_and_deleted_event(self):
        work=self.prepare();url=self.url_social
        self.assertEqual(self.request(url)[0],403)
        self.assertEqual(self.request(url+'/like','PUT',{})[0],403)
        self.approve()
        self.assertEqual(self.request(url,authenticated=False)[0],401)
        self.assertEqual(self.request(url+'/comments','POST',{'text':'x'},headers={})[0],403)
        for text in ('',' '*10,'x'*2001):
            self.assertEqual(self.request(url+'/comments','POST',{'text':text})[0],400)
        self.assertEqual(self.request(url+'/comments','DELETE',{'id':999})[0],403)
        self.request(url+'/comments','POST',{'text':'Olá'})
        self.request('/api/connections/friends','DELETE',{'code':self.owner['profile_code']})
        self.assertEqual(self.request(url)[0],403)
        self.cookie=self.owner_cookie
        self.request('/api/works/'+str(work),'DELETE',{})
        self.assertEqual(self.request(url)[0],400)

    def test_comments_paginate_without_duplicates(self):
        self.prepare();self.approve()
        import accounts,server,sqlite3
        with accounts.connect(server.DATA) as db:
            target=dict(db.execute('SELECT * FROM users WHERE id=?',(self.owner['id'],)).fetchone())
        with sqlite3.connect(accounts.library(server.DATA,target)/'filmik.sqlite3') as db:
            for i in range(55):
                db.execute('INSERT INTO activity_comments(event_key,user_id,text,spoiler,created_at) VALUES (?,?,?,?,?)',(self.url_social.split('/')[-1],self.person['id'],str(i),0,i))
        db.close()
        first=self.request(self.url_social)[1]
        second=self.request(self.url_social+'?before='+str(first['next_before']))[1]
        self.assertEqual(len(first['comments']),50);self.assertEqual(len(second['comments']),5)
        self.assertFalse({c['id'] for c in first['comments']} & {c['id'] for c in second['comments']})

    def test_other_friend_cannot_delete_comment_and_removed_authors_disappear(self):
        self.prepare();self.approve();url=self.url_social
        comment=self.request(url+'/comments','POST',{'text':'Comentário do primeiro amigo'})[1]['comments'][0]
        self.request(url+'/like','PUT',{})
        self.cookie=self.owner_cookie
        self.request('/api/users','POST',{'username':'terceiro','password':'senha-terceiro-123'})
        self.request('/api/auth/login','POST',{'username':'terceiro','password':'senha-terceiro-123'},authenticated=False)
        third_cookie=self.cookie
        request=self.request('/api/connections/requests','POST',{'code':self.owner['profile_code']})[1]
        self.cookie=self.owner_cookie
        self.request('/api/connections/requests/'+str(request['id']),'PUT',{'action':'accept'})
        self.cookie=third_cookie
        self.assertEqual(self.request(url+'/comments','DELETE',{'id':comment['id']})[0],403)
        self.assertEqual(self.request(url)[1]['comments'][0]['text'],'Comentário do primeiro amigo')
        self.assertEqual(self.request(url+'/reveal','POST',{'id':True})[0],400)
        self.assertEqual(self.request(url+'?before=999999999999999999999999')[0],400)
        self.cookie=self.owner_cookie
        self.request('/api/connections/friends','DELETE',{'code':self.person['profile_code']})
        self.cookie=third_cookie
        result=self.request(url)[1]
        self.assertEqual(result['comments'],[]);self.assertEqual(result['likes'],0)
