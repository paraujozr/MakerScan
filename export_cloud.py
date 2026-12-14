"""Prepare a private, one-time D1 migration from a verified MakerScan backup."""
from pathlib import Path
import hashlib
import sqlite3
import sys
from contextlib import closing

def export(source):
    tables = ["users","sessions","students","tools","loans","items","history","lins_source","damage_photos"]
    with closing(sqlite3.connect(source.as_uri()+"?mode=ro",uri=True)) as db:
        if db.execute("PRAGMA integrity_check").fetchone()[0]!="ok" or db.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("Banco inconsistente")
        sql=[]
        for table in tables:
            schema=db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone()[0]
            sql.append(schema)
            if table=="sessions":
                continue
            columns=db.execute("PRAGMA table_info("+table+")").fetchall()
            projection=",".join('quote("'+col[1]+'")' for col in columns)
            for values in db.execute("SELECT "+projection+" FROM "+table):
                sql.append("INSERT INTO "+table+" VALUES("+",".join(values)+")")
        sql.extend(["CREATE INDEX outstanding ON items(tool) WHERE returned IS NULL",
                    "CREATE TABLE revision(version INTEGER NOT NULL CHECK(version>=0))",
                    "INSERT INTO revision VALUES(1)",
                    "CREATE TABLE attempts(ip TEXT PRIMARY KEY,window_start INTEGER,n INTEGER)"])
        with closing(sqlite3.connect(":memory:")) as restored:
            restored.execute("PRAGMA foreign_keys=ON")
            for statement in sql:
                if len(statement.encode())>99000:
                    raise ValueError("Arquivo grande requer importação em blocos")
                restored.execute(statement)
            for table in tables:
                if table!="sessions":
                    query="SELECT * FROM "+table+" ORDER BY rowid"
                    if restored.execute(query).fetchall()!=db.execute(query).fetchall():
                        raise ValueError(table)
            print(restored.execute("SELECT COUNT(*),SUM(total),SUM(damaged) FROM tools").fetchone())
        destination=source.parent/source.stem
        destination.mkdir(exist_ok=True)
        (destination/"0001_lins.sql").write_text(";\n".join(sql)+";\n",encoding="utf8")
        updates=[]
        for (secret,) in db.execute("SELECT secret FROM users"):
            salt,key=secret.split(":")
            verifier=salt+":"+hashlib.sha256(key.encode()).hexdigest()
            updates.append("UPDATE users SET secret='"+verifier+"' WHERE secret='"+secret+"';")
        (destination/"0002_verifier.sql").write_text("\n".join(updates),encoding="utf8")
        print(destination)

if __name__=="__main__":
    export(Path(sys.argv[1]).resolve())
