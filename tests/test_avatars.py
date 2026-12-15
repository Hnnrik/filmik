import base64
from pathlib import Path
import struct
import unittest
import urllib.request
import zlib
import avatars
import server
import test_filmik as fixtures


class AvatarTests(unittest.TestCase):
    setUp=fixtures.FilmikTests.setUp
    tearDown=fixtures.FilmikTests.tearDown
    request=fixtures.FilmikTests.request

    def photo(self, extra=False):
        data=(Path(server.ROOT)/'static/icons/icon-192.png').read_bytes()
        return data[:33]+avatars.chunk(b'tEXt',b'GPS\0metadados-privados')+data[33:] if extra else data

    def upload(self, data):
        return self.request('/api/account/avatar','POST',{'data':base64.b64encode(data).decode()})

    def test_upload_returns_photo_in_identity_search_and_friends_without_metadata(self):
        initial=self.request('/api/auth/me')[1]['user'];cookie=self.cookie
        status,result=self.upload(self.photo(extra=True));self.assertEqual(status,200,result)
        user=result['user'];self.assertEqual(user['profile_code'],initial['profile_code']);self.assertTrue(user['avatar_url'])
        self.assertNotIn('avatar_file',user);self.assertEqual(self.cookie,cookie)
        with urllib.request.urlopen(urllib.request.Request(self.url+user['avatar_url'],headers={'Cookie':cookie})) as response:
            data=response.read();self.assertTrue(data.startswith(b'\x89PNG'));self.assertNotIn(b'metadados-privados',data);self.assertEqual(response.headers['Cache-Control'],'no-store');self.assertEqual(response.headers.get_content_type(),'image/png')
        self.assertEqual(self.request('/api/avatars/'+user['profile_code'],authenticated=False)[0],401)
        self.request('/api/users','POST',{'username':'amigo','password':'senha-do-amigo-123'})
        self.request('/api/auth/login','POST',{'username':'amigo','password':'senha-do-amigo-123'},authenticated=False)
        found=self.request('/api/profiles?code='+user['profile_code'])[1]['profile'];self.assertEqual(found['avatar_url'],user['avatar_url'])
        self.assertEqual(self.request('/api/connections')[1]['profile']['avatar_url'],'')

    def test_only_owner_can_change_photo_and_removal_stops_serving_it(self):
        own=self.upload(self.photo())[1]['user'];owner_cookie=self.cookie
        self.request('/api/users','POST',{'username':'amigo','password':'senha-do-amigo-123'})
        self.request('/api/auth/login','POST',{'username':'amigo','password':'senha-do-amigo-123'},authenticated=False)
        self.assertEqual(self.request('/api/account/avatar','POST',{'data':base64.b64encode(self.photo()).decode(),'user_id':own['id']})[0],400)
        self.assertEqual(self.request('/api/account/avatar/'+own['profile_code'],'DELETE',{})[0],404)
        self.assertEqual(self.request('/api/account/avatar','POST',{'data':'test'},authenticated=False)[0],401)
        self.cookie=owner_cookie
        self.assertEqual(self.request('/api/account/avatar','DELETE',{},headers={})[0],403)
        self.assertEqual(self.request('/api/account/avatar','DELETE',{})[1]['user']['avatar_url'],'')
        self.assertEqual(self.request('/api/avatars/'+own['profile_code'])[0],404)
        self.assertEqual(list((server.DATA/'avatars').glob('*.png')),[])

    def test_shared_image_is_kept_while_another_account_uses_it(self):
        own=self.upload(self.photo())[1]['user'];owner_cookie=self.cookie
        self.request('/api/users','POST',{'username':'amigo','password':'senha-do-amigo-123'})
        self.request('/api/auth/login','POST',{'username':'amigo','password':'senha-do-amigo-123'},authenticated=False)
        friend=self.upload(self.photo())[1]['user'];friend_cookie=self.cookie
        self.cookie=owner_cookie;self.request('/api/account/avatar','DELETE',{})
        self.assertEqual(len(list((server.DATA/'avatars').glob('*.png'))),1)
        with urllib.request.urlopen(urllib.request.Request(self.url+friend['avatar_url'],headers={'Cookie':friend_cookie})) as response:self.assertEqual(response.status,200)
        self.cookie=friend_cookie;self.request('/api/account/avatar','DELETE',{})
        self.assertEqual(list((server.DATA/'avatars').glob('*.png')),[])

    def test_invalid_or_oversized_images_are_rejected(self):
        for data in (b'<svg onload="alert(1)"></svg>',b'\x89PNG\r\n\x1a\n',self.photo()+b'<script>extra</script>',b'x'*(2*1024*1024+1)):
            self.assertIn(self.upload(data)[0],(400,413))
        self.assertEqual(self.request('/api/account/avatar','POST',{'data':'invalid-base64!!!'})[0],400)
        self.assertEqual(self.request('/api/auth/me')[1]['user']['avatar_url'],'')


class PNGTests(unittest.TestCase):
    def test_dimensions_and_bounded_decompression(self):
        def png(width,pixels):
            return b'\x89PNG\r\n\x1a\n'+avatars.chunk(b'IHDR',struct.pack('!IIBBBBB',width,1,8,2,0,0,0))+avatars.chunk(b'IDAT',zlib.compress(pixels))+avatars.chunk(b'IEND',b'')
        self.assertTrue(avatars.canonical_png(png(1,b'\0\xff\0\0')))
        for data in (png(513,b'\0'*1540),png(1,b'x'*100000),png(1,b'\xff\0\0\0')):
            with self.assertRaises(ValueError):avatars.canonical_png(data)
