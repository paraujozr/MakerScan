"""MakerScan • aplicação local do balcão."""
import csv
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import sqlite3
import sys
import time
import webbrowser
from contextlib import closing
from datetime import datetime
from functools import partial
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Timer

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("MAKERSCAN_PORT", "4873"))
DEMO = "--demo" in sys.argv
DATA = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "MakerScan"
DB = DATA / ("demonstracao.db" if DEMO else "laboratorio.db")
SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, secret TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, operator TEXT, expires REAL);
CREATE TABLE IF NOT EXISTS students(rm TEXT PRIMARY KEY,name TEXT,course TEXT,year TEXT);
CREATE TABLE IF NOT EXISTS tools(id INTEGER PRIMARY KEY,name TEXT,asset TEXT UNIQUE,uid TEXT UNIQUE,category TEXT,location TEXT,condition TEXT,notes TEXT,photo TEXT,state TEXT);
CREATE TABLE IF NOT EXISTS loans(id INTEGER PRIMARY KEY,rm TEXT REFERENCES students,operator TEXT,started REAL,due REAL,flag INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS items(loan INTEGER REFERENCES loans,tool INTEGER REFERENCES tools,returned REAL,PRIMARY KEY(loan,tool));
CREATE UNIQUE INDEX IF NOT EXISTS active_tool ON items(tool) WHERE returned IS NULL;
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY,at REAL,operator TEXT,action TEXT,detail TEXT,loan INTEGER,tool INTEGER);
"""
def connect():
    db = sqlite3.connect(DB, timeout=8)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db

def rows(db, sql, args=()):
    return [dict(r) for r in db.execute(sql,args)]

def check(ok, message):
    if not ok:
        raise ValueError(message)

def field(p,key):
    v=str(p.get(key,"")).strip()
    check(0<len(v)<=250,"Confira o campo "+key+".")
    return v

def hashed(p,salt):
    return hashlib.pbkdf2_hmac("sha256",p.encode(),bytes.fromhex(salt),240000).hex()

def add_user(db,p,role):
    name=field(p,"usuario")
    pw=field(p,"senha")
    check(len(pw)>=8,"Use uma senha com pelo menos 8 caracteres.")
    salt=secrets.token_hex(16)
    db.execute("INSERT INTO users VALUES(?,?,?)",(name,salt+":"+hashed(pw,salt),role))
    return name

def log(db,user,action,detail,loan=None,tool=None):
    db.execute("INSERT INTO history VALUES(NULL,?,?,?,?,?,?)",(time.time(),user,action,detail,loan,tool))

def action(db,op,p,user,role):
    now=time.time()
    if op=="usuario":
        check(role=="admin","Acesso reservado à administração.")
        add_user(db,p,"operador")
        log(db,user,"Operador cadastrado",p["usuario"])
    elif op in ("ferramenta","alterar"):
        name=field(p,"nome")
        uid=field(p,"uid").upper()
        check(re.fullmatch(r"(?:[0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})",uid),"UID inválido.")
        photo=p.get("foto","")
        check(not photo or (len(photo)<1800000 and re.fullmatch(r"data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+",photo)),"Use uma foto JPG, PNG ou WebP de até 1 MB.")
        vals=(name,field(p,"patrimonio"),uid,p.get("categoria",""),p.get("local",""),p.get("condicao",""),p.get("obs",""),photo)
        if op=="ferramenta":
            tid=db.execute("INSERT INTO tools VALUES(NULL,?,?,?,?,?,?,?,?,'Disponível')",vals).lastrowid
        else:
            check(role=="admin","Apenas administradores podem corrigir cadastros.")
            tid=int(p["id"])
            state=p.get("estado")
            check(state in ("Disponível","Em manutenção","Extraviada"),"Situação inválida.")
            changed=db.execute("UPDATE tools SET name=?,asset=?,uid=?,category=?,location=?,condition=?,notes=?,photo=?,state=? WHERE id=? AND state NOT IN ('Emprestada','Baixada')",vals+(state,tid)).rowcount
            check(changed,"Ferramenta indisponível para edição.")
        log(db,user,"Cadastro" if op=="ferramenta" else "Correção",name+" · "+uid+" "+p.get("motivo",""),tool=tid)
    elif op=="baixar":
        check(role=="admin","Somente administradores podem dar baixa.")
        reason=field(p,"motivo")
        tid=int(p["id"])
        changed=db.execute("UPDATE tools SET state='Baixada' WHERE id=? AND state IN ('Disponível','Em manutenção','Extraviada')",(tid,)).rowcount
        check(changed,"Baixa indisponível. Confira se há um empréstimo aberto ou se o item já foi baixado.")
        log(db,user,"Baixa de inventário",reason,tool=tid)
    elif op=="emprestar":
        rm=field(p,"rm")
        db.execute("INSERT INTO students VALUES(?,?,?,?) ON CONFLICT(rm) DO NOTHING",(rm,field(p,"nome"),field(p,"curso"),field(p,"ano")))
        due=float(p["prazo"])
        check(due>now,"Selecione um prazo futuro.")
        lid=db.execute("INSERT INTO loans(rm,operator,started,due) VALUES(?,?,?,?)",(rm,user,now,due)).lastrowid
        ids=p["itens"]
        check(isinstance(ids,list) and ids and len(set(ids))==len(ids),"Confira os itens da retirada.")
        for tid in ids:
            check(db.execute("UPDATE tools SET state='Emprestada' WHERE id=? AND state='Disponível'",(tid,)).rowcount,"Uma ferramenta já está indisponível. Atualize a conferência.")
            db.execute("INSERT INTO items VALUES(?,?,NULL)",(lid,tid))
            log(db,user,"Retirada",rm,lid,tid)
    elif op=="devolver":
        lid=int(p["id"])
        check(db.execute("SELECT 1 FROM items WHERE loan=? AND returned IS NULL",(lid,)).fetchone(),"Empréstimo concluído.")
        check(p["itens"] or p.get("falta"),"Escaneie um item ou registre a falta.")
        for item in p["itens"]:
            tid=item["id"]
            check(db.execute("UPDATE items SET returned=? WHERE loan=? AND tool=? AND returned IS NULL",(now,lid,tid)).rowcount,"Item já devolvido ou de outro empréstimo.")
            state="Em manutenção" if item.get("avaria") else "Disponível"
            db.execute("UPDATE tools SET state=? WHERE id=?",(state,tid))
            log(db,user,"Devolução",state,lid,tid)
        if p.get("falta"):
            db.execute("UPDATE loans SET flag=1 WHERE id=?",(lid,))
            log(db,user,"Conferência com falta","Itens restantes sinalizados",lid)
    else:
        raise ValueError("Operação desconhecida.")

def snapshot(db):
    return {k:rows(db,"SELECT * FROM "+k) for k in ("tools","loans","items","students")}|{"history":rows(db,"SELECT h.*,s.name student,s.rm,t.name toolname,t.asset FROM history h LEFT JOIN loans l ON l.id=h.loan LEFT JOIN students s ON s.rm=l.rm LEFT JOIN tools t ON t.id=h.tool ORDER BY h.id DESC")}

class Handler(BaseHTTPRequestHandler):
    def send(self,code,data,kind="application/json",cookie=None):
        if kind=="application/json": data=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type",kind)
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Length",str(len(data)))
        if cookie:self.send_header("Set-Cookie",cookie)
        self.end_headers()
        self.wfile.write(data)

    def dispatch(self,post):
        host=f"127.0.0.1:{self.server.server_port}"
        if self.headers.get("Host")!=host or (post and self.headers.get("Origin")!="http://"+host):
            return self.send(403,{"error":"Origem inválida."})
        if not post and self.path in FILES:
            fn,mime=FILES[self.path]
            return self.send(200,(ROOT/"public"/fn).read_bytes(),mime)
        cookie=SimpleCookie(self.headers.get("Cookie",""))
        token=cookie["maker"].value if "maker" in cookie else ""
        with closing(connect()) as db, db:
            if post: db.execute("BEGIN IMMEDIATE")
            actor=db.execute("SELECT name,role FROM users JOIN sessions ON operator=name WHERE token=? AND expires>?",(token,time.time())).fetchone()
            first=not db.execute("SELECT 1 FROM users LIMIT 1").fetchone()
            if not post and self.path=="/status":
                return self.send(200,{"user":actor[0] if actor else None,"role":actor[1] if actor else None,"setup":first,"demo":DEMO})
            if post:
                size=int(self.headers.get("Content-Length",0))
                check(0<size<2000000,"Requisição muito grande.")
                p=json.loads(self.rfile.read(size))
                if self.path in ("/iniciar","/entrar"):
                    if self.path=="/iniciar":
                        check(first,"Administrador já cadastrado.")
                        name=add_user(db,p,"admin")
                    else:
                        name=field(p,"usuario")
                        row=db.execute("SELECT secret FROM users WHERE name=?",(name,)).fetchone()
                        check(row and hmac.compare_digest(row[0].split(":")[1],hashed(field(p,"senha"),row[0].split(":")[0])),"Usuário ou senha incorretos.")
                    token=secrets.token_urlsafe(32)
                    db.execute("INSERT INTO sessions VALUES(?,?,?)",(token,name,time.time()+36000))
                    db.commit()
                    return self.send(200,{},cookie="maker="+token+"; HttpOnly; SameSite=Strict; Path=/")
            if not actor:return self.send(401,{"error":"Entre para continuar."})
            if not post and self.path=="/dados":return self.send(200,snapshot(db))
            if post:
                if self.path=="/sair":db.execute("DELETE FROM sessions WHERE token=?",(token,))
                else:action(db,self.path.strip("/"),p,*actor)
                db.commit()
                return self.send(200,{})
            self.send(404,{"error":"Página desconhecida."})

    def run(self,post):
        try:self.dispatch(post)
        except sqlite3.IntegrityError:self.send(409,{"error":"Patrimônio, etiqueta ou usuário já cadastrado."})
        except (ValueError,KeyError,TypeError) as e:self.send(400,{"error":str(e)})
        except sqlite3.Error:self.send(503,{"error":"Falha no banco. Confira o registro antes de repetir."})
    def do_GET(self):self.run(False)
    def do_POST(self):self.run(True)

FILES={"/brand.svg":("brand.svg","image/svg+xml"),"/":("index.html","text/html; charset=utf-8"),"/app.js":("app.js","text/javascript; charset=utf-8"),"/style.css":("style.css","text/css; charset=utf-8"),"/logo.png":("logo.png","image/png"),"/icon.png":("icon.png","image/png"),"/favicon.svg":("favicon.svg","image/svg+xml"),"/makerscan.ico":("makerscan.ico","image/x-icon")}
def initialize():
    DATA.mkdir(parents=True,exist_ok=True)
    with closing(connect()) as db,db:
        db.executescript(SCHEMA)
        if DEMO and not db.execute("SELECT 1 FROM users").fetchone():
            add_user(db,{"usuario":"demo","senha":"makerscan-demo"},"admin")
            for i,n in enumerate(("Multímetro digital","Alicate universal","Paquímetro","Chave Phillips","Estação de solda","Parafusadeira")):
                action(db,"ferramenta",dict(nome=n,uid=f"04{i+1:012X}",patrimonio=f"MK-{i+1:03}",local="Bancada 01"),"demo","admin")
            action(db,"emprestar",dict(nome="Marina Costa",rm="DEMO01",curso="Mecatrônica",ano="2º ano",prazo=time.time()+7200,itens=[1,2]),"demo","admin")

if __name__=="__main__":
    initialize()
    port=PORT+int(DEMO)
    url=f"http://127.0.0.1:{port}"
    server=ThreadingHTTPServer(("127.0.0.1",port),Handler)
    print("MakerScan em "+url)
    if "--sem-navegador" not in sys.argv:Timer(.5,webbrowser.open,args=(url,)).start()
    server.serve_forever()

