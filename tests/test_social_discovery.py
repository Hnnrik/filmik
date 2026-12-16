import json
import unittest
import test_feed as fixtures


class DiscoveryTests(unittest.TestCase):
    setUp=fixtures.FeedTests.setUp
    tearDown=fixtures.FeedTests.tearDown
    request=fixtures.FeedTests.request
    work=fixtures.FeedTests.work
    session=fixtures.FeedTests.session
    viewer=fixtures.FeedTests.viewer
    approve=fixtures.FeedTests.approve

    def send(self,work):
        self.cookie=self.owner_cookie
        result=self.request('/api/recommendations','POST',{'work_id':work,'code':self.person['profile_code']})
        self.assertEqual(result[0],200,result)
        self.cookie=self.viewer_cookie
        return result[1]['id']

    def response(self,record,**raw):
        return self.request('/api/recommendations/'+str(record)+'/respond','POST',raw)

    def test_graph_relations_matching_filters_limits_and_privacy(self):
        self.work(title='Queremos',kind='filme',source='tmdb',source_id='1',genres='Ação, Drama',lists='SEGREDO')
        seen=self.work(title='Vimos',kind='livro',source='openlibrary',source_id='2',genres='Drama')
        self.session(seen,status='concluido',comment='RESENHA PRIVADA')
        self.work(title='Só o amigo',kind='jogo',genres='Aventura')
        self.viewer();self.approve()
        self.work(title='Título traduzido',kind='filme',source='tmdb',source_id='1')
        mine=self.work(title='Mesmo livro',kind='livro',source='openlibrary',source_id='2')
        self.session(mine,status='concluido')
        self.session(mine,status='assistindo')  # A reread must not erase the previous completion.
        status,graph=self.request('/api/social/graph')
        self.assertEqual(status,200,graph)
        self.assertEqual({i['relation'] for i in graph['items']},{'want','seen','friend-want'})
        text=json.dumps(graph);self.assertNotIn('SEGREDO',text);self.assertNotIn('RESENHA PRIVADA',text);self.assertNotIn('source_id',text)
        status,result=self.request('/api/social/graph?relation=want&kind=filme&genre=A%C3%A7%C3%A3o&limit=1')
        self.assertEqual(status,200,result);self.assertEqual(len(result['items']),1)
        self.assertEqual(result['items'][0]['relation'],'want')
        self.assertTrue(self.request('/api/social/graph?limit=1')[1]['limited'])
        self.assertEqual(self.request('/api/social/graph?limit=999')[0],400)
        self.assertEqual(self.request('/api/social/graph',authenticated=False)[0],401)
        self.request('/api/connections/friends','DELETE',{'code':self.owner['profile_code']})
        self.assertEqual(self.request('/api/social/graph')[1]['items'],[])

    def test_graph_manual_year_and_conflicting_catalog_ids(self):
        self.work(title='Manual',kind='filme',year=2020)
        self.work(title='Ambíguo',kind='filme')
        self.work(title='Diferente',kind='filme',year=2021,source='tmdb',source_id='A')
        self.viewer();self.approve()
        self.work(title='MANUAL',kind='filme',year=2020,source='tmdb',source_id='B')
        self.work(title='Ambíguo',kind='filme')
        self.work(title='Diferente',kind='filme',year=2021,source='tmdb',source_id='C')
        result=self.request('/api/social/graph')[1]
        self.assertEqual([i['work']['title'] for i in result['items'] if i['relation']=='want'],['Manual'])

    def test_recommendation_requires_friendship_and_owned_work(self):
        work=self.work(title='Obra',kind='album')
        self.viewer()
        self.cookie=self.owner_cookie
        self.assertEqual(self.request('/api/recommendations','POST',{'work_id':work,'code':self.person['profile_code']})[0],403)
        self.approve()
        self.assertEqual(self.request('/api/recommendations','POST',{'work_id':work,'code':self.owner['profile_code']})[0],400)
        record=self.send(work)
        self.assertEqual(len(self.request('/api/recommendations')[1]['items']),1)
        self.assertEqual(self.request('/api/recommendations')[1]['pending_count'],1)
        self.assertEqual(self.request('/api/recommendations/summary')[1],{'pending_count':1})
        self.assertEqual(self.send(work),record)
        self.cookie=self.owner_cookie
        self.assertEqual(self.response(record,action='decline',reason='x')[0],403)
        self.assertEqual(self.request('/api/recommendations')[1]['items'],[])
        self.assertEqual(len(self.request('/api/recommendations?sent=1')[1]['items']),1)
        self.assertEqual(self.request('/api/recommendations','POST',{'work_id':999,'code':self.person['profile_code']})[0],400)
        self.assertEqual(self.request('/api/recommendations',authenticated=False)[0],401)

    def test_accept_imports_metadata_only_and_retry_does_not_duplicate(self):
        work=self.work(title='Livro',kind='livro',source='openlibrary',source_id='OL1',genres='Mistério',lists='Lista privada',review='Resenha privada',rating=10)
        self.session(work,status='concluido',comment='Sessão privada')
        self.viewer();self.approve();record=self.send(work)
        listing=json.dumps(self.request('/api/recommendations')[1]);self.assertNotIn('Lista privada',listing);self.assertNotIn('Resenha privada',listing);self.assertNotIn('Sessão privada',listing)
        status,result=self.response(record,action='want');self.assertEqual(status,200,result)
        state=self.request('/api/state')[1];self.assertEqual(len(state['works']),1);self.assertEqual(state['sessions'],[])
        item=state['works'][0];self.assertEqual(item['status'],'quero-assistir');self.assertEqual(item['lists'],'');self.assertIsNone(item['rating']);self.assertEqual(item['source_id'],'OL1')
        self.response(record,action='want');self.assertEqual(len(self.request('/api/state')[1]['works']),1)
        self.assertEqual(self.request('/api/recommendations')[1]['pending_count'],0)

    def test_seen_opens_pending_session_then_records_response_on_save(self):
        work=self.work(title='Álbum manual',kind='album',total_tracks=10)
        self.viewer();self.approve();record=self.send(work)
        status,result=self.response(record,action='seen');self.assertEqual(status,200,result);self.assertEqual(result['status'],'pending-session')
        imported=result['work_id']
        self.assertEqual(self.response(record,action='seen')[1]['work_id'],imported)
        self.assertEqual(len(self.request('/api/state')[1]['works']),1)
        self.assertEqual(self.request('/api/recommendations')[1]['items'][0]['status'],'pending')
        wrong=self.work(title='Outra obra',kind='filme')
        self.assertEqual(self.session(wrong,status='concluido',recommendation_id=record)[0],400)
        self.assertEqual(self.session(imported,status='concluido',rating=4,comment='Gostei',recommendation_id=record)[0],200)
        self.assertEqual(self.request('/api/recommendations')[1]['items'][0]['status'],'seen')
        state=self.request('/api/state')[1];self.assertEqual(next(w for w in state['works'] if w['id']==imported)['status'],'concluido');self.assertEqual(state['sessions'][0]['rating'],4)

    def test_decline_requires_reason_and_is_visible_only_to_participants(self):
        work=self.work(title='Jogo',kind='jogo');self.viewer();self.approve();record=self.send(work)
        self.assertEqual(self.response(record,action='decline',reason=' ')[0],400)
        self.assertEqual(self.response(record,action='decline',reason='x'*1001)[0],400)
        self.assertEqual(self.response(record,action='decline',reason='Não gostei do estilo')[0],200)
        self.assertEqual(self.request('/api/state')[1]['works'],[])
        self.cookie=self.owner_cookie
        self.assertEqual(self.request('/api/recommendations?sent=1')[1]['items'][0]['reason'],'Não gostei do estilo')
        self.request('/api/connections/friends','DELETE',{'code':self.person['profile_code']})
        self.assertEqual(self.request('/api/recommendations?sent=1')[1]['items'],[])
        self.cookie=self.viewer_cookie
        self.assertEqual(self.request('/api/recommendations')[1]['pending_count'],0)
        self.assertEqual(self.response(record,action='want')[0],403)

    def test_existing_library_work_keeps_sessions_status_and_private_lists(self):
        work=self.work(title='Filme',kind='filme',source='tmdb',source_id='12')
        self.viewer();self.approve()
        mine=self.work(title='Filme meu',kind='filme',source='tmdb',source_id='12',lists='Minhas listas')
        self.session(mine,status='concluido',rating=5)
        record=self.send(work)
        result=self.response(record,action='want')[1];self.assertEqual(result['work_id'],mine)
        state=self.request('/api/state')[1];self.assertEqual(len(state['works']),1);self.assertEqual(len(state['sessions']),1)
        self.assertEqual(state['works'][0]['status'],'concluido');self.assertEqual(state['works'][0]['lists'],'Minhas listas')

    def test_all_media_types_can_be_recommended_and_imported(self):
        kinds=('filme','serie','anime','livro','jogo','musica','album')
        works=[self.work(title=kind,kind=kind,year=2020,source='catalog',source_id=kind) for kind in kinds]
        self.viewer();self.approve()
        for work in works:
            record=self.send(work)
            self.assertEqual(self.response(record,action='want')[0],200)
        self.assertEqual({w['kind'] for w in self.request('/api/state')[1]['works']},set(kinds))

    def test_recommendation_pagination_and_failed_session_leave_pending(self):
        work=self.work(title='Filme',kind='filme',source='tmdb',source_id='44')
        self.viewer();self.approve();record=self.send(work)
        imported=self.response(record,action='seen')[1]['work_id']
        self.assertEqual(self.session(imported,status='concluido',rating=99,recommendation_id=record)[0],400)
        self.assertEqual(self.request('/api/recommendations')[1]['items'][0]['status'],'pending')
        import accounts,server
        with accounts.connect(server.DATA) as db:
            original=db.execute('SELECT * FROM direct_recommendations WHERE id=?',(record,)).fetchone()
            for index in range(34):
                db.execute('INSERT INTO direct_recommendations(sender_id,recipient_id,sender_work_id,work_json,created_at) VALUES (?,?,?,?,?)',(self.owner['id'],self.person['id'],work,original['work_json'],index))
        first=self.request('/api/recommendations')[1]
        second=self.request('/api/recommendations?before='+str(first['next_before']))[1]
        self.assertEqual(len(first['items']),30);self.assertEqual(len(second['items']),5)
        self.assertFalse({r['id'] for r in first['items']} & {r['id'] for r in second['items']})
        self.assertEqual(self.request('/api/recommendations?before=999999999999999999999')[0],400)
