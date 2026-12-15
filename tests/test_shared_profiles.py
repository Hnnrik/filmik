import base64
import json
import unittest
import urllib.error
import urllib.request
import accounts
import server
import test_filmik as fixtures


class SharedProfileTests(unittest.TestCase):
    setUp=fixtures.FilmikTests.setUp
    tearDown=fixtures.FilmikTests.tearDown
    request=fixtures.FilmikTests.request
    work=fixtures.FilmikTests.work
    session=fixtures.FilmikTests.session

    def viewer(self):
        self.owner=self.request('/api/auth/me')[1]['user']
        self.owner_cookie=self.cookie
        status,self.person=self.request('/api/users','POST',{'username':'visitante','password':'senha-visitante-123'})
        self.assertEqual(status,200)
        self.assertEqual(self.request('/api/auth/login','POST',{'username':'visitante','password':'senha-visitante-123'},authenticated=False)[0],200)
        self.viewer_cookie=self.cookie
        self.url_profile='/api/profiles/'+self.owner['profile_code']

    def approve(self):
        self.cookie=self.viewer_cookie
        status,request=self.request('/api/connections/requests','POST',{'code':self.owner['profile_code']})
        self.assertEqual(status,200)
        self.cookie=self.owner_cookie
        self.assertEqual(self.request('/api/connections/requests/'+str(request['id']),'PUT',{'action':'accept'})[0],200)
        self.cookie=self.viewer_cookie

    def image(self, data):
        status,result=self.request('/api/cover','POST',{'data':base64.b64encode(data).decode()})
        self.assertEqual(status,200,result)
        return result['cover']

    def test_profile_whitelist_exposes_all_media_comments_and_only_recommendations(self):
        film=self.work(kind='filme',title='Filme compartilhado',lists='Lista secreta, Recomendados por mim')
        book=self.work(kind='livro',title='Livro privado',lists='Outra lista secreta')
        self.work(kind='serie',title='Série privada')
        recommended=self.work(kind='jogo',title='Jogo recomendado',lists='Lista secreta, Recomendados por mim')
        self.session(film,rating=4,comment='Comentário compartilhado')
        self.session(film,rating=0,comment='<script>texto literal</script>')
        self.session(book,rating=5,comment='Comentário privado de livro')
        self.request('/api/settings','POST',{'tmdb_token':'segredo-credencial'})
        self.viewer()
        own=self.work(kind='filme',title='Filme privado do visitante')
        self.session(own,rating=1,comment='Comentário do visitante')
        self.approve()
        status,shared=self.request(self.url_profile+'?list=Lista%20secreta')
        self.assertEqual(status,200,shared)
        self.assertEqual({w['kind'] for w in shared['works']},{'filme','livro','serie','jogo'})
        self.assertEqual({w['id'] for w in shared['recommendations']},{film,recommended})
        self.assertEqual({s['rating'] for s in shared['sessions']},{0,4,5})
        self.assertEqual({s['comment'] for s in shared['sessions']},{'Comentário compartilhado','<script>texto literal</script>','Comentário privado de livro'})
        encoded=json.dumps(shared,ensure_ascii=False)
        for secret in ('Lista secreta','Outra lista secreta','segredo-credencial','Comentário do visitante'):
            self.assertNotIn(secret,encoded)
        self.assertEqual(set(shared),{'profile','works','sessions','recommendations'})
        self.assertEqual(set(shared['profile']),{'display_name','profile_code','avatar_url'})
        for work in shared['works']+shared['recommendations']:
            self.assertNotIn('lists',work)
            self.assertNotIn('review',work)
            self.assertNotIn('source_id',work)
        self.assertEqual(self.last_headers['Cache-Control'],'no-store')
        self.assertEqual(self.request('/api/state')[1]['works'][0]['title'],'Filme privado do visitante')

    def test_non_followers_pending_and_reverse_direction_cannot_read_even_as_admin(self):
        self.work(kind='filme',title='Filme do dono')
        self.viewer()
        self.assertEqual(self.request(self.url_profile,authenticated=False)[0],401)
        self.assertEqual(self.request(self.url_profile)[0],403)
        status,pending=self.request('/api/connections/requests','POST',{'code':self.owner['profile_code']})
        self.assertEqual(status,200)
        self.assertEqual(self.request(self.url_profile)[0],403)
        self.cookie=self.owner_cookie
        self.assertEqual(self.request('/api/profiles/'+self.person['profile_code'])[0],403)
        self.request('/api/connections/requests/'+str(pending['id']),'PUT',{'action':'reject'})
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request(self.url_profile)[0],403)

    def test_covers_require_permission_and_must_belong_to_shared_work(self):
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=')
        public_cover=self.image(png)
        private_cover=self.image(png+b'private-cover')
        unused_cover=self.image(png+b'unused-cover')
        self.work(kind='filme',title='Filme com capa',cover=public_cover)
        self.work(kind='livro',title='Livro com capa privada',cover=private_cover)
        self.viewer();self.approve()
        shared=self.request(self.url_profile)[1]
        cover=next(work['cover'] for work in shared['works'] if work['kind']=='filme')
        self.assertEqual(cover,self.url_profile+'/covers/'+public_cover.split('/')[-1])
        with urllib.request.urlopen(urllib.request.Request(self.url+cover,headers={'Cookie':self.cookie})) as response:
            self.assertEqual(response.read(),png)
            self.assertEqual(response.headers['Cache-Control'],'no-store')
        with urllib.request.urlopen(urllib.request.Request(self.url+self.url_profile+'/covers/'+private_cover.split('/')[-1],headers={'Cookie':self.cookie})) as response:
            self.assertEqual(response.read(),png+b'private-cover')
        self.assertEqual(self.request(self.url_profile+'/covers/'+unused_cover.split('/')[-1])[0],404)
        self.cookie=self.owner_cookie
        self.request('/api/connections/followers','DELETE',{'code':self.person['profile_code']})
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request(self.url_profile)[0],403)
        self.assertEqual(self.request(cover)[0],403)

    def test_profile_routes_are_read_only_and_cannot_export_or_enumerate_lists(self):
        self.work(kind='filme',title='Filme original',lists='Lista privada')
        self.viewer();self.approve()
        for method in ('POST','PUT','DELETE'):
            for suffix in ('','/works/1','/sessions/1','/lists'):
                self.assertEqual(self.request(self.url_profile+suffix,method,{'title':'Tentativa','comment':'Tentativa','name':'Lista privada'})[0],404)
        for suffix in ('/export','/lists','/state','/covers/accounts.sqlite3'):
            self.assertEqual(self.request(self.url_profile+suffix)[0],404)
        self.cookie=self.owner_cookie
        own=self.request('/api/state')[1]
        self.assertEqual(own['works'][0]['title'],'Filme original')
        self.assertEqual(own['works'][0]['lists'],'Lista privada')

    def test_unfollow_and_deactivation_revoke_access_and_empty_profile_is_supported(self):
        self.viewer();self.approve()
        result=self.request(self.url_profile)
        self.assertEqual(result[0],200)
        self.assertEqual(result[1]['works'],[])
        self.request('/api/connections/following','DELETE',{'code':self.owner['profile_code']})
        self.assertEqual(self.request(self.url_profile)[0],403)
        self.cookie=self.owner_cookie
        with accounts.connect(server.DATA) as db:db.execute('UPDATE follow_requests SET updated_at=0')
        self.request('/api/connections/requests','POST',{'code':self.person['profile_code']})
        incoming=self.request('/api/connections')[1]['outgoing'][0]['id']
        self.cookie=self.viewer_cookie
        self.request('/api/connections/requests/'+str(incoming),'PUT',{'action':'accept'})
        self.cookie=self.owner_cookie
        profile_url='/api/profiles/'+self.person['profile_code']
        self.assertEqual(self.request(profile_url)[0],200)
        self.request('/api/users/'+str(self.person['id']),'PUT',{'active':False})
        self.assertEqual(self.request(profile_url)[0],403)

    def test_recipient_can_view_sender_profile_after_acceptance_and_removal_blocks_both(self):
        self.work(kind='filme',title='Filme do dono',lists='Lista privada do dono')
        self.viewer()
        self.work(kind='filme',title='Filme do amigo',lists='Lista privada do amigo')
        self.approve()
        self.assertEqual(self.request(self.url_profile)[1]['works'][0]['title'],'Filme do dono')
        self.cookie=self.owner_cookie
        friend_url='/api/profiles/'+self.person['profile_code']
        status,shared=self.request(friend_url)
        self.assertEqual(status,200,shared)
        self.assertEqual(shared['works'][0]['title'],'Filme do amigo')
        self.assertNotIn('Lista privada do amigo',json.dumps(shared))
        self.request('/api/connections/friends','DELETE',{'code':self.person['profile_code']})
        self.assertEqual(self.request(friend_url)[0],403)
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request(self.url_profile)[0],403)
