import json
import unittest
from concurrent.futures import ThreadPoolExecutor
import urllib.request
import test_clubs as fixtures


class ClubVotingTests(unittest.TestCase):
    setUp=fixtures.ClubTests.setUp
    tearDown=fixtures.ClubTests.tearDown
    request=fixtures.ClubTests.request
    work=fixtures.ClubTests.work
    session=fixtures.ClubTests.session
    viewer=fixtures.ClubTests.viewer
    approve=fixtures.ClubTests.approve
    create=fixtures.ClubTests.create
    invite_accept=fixtures.ClubTests.invite_accept

    def group(self):
        self.original=self.work(title='Rodada atual',kind='filme')
        self.club,self.round=self.create(self.original)
        self.viewer();self.approve();self.invite_accept(self.club)
        self.base=f'/api/clubs/{self.club}'

    def suggestion(self,title='Sugestão',**extra):
        work=self.work(title=title,kind='livro',**extra)
        status,result=self.request(self.base+'/suggestions','POST',{'work_id':work,'reason':'Vamos conhecer juntos'})
        self.assertEqual(status,200,result)
        return result['id'],work

    def finish_round(self):
        self.cookie=self.owner_cookie;self.request(self.base+f'/rounds/{self.round}/complete','PUT',{'completed':True})
        self.cookie=self.viewer_cookie;self.request(self.base+f'/rounds/{self.round}/complete','PUT',{'completed':True})

    def test_members_suggest_vote_change_and_withdraw_without_duplicate_votes(self):
        self.group();one,_=self.suggestion('Primeiro');two,_=self.suggestion('Segundo')
        self.assertEqual(self.request(self.base+'/vote','PUT',{'suggestion_id':one})[0],200)
        self.request(self.base+'/vote','PUT',{'suggestion_id':one})
        result=self.request(self.base+'/voting')[1];self.assertEqual(result['voted_count'],1);self.assertEqual(result['items'][0]['votes'],1)
        self.request(self.base+'/vote','PUT',{'suggestion_id':two,'user_id':self.owner['id']})
        result=self.request(self.base+'/voting')[1];self.assertEqual(result['winner_id'],two);self.assertEqual(result['voted_count'],1)
        self.request(self.base+'/vote','DELETE',{})
        self.assertEqual(self.request(self.base+'/voting')[1]['voted_count'],0)
        self.cookie=self.owner_cookie
        self.assertEqual(self.request(self.base+'/vote','PUT',{'suggestion_id':999})[0],400)
        self.assertEqual(self.request(self.base+'/suggestions/'+str(one),'DELETE',{})[0],200)
        self.assertEqual([i['id'] for i in self.request(self.base+'/voting')[1]['items']],[two])

    def test_tie_gates_and_winner_start_next_round_from_other_members_metadata(self):
        self.group();one,_=self.suggestion('Livro do membro',source='openlibrary',source_id='OL1',lists='LISTA PRIVADA',review='RESENHA PRIVADA')
        self.cookie=self.owner_cookie;two,other=self.suggestion('Outra sugestão')
        self.request(self.base+'/vote','PUT',{'suggestion_id':two})
        self.cookie=self.viewer_cookie;self.request(self.base+'/vote','PUT',{'suggestion_id':one})
        import clubs
        raw={'suggestion_id':one,'release_date':clubs.today()}
        self.assertEqual(self.request(self.base+'/voting/start','POST',raw)[0],403)
        self.cookie=self.owner_cookie
        self.assertEqual(self.request(self.base+'/voting/start','POST',raw)[0],400)
        self.finish_round();self.cookie=self.owner_cookie
        self.assertTrue(self.request(self.base+'/voting')[1]['tied'])
        self.assertEqual(self.request(self.base+'/voting/start','POST',raw)[0],400)
        self.assertEqual(self.request(self.base+'/rounds','POST',{'work_id':other,'release_date':clubs.today()})[0],400)
        self.request(self.base+'/vote','PUT',{'suggestion_id':one})
        self.assertEqual(self.request(self.base+'/voting/start','POST',dict(raw,suggestion_id=two))[0],400)
        status,result=self.request(self.base+'/voting/start','POST',raw);self.assertEqual(status,200,result)
        club=self.request(self.base)[1];self.assertEqual(len(club['rounds']),2);self.assertEqual(club['rounds'][0]['work']['title'],'Livro do membro')
        imported=next(w for w in self.request('/api/state')[1]['works'] if w['source_id']=='OL1')
        self.assertEqual(imported['lists'],'');self.assertEqual(imported['review'],'');self.assertEqual(imported['status'],'quero-assistir')
        voting=self.request(self.base+'/voting')[1];self.assertEqual(voting['items'],[]);self.assertEqual(voting['last_result']['title'],'Livro do membro');self.assertEqual(voting['last_result']['votes'],2)
        self.assertEqual(self.request(self.base+'/vote','PUT',{'suggestion_id':one})[0],400)

    def test_matching_suggestions_are_reused_and_personal_data_is_not_exposed(self):
        self.group();one,work=self.suggestion('Obra',source='catalog',source_id='1',review='PRIVADO',lists='LISTA PARTICULAR')
        result=self.request(self.base+'/suggestions','POST',{'work_id':work})[1]
        self.assertTrue(result['existing']);self.assertEqual(result['id'],one)
        self.cookie=self.owner_cookie
        mine=self.work(title='Título traduzido',kind='livro',source='catalog',source_id='1')
        result=self.request(self.base+'/suggestions','POST',{'work_id':mine})[1]
        self.assertEqual(result['id'],one)
        text=json.dumps(self.request(self.base+'/voting')[1]);self.assertNotIn('PRIVADO',text);self.assertNotIn('LISTA PARTICULAR',text);self.assertNotIn('source_id',text)

    def test_left_members_and_archived_clubs_cannot_vote_or_finalize(self):
        self.group();one,_=self.suggestion('Obra do membro')
        self.cookie=self.owner_cookie;two,_=self.suggestion('Obra do criador')
        self.cookie=self.viewer_cookie;self.request(self.base+'/vote','PUT',{'suggestion_id':two})
        self.cookie=self.owner_cookie;self.request(self.base+'/members','DELETE',{'code':self.person['profile_code']})
        result=self.request(self.base+'/voting')[1];self.assertEqual(result['voted_count'],0);self.assertEqual([i['id'] for i in result['items']],[two])
        self.cookie=self.viewer_cookie;self.assertEqual(self.request(self.base+'/voting')[0],403);self.assertEqual(self.request(self.base+'/vote','PUT',{'suggestion_id':two})[0],403)
        self.cookie=self.owner_cookie;self.request(self.base+'/archive','PUT',{})
        self.assertEqual(self.request(self.base+'/vote','PUT',{'suggestion_id':two})[0],400)
        self.assertEqual(self.request(self.base+'/suggestions','POST',{'work_id':self.original})[0],400)
        self.assertEqual(self.request(self.base+'/voting',authenticated=False)[0],401)
        self.assertEqual(self.request(self.base+'/vote','PUT',{'suggestion_id':two},headers={})[0],403)

    def test_concurrent_votes_count_once_and_concurrent_close_starts_one_round(self):
        self.group();one,_=self.suggestion('Obra');self.finish_round();self.cookie=self.owner_cookie
        cookie=self.cookie
        def send(spec):
            path,method,body=spec
            request=urllib.request.Request(self.url+path,method=method,data=json.dumps(body).encode(),headers={'Cookie':cookie,'X-Filmik':'1'})
            try:
                with urllib.request.urlopen(request) as response:return response.status,json.load(response)
            except urllib.error.HTTPError as error:
                value=(error.code,json.load(error));error.close();return value
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(send,[(self.base+'/vote','PUT',{'suggestion_id':one})]*2))
        self.assertEqual([r[0] for r in results],[200,200]);self.assertEqual(self.request(self.base+'/voting')[1]['items'][0]['votes'],1)
        import clubs
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(send,[(self.base+'/voting/start','POST',{'suggestion_id':one,'release_date':clubs.today()})]*2))
        self.assertEqual(sorted(r[0] for r in results),[200,400]);self.assertEqual(len(self.request(self.base)[1]['rounds']),2)

    def test_suggestion_limit_and_owner_cannot_finalize_without_votes(self):
        self.group()
        for index in range(5):self.suggestion('Obra '+str(index))
        sixth=self.work(title='Sexta',kind='album')
        self.assertEqual(self.request(self.base+'/suggestions','POST',{'work_id':sixth})[0],400)
        self.finish_round();self.cookie=self.owner_cookie
        import clubs
        self.assertEqual(self.request(self.base+'/voting/start','POST',{'suggestion_id':1,'release_date':clubs.today()})[0],400)

    def test_suggestion_cover_is_private_and_can_start_after_source_work_is_deleted(self):
        import base64
        self.group();encoded='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII='
        cover=self.request('/api/cover','POST',{'data':encoded})[1]['cover']
        one,work=self.suggestion('Capa sugerida',cover=cover)
        self.cookie=self.owner_cookie
        path=self.request(self.base+'/voting')[1]['items'][0]['cover']
        with urllib.request.urlopen(urllib.request.Request(self.url+path,headers={'Cookie':self.cookie})) as response:
            self.assertEqual(response.read(),base64.b64decode(encoded));self.assertEqual(response.headers['Cache-Control'],'no-store')
        self.assertEqual(self.request(path,authenticated=False)[0],401)
        self.cookie=self.viewer_cookie;self.request(f'/api/works/{work}','DELETE',{})
        self.finish_round();self.cookie=self.owner_cookie;self.request(self.base+'/vote','PUT',{'suggestion_id':one})
        import clubs
        result=self.request(self.base+'/voting/start','POST',{'suggestion_id':one,'release_date':clubs.today()})
        self.assertEqual(result[0],200,result)
        state=self.request('/api/state')[1]
        imported=next(w for w in state['works'] if w['title']=='Capa sugerida');self.assertEqual(imported['cover'],cover)
