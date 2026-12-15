import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import accounts
import connections
import server
import test_filmik as fixtures


class ProfileMigrationTests(unittest.TestCase):
    def test_existing_users_receive_unique_stable_codes_without_changing_accounts(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            with accounts.connect(root) as db:
                db.execute('CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT UNIQUE,display_name TEXT,password_hash TEXT,role TEXT,active INTEGER,legacy_library INTEGER)')
                db.executemany('INSERT INTO users VALUES (?,?,?,?,?,?,?)',[(1,'dono','Dono','hash-antigo','admin',1,1),(2,'amigo','Amigo','outro-hash','user',1,0)])
            accounts.init(root)
            with accounts.connect(root) as db:
                first=[dict(row) for row in db.execute('SELECT * FROM users ORDER BY id')]
                self.assertEqual(len({u['profile_code'] for u in first}),2)
                self.assertEqual(first[0]['password_hash'],'hash-antigo')
                self.assertEqual(first[0]['legacy_library'],1)
                self.assertEqual(accounts.library(root,first[1]),root/'libraries'/'2')
                for user in first:self.assertRegex(user['profile_code'],r'^[A-HJ-NP-Z2-9]{8}$')
            accounts.init(root)
            with accounts.connect(root) as db:
                self.assertEqual(first,[dict(row) for row in db.execute('SELECT * FROM users ORDER BY id')])
                db.execute("UPDATE users SET profile_code='AAAAAAAA' WHERE id=1")
                with patch.object(accounts.secrets,'choice',side_effect=['A']*8+['B']*8):
                    self.assertEqual(accounts.new_profile_code(db),'BBBBBBBB')


class ConnectionTests(unittest.TestCase):
    setUp=fixtures.FilmikTests.setUp
    tearDown=fixtures.FilmikTests.tearDown
    request=fixtures.FilmikTests.request
    work=fixtures.FilmikTests.work

    def friend(self, name='amigo'):
        status,user=self.request('/api/users','POST',{'username':name,'display_name':name,'password':'senha-amigo-teste'})
        self.assertEqual(status,200,user)
        return user

    def login(self, name):
        result=self.request('/api/auth/login','POST',{'username':name,'password':'senha-amigo-teste'},authenticated=False)
        self.assertEqual(result[0],200,result)
        return self.cookie

    def send(self, target):
        result=self.request('/api/connections/requests','POST',{'code':target['profile_code']})
        self.assertEqual(result[0],200,result)
        return result[1]['id']

    def state(self):
        status,result=self.request('/api/connections')
        self.assertEqual(status,200,result)
        return result

    def test_exact_code_search_only_exposes_name_and_code_and_requires_login(self):
        friend=self.friend();code=friend['profile_code']
        result=self.request('/api/profiles?code='+code[:4].lower()+'-'+code[4:].lower())
        self.assertEqual(result[0],200,result)
        self.assertEqual(set(result[1]['profile']),{'display_name','profile_code','avatar_url'})
        self.assertNotIn('username',json.dumps(result[1]))
        self.assertEqual(self.request('/api/profiles?code='+code[:4])[0],400)
        for route in ('/api/profiles?code='+code,'/api/connections','/api/connections/summary'):
            self.assertEqual(self.request(route,authenticated=False)[0],401)
        self.assertEqual(self.request('/api/connections/requests','POST',{'code':code},authenticated=False)[0],401)

    def test_acceptance_creates_friendship_for_both_accounts_without_merging_libraries(self):
        friend=self.friend();admin_cookie=self.cookie
        work_id=self.work(title='Obra privada do dono')
        request_id=self.send(friend)
        self.assertEqual(self.state()['following'],[])
        self.assertEqual(self.send(friend),request_id)
        self.login('amigo')
        incoming=self.state()
        self.assertEqual(len(incoming['incoming']),1)
        self.assertEqual(incoming['unread_count'],1)
        self.assertEqual(len(incoming['notifications']),1)
        owner=incoming['incoming'][0]['profile']
        self.assertEqual(self.request('/api/profiles?code='+owner['profile_code'])[1]['relationship'],'incoming')
        self.assertEqual(self.request('/api/connections/requests','POST',{'code':owner['profile_code']})[0],400)
        self.assertEqual(self.request('/api/connections/requests/'+str(request_id),'PUT',{'action':'accept'})[0],200)
        self.assertEqual(self.state()['friends'],[owner])
        self.assertEqual(self.request('/api/profiles?code='+owner['profile_code'])[1]['relationship'],'friend')
        self.assertEqual(self.state()['following'],[])
        self.assertEqual(len(self.state()['followers']),1)
        self.assertEqual(self.request('/api/state')[1]['works'],[])
        self.assertEqual(self.request('/api/works/'+str(work_id),'DELETE',{})[0],404)
        self.assertEqual(self.request('/api/settings')[0],403)
        self.assertEqual(self.request('/api/users')[0],403)
        self.cookie=admin_cookie
        state=self.state()
        self.assertEqual(state['following'],[{'display_name':friend['display_name'],'profile_code':friend['profile_code'],'avatar_url':''}])
        self.assertEqual(state['friends'],state['following'])
        self.assertEqual(self.request('/api/profiles?code='+friend['profile_code'])[1]['relationship'],'friend')
        self.assertEqual(state['unread_count'],1)
        self.assertEqual(state['notifications'][0]['kind'],'accepted')
        self.assertEqual(self.request('/api/connections/requests/'+str(request_id),'PUT',{'action':'accept'})[0],403)
        self.assertEqual(self.request('/api/state')[1]['works'][0]['title'],'Obra privada do dono')

    def test_only_recipient_can_accept_or_reject_and_only_sender_can_cancel(self):
        friend=self.friend();other=self.friend('terceiro');admin_cookie=self.cookie
        request_id=self.send(friend);path='/api/connections/requests/'+str(request_id)
        self.assertEqual(self.request(path,'PUT',{'action':'accept'})[0],403)
        self.login('terceiro')
        for action in ('accept','reject','cancel'):
            self.assertEqual(self.request(path,'PUT',{'action':action})[0],403)
        self.assertEqual(self.state()['incoming'],[])
        self.login('amigo')
        self.assertEqual(self.request(path,'PUT',{'action':'cancel'})[0],403)
        self.assertEqual(self.request(path,'PUT',{'action':'reject'})[0],200)
        self.assertEqual(self.request(path,'PUT',{'action':'accept'})[0],400)
        self.cookie=admin_cookie
        self.assertEqual(self.state()['following'],[])
        self.assertEqual(self.request('/api/connections/requests','POST',{'code':friend['profile_code']})[0],400)
        second=self.send(other)
        self.assertEqual(self.request('/api/connections/requests/'+str(second),'PUT',{'action':'cancel'})[0],200)
        self.assertEqual(self.state()['outgoing'],[])

    def test_read_notifications_is_scoped_to_current_account(self):
        a=self.friend();b=self.friend('terceiro');admin_cookie=self.cookie
        self.send(a);self.send(b)
        self.login('amigo')
        self.assertEqual(self.request('/api/connections/summary')[1]['unread_count'],1)
        self.assertEqual(self.request('/api/connections/notifications/read','POST',{})[0],200)
        self.assertEqual(self.state()['unread_count'],0)
        self.assertEqual(len(self.state()['incoming']),1)
        self.login('terceiro')
        self.assertEqual(self.state()['unread_count'],1)

    def test_self_requests_and_inactive_profiles_are_rejected(self):
        me=self.request('/api/auth/me')[1]['user'];friend=self.friend()
        self.assertEqual(self.request('/api/connections/requests','POST',{'code':me['profile_code']})[0],400)
        request_id=self.send(friend)
        self.request('/api/users/'+str(friend['id']),'PUT',{'active':False})
        self.assertEqual(self.request('/api/profiles?code='+friend['profile_code'])[0],400)
        self.assertEqual(self.request('/api/connections/requests','POST',{'code':friend['profile_code']})[0],400)
        self.assertEqual(self.state()['outgoing'],[])

    def test_unfollow_and_follower_revocation_do_not_approve_another_request(self):
        friend=self.friend();admin_cookie=self.cookie
        request_id=self.send(friend);friend_cookie=self.login('amigo')
        self.request('/api/connections/requests/'+str(request_id),'PUT',{'action':'accept'})
        admin_code=self.state()['followers'][0]['profile_code']
        self.request('/api/connections/followers','DELETE',{'code':admin_code})
        self.cookie=admin_cookie
        self.assertEqual(self.state()['following'],[])
        with accounts.connect(server.DATA) as db:db.execute('UPDATE follow_requests SET updated_at=0')
        request_id=self.send(friend);self.cookie=friend_cookie
        self.assertEqual(self.state()['following'],[])
        self.request('/api/connections/requests/'+str(request_id),'PUT',{'action':'accept'})
        self.cookie=admin_cookie
        self.request('/api/connections/following','DELETE',{'code':friend['profile_code']})
        self.assertEqual(self.state()['following'],[])

    def test_search_and_request_limits_are_enforced(self):
        friend=self.friend()
        for _ in range(60):self.assertEqual(self.request('/api/profiles?code='+friend['profile_code'])[0],200)
        self.assertEqual(self.request('/api/profiles?code='+friend['profile_code'])[0],429)
        for _ in range(20):self.assertEqual(self.request('/api/connections/requests','POST',{'code':'invalid'})[0],400)
        self.assertEqual(self.request('/api/connections/requests','POST',{'code':friend['profile_code']})[0],429)

    def test_sender_cannot_be_spoofed_and_third_party_cannot_remove_someone_elses_follow(self):
        friend=self.friend();other=self.friend('terceiro');admin_cookie=self.cookie
        result=self.request('/api/connections/requests','POST',{'code':friend['profile_code'],'sender_id':other['id'],'user_id':other['id']})
        self.assertEqual(result[0],200,result)
        request_id=result[1]['id']
        self.login('amigo')
        incoming=self.state()['incoming'][0]
        admin_code=incoming['profile']['profile_code']
        self.request('/api/connections/requests/'+str(request_id),'PUT',{'action':'accept'})
        self.login('terceiro')
        self.request('/api/connections/followers','DELETE',{'code':admin_code,'user_id':friend['id']})
        self.request('/api/connections/following','DELETE',{'code':friend['profile_code'],'user_id':1})
        self.cookie=admin_cookie
        self.assertEqual(len(self.state()['following']),1)
        self.assertEqual(self.request('/api/connections/requests','POST',{'code':friend['profile_code']},headers={})[0],403)

    def test_legacy_links_become_unique_friends_and_either_person_can_remove_both_directions(self):
        friend=self.friend();admin_cookie=self.cookie
        # Existing installations may have one or two directed rows for the same pair.
        with accounts.connect(server.DATA) as db:
            db.execute('INSERT INTO follows VALUES (1,?,0)',(friend['id'],))
            db.execute('INSERT INTO follows VALUES (?,1,0)',(friend['id'],))
            db.execute("INSERT INTO follow_requests(sender_id,recipient_id,status,created_at,updated_at) VALUES (?,1,'pending',0,0)",(friend['id'],))
        accounts.init(server.DATA)
        self.assertEqual(len(self.state()['friends']),1)
        self.assertEqual(self.state()['incoming'],[])
        self.login('amigo')
        self.assertEqual(len(self.state()['friends']),1)
        self.assertEqual(self.state()['outgoing'],[])
        self.request('/api/connections/friends','DELETE',{'code':self.state()['friends'][0]['profile_code']})
        self.assertEqual(self.state()['friends'],[])
        self.cookie=admin_cookie
        self.assertEqual(self.state()['friends'],[])
        self.assertEqual(self.request('/api/profiles/'+friend['profile_code'])[0],403)

    def test_crossed_legacy_requests_close_on_accept_and_cannot_restore_removed_friendship(self):
        friend=self.friend();admin_cookie=self.cookie
        first=self.send(friend)
        with accounts.connect(server.DATA) as db:
            reverse=db.execute("INSERT INTO follow_requests(sender_id,recipient_id,status,created_at,updated_at) VALUES (?,1,'pending',0,0)",(friend['id'],)).lastrowid
        self.login('amigo')
        self.request('/api/connections/requests/'+str(first),'PUT',{'action':'accept'})
        self.assertEqual(len(self.state()['friends']),1)
        self.assertEqual(self.state()['outgoing'],[])
        self.cookie=admin_cookie
        self.assertEqual(self.request('/api/connections/requests/'+str(reverse),'PUT',{'action':'accept'})[0],400)
        self.request('/api/connections/friends','DELETE',{'code':friend['profile_code']})
        self.assertEqual(self.request('/api/connections/requests/'+str(reverse),'PUT',{'action':'accept'})[0],400)
        self.assertEqual(self.state()['friends'],[])
