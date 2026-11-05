"""Linux runtime integration tests using temporary synthetic certificates only."""
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("linux_runtime", ROOT / "scripts" / "linux-runtime.py")
runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)
EXAMPLE = '''<Configuration xmlns="urn:tak:test"><!--keep--><network custom="keep">
<input _name="stdssl" port="1"/><connector _name="https" port="2"/>
<connector _name="fed_https" port="3"/><connector _name="cert_https" port="4"/>
</network><repository><connection url="jdbc:postgresql://tak-database/cot" password="example"/></repository>
<security><tls keystoreFile="example"/></security><unrelated custom="keep"/></Configuration>'''


class LinuxRuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="tak-linux-runtime-test-")
        self.root = Path(self.temporary.name)
        self.tak = self.root / "package" / "tak"
        self.tak.mkdir(parents=True)
        self.addCleanup(self.temporary.cleanup)

    def test_config_preserves_namespace_and_settings_and_internal_ports(self):
        (self.tak / "CoreConfig.example.xml").write_text(EXAMPLE)
        script = self.tak / "configure.sh"
        script.write_text("#!/bin/sh\n")
        script.chmod(0o600)
        with patch.dict(os.environ, TAK_INSTALLER_DATABASE_PASSWORD='synthetic-db<&"',
                        TAK_INSTALLER_CERTIFICATE_PASSWORD='synthetic-cert<&"'):
            runtime.configure(self.tak)
        active = self.tak / "CoreConfig.xml"
        tree = ET.parse(active)
        ns = {"t": "urn:tak:test"}
        self.assertEqual(tree.find(".//t:connection", ns).get("password"), 'synthetic-db<&"')
        self.assertEqual(tree.find(".//t:tls", ns).get("keystorePass"), 'synthetic-cert<&"')
        self.assertEqual(tree.find(".//t:connector[@_name='admin_https']", ns).get("port"), "8451")
        self.assertEqual(tree.find(".//t:input", ns).get("port"), "8089")
        self.assertEqual(tree.find(".//t:unrelated", ns).get("custom"), "keep")
        self.assertIn("<!--keep-->", active.read_text())
        self.assertEqual(active.stat().st_mode & 0o777, 0o600)
        self.assertTrue(script.stat().st_mode & 0o100)

    def test_missing_connector_does_not_write_active_config(self):
        (self.tak / "CoreConfig.example.xml").write_text(EXAMPLE.replace('_name="stdssl"', '_name="other"'))
        with patch.dict(os.environ, TAK_INSTALLER_DATABASE_PASSWORD="synthetic", TAK_INSTALLER_CERTIFICATE_PASSWORD="synthetic"):
            with self.assertRaisesRegex(ValueError, "connector"):
                runtime.configure(self.tak)
        self.assertFalse((self.tak / "CoreConfig.xml").exists())

    def identities(self):
        certs = self.tak / "certs" / "files"
        certs.mkdir(parents=True)
        def openssl(*args, password=None):
            result = subprocess.run(["openssl", *args], capture_output=True, env={**os.environ, "TEST_CERT_PASSWORD": password or ""})
            if result.returncode:
                raise RuntimeError("Synthetic certificate fixture generation failed")
        openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", str(certs / "ca-private.key"),
                "-out", str(certs / "ca.pem"), "-days", "1", "-subj", "/CN=TAK SYNTHETIC TEST CA")
        for name, password in [("truststore-root", 'shared-synthetic<&"'), ("testadmin", 'admin-synthetic<&"'), ("testuser", 'shared-synthetic<&"')]:
            openssl("pkcs12", "-export", "-inkey", str(certs / "ca-private.key"), "-in", str(certs / "ca.pem"),
                    "-out", str(certs / f"{name}.p12"), "-passout", "env:TEST_CERT_PASSWORD", password=password)
        return certs

    def environment(self):
        return patch.dict(os.environ, TAK_INSTALLER_USERS_JSON='["testadmin","testuser"]',
                          TAK_CERT_PASSWORD='shared-synthetic<&"', TAK_USER_CERT_PASSWORD_TESTADMIN='admin-synthetic<&"')

    def test_enrollment_separates_passwords_and_excludes_ca_private_key(self):
        self.identities()
        with self.environment():
            runtime.enrollment(self.root, self.tak.parent, "test.example", "28089", "tak-synthetic")
        for user, password in [("testadmin", 'admin-synthetic<&"'), ("testuser", 'shared-synthetic<&"')]:
            path = self.root / "artifacts" / f"tak-synthetic-{user}-enrollment.zip"
            with zipfile.ZipFile(path) as archive:
                self.assertEqual(set(archive.namelist()), {f"{user}.pref", f"{user}.p12", "truststore-root.p12", "MANIFEST/manifest.xml"})
                pref = ET.fromstring(archive.read(f"{user}.pref"))
                self.assertEqual(pref.find(".//entry[@key='clientPassword0']").text, password)
                self.assertEqual(pref.find(".//entry[@key='connectString0']").text, "test.example:28089:ssl")
                self.assertEqual(pref.find(".//entry[@key='caPassword0']").text, 'shared-synthetic<&"')
                ET.fromstring(archive.read("MANIFEST/manifest.xml"))
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        with zipfile.ZipFile(self.root / "artifacts" / "certs-files.zip") as archive:
            self.assertIn("ca-private.key", archive.namelist())

    def test_wrong_password_does_not_create_any_archives(self):
        self.identities()
        with self.environment(), patch.dict(os.environ, TAK_USER_CERT_PASSWORD_TESTADMIN="wrong-synthetic-password"):
            with self.assertRaisesRegex(ValueError, "does not unlock"):
                runtime.enrollment(self.root, self.tak.parent, "localhost", "8089", "tak-synthetic")
        self.assertEqual(list((self.root / "artifacts").glob("*.zip")), [])

    def test_cli_failure_does_not_print_passwords(self):
        self.identities()
        with self.environment():
            result = subprocess.run(["python3", str(ROOT / "scripts" / "linux-runtime.py"), "enrollment",
                                     str(self.root), str(self.tak.parent), "localhost", "8089", "tak-synthetic"],
                                    env={**os.environ, "TAK_USER_CERT_PASSWORD_TESTADMIN": "wrong-synthetic-password"}, capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn(b"wrong-synthetic-password", result.stderr)
        self.assertNotIn(b"shared-synthetic", result.stderr)


if __name__ == "__main__":
    unittest.main()
