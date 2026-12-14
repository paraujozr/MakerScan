"""Acesso HTTPS ao banco do balcao pelo IP privado do laboratorio."""
import argparse
import ipaddress
import os
from pathlib import Path
import shutil
import sqlite3
import ssl
import subprocess
import tempfile
import threading
from datetime import date
from contextlib import closing

from server import DATA, DB, Handler, ThreadingHTTPServer, connect, initialize


def backup():
    folder = DATA / "backups"
    folder.mkdir(exist_ok=True)
    dest = folder / f"laboratorio-{date.today()}.db"
    if dest.exists():
        return
    with tempfile.NamedTemporaryFile(dir=folder, delete=False) as tmp:
        pending = Path(tmp.name)
    try:
        with closing(connect()) as src, closing(sqlite3.connect(pending)) as out:
            src.backup(out)
            if out.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise RuntimeError("Backup inconsistente")
        pending.replace(dest)
    finally:
        pending.unlink(missing_ok=True)


def tls(ip):
    folder = DATA / "tls"
    folder.mkdir(exist_ok=True)
    exe = shutil.which("openssl") or str(Path(os.environ["ProgramFiles"]) / "Git/usr/bin/openssl.exe")
    def run(*args):
        subprocess.run([exe, *args], cwd=folder, check=True)
    ca = folder / "MakerScan-Lab.crt"
    if not ca.exists() and not (folder / "ca.key").exists():
        run("req", "-x509", "-newkey", "rsa:3072", "-nodes", "-days", "3650",
            "-subj", "/CN=MakerScan Lab Local", "-addext", "basicConstraints=critical,CA:TRUE,pathlen:0",
            "-addext", "keyUsage=critical,keyCertSign,cRLSign", "-keyout", "ca.key", "-out", ca.name)
    key, cert = f"{ip}.key", f"{ip}.crt"
    if not (folder / cert).exists() or subprocess.run(
        [exe, "x509", "-checkend", "86400", "-noout", "-in", cert], cwd=folder).returncode:
        run("req", "-new", "-newkey", "rsa:2048", "-nodes", "-subj", f"/CN={ip}",
            "-keyout", key, "-out", "server.csr")
        (folder / "server.ext").write_text(f"subjectAltName=IP:{ip}\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n")
        run("x509", "-req", "-in", "server.csr", "-CA", ca.name, "-CAkey", "ca.key",
            "-CAcreateserial", "-days", "180", "-extfile", "server.ext", "-out", cert)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(folder / cert, folder / key)
    return ctx


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("ip", type=ipaddress.IPv4Address)
    ip = parser.parse_args().ip
    if not any(ip in ipaddress.ip_network(net) for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
        parser.error("Use o IPv4 privado do computador do balcao.")
    if not DB.is_file():
        parser.error("Abra primeiro o MakerScan no balcao.")
    with closing(connect()) as db:
        if not db.execute("SELECT 1 FROM users LIMIT 1").fetchone():
            parser.error("Cadastre o administrador no balcao.")
    ctx = tls(str(ip))
    backup()
    initialize()
    def schedule():
        while True:
            threading.Event().wait(3600)
            try:
                backup()
            except (OSError, sqlite3.Error, RuntimeError) as exc:
                print("Falha no backup:", exc, flush=True)
    with ThreadingHTTPServer((str(ip), 4874), Handler) as server:
        server.socket = ctx.wrap_socket(server.socket, server_side=True)
        threading.Thread(target=schedule, daemon=True).start()
        print(f"MakerScan na rede: https://{ip}:4874/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
