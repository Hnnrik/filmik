import base64
import json
import unittest
import urllib.request
from concurrent.futures import ThreadPoolExecutor
import test_social_discovery as fixtures


class SharedImportTests(unittest.TestCase):
    setUp=fixtures.DiscoveryTests.setUp
    tearDown=fixtures.DiscoveryTests.tearDown
    request=fixtures.DiscoveryTests.request
    work=fixtures.DiscoveryTests.work
    session=fixtures.DiscoveryTests.session
    viewer=fixtures.DiscoveryTests.viewer
    approve=fixtures.DiscoveryTests.approve

    def endpoint(self,work):return '/api/profiles/'+self.owner['profile_code']+'/works/'+str(work)+'/add'

    def test_all_media_metadata_and_cover_are_copied_without_private_records(self):
        encoded='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII='
        cover=self.request('/api/cover','POST',{'data':encoded})[1]['cover']
        kinds=('filme','serie','anime','livro','jogo','musica','album')
        works=[self.work(title=kind,kind=kind,source='catalog',source_id=kind,creator='Autoria',genres='Drama',cover=cover,lists='Lista privada',review='Resenha privada',rating=10) for kind in kinds]
        for work in works:self.session(work,status='concluido',comment='SESSÃO PRIVADA')
        self.viewer();self.approve()
        for work in works:
            status,result=self.request(self.endpoint(work),'POST',{'title':'Não usar','status':'concluido','rating':10})
            self.assertEqual(status,200,result);self.assertFalse(result['already_exists'])
        state=self.request('/api/state')[1]
        self.assertEqual({w['kind'] for w in state['works']},set(kinds));self.assertEqual(state['sessions'],[])
        for work in state['works']:
            self.assertEqual(work['status'],'quero-assistir');self.assertEqual(work['lists'],'');self.assertIsNone(work['rating']);self.assertEqual(work['review'],'')
            self.assertEqual(work['creator'],'Autoria');self.assertEqual(work['genres'],'Drama');self.assertEqual(work['cover'],cover)
        self.assertNotIn('privada',json.dumps(state,ensure_ascii=False))
        with urllib.request.urlopen(urllib.request.Request(self.url+cover,headers={'Cookie':self.cookie})) as response:
            self.assertEqual(response.read(),base64.b64decode(encoded))

    def test_repeated_manual_import_and_concurrent_requests_do_not_duplicate(self):
        work=self.work(title='Manual sem ano',kind='livro');self.viewer();self.approve();url=self.endpoint(work)
        cookie=self.cookie
        def add(_):
            req=urllib.request.Request(self.url+url,data=b'{}',method='POST',headers={'Cookie':cookie,'X-Filmik':'1'})
            with urllib.request.urlopen(req) as response:return json.load(response)
        with ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(add,range(2)))
        self.assertEqual(results[0]['work_id'],results[1]['work_id'])
        self.assertEqual(sorted(r['already_exists'] for r in results),[False,True])
        self.assertTrue(self.request(url,'POST',{})[1]['already_exists'])
        self.assertEqual(len(self.request('/api/state')[1]['works']),1)

    def test_existing_work_keeps_status_sessions_lists_and_local_edits(self):
        work=self.work(title='Ficha do amigo',kind='filme',source='tmdb',source_id='10')
        self.viewer();self.approve()
        mine=self.work(title='Meu título',kind='filme',source='tmdb',source_id='10',lists='Minha lista')
        self.session(mine,status='concluido',rating=5,comment='Minha opinião')
        status,result=self.request(self.endpoint(work),'POST',{})
        self.assertEqual(status,200,result);self.assertTrue(result['already_exists']);self.assertEqual(result['work_id'],mine)
        state=self.request('/api/state')[1];self.assertEqual(len(state['works']),1)
        self.assertEqual(state['works'][0]['title'],'Meu título');self.assertEqual(state['works'][0]['lists'],'Minha lista');self.assertEqual(state['works'][0]['status'],'concluido')
        self.assertEqual(state['sessions'][0]['comment'],'Minha opinião')

    def test_authentication_friendship_and_csrf_are_required(self):
        work=self.work(title='Obra',kind='jogo');self.viewer();url=self.endpoint(work)
        self.assertEqual(self.request(url,'POST',{})[0],403)
        self.approve()
        self.assertEqual(self.request(url,'POST',{},authenticated=False)[0],401)
        self.assertEqual(self.request(url,'POST',{},headers={})[0],403)
        self.assertEqual(self.request(self.endpoint(999),'POST',{})[0],400)
        self.request('/api/connections/friends','DELETE',{'code':self.owner['profile_code']})
        self.assertEqual(self.request(url,'POST',{})[0],403)
        self.assertEqual(self.request('/api/state')[1]['works'],[])
