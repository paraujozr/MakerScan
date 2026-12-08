import sqlite3
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
import server as app

class Circulacao(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        app.DATA=Path(self.temp.name)
        app.DB=app.DATA/"teste.db"
        app.DEMO=False
        app.initialize()
        for n in range(1,4):
            self.act("ferramenta",dict(nome=f"Item {n}",uid=f"{n:014X}",patrimonio=str(n)))
    def act(self,op,p):
        with closing(app.connect()) as db,db:
            db.execute("BEGIN IMMEDIATE")
            app.action(db,op,p,"Ana","admin")
    def loan(self,ids):
        self.act("emprestar",dict(rm="123",nome="Aluno",curso="Engenharia",ano="2",prazo=time.time()+500,itens=ids))
    def state(self):
        with closing(app.connect()) as db:return app.snapshot(db)
    def test_duas_estacoes(self):
        def try_one(_):
            try:self.loan([1]);return True
            except ValueError:return False
        with ThreadPoolExecutor(2) as ex:self.assertEqual(sum(ex.map(try_one,range(2))),1)
        self.assertEqual(len(self.state()["loans"]),1)
    def test_conferencia(self):
        self.loan([1,2]);self.loan([3])
        with self.assertRaises(ValueError):
            self.act("devolver",dict(id=1,itens=[dict(id=1),dict(id=3)]))
        self.assertTrue(all(not i["returned"] for i in self.state()["items"]))
        self.act("devolver",dict(id=1,itens=[dict(id=1)],falta=True))
        self.assertEqual(self.state()["loans"][0]["flag"],1)
        with self.assertRaises(ValueError):self.act("devolver",dict(id=1,itens=[dict(id=1)]))
        self.act("devolver",dict(id=1,itens=[dict(id=2,avaria=True)]))
        self.assertEqual([t["state"] for t in self.state()["tools"]],["Disponível","Em manutenção","Emprestada"])
        self.assertEqual(len(self.state()["students"]),1)
    def test_baixa(self):
        self.loan([1])
        with self.assertRaises(ValueError):self.act("baixar",dict(id=1,motivo="Descarte"))
        self.act("devolver",dict(id=1,itens=[dict(id=1,avaria=True)]))
        self.act("baixar",dict(id=1,motivo="Quebra sem reparo"))
        with self.assertRaises(ValueError):self.loan([1])
        with self.assertRaises(ValueError):self.act("baixar",dict(id=1,motivo="Descarte"))
        state=self.state()
        self.assertEqual(state["tools"][0]["state"],"Baixada")
        self.assertEqual(state["history"][0]["detail"],"Quebra sem reparo")
        self.assertTrue(state["items"][0]["returned"])

    def test_duplicatas(self):
        with self.assertRaises(sqlite3.IntegrityError):self.act("ferramenta",dict(nome="Outro",uid=f"{1:014X}",patrimonio="x"))
        with self.assertRaises(ValueError):self.loan([1,1])
        self.assertEqual(len(self.state()["loans"]),0)

