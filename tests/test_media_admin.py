import base64
import json
import unittest
import urllib.request
import test_filmik as fixtures


class MediaAdminTests(unittest.TestCase):
    setUp=fixtures.FilmikTests.setUp
    tearDown=fixtures.FilmikTests.tearDown
    request=fixtures.FilmikTests.request
    work=fixtures.FilmikTests.work
    session=fixtures.FilmikTests.session

    def member(self):
        self.admin_cookie=self.cookie
        status,self.user=self.request('/api/users','POST',{'username':'autor','display_name':'Autor','password':'senha-do-autor-123'})
        self.assertEqual(status,200)
        self.assertEqual(self.request('/api/auth/login','POST',{'username':'autor','password':'senha-do-autor-123'},authenticated=False)[0],200)
        self.user_cookie=self.cookie

    def path(self,work):
        return '/api/admin/media/'+self.user['profile_code']+'/'+str(work)

    def test_new_submissions_notify_admin_for_all_types_but_not_own_or_failed_creations(self):
        self.work(kind='filme',title='Cadastro do próprio admin')
        self.member()
        for kind in ('filme','serie','anime','livro','jogo','musica','album'):
            self.work(kind=kind,title='Nova '+kind)
        self.assertEqual(self.request('/api/works','POST',{'title':'Inválido','kind':'inválido'})[0],400)
        self.cookie=self.admin_cookie
        queue=self.request('/api/admin/media')[1]
        self.assertEqual(queue['pending_count'],7)
        self.assertEqual(len(queue['items']),7)
        self.assertEqual({item['owner']['profile_code'] for item in queue['items']},{self.user['profile_code']})
        self.assertEqual(self.request('/api/admin/media/summary')[1],{'pending_count':7})

    def test_metadata_review_updates_author_library_without_touching_personal_records(self):
        own=self.work(kind='filme',title='Obra do admin')
        self.member()
        work=self.work(kind='filme',title='Ficha incompleta',lists='Lista particular')
        self.session(work,status='assistindo',rating=4,comment='Comentário particular',contains_spoiler=True)
        before=self.request('/api/state')[1]
        self.cookie=self.admin_cookie
        status,review=self.request(self.path(work))
        self.assertEqual(status,200,review)
        for field in ('status','rating','review','lists','base_status'):
            self.assertNotIn(field,review['work'])
        self.assertNotIn('Comentário particular',json.dumps(review))
        self.assertNotIn('Lista particular',json.dumps(review))
        self.assertTrue(review['kind_locked'])
        payload={'revision':review['revision'],'metadata':{'title':'Ficha completada','year':2022,'synopsis':'Sinopse incluída','genres':'Ação, Aventura','source':'tmdb','source_id':'123'}}
        self.assertEqual(self.request(self.path(work),'PUT',payload)[0],200)
        self.assertEqual(self.request('/api/admin/media/summary')[1]['pending_count'],0)
        self.assertEqual(self.request('/api/admin/media?status=all')[1]['items'][0]['title'],'Ficha completada')
        self.assertEqual(self.request('/api/state')[1]['works'][0]['title'],'Obra do admin')
        self.cookie=self.user_cookie
        after=self.request('/api/state')[1]
        self.assertEqual(after['sessions'],before['sessions'])
        for field in ('status','rating','review','lists','base_status'):
            self.assertEqual(after['works'][0][field],before['works'][0][field])
        self.assertEqual(after['works'][0]['year'],2022)
        self.assertEqual(after['works'][0]['synopsis'],'Sinopse incluída')

    def test_standard_users_cannot_access_review_queue_detail_or_cover_or_spoof_role(self):
        self.member();work=self.work(kind='livro')
        for path in ('/api/admin/media','/api/admin/media/summary',self.path(work),self.path(work)+'/cover'):
            self.assertEqual(self.request(path)[0],403)
            self.assertEqual(self.request(path,authenticated=False)[0],401)
        self.assertEqual(self.request(self.path(work),'PUT',{'revision':'x','metadata':{'title':'Tentativa'},'role':'admin'})[0],403)
        self.assertEqual(self.request('/api/admin/media',headers={'X-Filmik':'1','X-Role':'admin'})[0],403)

    def test_review_rejects_private_fields_and_kind_change_when_sessions_exist(self):
        self.member();work=self.work(kind='livro');self.session(work,status='assistindo')
        self.cookie=self.admin_cookie
        review=self.request(self.path(work))[1]
        for field in ('status','rating','review','lists','base_status','work_id'):
            self.assertEqual(self.request(self.path(work),'PUT',{'revision':review['revision'],'metadata':{field:'tentativa'}})[0],400)
        self.assertEqual(self.request(self.path(work),'PUT',{'revision':review['revision'],'metadata':{'kind':'filme'}})[0],400)
        self.assertEqual(self.request('/api/admin/media/summary')[1]['pending_count'],1)
        self.assertEqual(self.request(self.path(work),'PUT',{'revision':review['revision'],'metadata':{}},headers={})[0],403)

    def test_stale_review_cannot_overwrite_authors_changes(self):
        self.member();work=self.work(kind='filme',title='Original')
        self.cookie=self.admin_cookie;review=self.request(self.path(work))[1]
        self.cookie=self.user_cookie
        current=self.request('/api/state')[1]['works'][0]
        self.assertEqual(self.request('/api/works/'+str(work),'PUT',{**current,'title':'Alterado pelo autor'})[0],200)
        self.cookie=self.admin_cookie
        self.assertEqual(self.request(self.path(work),'PUT',{'revision':review['revision'],'metadata':{'title':'Edição antiga'}})[0],409)
        self.assertEqual(self.request(self.path(work))[1]['work']['title'],'Alterado pelo autor')
        self.assertEqual(self.request('/api/admin/media/summary')[1]['pending_count'],1)

    def test_cover_is_uploaded_to_authors_library_and_is_not_public(self):
        self.member();work=self.work(kind='filme')
        self.cookie=self.admin_cookie;review=self.request(self.path(work))[1]
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=')
        payload={'revision':review['revision'],'metadata':{},'cover_data':base64.b64encode(png).decode()}
        self.assertEqual(self.request(self.path(work),'PUT',payload)[0],200)
        cover=self.request(self.path(work))[1]['work']['cover']
        with urllib.request.urlopen(urllib.request.Request(self.url+cover,headers={'Cookie':self.admin_cookie})) as response:
            self.assertEqual(response.read(),png)
            self.assertEqual(response.headers['Cache-Control'],'no-store')
        self.assertEqual(self.request(cover,authenticated=False)[0],401)
        self.cookie=self.user_cookie
        self.assertEqual(self.request(cover)[0],403)
        owner_cover=self.request('/api/state')[1]['works'][0]['cover']
        with urllib.request.urlopen(urllib.request.Request(self.url+owner_cover,headers={'Cookie':self.user_cookie})) as response:
            self.assertEqual(response.read(),png)
        self.cookie=self.admin_cookie
        self.assertEqual(self.request(owner_cover)[0],404)

    def test_delete_and_backup_restore_do_not_leave_pending_or_duplicate_notifications(self):
        self.member();work=self.work(kind='filme')
        backup=self.request('/api/export')[1]
        self.request('/api/works/'+str(work),'DELETE',{})
        self.cookie=self.admin_cookie
        self.assertEqual(self.request('/api/admin/media/summary')[1]['pending_count'],0)
        self.assertEqual(self.request(self.path(work))[0],404)
        self.cookie=self.user_cookie
        self.assertEqual(self.request('/api/restore','POST',backup)[0],200)
        self.cookie=self.admin_cookie
        self.assertEqual(self.request('/api/admin/media/summary')[1]['pending_count'],0)
        self.assertEqual(self.request(self.path(work))[0],404)
