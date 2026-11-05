#!/usr/bin/env python3
"""Build on a native Linux staging filesystem, including when called from Windows/WSL."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


stage, output = map(Path, sys.argv[1:])
with tempfile.TemporaryDirectory(prefix="tak-deb-build-") as temporary:
    package = Path(temporary) / "package"
    shutil.copytree(stage, package)
    for path in [package, *package.rglob("*")]:
        if path.is_symlink():
            raise ValueError("Symlinks are not allowed in the package payload")
        path.chmod(0o755 if path.is_dir() else 0o644)
    for relative in ["usr/bin/tak-installer", "usr/bin/tak-installer-setup", "usr/lib/tak-installer/engine/node"]:
        (package / relative).chmod(0o755)
    subprocess.run(["dpkg-deb", "--root-owner-group", "--build", "-Zxz", str(package), str(output)], check=True)
