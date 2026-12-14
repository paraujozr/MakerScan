"""MakerScan • aplicação local do balcão."""
import base64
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
DATA = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "MakerScan"
DB = DATA / "laboratorio.db"
SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, secret TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, operator TEXT, expires REAL);
CREATE TABLE IF NOT EXISTS students(rm TEXT PRIMARY KEY,name TEXT,course TEXT,year TEXT);
CREATE TABLE IF NOT EXISTS tools(id INTEGER PRIMARY KEY,name TEXT,asset TEXT UNIQUE,uid TEXT UNIQUE,category TEXT,location TEXT,condition TEXT,notes TEXT,photo TEXT,state TEXT);
CREATE TABLE IF NOT EXISTS loans(id INTEGER PRIMARY KEY,rm TEXT REFERENCES students,operator TEXT,started REAL,due REAL,flag INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS items(loan INTEGER REFERENCES loans,tool INTEGER REFERENCES tools,returned REAL,PRIMARY KEY(loan,tool));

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
    return db.execute("INSERT INTO history VALUES(NULL,?,?,?,?,?,?)",(time.time(),user,action,detail,loan,tool)).lastrowid

def quantity(value, minimum=1):
    check(type(value) is int and minimum <= value <= 1000000, "Quantidade inválida.")
    return value

def stock(db, tid):
    t = db.execute("SELECT * FROM tools WHERE id=?", (tid,)).fetchone()
    check(t, "Código sem cadastro.")
    borrowed = db.execute("SELECT COALESCE(SUM(qty-received),0) FROM items WHERE tool=? AND returned IS NULL", (tid,)).fetchone()[0]
    return t, borrowed

def action(db,op,p,user,role):
    now=time.time()
    if op=="usuario":
        check(role=="admin","Acesso reservado à administração.")
        add_user(db,p,"operador")
        log(db,user,"Operador cadastrado",p["usuario"])
    elif op in ("ferramenta","alterar"):
        name=field(p,"nome")
        uid=field(p,"uid").upper()
        check(uid.isprintable() and len(uid)<=128, "Código inválido.")
        photo=p.get("foto","")
        check(not photo or (len(photo)<1800000 and re.fullmatch(r"data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+",photo)),"Use uma foto JPG, PNG ou WebP de até 1 MB.")
        vals=(name,field(p,"patrimonio"),uid,p.get("categoria",""),p.get("local",""),p.get("condicao",""),p.get("obs",""),photo)
        if op=="ferramenta":
            mode = p.get("mode", "individual")
            total = quantity(p.get("total", 1))
            check(mode=="quantity" or (mode=="individual" and total==1), "Confira o tipo de controle.")
            tid=db.execute("INSERT INTO tools(name,asset,uid,category,location,condition,notes,photo,state,mode,total) VALUES(?,?,?,?,?,?,?,?,'Disponível',?,?)",vals+(mode,total)).lastrowid
        else:
            check(role=="admin","Apenas administradores podem corrigir cadastros.")
            tid=int(p["id"])
            t, borrowed = stock(db, tid)
            check(not borrowed and t["state"]!="Baixada", "Cadastro indisponível para edição.")
            state=p.get("estado")
            check(p.get("anterior",t["total"])==t["total"], "O estoque mudou. Reabra o cadastro.")
            mode = p.get("mode",t["mode"])
            check(mode in ("individual","quantity"), "Controle inválido.")
            check(t["mode"]==mode or mode=="quantity", "Controle inválido.")
            if mode=="quantity":
                check(t["state"]!="Extraviada", "Regularize o extravio antes de converter.")
                total = quantity(p.get("total", t["total"]), 0 if not t["total"] else 1)
                damaged = quantity(p.get("damaged", t["damaged"]), 0)
                check(damaged<=total, "Avarias acima do total.")
                if not total:
                    state = "Sem estoque"
                elif t["state"]=="A conferir" and state=="A conferir":
                    state = "A conferir"
                else:
                    state = "Em manutenção" if damaged==total else "Disponível"
            else:
                check(p.get("total",1)==1, "Confira o tipo de controle.")
                total, damaged = 1, int(state=="Em manutenção")
            db.execute("UPDATE tools SET mode=?, total=?, damaged=? WHERE id=?", (mode,total,damaged,tid))
            check(state in ("Disponível","Em manutenção","Extraviada","A conferir","Sem estoque"),"Situação inválida.")
            changed=db.execute("UPDATE tools SET name=?,asset=?,uid=?,category=?,location=?,condition=?,notes=?,photo=?,state=? WHERE id=? AND state NOT IN ('Emprestada','Baixada')",vals+(state,tid)).rowcount
            check(changed,"Ferramenta indisponível para edição.")
        if "unidade" in p:
            unit=str(p["unidade"]).strip()
            check(len(unit)<=32,"Unidade inválida.")
            db.execute("UPDATE tools SET unit=? WHERE id=?",(unit,tid))
        log(db,user,"Cadastro" if op=="ferramenta" else "Correção",name+" · "+uid+" "+p.get("motivo",""),tool=tid)
    elif op=="ajustar":
        check(role=="admin","Apenas administradores podem ajustar o estoque.")
        tid=int(p["id"])
        t, borrowed=stock(db,tid)
        total=quantity(p["total"])
        reason=field(p,"motivo")
        check(t["state"] not in ("Baixada","Extraviada","A conferir"),"Item indisponível.")
        check(t["total"]==p["anterior"], "O estoque mudou. Reabra o ajuste.")
        reserved=borrowed+t["damaged"]
        check(total>=reserved,"Total abaixo das unidades emprestadas e avariadas.")
        state="Disponível" if total>reserved else ("Emprestada" if borrowed else "Em manutenção")
        mode="quantity" if total>1 else t["mode"]
        db.execute("UPDATE tools SET mode=?,total=?,state=? WHERE id=?",(mode,total,state,tid))
        log(db,user,"Ajuste de estoque",f"{t['total']} → {total} · {reason}",tool=tid)
    elif op=="baixar":
        check(role=="admin","Somente administradores podem dar baixa.")
        reason=field(p,"motivo")
        tid=int(p["id"])
        check(not stock(db, tid)[1], "Há unidades emprestadas.")
        changed=db.execute("UPDATE tools SET state='Baixada' WHERE id=? AND state IN ('Disponível','Em manutenção','Extraviada','A conferir','Sem estoque')",(tid,)).rowcount
        check(changed,"Baixa indisponível. Confira se há um empréstimo aberto ou se o item já foi baixado.")
        log(db,user,"Baixa de inventário",reason,tool=tid)
    elif op=="emprestar":
        rm=field(p,"rm")
        db.execute("INSERT INTO students VALUES(?,?,?,?) ON CONFLICT(rm) DO NOTHING",(rm,field(p,"nome"),field(p,"curso"),field(p,"ano")))
        due=float(p["prazo"])
        check(due>now,"Selecione um prazo futuro.")
        lid=db.execute("INSERT INTO loans(rm,operator,started,due) VALUES(?,?,?,?)",(rm,user,now,due)).lastrowid
        entries = p["itens"]
        check(isinstance(entries,list) and entries, "Confira os itens da retirada.")
        seen = set()
        for entry in entries:
            item = entry if isinstance(entry,dict) else {"id":entry}
            tid = item["id"]
            qty = quantity(item.get("qty",1))
            check(tid not in seen, "Código repetido.")
            seen.add(tid)
            t, borrowed = stock(db, tid)
            available = t["total"] - t["damaged"] - borrowed
            check(t["state"]=="Disponível" and qty<=available, "Estoque insuficiente ou item indisponível.")
            db.execute("INSERT INTO items(loan,tool,qty) VALUES(?,?,?)",(lid,tid,qty))
            if qty==available:
                db.execute("UPDATE tools SET state='Emprestada' WHERE id=?",(tid,))
            log(db,user,"Retirada",f"{rm} · {qty} un.",lid,tid)
    elif op=="devolver":
        lid=int(p["id"])
        check(db.execute("SELECT 1 FROM items WHERE loan=? AND returned IS NULL",(lid,)).fetchone(),"Empréstimo concluído.")
        check(p["itens"] or p.get("falta"),"Escaneie um item ou registre a falta.")
        for item in p["itens"]:
            tid=item["id"]
            qty = quantity(item.get("qty",1))
            bad = quantity(item.get("bad",qty if item.get("avaria") else 0),0)
            check(bad<=qty,"Avarias acima da devolução.")
            changed = db.execute("""UPDATE items SET received=received+?,bad=bad+?,
                returned=CASE WHEN received+?=qty THEN ? END
                WHERE loan=? AND tool=? AND returned IS NULL AND received+?<=qty""",
                (qty,bad,qty,now,lid,tid,qty)).rowcount
            check(changed, "Quantidade acima da pendência deste empréstimo.")
            t, borrowed = stock(db, tid)
            available = t["total"] - t["damaged"] - bad - borrowed
            state = "Disponível" if available else ("Emprestada" if borrowed else "Em manutenção")
            db.execute("UPDATE tools SET state=?, damaged=damaged+? WHERE id=?",(state,bad,tid))
            detail = f"{qty} devolvida(s) · {bad} avariada(s)" if t["mode"]=="quantity" else state
            event = log(db,user,"Devolução",detail,lid,tid)
            if item.get("photo"):
                check(bad > 0, "A foto exige uma avaria.")
                photo = base64.b64decode(item["photo"], validate=True)
                check(len(photo) <= 600000 and photo.startswith(b"\xff\xd8\xff") and
                      photo.endswith(b"\xff\xd9"), "Foto JPEG inválida ou muito grande.")
                db.execute("INSERT INTO damage_photos VALUES(?,?)", (event,photo))
        if p.get("falta"):
            db.execute("UPDATE loans SET flag=1 WHERE id=?",(lid,))
            log(db,user,"Conferência com falta","Itens restantes sinalizados",lid)
    else:
        raise ValueError("Operação desconhecida.")

def snapshot(db):
    return {k:rows(db,"SELECT * FROM "+k) for k in ("tools","loans","items","students")}|{"history":rows(db,"SELECT h.*,EXISTS(SELECT 1 FROM damage_photos WHERE event=h.id) has_photo,s.name student,s.rm,t.name toolname,t.asset FROM history h LEFT JOIN loans l ON l.id=h.loan LEFT JOIN students s ON s.rm=l.rm LEFT JOIN tools t ON t.id=h.tool ORDER BY h.id DESC")}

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
        host=f"{self.server.server_address[0]}:{self.server.server_port}"
        scheme="http" if self.server.server_address[0]=="127.0.0.1" else "https"
        if self.headers.get("Host")!=host or (post and self.headers.get("Origin")!=scheme+"://"+host):
            return self.send(403,{"error":"Origem inválida."})
        if not post and self.path in FILES:
            fn,mime=FILES[self.path]
            return self.send(200,(ROOT/"public"/fn).read_bytes(),mime)
        cookie=SimpleCookie(self.headers.get("Cookie",""))
        token=cookie["maker"].value if "maker" in cookie else ""
        with closing(connect()) as db, db:
            db.execute("BEGIN IMMEDIATE" if post else "BEGIN")
            actor=db.execute("SELECT name,role FROM users JOIN sessions ON operator=name WHERE token=? AND expires>?",(token,time.time())).fetchone()
            first=not db.execute("SELECT 1 FROM users LIMIT 1").fetchone()
            if not post and self.path=="/status":
                return self.send(200,{"user":actor[0] if actor else None,"role":actor[1] if actor else None,"setup":first})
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
                    return self.send(200,{},cookie="maker="+token+"; HttpOnly; SameSite=Strict; Path=/"+("; Secure" if scheme=="https" else ""))
            if not actor:return self.send(401,{"error":"Entre para continuar."})
            if not post and re.fullmatch(r"/avarias/[0-9]+", self.path):
                row = db.execute("SELECT jpeg FROM damage_photos WHERE event=?",
                                 (self.path.split("/")[-1],)).fetchone()
                if row:
                    return self.send(200,row[0],"image/jpeg")
                return self.send(404,{"error":"Foto não encontrada."})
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

FILES={"/labels.js":("labels.js","text/javascript"),"/labels.css":("labels.css","text/css"),"/zxing.min.js":("zxing.min.js","text/javascript"),"/brand.svg":("brand.svg","image/svg+xml"),"/":("index.html","text/html; charset=utf-8"),"/app.js":("app.js","text/javascript; charset=utf-8"),"/style.css":("style.css","text/css; charset=utf-8"),"/logo.png":("logo.png","image/png"),"/icon.png":("icon.png","image/png"),"/favicon.svg":("favicon.svg","image/svg+xml"),"/makerscan.ico":("makerscan.ico","image/x-icon")}
FILES.update({
    "/manifest.webmanifest": ("manifest.webmanifest","application/manifest+json"),
    "/sw.js": ("sw.js","text/javascript; charset=utf-8"),
    "/icon-512.png": ("icon-512.png","image/png"),
})

def initialize():
    DATA.mkdir(parents=True,exist_ok=True)
    with closing(connect()) as db,db:
        db.executescript(SCHEMA)
        db.execute("CREATE TABLE IF NOT EXISTS damage_photos(event INTEGER PRIMARY KEY REFERENCES history(id), jpeg BLOB NOT NULL)")
        db.execute("BEGIN IMMEDIATE")
        for table, additions in {
            "tools": {"unit":"TEXT DEFAULT ''", "mode":"TEXT DEFAULT 'individual'", "total":"INTEGER DEFAULT 1", "damaged":"INTEGER DEFAULT 0"},
            "items": {"qty":"INTEGER DEFAULT 1", "received":"INTEGER DEFAULT 0", "bad":"INTEGER DEFAULT 0"}
        }.items():
            columns = {row["name"] for row in db.execute("PRAGMA table_info("+table+")")}
            for column, definition in additions.items():
                if column not in columns:
                    db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
        db.execute("UPDATE items SET received=qty WHERE returned IS NOT NULL AND received=0")
        db.execute("UPDATE tools SET damaged=1 WHERE mode='individual' AND state='Em manutenção'")
        db.execute("DROP INDEX IF EXISTS active_tool")
        db.execute("CREATE INDEX IF NOT EXISTS outstanding ON items(tool) WHERE returned IS NULL")
if __name__=="__main__":
    initialize()
    port=PORT
    url=f"http://127.0.0.1:{port}"
    server=ThreadingHTTPServer(("127.0.0.1",port),Handler)
    print("MakerScan em "+url)
    if "--sem-navegador" not in sys.argv:Timer(.5,webbrowser.open,args=(url,)).start()
    server.serve_forever()

