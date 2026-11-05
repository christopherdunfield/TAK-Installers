#!/usr/bin/env python3
"""Native Ubuntu configuration and enrollment; secrets arrive only in the environment."""
import argparse
import os
from pathlib import Path
import re
import subprocess
import uuid
import xml.etree.ElementTree as ET
import zipfile


def required(name):
    value = os.environ.get(name, "")
    if not value.strip():
        raise ValueError(f"{name} was not supplied")
    return value


def configure(tak_root):
    example = Path(tak_root) / "CoreConfig.example.xml"
    # Preserve namespace names and comments from the supplied TAK configuration.
    for _, ns in ET.iterparse(example, events=["start-ns"]):
        ET.register_namespace(*ns)
    config = ET.parse(example, parser=ET.XMLParser(target=ET.TreeBuilder(insert_comments=True)))
    root = config.getroot()

    def local(element):
        return element.tag.rsplit("}", 1)[-1] if isinstance(element.tag, str) else ""

    def find(name, parent=None):
        found = next((e for e in (root.iter() if parent is None else parent) if local(e) == name), None)
        if found is None:
            raise ValueError(f"Required CoreConfig element is missing: {name}")
        return found

    find("connection", find("repository")).set("password", required("TAK_INSTALLER_DATABASE_PASSWORD"))
    tls = find("tls", find("security"))
    tls.attrib.update(keystoreFile="/opt/tak/certs/files/takserver.jks",
                      truststoreFile="/opt/tak/certs/files/truststore-root.jks",
                      keystorePass=required("TAK_INSTALLER_CERTIFICATE_PASSWORD"),
                      truststorePass=required("TAK_INSTALLER_CERTIFICATE_PASSWORD"))
    network = find("network")
    for name, port in [("stdssl", 8089), ("https", 8443), ("fed_https", 8444), ("cert_https", 8446)]:
        connector = next((e for e in network if e.get("_name") == name), None)
        if connector is None:
            raise ValueError(f"Required TAK connector is missing: {name}")
        connector.set("port", str(port))
    admin = next((e for e in network if e.get("_name") == "admin_https"), None)
    if admin is None:
        namespace = root.tag.split("}")[0] + "}" if "}" in root.tag else ""
        admin = ET.SubElement(network, namespace + "connector")
    admin.attrib.update(port="8451", clientAuth="true", _name="admin_https")
    config.write(Path(tak_root) / "CoreConfig.xml", encoding="utf-8", xml_declaration=True)
    os.chmod(Path(tak_root) / "CoreConfig.xml", 0o600)
    # Some ZIP creators discard Unix execute bits. TAK executes these scripts directly.
    for script in Path(tak_root).rglob("*.sh"):
        script.chmod(script.stat().st_mode | 0o100)
    print("Prepared TAK 5.7 CoreConfig.xml")


def validate_identity(path, password):
    environment = {**os.environ, "TAK_P12_CHECK_PASSWORD": password}
    for legacy in [[], ["-legacy"]]:
        result = subprocess.run(["openssl", "pkcs12", *legacy, "-in", str(path), "-passin",
                                 "env:TAK_P12_CHECK_PASSWORD", "-noout"],
                                env=environment, capture_output=True, timeout=30)
        if result.returncode == 0:
            return
    raise ValueError(f"The selected certificate password does not unlock {path.name}")


def xml_bytes(root):
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def enrollment(deployment, package, host, port, name):
    import json
    certificates = Path(package) / "tak" / "certs" / "files"
    artifacts = Path(deployment) / "artifacts"
    artifacts.mkdir(mode=0o700, exist_ok=True)
    users = json.loads(required("TAK_INSTALLER_USERS_JSON"))
    shared = required("TAK_CERT_PASSWORD")
    truststore = certificates / "truststore-root.p12"
    validate_identity(truststore, shared)
    resolved = []
    for user in users:
        if not isinstance(user, str) or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}", user):
            raise ValueError("Invalid certificate user")
        password = os.environ.get("TAK_USER_CERT_PASSWORD_" + re.sub(r"[^A-Z0-9]", "_", user.upper()), shared)
        validate_identity(certificates / f"{user}.p12", password)
        resolved.append((user, password))
    with zipfile.ZipFile(artifacts / "certs-files.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(certificates.rglob("*")):
            if path.is_symlink():
                raise ValueError("Certificate archive must not contain symbolic links")
            if path.is_file():
                archive.write(path, path.relative_to(certificates).as_posix())
    for user, password in resolved:
        preferences = ET.Element("preferences")
        streams = ET.SubElement(preferences, "preference", version="1", name="cot_streams")
        for key, value, kind in [
            ("count", "1", "Integer"), ("description0", name, "String"), ("enabled0", "true", "Boolean"),
            ("connectString0", f"{host}:{port}:ssl", "String"),
            ("caLocation0", "cert/truststore-root.p12", "String"), ("caPassword0", shared, "String"),
            ("clientPassword0", password, "String"), ("certificateLocation0", f"cert/{user}.p12", "String"),
        ]:
            ET.SubElement(streams, "entry", key=key, attrib={"class": "class java.lang." + kind}).text = value
        app = ET.SubElement(preferences, "preference", version="1", name="com.atakmap.app_preferences")
        ET.SubElement(app, "entry", key="displayServerConnectionWidget", attrib={"class": "class java.lang.Boolean"}).text = "true"
        manifest = ET.Element("MissionPackageManifest", version="2")
        configuration = ET.SubElement(manifest, "Configuration")
        for key, value in [("uid", str(uuid.uuid4())), ("name", f"{name}-{user}"), ("onReceiveDelete", "true")]:
            ET.SubElement(configuration, "Parameter", name=key, value=value)
        contents = ET.SubElement(manifest, "Contents")
        for filename in [f"{user}.pref", "truststore-root.p12", f"{user}.p12"]:
            ET.SubElement(contents, "Content", ignore="false", zipEntry=filename)
        with zipfile.ZipFile(artifacts / f"{name}-{user}-enrollment.zip", "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr(f"{user}.pref", xml_bytes(preferences))
            archive.writestr("MANIFEST/manifest.xml", xml_bytes(manifest))
            archive.write(truststore, "truststore-root.p12")
            archive.write(certificates / f"{user}.p12", f"{user}.p12")
    for path in artifacts.glob("*.zip"):
        path.chmod(0o600)
    print("Created private certificate archive and enrollment packages")


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    config = sub.add_parser("configure")
    config.add_argument("tak_root")
    enroll = sub.add_parser("enrollment")
    for argument in ["deployment", "package", "host", "port", "name"]:
        enroll.add_argument(argument)
    args = parser.parse_args()
    try:
        if args.command == "configure":
            configure(args.tak_root)
        else:
            enrollment(args.deployment, args.package, args.host, args.port, args.name)
    except Exception as error:
        # Never print XML, command output, environment values, or certificate contents.
        print(f"Linux {args.command} failed ({type(error).__name__}). Check the required input files and passwords.", file=__import__("sys").stderr)
        raise SystemExit(1)
