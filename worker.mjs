class Invalid extends Error {}
function check(ok, message="Confira os dados informados.") {
  if (!ok) throw new Invalid(message);
}
function field(value) {
  check(typeof value==="string" && value.trim() && value.length<=250);
  return value.trim();
}
function count(n,min=1) {
  check(Number.isInteger(n) && n>=min && n<=1000000,"Quantidade inválida.");
  return n;
}
const hex = bytes => Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,"0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
async function verifier(proof) {
  check(typeof proof==="string" && /^[a-f0-9]{64}$/.test(proof),"Confira o acesso.");
  return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(proof)));
}
const historySQL = `SELECT h.*,m.quantity,m.asset event_asset,m.name event_name,m.unit event_unit,s.name student,s.rm,t.name toolname,t.asset,
  EXISTS(SELECT 1 FROM damage_photos WHERE event=h.id) has_photo
  FROM history h LEFT JOIN movement m ON m.event=h.id LEFT JOIN loans l ON l.id=h.loan LEFT JOIN students s ON s.rm=l.rm
  LEFT JOIN tools t ON t.id=h.tool ORDER BY h.id DESC`;
const tables=["tools","loans","items","students","history"];
async function snapshot(db) {
  const queries=tables.map(t=>db.prepare(t==="history"?historySQL:"SELECT * FROM "+t));
  const rows=await db.batch(queries);
  return Object.fromEntries(tables.map((t,i)=>[t,rows[i].results]));
}

async function change(db,op,p,actor,now) {
  const revision=await db.prepare("SELECT version FROM revision").first("version");
  const statements=[];
  const add=(sql,...args)=>statements.push(db.prepare(sql).bind(...args));
  // Any concurrent change violates the CHECK constraint and rolls back the batch.
  add("UPDATE revision SET version=CASE WHEN version=? THEN version+1 ELSE -1 END",revision);
  const log=(action,detail,loan=null,tool=null)=>add(
    "INSERT INTO history(at,operator,action,detail,loan,tool) VALUES(?,?,?,?,?,?)",
    now,actor.name,action,detail,loan,tool);
  // Snapshot the item identity in the same batch as its history entry.
  const movement=(tid,quantity)=>add(
    "INSERT INTO movement SELECT (SELECT MAX(id) FROM history),?,asset,name,unit FROM tools WHERE id=?",quantity,tid);
  const admin=()=>check(actor.role==="admin","Acesso reservado à administração.");
  const stock=async id=>{
    const t=await db.prepare(`SELECT *,COALESCE((SELECT SUM(qty-received) FROM items
      WHERE tool=tools.id AND returned IS NULL),0) borrowed FROM tools WHERE id=?`).bind(id).first();
    check(t,"Item desconhecido.");
    return t;
  };
  if(op==="usuario"){
    admin();
    const name=field(p.usuario);
    check(typeof p.salt==="string" && /^[a-f0-9]{32}$/.test(p.salt));
    add("INSERT INTO users VALUES(?,?, 'operador')",name,p.salt+":"+await verifier(p.proof));
    log("Operador cadastrado",name);
  }else if(op==="emprestar" || op==="devolver"){
    const taking=op==="emprestar";
    check(Array.isArray(p.itens) && (p.itens.length || (!taking && p.falta)),"Confira os itens.");
    let loan;
    if(taking){
      check(Number.isFinite(p.prazo) && p.prazo>now,"Selecione um prazo futuro.");
      loan=await db.prepare("SELECT COALESCE(MAX(id),0)+1 id FROM loans").first("id");
      add("INSERT OR IGNORE INTO students VALUES(?,?,?,?)",field(p.rm),field(p.nome),field(p.curso),field(p.ano));
      add("INSERT INTO loans(id,rm,operator,started,due) VALUES(?,?,?,?,?)",loan,p.rm.trim(),actor.name,now,p.prazo);
    }else{
      loan=p.id;
      check(await db.prepare("SELECT 1 FROM items WHERE loan=? AND returned IS NULL").bind(loan).first(),"Empréstimo concluído.");
    }
    const seen=new Set();
    for(const item of p.itens){
      const id=item.id, qty=count(item.qty);
      check(!seen.has(id),"Código repetido.");
      seen.add(id);
      const t=await stock(id);
      const free=t.total-t.damaged-t.borrowed;
      if(taking){
        check(t.state==="Disponível" && qty<=free,"Estoque insuficiente ou indisponível.");
        add("INSERT INTO items(loan,tool,qty) VALUES(?,?,?)",loan,id,qty);
        if(qty===free)add("UPDATE tools SET state='Emprestada' WHERE id=?",id);
        log("Retirada",p.rm+" · "+qty+" un.",loan,id);
      }else{
        const bad=count(item.bad??0,0);
        const row=await db.prepare("SELECT qty-received pending FROM items WHERE loan=? AND tool=?").bind(loan,id).first();
        check(row && qty<=row.pending && bad<=qty,"Confira a pendência e as avarias.");
        add("UPDATE items SET received=received+?,bad=bad+?,returned=? WHERE loan=? AND tool=?",qty,bad,qty===row.pending?now:null,loan,id);
        const state=free+qty-bad>0?"Disponível":t.borrowed>qty?"Emprestada":"Em manutenção";
        add("UPDATE tools SET damaged=damaged+?,state=? WHERE id=?",bad,state,id);
        log("Devolução",t.mode==="quantity"?qty+" devolvida(s) · "+bad+" avariada(s)":state,loan,id);
        if(item.photo){
          check(bad && typeof item.photo==="string" && item.photo.length<=800000 && item.photo.startsWith("/9j/"),"Foto inválida.");
          const bytes=Uint8Array.from(atob(item.photo), c=>c.charCodeAt(0));
          add("INSERT INTO damage_photos VALUES((SELECT MAX(id) FROM history),?)",bytes.buffer);
        }
      }
      movement(id,qty);
    }
    if(!taking && p.falta){
      add("UPDATE loans SET flag=1 WHERE id=?",loan);
      log("Conferência com falta","Itens restantes sinalizados",loan);
    }
  }else if(op==="manutencao"){
    admin();
    const t=await stock(p.id);
    const qty=count(p.qty);
    const reason=field(p.motivo);
    check(["Disponível","Emprestada","Em manutenção"].includes(t.state),"Cadastro indisponível.");
    check(p.anterior===t.damaged,"A manutenção mudou. Atualize o painel.");
    check(["enviar","liberar"].includes(p.tipo));
    const release=p.tipo==="liberar";
    const damaged=t.damaged+(release?-qty:qty);
    check(damaged>=0 && damaged+t.borrowed<=t.total,"Quantidade indisponível para esta operação.");
    const state=damaged+t.borrowed<t.total?"Disponível":t.borrowed?"Emprestada":"Em manutenção";
    const condition=damaged===0 && t.condition==="Danificado"?"Reparado":t.condition;
    add("UPDATE tools SET damaged=?,state=?,condition=? WHERE id=?",damaged,state,condition,t.id);
    log(release?"Retorno da manutenção":"Envio à manutenção",qty+" un. · "+reason,null,t.id);
    movement(t.id,qty);
  }else if(op==="baixar" || op==="ajustar"){
    admin();
    const t=await stock(p.id), reason=field(p.motivo);
    check(t.state!=="Baixada");
    if(op==="baixar"){
      check(!t.borrowed,"Há unidades emprestadas.");
      add("UPDATE tools SET state='Baixada' WHERE id=?",t.id);
      log("Baixa de inventário",reason,null,t.id);
      movement(t.id,-t.total);
    }else{
      const total=count(p.total), reserved=t.borrowed+t.damaged;
      check(!["Extraviada","A conferir"].includes(t.state) && t.total===p.anterior && total>=reserved,"Confira o estoque atual.");
      const state=total>reserved?"Disponível":t.borrowed?"Emprestada":"Em manutenção";
      add("UPDATE tools SET total=?,state=?,mode=? WHERE id=?",total,state,total>1?"quantity":t.mode,t.id);
      log("Ajuste de estoque",t.total+" → "+total+" · "+reason,null,t.id);
      movement(t.id,total-t.total);
    }
  }else if(op==="ferramenta" || op==="alterar"){
    const edit=op==="alterar";
    if(edit)admin();
    const t=edit?await stock(p.id):null;
    if(t)check(!t.borrowed && t.state!=="Baixada" && t.total===p.anterior,"Confira o estoque atual.");
    const uid=field(p.uid).toUpperCase(), name=field(p.nome), photo=p.foto||"";
    check(uid.length<=128 && (!photo || (photo.length<1800000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo))));
    const mode=p.mode||"individual", total=count(p.total??1,t?.total===0?0:1);
    check(mode==="quantity" || (mode==="individual" && total===1 && t?.mode!=="quantity"));
    let state=edit?p.estado:"Disponível";
    check(["Disponível","Em manutenção","A conferir","Sem estoque","Extraviada"].includes(state));
    const damaged=mode==="quantity"?count(p.damaged??t?.damaged??0,0):Number(state==="Em manutenção");
    check(damaged<=total);
    if(mode==="quantity"){
      check(t?.state!=="Extraviada");
      if(!total)state="Sem estoque";
      else if(t?.state!=="A conferir" || state!=="A conferir")state=damaged===total?"Em manutenção":"Disponível";
    }
    const id=t?.id??await db.prepare("SELECT COALESCE(MAX(id),0)+1 id FROM tools").first("id");
    const vals=[name,field(p.patrimonio),uid,p.categoria||"",p.local||"",p.condicao||"",p.obs||"",photo,state,mode,total,damaged,p.unidade??t?.unit??"",id];
    add(edit?"UPDATE tools SET name=?,asset=?,uid=?,category=?,location=?,condition=?,notes=?,photo=?,state=?,mode=?,total=?,damaged=?,unit=? WHERE id=?":
      "INSERT INTO tools(name,asset,uid,category,location,condition,notes,photo,state,mode,total,damaged,unit,id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",...vals);
    log(edit?"Correção":"Cadastro",name+" · "+uid+" "+(p.motivo||""),null,id);
    movement(id,total-(t?.total??0));
  }else throw new Invalid("Operação desconhecida.");
  await db.batch(statements);
}
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
function respond(data,status=200,extra={}){
  return Response.json(data,{status,headers:{...headers,...extra}});
}

async function route(request,db){
  const url=new URL(request.url);
  const op=url.pathname.slice(1);
  const now=Date.now()/1000;
  const token=request.headers.get("Cookie")?.match(/(?:^|; *)maker=([a-f0-9]{64})(?:;|$)/)?.[1]||"";
  const post=request.method==="POST";
  check(post || request.method==="GET");
  let body;
  if(post){
    check(request.headers.get("Origin")===url.origin,"Origem inválida.");
    check(Number(request.headers.get("Content-Length"))<2000000,"Envio muito grande.");
    body=await request.json();
    check(body && typeof body==="object");
  }
  if(post && op==="sal"){
    const row=await db.prepare("SELECT secret FROM users WHERE name=?").bind(field(body.usuario)).first();
    return respond({salt:row?.secret.split(":")[0]??random().slice(0,32)});
  }
  if(post && op==="entrar"){
    const name=field(body.usuario);
    const ip=request.headers.get("CF-Connecting-IP")||"local";
    const attempt=await db.prepare(`INSERT INTO attempts(ip,window_start,n) VALUES(?,?,1)
      ON CONFLICT(ip) DO UPDATE SET n=CASE WHEN window_start<excluded.window_start THEN 1 ELSE n+1 END,
      window_start=excluded.window_start RETURNING n`).bind(ip,Math.floor(now/300)).first();
    if(attempt.n>12)return respond({error:"Aguarde cinco minutos para tentar novamente."},429);
    const row=await db.prepare("SELECT secret FROM users WHERE name=?").bind(name).first();
    const [,expected]=(row?.secret||random()+":"+random()).split(":");
    const actual=await verifier(body.proof);
    check(row && crypto.subtle.timingSafeEqual(new TextEncoder().encode(actual),new TextEncoder().encode(expected)),"Usuário ou senha incorretos.");
    const session=random();
    await db.batch([
      db.prepare("DELETE FROM sessions WHERE expires<=?").bind(now),
      db.prepare("DELETE FROM attempts WHERE ip=? OR window_start<?").bind(ip,Math.floor(now/300)),
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").bind(session,name,now+36000)
    ]);
    return respond({},200,{"Set-Cookie":"maker="+session+"; Path=/; Secure; HttpOnly; SameSite=Strict"});
  }
  const actor=token && await db.prepare("SELECT name,role FROM users JOIN sessions ON operator=name WHERE token=? AND expires>?").bind(token,now).first();
  if(!post && op==="status")return respond({setup:false,cloud:true,user:actor?.name??null,role:actor?.role??null});
  if(!actor)return respond({error:"Entre para continuar."},401);
  if(post){
    if(op==="sair"){
      await db.prepare("DELETE FROM sessions WHERE token=?").bind(token).run();
      return respond({},200,{"Set-Cookie":"maker=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"});
    }
    await change(db,op,body,actor,now);
    return respond({});
  }
  if(op==="inventario-excel"){
    const rows=await db.prepare(`SELECT t.name,t.asset,t.category,t.location,t.condition,t.notes,
      t.state,t.total,t.damaged,t.unit,s.original
      FROM tools t LEFT JOIN lins_source s ON t.id=s.tool
      WHERE t.state<>'Baixada' ORDER BY s.row_number IS NULL,s.row_number,t.id`).all();
    return respond(rows.results);
  }
  if(op==="dados"){
    const version=await db.prepare("SELECT version FROM revision").first("version");
    if(url.searchParams.get("v")===String(version))return respond({unchanged:true});
    return respond({...await snapshot(db),version});
  }
  if(/^avarias\/[0-9]+$/.test(op)){
    const row=await db.prepare("SELECT jpeg FROM damage_photos WHERE event=?").bind(op.slice(8)).first();
    if(row)return new Response(new Uint8Array(row.jpeg),{headers:{...headers,"Content-Type":"image/jpeg"}});
  }
  return respond({error:"Página desconhecida."},404);
}
export default {
  async fetch(request,env){
    try{return await route(request,env.DB)}
    catch(e){
      if(e instanceof Invalid)return respond({error:e.message},400);
      if(/constraint failed/i.test(e.message))return respond({error:"Registro duplicado ou estoque alterado. Atualize e confira."},409);
      return respond({error:"Falha ao acessar os dados. Confira o registro antes de repetir."},503);
    }
  }
};
