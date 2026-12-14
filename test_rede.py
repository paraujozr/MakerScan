import unittest
import tempfile
import json
import threading
from http.client import HTTPConnection
from pathlib import Path
from time import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import server as app


class Rede(unittest.TestCase):
    def test_dois_clientes(self):
        old = app.DATA, app.DB
        with tempfile.TemporaryDirectory() as tmp:
            app.DATA, app.DB = Path(tmp), Path(tmp) / "teste.db"
            try:
                app.initialize()
                with closing(app.connect()) as db, db:
                    app.add_user(db, {"usuario":"teste","senha":"exemplo-local"}, "admin")
                with app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler) as srv:
                    threading.Thread(target=srv.serve_forever, daemon=True).start()
                    try:
                        self.exercise(srv.server_port)
                    finally:
                        srv.shutdown()
            finally:
                app.DATA, app.DB = old

    def exercise(self, port):
        def call(path, payload=None, cookie=""):
            with closing(HTTPConnection("127.0.0.1", port)) as conn:
                conn.request("GET" if payload is None else "POST", path,
                             json.dumps(payload) if payload is not None else None,
                             {"Origin":f"http://127.0.0.1:{port}", "Cookie":cookie})
                response = conn.getresponse()
                return response.status, json.loads(response.read()), response.getheader("Set-Cookie")
        def login():
            status, _, cookie = call("/entrar", {"usuario":"teste","senha":"exemplo-local"})
            self.assertEqual(status, 200)
            return cookie.split(";")[0]
        a, b = login(), login()
        self.assertNotEqual(a,b)
        self.assertEqual(call("/ferramenta", {"nome":"Martelo","uid":"TESTE-01","patrimonio":"001"}, a)[0],200)
        tid = call("/dados",cookie=b)[1]["tools"][0]["id"]
        loan = {"nome":"Teste","rm":"123","curso":"Lab","ano":"2","prazo":time()+3600,"itens":[tid]}
        with ThreadPoolExecutor(2) as pool:
            statuses = list(pool.map(lambda client:call("/emprestar",loan,client)[0],(a,b)))
        self.assertEqual(sorted(statuses),[200,400])
        loans = call("/dados",cookie=a)[1]["loans"]
        self.assertEqual(len(loans),1)
        self.assertEqual(call("/devolver",{"id":loans[0]["id"],"itens":[{"id":tid}]},b)[0],200)
        self.assertTrue(call("/dados",cookie=a)[1]["items"][0]["returned"])
