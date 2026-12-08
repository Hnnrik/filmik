import tempfile
import unittest
from pathlib import Path
from prepare_umbrel import prepare


class UmbrelTests(unittest.TestCase):
    def test_store_manifest_proxy_and_persistent_data(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            prepare('https://github.com/example/filmik-apps', 'ghcr.io/example/filmik:0.1.0', root)
            app=root/'filmik-biblioteca'
            self.assertIn('id: filmik', (root/'umbrel-app-store.yml').read_text(encoding='utf-8'))
            compose=(app/'docker-compose.yml').read_text(encoding='utf-8')
            self.assertIn('APP_HOST: filmik-biblioteca_server_1', compose)
            self.assertIn('${APP_DATA_DIR}/data:/data', compose)
            self.assertNotIn('ports:', compose)
            manifest=(app/'umbrel-app.yml').read_text(encoding='utf-8')
            self.assertIn('id: filmik-biblioteca', manifest)
            self.assertIn('raw.githubusercontent.com/example/filmik-apps/main/filmik-biblioteca/icon.svg', manifest)
            self.assertTrue((app/'icon.svg').exists())

    def test_reject_invalid_image_or_repository(self):
        with tempfile.TemporaryDirectory() as directory:
            for repo,image in [('https://other.com/apps','ghcr.io/example/filmik:0.1.0'),('https://github.com/example/apps','image-without-version')]:
                with self.assertRaises(ValueError):
                    prepare(repo,image,Path(directory))
