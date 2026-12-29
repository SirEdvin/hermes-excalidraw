"""A Git install has no build step. Check the same runtime the ZIP uses."""
import unittest
from pathlib import Path


class DistributionTest(unittest.TestCase):
    def test_git_runtime(self):
        for path in ('desktop/plugin.js', 'THIRD-PARTY-NOTICES.txt'):
            with self.subTest(path=path):
                self.assertTrue(Path(path).is_file(), path)
                self.assertGreater(Path(path).stat().st_size, 0)

    def test_shared_offline_page(self):
        bundle = Path('desktop/plugin.js').read_bytes()
        self.assertEqual(bundle.count(b'data:text/html;base64,'), 1)
        self.assertTrue(bundle.startswith(b'const GUEST = "data:text/html;base64,'))
