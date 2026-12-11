import json
import sqlite3
import unittest
import urllib.error
from unittest.mock import patch
import catalogs

ALBUM_ID='12345678-1234-1234-1234-123456789abc'


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.db.row_factory=sqlite3.Row
        self.db.execute('CREATE TABLE settings (key TEXT PRIMARY KEY,value TEXT)')
        catalogs._tokens.clear()

    def tearDown(self):
        self.db.close()

    def test_openlibrary_search_and_portuguese_edition_details(self):
        with patch.object(catalogs,'request_json',return_value={'docs':[{'key':'/works/OL123W','title':'Dom Quixote','author_name':['Cervantes'],'first_publish_year':1605,'cover_i':42}]}) as request:
            result=catalogs.search(self.db,'Dom Quixote','livro')[0]
            self.assertEqual((result['creator'],result['source_id']),('Cervantes','OL123W'))
            self.assertIn('lang=pt',request.call_args.args[0])
        responses=[{'description':{'value':'Sinopse'},'covers':[42]}, {'entries':[{'key':'/books/OL456M','languages':[{'key':'/languages/por'}],'publish_date':'1605','isbn_13':['9781234567890'],'number_of_pages':250,'publishers':['Editora'],'covers':[99]}]}]
        with patch.object(catalogs,'request_json',side_effect=responses):
            details=catalogs.details(self.db,'livro','OL123W')
            self.assertEqual((details['source_id'],details['total_pages'],details['year']),('OL456M',250,1605))
            self.assertIn('/99-L.jpg',details['remote_cover'])

    def test_igdb_credentials_are_in_post_body_and_token_is_cached(self):
        self.db.executemany('INSERT INTO settings VALUES (?,?)',[('igdb_client_id','client'),('igdb_client_secret','private-secret')])
        game={'id':12,'name':'Jogo','summary':'Resumo','cover':{'image_id':'co123'},'platforms':[{'name':'PC'}],'involved_companies':[{'developer':True,'company':{'name':'Studio'}}]}
        calls=[]
        def response(url,data=None,headers=None,service=None):
            calls.append((url,data,headers))
            return {'access_token':'token','expires_in':3600} if 'oauth2' in url else [game]
        with patch.object(catalogs,'request_json',side_effect=response):
            first=catalogs.search(self.db,'Jogo','jogo')[0]
            catalogs.details(self.db,'jogo','12')
        self.assertEqual(len([c for c in calls if 'oauth2' in c[0]]),1)
        self.assertNotIn('private-secret',calls[0][0])
        self.assertIn(b'client_secret=private-secret',calls[0][1])
        self.assertEqual((first['creator'],first['platform']),('Studio','PC'))
        self.assertIn('/co123.jpg',first['remote_cover'])

    def test_games_without_credentials_give_actionable_error(self):
        with self.assertRaisesRegex(ValueError,'Client ID'):
            catalogs.search(self.db,'Jogo','jogo')

    def test_music_album_tracks_durations_and_recording_link(self):
        album={'id':ALBUM_ID,'title':'Disco','artist-credit':[{'name':'Artista','joinphrase':' & '},{'name':'Outro'}], 'media':[{'track-count':2,'format':'CD','tracks':[{'number':'1','title':'Faixa 1','length':180000},{'number':'2','title':'Faixa 2','length':240000}]}]}
        with patch.object(catalogs,'request_json',return_value=album):
            result=catalogs.details(self.db,'album',ALBUM_ID)
        self.assertEqual((result['creator'],result['total_tracks'],result['duration_seconds']),('Artista & Outro',2,420))
        self.assertIn('Faixa 2',result['tracklist'])
        recording={'id':ALBUM_ID,'title':'Faixa 1','length':180000,'releases':[{'id':ALBUM_ID,'title':'Disco','date':'2020-01-01'}]}
        with patch.object(catalogs,'request_json',return_value=recording):
            result=catalogs.details(self.db,'musica',ALBUM_ID)
        self.assertEqual((result['album_title'],result['duration_seconds']),('Disco',180))
        self.assertIn('/release/'+ALBUM_ID,result['remote_cover'])

    def test_music_search_prioritizes_exact_title(self):
        with patch.object(catalogs,'request_json',return_value={'releases':[{'id':ALBUM_ID,'title':"Abbey's Road"},{'id':ALBUM_ID,'title':'Abbey Road'}]}) as request:
            result=catalogs.search(self.db,'Abbey Road','album')
            self.assertEqual(result[0]['title'],'Abbey Road')
            self.assertIn('release%3A',request.call_args.args[0])

    def test_invalid_identifiers_never_trigger_external_request(self):
        with patch.object(catalogs,'request_json') as request:
            for kind,source_id in [('livro','../../private'),('jogo','1; fields *;'),('album','not-a-uuid')]:
                with self.assertRaises(ValueError):
                    catalogs.details(self.db,kind,source_id)
            request.assert_not_called()

    def test_provider_failures_are_sanitized(self):
        error=urllib.error.HTTPError('https://id.twitch.tv/oauth2/token',401,'Unauthorized',{},None)
        with patch.object(catalogs.urllib.request,'urlopen',side_effect=error):
            with self.assertRaisesRegex(ValueError,'credenciais|Client ID|recusou') as captured:
                catalogs.request_json('https://id.twitch.tv/oauth2/token',b'client_secret=secret')
            self.assertNotIn('client_secret',str(captured.exception))
