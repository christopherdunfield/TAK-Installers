#!/usr/bin/env python3
"""Run the packaged ARM64 Node runtime under QEMU on an amd64 build workstation.

This checks runtime/launcher readiness and direct server startup, not Pi hardware,
the launcher's child-process handoff, real Docker, or a TAK deployment.
"""
import argparse
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import tempfile
import time
import urllib.error
import urllib.request


def smoke(deb, sysroot):
    with tempfile.TemporaryDirectory(prefix="tak arm runtime ") as temporary:
        directory = Path(temporary)
        package = directory / "package"
        subprocess.run(["dpkg-deb", "-x", str(deb), str(package)], check=True, timeout=60)
        lib = package / "usr/lib/tak-installer"
        target = json.loads((lib / "target.json").read_text())
        assert target["architecture"] == target["nodeArchitecture"] == "arm64"
        node = ["qemu-aarch64", "-L", str(sysroot), str(lib / "engine/node")]
        identity = json.loads(subprocess.check_output(node + ["-p", "JSON.stringify({arch:process.arch,platform:process.platform,version:process.version})"], text=True, timeout=30))
        assert identity == {"arch": "arm64", "platform": "linux", "version": "v" + target["nodeVersion"]}
        fake_bin = directory / "bin"
        fake_bin.mkdir()
        docker = fake_bin / "docker"
        docker.write_text('''#!/bin/sh
case "$1" in
  info) case "$3" in *OSType*) echo linux ;; *) echo '4|8589934592' ;; esac ;;
  version) echo 29.0.0 ;;
  compose) echo 2.40.0 ;;
  *) exit 9 ;;
esac
''')
        docker.chmod(0o755)
        ready = directory / "ready.json"
        environment = {**os.environ, "PATH": str(fake_bin) + ":" + os.environ["PATH"], "TAK_INSTALLER_NO_BROWSER": "1",
                       "TAK_INSTALLER_READY_FILE": str(ready), "TAK_INSTALLER_DATA_DIR": str(directory / "private-data")}
        checked = subprocess.check_output(node + [str(lib / "launcher.cjs"), "--check-only"], env=environment, text=True, timeout=30)
        assert "dependencies and Docker are ready" in checked
        with (directory / "server.log").open("w+") as log:
            process = subprocess.Popen(node + [str(lib / "app/dist/src/installer/server.js")], cwd=lib / "app",
                                       env=environment, stdout=log, stderr=log, start_new_session=True)
            try:
                deadline = time.monotonic() + 30
                while not ready.exists():
                    if process.poll() is not None or time.monotonic() > deadline:
                        log.seek(0)
                        raise AssertionError("Emulated ARM64 server did not start: " + log.read())
                    time.sleep(0.1)
                url = json.loads(ready.read_text())["url"]
                html = urllib.request.urlopen(url, timeout=10).read().decode()
                assert "const WINDOWS = false" in html
                token = json.loads(re.search(r"const TOKEN = (\"[^\"]+\");", html).group(1))
                try:
                    urllib.request.urlopen(url + "api/system", timeout=10)
                    raise AssertionError("An unauthorized API request was accepted")
                except urllib.error.HTTPError as error:
                    assert error.code == 403
                request = urllib.request.Request(url + "api/system", headers={"x-tak-installer-token": token})
                assert json.load(urllib.request.urlopen(request, timeout=15))["dockerReady"] is True
            finally:
                if process.poll() is None:
                    os.killpg(process.pid, signal.SIGTERM)
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        os.killpg(process.pid, signal.SIGKILL)
                        process.wait(timeout=10)
        print(json.dumps({"package": deb.name, "emulatedArmRuntime": "passed", "identity": identity,
                          "scope": "QEMU runtime, packaged launcher check-only, direct wizard server and token enforcement; Docker stubbed; Pi hardware and full launcher handoff not tested"}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("deb")
    parser.add_argument("--sysroot", default="/usr/aarch64-linux-gnu")
    args = parser.parse_args()
    smoke(Path(args.deb).resolve(), Path(args.sysroot))
