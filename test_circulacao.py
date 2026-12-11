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

    def lote(self):
        self.act("ferramenta",dict(nome="Martelo",uid="MART-6",patrimonio="LT-01",mode="quantity",total=6))

    def saldo(self):
        state=self.state()
        t=next(t for t in state["tools"] if t["uid"]=="MART-6")
        out=sum(i["qty"]-i["received"] for i in state["items"] if i["tool"]==t["id"])
        return t["total"]-t["damaged"]-out,out,t["damaged"]

    def test_seis_martelos(self):
        self.lote()
        self.assertEqual(self.saldo(),(6,0,0))
        self.loan([dict(id=4,qty=6)])
        self.assertEqual(self.saldo(),(0,6,0))
        with self.assertRaises(ValueError):
            self.loan([1,dict(id=4,qty=1)])
        self.assertEqual(self.state()["tools"][0]["state"],"Disponível")
        self.assertEqual(len(self.state()["loans"]),1)
        self.act("devolver",dict(id=1,itens=[dict(id=4,qty=5)]))
        self.assertEqual(self.saldo(),(5,1,0))
        with self.assertRaises(ValueError):
            self.act("devolver",dict(id=1,itens=[dict(id=4,qty=2)]))
        self.act("devolver",dict(id=1,itens=[dict(id=4)]))
        self.assertEqual(self.saldo(),(6,0,0))

    def test_lote_concorrente(self):
        self.lote()
        def tentar(_):
            try:
                self.loan([dict(id=4,qty=4)])
                return True
            except ValueError:
                return False
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(tentar, range(2))),1)
        self.assertEqual(self.saldo(),(2,4,0))
        self.loan([dict(id=4,qty=2)])
        with self.assertRaises(ValueError):
            self.act("devolver",dict(id=2,itens=[dict(id=4,qty=3)]))
        self.act("devolver",dict(id=1,itens=[dict(id=4,qty=3,bad=2)]))
        self.assertEqual(self.saldo(),(1,3,2))
        with self.assertRaises(ValueError):
            self.act("baixar",dict(id=4,motivo="Descarte"))
        with self.assertRaises(ValueError):
            self.act("devolver",dict(id=2,itens=[dict(id=4,qty=1,bad=2)]))
        self.assertEqual(self.saldo(),(1,3,2))

    def test_quantidades_invalidas(self):
        self.lote()
        for qty in [0,-1,1.5,True,7]:
            with self.assertRaises(ValueError):
                self.loan([dict(id=4,qty=qty)])
        with self.assertRaises(ValueError):
            self.loan([dict(id=1,qty=2)])
        self.assertEqual(self.saldo(),(6,0,0))
