import contextlib
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch, Mock
import migrate_umbrel as migration


class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.source = self.root / 'original'
        self.source.mkdir()
        self.target = self.root / 'independente'
        self.database(self.source / 'filmik.sqlite3', 'catalogo-original')

    def database(self, path, value):
        path.parent.mkdir(parents=True, exist_ok=True)
        with contextlib.closing(sqlite3.connect(path)) as db:
            with db:
                db.execute('CREATE TABLE records (value TEXT)')
                db.execute('INSERT INTO records VALUES (?)', (value,))

    def test_copy_preserves_all_accounts_private_libraries_covers_and_original(self):
        self.database(self.source / 'accounts.sqlite3', 'hash-da-conta')
        self.database(self.source / 'libraries' / '2' / 'filmik.sqlite3', 'biblioteca-do-amigo')
        (self.source / 'covers').mkdir()
        (self.source / 'covers' / 'capa.png').write_bytes(b'capa-teste')
        before = {str(p.relative_to(self.source)): p.read_bytes() for p in self.source.rglob('*') if p.is_file()}
        with patch.object(migration.os, 'chown', create=True):
            migration.copy_data(self.source, self.target)
        after = {str(p.relative_to(self.source)): p.read_bytes() for p in self.source.rglob('*') if p.is_file()}
        copied = {str(p.relative_to(self.target)): p.read_bytes() for p in self.target.rglob('*') if p.is_file()}
        self.assertEqual(before, after)
        self.assertEqual(before, copied)
        migration.check_databases(self.target)

    def test_refuses_existing_target_and_overlapping_paths(self):
        self.target.mkdir()
        for target in (self.target, self.source, self.source / 'data', self.root):
            with self.assertRaises(ValueError):
                migration.validate(self.source, target)

    def test_invalid_source_and_corrupted_account_database_are_rejected(self):
        with self.assertRaises(ValueError):
            migration.validate(self.root / 'missing', self.target)
        (self.source / 'accounts.sqlite3').write_bytes(b'not a database')
        with self.assertRaises(sqlite3.Error):
            migration.copy_data(self.source, self.target)
        self.assertTrue((self.source / 'accounts.sqlite3').exists())
        self.assertTrue(self.target.exists())
        with self.assertRaises(ValueError):
            migration.copy_data(self.source, self.target)

    def test_source_container_mount_is_discovered_without_shell_or_environment_output(self):
        result=Mock(stdout=json.dumps([{'Mounts':[{'Destination':'/data','Source':str(self.source)}], 'State':{'Running':False}}]))
        with patch.object(migration.subprocess,'run',return_value=result) as run:
            source,running=migration.source_info('filmik-biblioteca_server_1')
        self.assertEqual(source,self.source.resolve())
        self.assertFalse(running)
        self.assertEqual(run.call_args.args[0],['docker','inspect','filmik-biblioteca_server_1'])
        self.assertNotIn('shell',run.call_args.kwargs)

    def test_simulation_does_not_copy_or_stop_running_container(self):
        with patch('sys.argv',['migrate_umbrel.py','--destination',str(self.target)]), patch.object(migration,'source_info',return_value=(self.source,True)), patch.object(migration,'copy_data') as copy, contextlib.redirect_stdout(io.StringIO()):
            migration.main()
        copy.assert_not_called()
        self.assertFalse(self.target.exists())

    def test_copy_refuses_running_container(self):
        with patch('sys.argv',['migrate_umbrel.py','--destination',str(self.target),'--copy']), patch.object(migration,'source_info',return_value=(self.source,True)), patch.object(migration,'copy_data') as copy, contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(ValueError,'Pare o Intencine'):
                migration.main()
        copy.assert_not_called()

    def test_source_restart_during_preflight_prevents_copy(self):
        with patch('sys.argv',['migrate_umbrel.py','--destination',str(self.target),'--copy']), patch.object(migration,'source_info',side_effect=[(self.source,False),(self.source,True)]), patch.object(migration,'ensure_copy_permissions'), patch.object(migration,'copy_data') as copy, contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(ValueError,'estado da origem mudou'):
                migration.main()
        copy.assert_not_called()

    def test_source_restart_during_copy_is_reported_before_starting_target(self):
        with patch('sys.argv',['migrate_umbrel.py','--destination',str(self.target),'--copy']), patch.object(migration,'source_info',side_effect=[(self.source,False),(self.source,False),(self.source,True)]), patch.object(migration,'ensure_copy_permissions'), patch.object(migration,'copy_data') as copy, contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(ValueError,'Não inicie o destino'):
                migration.main()
        copy.assert_called_once()
