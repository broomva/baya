"""Probe the real contract against invalid package manifests."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class PackageContract(unittest.TestCase):
    def test_publication_requires_boolean_guard(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for name in (".control/policy.yaml", ".github/workflows/check.yml"):
                (root / name).parent.mkdir(parents=True)
                shutil.copyfile(name, root / name)
            for value in ("false", "true", 1, False, None):
                with self.subTest(value=value):
                    (root / "package.json").write_text(json.dumps({"private": value}))
                    result = subprocess.run(
                        [sys.executable, "-I", Path("scripts/contracts.py").resolve()],
                        cwd=root, text=True, capture_output=True, timeout=10,
                    )
                    self.assertEqual(result.returncode, 1)
                    self.assertIn("Keep package publication disabled", result.stderr)


if __name__ == "__main__":
    unittest.main()
