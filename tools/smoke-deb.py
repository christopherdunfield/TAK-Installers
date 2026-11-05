#!/usr/bin/env python3
"""Extract and exercise the Debian payload without installing it or changing Docker."""
import json
import argparse
import os
from pathlib import Path
import re
import signal
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

EXAMPLE = '''<Configuration><network><input _name="stdssl"/><connector _name="https"/>
<connector _name="fed_https"/><connector _name="cert_https"/></network>
<repository><connection url="jdbc:postgresql://tak-database/cot"/></repository><security><tls/></security></Configuration>'''


def run(*args, **kwargs):
    return subprocess.check_output(args, text=True, timeout=60, **kwargs).strip()


def smoke(deb, metadata_only=False):
    assert os.getuid() != 0, "Run this smoke test as a normal Linux user"
    assert run("dpkg-deb", "-f", str(deb), "Package") == "tak-installer"
    architecture = run("dpkg-deb", "-f", str(deb), "Architecture")
    assert architecture in ["amd64", "arm64"]
    dependencies = run("dpkg-deb", "-f", str(deb), "Depends")
    for name in ["python3", "libarchive-tools", "docker.io | docker-ce", "docker-compose-v2", "docker-buildx"]:
        assert name in dependencies
    assert "powershell" not in dependencies and "nodejs" not in dependencies
    # Check the actual archive's ownership, modes, and private-artifact exclusions.
    with subprocess.Popen(["dpkg-deb", "--fsys-tarfile", str(deb)], stdout=subprocess.PIPE) as process:
        with tarfile.open(fileobj=process.stdout, mode="r|") as archive:
            files = []
            for member in archive:
                assert member.uid == member.gid == 0, member.name
                assert not member.issym() and not member.islnk(), member.name
                assert not re.search(r"(^|/)(runtime|installer-deployments|artifacts|dist/tests|node_modules/vitest)(/|$)|\.(p12|pfx|jks|key|pem|zip|rpm|deb)$", member.name), member.name
                assert not member.name.endswith(".ps1"), member.name
                if member.isfile():
                    files.append(member.name)
                if member.name.endswith(("/bin/tak-installer", "/bin/tak-installer-setup", "/engine/node")):
                    assert member.mode == 0o755, member.name
            assert any(name.endswith("/scripts/linux-runtime.py") for name in files)
            assert any(name.endswith("/yaml/LICENSE") for name in files)
            assert any(name.endswith("/zod/LICENSE") for name in files)
        assert process.wait(timeout=30) == 0
    with tempfile.TemporaryDirectory(prefix="tak deb smoke ") as temporary:
        directory = Path(temporary)
        extracted = directory / "extracted"
        run("dpkg-deb", "-x", str(deb), str(extracted))
        lib = extracted / "usr" / "lib" / "tak-installer"
        node = lib / "engine" / "node"
        target = json.loads((lib / "target.json").read_text())
        assert target["architecture"] == architecture
        assert target["nodeArchitecture"] == {"amd64": "x64", "arm64": "arm64"}[architecture]
        with node.open("rb") as binary:
            header = binary.read(20)
        assert header[:6] == b"\x7fELF\x02\x01", "Expected a 64-bit little-endian ELF runtime"
        assert int.from_bytes(header[18:20], "little") == {"amd64": 62, "arm64": 183}[architecture]
        if metadata_only:
            print(json.dumps({"package": deb.name, "architecture": architecture, "metadata": "passed", "payloadFiles": len(files),
                              "runtimeExecuted": False, "scope": "metadata, ELF architecture, root ownership, executable modes, licenses, private-artifact exclusions; runtime and Docker not executed"}))
            return
        assert run("dpkg", "--print-architecture") == architecture, "Run on matching hardware or use --metadata-only for a structural check"
        assert run(str(node), "--version") == "v" + target["nodeVersion"]
        assert "not found" not in run("ldd", str(node))
        fake_bin = directory / "test-bin"
        fake_bin.mkdir()
        docker = fake_bin / "docker"
        docker.write_text('''#!/bin/sh
case "$1" in
  info) case "$3" in *OSType*) echo linux ;; *) echo '8|17179869184' ;; esac ;;
  version) echo 29.0.0 ;;
  compose) case "$2" in version) echo 2.40.0 ;; *) echo synthetic-build-failure >&2; exit 42 ;; esac ;;
  *) exit 9 ;;
esac
''')
        docker.chmod(0o755)
        ready = directory / "ready.json"
        xdg = directory / "private-data"
        environment = {**os.environ, "PATH": str(fake_bin) + ":" + os.environ["PATH"], "XDG_DATA_HOME": str(xdg),
                       "TAK_INSTALLER_NO_BROWSER": "1", "TAK_INSTALLER_READY_FILE": str(ready)}
        assert "ready" in run(str(node), str(lib / "launcher.cjs"), "--check-only", env=environment)
        assert not xdg.exists(), "Check-only must not create application state"
        with (directory / "server.log").open("w+") as log:
            process = subprocess.Popen([str(node), str(lib / "launcher.cjs"), "--no-browser"], env=environment,
                                       stdout=log, stderr=log, start_new_session=True)
            try:
                deadline = time.monotonic() + 30
                while not ready.exists():
                    if process.poll() is not None or time.monotonic() > deadline:
                        log.seek(0)
                        raise AssertionError("Packaged launcher did not start: " + log.read())
                    time.sleep(0.1)
                url = json.loads(ready.read_text())["url"]
                html = urllib.request.urlopen(url, timeout=10).read().decode()
                token = json.loads(re.search(r"const TOKEN = (\"[^\"]+\");", html).group(1))
                assert "const WINDOWS = false" in html
                try:
                    urllib.request.urlopen(url + "api/recoveries", timeout=10)
                    raise AssertionError("An unauthorized API request was accepted")
                except urllib.error.HTTPError as error:
                    assert error.code == 403

                def api(path, payload=None):
                    request = urllib.request.Request(url + path, data=None if payload is None else json.dumps(payload).encode(),
                                                     headers={"x-tak-installer-token": token, "content-type": "application/json"})
                    return json.load(urllib.request.urlopen(request, timeout=10))

                assert api("api/recoveries") == []
                assert api("api/system")["dockerReady"] is True
                package = directory / "synthetic package.zip"
                with zipfile.ZipFile(package, "w") as archive:
                    archive.writestr("synthetic/tak/version.txt", "5.7-RELEASE-32")
                    for name in ["docker/Dockerfile.takserver", "docker/Dockerfile.takserver-db", "tak/CoreConfig.example.xml", "tak/certs/makeRootCa.sh", "tak/certs/makeCert.sh"]:
                        archive.writestr("synthetic/" + name, EXAMPLE if name.endswith(".xml") else "synthetic fixture")
                assert api("api/package/inspect", {"path": str(package)})["supported"] is True
                assert any(entry["name"] == package.name for entry in api("api/package/browse", {"path": str(directory)})["entries"])
                unsafe = directory / "unsafe.zip"
                with zipfile.ZipFile(unsafe, "w") as archive:
                    archive.writestr("../outside", "synthetic fixture")
                try:
                    api("api/package/inspect", {"path": str(unsafe)})
                    raise AssertionError("An unsafe package path was accepted")
                except urllib.error.HTTPError as error:
                    assert error.code == 400
                data = xdg / "tak-installer"
                assert data.is_dir() and data.stat().st_mode & 0o777 == 0o700
                assert not (lib / "app" / "runtime").exists()
                # Exercise the packaged Linux apply path through real ZIP extraction and
                # native configuration. The stub stops at the image build; no Docker changes.
                ports = []
                sockets = []
                for _ in range(5):
                    sock = socket.socket()
                    sock.bind(("127.0.0.1", 0))
                    ports.append(sock.getsockname()[1])
                    sockets.append(sock)
                for sock in sockets:
                    sock.close()
                deployment_name = f"tak-smoke-{process.pid}"
                payload = {"packagePath": str(package), "deploymentName": deployment_name, "serverIdentity": "localhost", "caName": "SYNTHETIC-CA",
                           "resources": {"takCpu": 4, "takMemoryGiB": 8, "databaseCpu": 2, "databaseMemoryGiB": 4, "storageGiB": 40},
                           "ports": dict(zip(["clientTls", "webtak", "federationHttps", "certificateEnrollment", "adminWeb"], ports)),
                           "sharedCertificatePassword": "synthetic-smoke-password", "users": [{"name": "testadmin", "administrator": True, "useSharedPassword": True}]}
                job_id = api("api/deploy", payload)["jobId"]
                deadline = time.monotonic() + 20
                while True:
                    job = api("api/jobs/" + job_id)
                    if job["state"] in ["failed", "succeeded"]:
                        break
                    assert time.monotonic() < deadline, "Linux configuration did not complete"
                    time.sleep(0.1)
                assert job["state"] == "failed" and job["failurePhase"] == "images", job
                assert "synthetic-build-failure" in job["error"]
                deployment = data / "installer-deployments" / deployment_name
                assert (deployment / "package" / "synthetic" / "tak" / "CoreConfig.xml").exists()
                assert deployment.stat().st_mode & 0o777 == 0o700
                assert "synthetic-smoke-password" not in json.dumps(api("api/jobs/" + job_id + "/diagnostics"))
                retry_id = api("api/deploy/resume", payload)["jobId"]
                deadline = time.monotonic() + 10
                while True:
                    retry = api("api/jobs/" + retry_id)
                    if retry["state"] == "failed":
                        break
                    assert time.monotonic() < deadline
                    time.sleep(0.1)
                assert retry["previousFailure"]["phase"] == "images"
                assert retry["retryCompletionAvailable"] is False
            finally:
                if process.poll() is None:
                    os.killpg(process.pid, signal.SIGTERM)
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        os.killpg(process.pid, signal.SIGKILL)
                        process.wait(timeout=10)
    print(json.dumps({"package": deb.name, "architecture": architecture, "smoke": "passed", "payloadFiles": len(files),
                      "scope": "metadata, ownership, dependencies, runtime, launcher, wizard, API token, XDG isolation, ZIP inspection, native configuration and failure recovery; Docker is stubbed"}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("deb")
    parser.add_argument("--metadata-only", action="store_true")
    args = parser.parse_args()
    smoke(Path(args.deb).resolve(), args.metadata_only)
