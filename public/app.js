(function frontend(){
const $=s=>document.querySelector(s), el=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=t=>new Date(t*1000).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
let auth,data,view="Empréstimos",term="",filter="",from="",until="",port=null,operation=null,timer;
async function cloudCredentials(path,values){
  const usuario=values.usuario.trim();
  const password=values.senha.trim();
  if(path==="usuario" && password.length<8)throw Error("Use ao menos oito caracteres.");
  const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
  const salt=path==="usuario"?hex(crypto.getRandomValues(new Uint8Array(16))):(await api("sal",{usuario})).salt;
  const bytes=Uint8Array.from(salt.match(/../g),v=>parseInt(v,16));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const proof=hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:bytes,iterations:240000},key,256));
  return {usuario,salt,proof};
}
async function api(path,p){
  if(auth?.cloud && ["entrar","usuario"].includes(path))p=await cloudCredentials(path,p);
  const r=await fetch("/"+path,p?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)}:{});const v=await r.json();if(!r.ok)throw Error(v.error);return v}
function msg(t){el("toast").textContent=t;clearTimeout(timer);timer=setTimeout(()=>el("toast").textContent="",4500)}
const input=(key,title,v="",attr="")=>`<label>${title}<input name="${key}" value="${esc(v)}" ${attr}></label>`;
const btn=(cmd,label,cls="")=>`<button type="button" class="${cls}" data-do="${esc(cmd)}">${label}</button>`;
const opts=xs=>xs.map(x=>`<option>${esc(x)}</option>`).join("");
let toolsById=new Map(), studentsByRM=new Map(), itemsByLoan=new Map();
const tool=id=>toolsById.get(id);
function details(l){
  const items=itemsByLoan.get(l.id)||[],open=items.filter(i=>!i.returned);
  const s=studentsByRM.get(l.rm);
  const damage=new Set(items.filter(i=>i.bad).map(i=>i.tool));
  const overdue=open.length>0 && l.due<Date.now()/1000;
  const missing=open.length>0 && (l.flag || overdue);
  const status=damage.size?"Com avaria":missing?"Pendente":!open.length?"Concluído":items.some(i=>i.received)?"Devolução parcial":"Em andamento";
  return {items,open,s,damage,missing,overdue,status};
}
function studentCard(l){
  const closed=!l.open.length, returned=l.items.reduce((n,i)=>n+i.received,0),total=l.items.reduce((n,i)=>n+i.qty,0);
  const tone=l.damage.size||l.missing?"issue":closed?"done":"out";
  const name=l.s.name.trim().split(/ +/);
  const initials=(name[0][0]+(name.length>1?name.at(-1)[0]:"")).toUpperCase();
  const label=l.overdue?"Em atraso":l.damage.size?(closed?"Finalizado com avaria":"Com avaria"):l.status;
  const tools=l.items.map(i=>{
    const t=tool(i.tool), damaged=l.damage.has(i.tool);
    const state=damaged?"⚠ Avaria":i.returned?"✓ Devolvida":l.missing?"⚠ Falta":"Em uso";
    return `<li><div><strong>${esc(t.name)}</strong><small>${esc(t.asset)} · ${i.qty-i.received} em aberto${i.bad?" · "+i.bad+" com avaria":""}</small></div><span class="${damaged||(!i.returned&&l.missing)?"alert":i.returned?"good":""}">${state}</span></li>`
  }).join("");
  return `<article class="student-card ${tone}"><div class="card-cap"><small>#${String(l.id).padStart(3,"0")}</small><span class="status-chip">${label}</span></div><div class="student-id"><span class="avatar" aria-hidden="true">${esc(initials)}</span><div><h3>${esc(l.s.name)}</h3><small>RM ${esc(l.rm)} · ${esc(l.s.year)}</small><small>${esc(l.s.course)}</small></div></div><ul class="kit">${tools}</ul><div class="progress-label">Devolução <b>${returned} / ${total}</b></div><progress value="${returned}" max="${total}" aria-label="Ferramentas devolvidas"></progress><div class="meta">Retirada ${date(l.started)} · ${esc(l.operator)}<br>Prazo ${date(l.due)}</div>${closed?"":btn("return:"+l.id,"Registrar devolução →")}</article>`
}
function match(...vs){const norm=x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();return norm(vs.join(" ")).includes(norm(term))}
async function start(){auth=await api("status");if(!auth.user){el("app").innerHTML=`<form class="gate" autocomplete="off"><img class="logo" src="./brand.svg" alt="MakerScan"><div class="eyebrow">Maker Lab · acesso da equipe</div><h1>${auth.setup?"Criar administrador":"Entrar no laboratório"}</h1>${input("usuario","Usuário","","required autocomplete=off")}${input("senha","Senha","","type=password required minlength=8 autocomplete=off")}<button class="primary">${auth.setup?"Criar e entrar":"Entrar"}</button><div class="err"></div></form>`;$(".gate").onsubmit=async e=>{e.preventDefault();try{await api(auth.setup?"iniciar":"entrar",Object.fromEntries(new FormData(e.target)));await start()}catch(err){$(".err").textContent=err.message}};return}await refresh();shell()}
async function refresh(){
  const latest=await api(data?.version==null?"dados":"dados?v="+data.version);
  if(latest.unchanged)return false;
  data=latest;
  toolsById=new Map(data.tools.map(t=>[t.id,t]));
  studentsByRM=new Map(data.students.map(s=>[s.rm,s]));
  itemsByLoan=new Map();
  const outstanding=new Map();
  for(const i of data.items){
    if(!itemsByLoan.has(i.loan))itemsByLoan.set(i.loan,[]);
    itemsByLoan.get(i.loan).push(i);
    outstanding.set(i.tool,(outstanding.get(i.tool)||0)+i.qty-i.received);
  }
  for(const t of data.tools){
    t.out=outstanding.get(t.id)||0;
    t.available=t.state==="Disponível"?t.total-t.out-t.damaged:0;
  }
}
const labels=createLabelCenter({esc,match,refresh,tools:()=>data.tools,user:()=>auth.user});
function shell(singleLabel){
  const account = esc(auth.user);
  const reader = btn("reader", port ? "Serial conectado" : "Conectar serial");
  const views = ["Empréstimos", "Inventário", "Etiquetas", "Histórico", "Gestão", ...(auth.role === "admin" ? ["Equipe"] : [])];
  const navigation = views.map(n => btn("nav:"+n,n,n===view?"on":"")).join("");
  const logout = btn("logout","Sair","exit");
  el("app").innerHTML = `<header>
    <button type="button" class="logo" data-do="nav:Empréstimos" aria-label="MakerScan — Voltar aos empréstimos"><img src="./brand.svg" alt=""></button>
    <input class="search" aria-label="Pesquisar aluno, RM, ferramenta ou patrimônio" placeholder="Buscar aluno ou ferramenta" value="${esc(term)}">
    <small class="desktop-action">${account}</small><div class="desktop-action">${reader}</div>
    <details class="mobile-menu"><summary>Menu</summary><nav aria-label="Navegação principal">
      ${navigation}<div class="menu-account"><small>${account}</small>${reader}${logout}</div>
    </nav></details></header><aside>${navigation}${logout}</aside><main></main>`;
  const menu = $(".mobile-menu");
  menu.onkeydown = e => {
    if(e.key === "Escape"){menu.open=false;menu.querySelector("summary").focus()}
  };
  $(".search").onfocus = () => {menu.open=false};
  $("main").onpointerdown = () => {menu.open=false};
  $(".search").oninput = e => {term=e.target.value;render()};
  render(singleLabel);
}
let lastDraw=0;
function render(singleLabel){
  lastDraw=Date.now()/1000;
  if(view==="Etiquetas"){
    labels.render($("main"),singleLabel);
    return;
  }
  const loans=["Gestão","Empréstimos"].includes(view)?loanRows():[],active=loans.filter(l=>l.open.length);
let html=`<div class="eyebrow">Maker Lab &nbsp;/&nbsp; ${esc(view)}</div><div class="heading"><h1>${view==="Empréstimos"?"Painel de empréstimos":view}</h1>${["Inventário","Empréstimos"].includes(view)?btn("scan","Ler etiqueta","quick-scan"):""}${view==="Empréstimos"?btn("new","+ Novo empréstimo","primary"):view==="Inventário"?btn("add","+ Cadastrar ferramenta","primary"):view==="Histórico"?btn("csv","Exportar CSV"):""}</div>`;
if(view==="Gestão")html+=management(loans);
if(view==="Empréstimos"){const stats=[[data.tools.reduce((n,t)=>n+t.available,0),"Disponíveis"],[data.tools.reduce((n,t)=>n+t.out,0),"Emprestadas"],[active.length,"Empréstimos ativos"],[active.filter(l=>l.overdue).length,"Em atraso"]];html+=`<div class="stats">${stats.map(([n,k])=>`<div class="stat"><small>${k}</small><strong>${String(n).padStart(2,"0")}</strong></div>`).join("")}</div><div class="filters"><h2>Empréstimos da equipe</h2><select id="filter" aria-label="Filtrar situação">${opts(["Todos","Em atraso","Em andamento","Devolução parcial","Pendente","Com avaria","Concluído"])}</select></div>`;
const shown=loans.filter(l=>(!filter||filter==="Todos"||(filter==="Em atraso"?l.overdue:filter==="Concluído"?!l.open.length:filter==="Pendente"?l.missing:filter==="Devolução parcial"?l.open.length&&l.items.some(i=>i.received):l.status===filter))&&match(l.s.name,l.rm,...l.items.map(i=>tool(i.tool).name+" "+tool(i.tool).asset)));
html+=`<div class="loan-grid">${shown.map(studentCard).join("")||empty("Nenhum empréstimo nesta seleção.")}</div>`}
if(view==="Inventário")html+=inventory();
if(view==="Histórico"){html+=`<div class="filters">${input("from","De",from,"type=date")}${input("until","Até",until,"type=date")}<select id="filter" aria-label="Movimento">${opts(["Todos",...new Set(data.history.map(h=>h.action))])}</select></div><div class="scroll"><table><thead><tr>${["Data","Movimento","Ferramenta","Aluno / RM","Operador","Detalhe"].map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${hist().map(h=>`<tr>${histrow(h).map((v,index)=>`<td>${esc(v)}${index===5&&h.has_photo?btn("damage:"+h.id,"Ver foto"):""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`}
if(view==="Equipe")html+=`<article style="margin-top:28px"><h2>Acesso da equipe</h2><p class="muted">Cada colaborador registra retiradas e devoluções com seu próprio usuário.</p>${btn("user","Cadastrar operador")}</article>`;
$("main").innerHTML=html;
if(view==="Inventário"){
  el("category-filter").onchange=e=>{categoryFilter=e.target.value;render()};
  el("location-filter").onchange=e=>{locationFilter=e.target.value;render()};
}
if(el("filter")){el("filter").value=filter||"Todos";el("filter").onchange=e=>{filter=e.target.value;render()}}for(const k of ["from","until"]){const f=$(`[name=${k}]`);if(f)f.onchange=()=>{if(k==="from")from=f.value;else until=f.value;render()}}}
function downloadCSV(name,rows){
  const cell=v=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};const csv=rows.map(row=>row.map(cell).join(";")).join("\r\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));a.download="MakerScan-"+name+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function loanRows(){
  return data.loans.map(l=>({...l,...details(l)})).sort((a,b)=>b.started-a.started);
}
function maintenance(t,release){
  const max=release?t.damaged:t.available;
  if(!max)throw Error("O estoque mudou. Confira o cadastro.");
  const title=release?"Liberar reparo":"Enviar à manutenção";
  modal(title,`<strong>${esc(t.name)} · ${esc(t.asset)}</strong>
    ${input("qty","Quantidade (até "+max+")",1,"type=number required min=1 max="+max)}
    ${input("motivo",release?"Serviço realizado":"Problema identificado","","required maxlength=250")}`,
    "Confirmar",p=>api("manutencao",{id:t.id,anterior:t.damaged,tipo:release?"liberar":"enviar",qty:Number(p.qty),motivo:p.motivo}));
}
function reportLoans(loans){
  return loans.filter(l=>(!from||l.started*1000>=Date.parse(from+"T00:00")) &&
    (!until||l.started*1000<=Date.parse(until+"T23:59:59.999")) &&
    match(l.s.name,l.rm,...l.items.map(i=>tool(i.tool).name+" "+tool(i.tool).asset)));
}
function stockRows(){
  return data.tools.filter(t=>t.state!=="Baixada" && match(t.name,t.asset,t.uid,t.category,t.location));
}
function exportReport(kind){
  if(kind==="stock"){
    const rows=stockRows().map(t=>[t.asset,t.name,t.category,t.location,t.state,t.total,t.available,t.out,t.damaged,t.unit]);
    downloadCSV("estoque",[["Patrimônio","Item","Categoria","Local","Situação","Total","Disponíveis","Emprestadas","Avariadas","Unidade"],...rows]);
    return;
  }
  const rows=reportLoans(loanRows()).flatMap(l=>l.items.map(i=>[
    l.id,date(l.started),date(l.due),l.s.name,l.rm,l.operator,tool(i.tool).asset,tool(i.tool).name,
    i.qty,i.received,i.qty-i.received,i.bad,i.returned?date(i.returned):"",!i.returned&&l.overdue?"Sim":"Não"
  ]));
  downloadCSV("emprestimos",[["Empréstimo","Retirada","Prazo","Aluno","RM","Operador","Patrimônio","Item","Quantidade","Devolvidas","Em aberto","Avarias","Conclusão","Em atraso"],...rows]);
}
function management(loans){
  const stock=stockRows();
  const sum=key=>stock.reduce((n,t)=>n+t[key],0);
  const total=sum("total"),available=sum("available"),out=sum("out"),bad=sum("damaged");
  const other=total-available-out-bad;
  const parts=[["Disponíveis",available],["Emprestadas",out],["Em manutenção",bad],["Outras indisponíveis",other]];
  const late=loans.filter(l=>l.overdue && match(l.s.name,l.rm,...l.open.map(i=>tool(i.tool).name+" "+tool(i.tool).asset))).sort((a,b)=>a.due-b.due);
  const period=reportLoans(loans);
  const usage=new Map();
  for(const l of period)for(const i of l.items)usage.set(i.tool,(usage.get(i.tool)||0)+i.qty);
  const top=[...usage].sort((a,b)=>b[1]-a[1]).slice(0,5);
  const repairs=stock.filter(t=>t.damaged);
  const fmt=n=>n.toLocaleString("pt-BR");
  return `<div class="management">
    <article class="wide"><div class="row"><h2>Estoque atual</h2>${btn("report:stock","Exportar estoque")}</div>
      <strong class="summary-total">${fmt(total)} <small>unidades em ${fmt(stock.length)} cadastros</small></strong>
      <div class="supply-bar">${parts.map(([,n])=>`<span style="flex:${n}"></span>`).join("")}</div>
      <div class="supply-key">${parts.map(([k,n])=>`<div><small>${k}</small><strong>${fmt(n)}</strong></div>`).join("")}</div>
    </article>
    <article><div class="row"><h2>Em atraso · ${late.length}</h2>${late.length?btn("late","Ver atrasos"):""}</div>
      ${late.map(l=>`<div class="manage-item"><div><strong>${esc(l.s.name)} · RM ${esc(l.rm)}</strong>
        <small>Prazo ${date(l.due)} · ${l.open.reduce((n,i)=>n+i.qty-i.received,0)} em aberto</small></div>
        ${btn("return:"+l.id,"Devolver")}</div>`).join("")||'<p class="muted">Nenhum empréstimo em atraso nesta seleção.</p>'}
    </article>
    <article><h2>Manutenção · ${bad} unidades</h2>
      ${repairs.map(t=>`<div class="manage-item"><div><strong>${esc(t.name)}</strong><small>${esc(t.asset)} · ${t.damaged} de ${t.total}</small></div>
      ${auth.cloud&&auth.role==="admin"?btn("release:"+t.id,"Liberar reparo"):""}</div>`).join("")||'<p class="muted">Nenhum reparo pendente nesta seleção.</p>'}
    </article>
    <article class="wide"><div class="row"><h2>Relatório de empréstimos</h2>${btn("report:loans","Exportar CSV")}</div>
      <div class="filters">${input("from","Retirados de",from,"type=date")}${input("until","Até",until,"type=date")}</div>
      ${from&&until&&from>until?'<p class="alert">A data inicial deve vir antes da final.</p>':
      `<p>${period.length} empréstimos · ${fmt([...usage.values()].reduce((a,b)=>a+b,0))} unidades retiradas · ${new Set(period.map(l=>l.rm)).size} alunos</p>
      ${top.length?"<h3>Itens mais retirados</h3>":""}
      ${top.map(([id,n])=>`<div class="ranking"><span>${esc(tool(id).name)} · ${esc(tool(id).asset)}</span><progress max="${top[0][1]}" value="${n}"></progress><b>${n}</b></div>`).join("")}`}
    </article>
  </div>`;
}
function empty(t){return `<div class="empty">${t}</div>`}
function hist(){return data.history.filter(h=>match(h.student,h.rm,h.toolname,h.asset,h.operator,h.detail)&&(!filter||filter==="Todos"||h.action===filter)&&(!from||h.at*1000>=new Date(from+"T00:00").getTime())&&(!until||h.at*1000<=new Date(until+"T23:59:59.999").getTime()))}
function histrow(h){return [date(h.at),h.action,[h.asset,h.toolname].filter(Boolean).join(" · "),[h.student,h.rm].filter(Boolean).join(" · "),h.operator,h.detail]}
function modal(title,body,submit,save){const f=el("form");f.innerHTML=`<div class="row"><h2>${title}</h2>${btn("close","Fechar ×")}</div>${body}<div class="err" role="alert"></div><button class="primary">${submit}</button>`;el("panel").showModal();f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector("button.primary");b.disabled=true;try{await save(Object.fromEntries(new FormData(f)));el("panel").close();await refresh();render();msg("Registro salvo.")}catch(err){f.querySelector(".err").textContent=err.message}finally{b.disabled=false}}}
function scanbox(item){
  return `<div class="scan">
    <label>Código da etiqueta · USB ou digitação
      <input id="barcode" ${item?`name="uid" required value="${esc(item.uid)}"`:""} maxlength="128" autocomplete="off" placeholder="Leia o código ou digite e pressione Enter">
    </label>
    <div class="scan-actions">${item?(item.id?"":btn("generate","Gerar código")):btn("include","Adicionar código")}${btn("camera","Câmera")}</div>
    <video id="preview" playsinline muted hidden></video>
    <div id="feedback" role="status"></div>
</div>`
}
function captureCode(){
  const field=el("barcode");
  const uid=field.value.trim().toUpperCase();
  if(!field.name)field.value="";
  field.focus();
  if(uid)read(uid);
  if(field.name)field.select();
}
document.addEventListener("keydown", e=>{
  if(e.target.id==="barcode" && ["Enter","Tab"].includes(e.key) && (e.key==="Enter" || e.target.value&&!e.target.name)){
    e.preventDefault();
    captureCode();
  }
});
let cameraSession=null;
window.addEventListener("pagehide",stopCamera);
function stopCamera(){
  const session=cameraSession;
  if(!session)return;
  cameraSession=null;
  session.reader?.reset();
  session.stream?.getTracks().forEach(track=>track.stop());
  session.video.srcObject=null;
  session.video.hidden=true;
  session.button.textContent="Câmera";
}
async function toggleCamera(button){
  if(cameraSession)return stopCamera();
  const video=el("preview");
  const session={button,video};
  cameraSession=session;
  button.textContent="Parar câmera";
  try{
    if(!window.ZXing){
      await new Promise((resolve,reject)=>{
        const script=document.createElement("script");
        script.src="./zxing.min.js";
        script.onload=resolve;
        script.onerror=reject;
        document.head.append(script);
      });
    }
    if(session!==cameraSession)return;
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
    if(session!==cameraSession){stream.getTracks().forEach(track=>track.stop());return}
    session.stream=stream;
    video.hidden=false;
    session.reader=new ZXing.BrowserMultiFormatReader();
    await session.reader.decodeFromStream(stream,video,result=>{
      if(!result || cameraSession!==session)return;
      const code=result.getText().trim().toUpperCase();
      stopCamera();
      read(code);
    });
  }catch(error){
    if(session!==cameraSession)return;
    stopCamera();
    el("feedback").textContent="Câmera indisponível. Confira a permissão ou use o campo de código.";
  }
}
let categoryFilter="", locationFilter="";
function inventory(){
  const selection = (id,title,values,current) => {
    const choices=[...new Set(values)].sort((a,b)=>a.localeCompare(b,"pt-BR"));
    return `<select id="${id}" aria-label="${title}"><option value="">${title}</option>
      ${choices.map(v=>`<option ${v===current?"selected":""}>${esc(v)}</option>`).join("")}</select>`;
  };
  const categories=selection("category-filter","Todas as categorias",data.tools.map(t=>t.category||"Sem categoria"),categoryFilter);
  const locations=selection("location-filter","Todos os locais",data.tools.map(t=>t.location||"Sem localização"),locationFilter);
  const groups=new Map();
  for(const t of [...data.tools].sort((a,b)=>a.name.localeCompare(b.name,"pt-BR",{numeric:true}))){
    if(categoryFilter && (t.category||"Sem categoria")!==categoryFilter)continue;
    if(locationFilter && (t.location||"Sem localização")!==locationFilter)continue;
    if(!match(t.name,t.asset,t.uid,t.category,t.location,t.notes,t.condition,t.unit))continue;
    if(["Extraviada","Sem estoque","A conferir"].includes(filter)&&t.state!==filter)continue;
    if(filter==="Disponível"&&!t.available || filter==="Emprestada"&&!t.out || filter==="Em manutenção"&&!t.damaged)continue;
    const active=t.state!=="Baixada";
    if(active===(filter==="Baixada"))continue;
    const key=JSON.stringify([t.name.trim().toLowerCase(),t.category?.trim().toLowerCase()||"",t.mode,t.unit||""]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(t);
  }
  const cards=[];
  for(const group of groups.values()){

    const sum=key=>group.reduce((n,t)=>n+t[key],0);
    const first=group[0];
    const rows=group.map(t=>`<section class="stock-entry">
      <strong>${esc(t.asset)}</strong> · ${esc(t.state)}
      <small>Código ${esc(t.uid)} · ${esc(t.location||"")}</small>
      ${group.length>1&&t.mode==="quantity"?`<small>${t.available} de ${t.total} disponíveis · ${t.out} emprestadas · ${t.damaged} avariadas</small>`:""}
      ${t.photo?`<img class="thumb" src="${esc(t.photo)}" alt="">`:""}
      <small>${esc([t.condition,t.notes].filter(Boolean).join(" · "))}</small>
      ${auth.cloud && auth.role==="admin" && t.available>0?btn("service:"+t.id,"Enviar à manutenção"):""}
      ${auth.cloud && auth.role==="admin" && t.damaged && t.state!=="Baixada"?btn("release:"+t.id,"Liberar reparo"):""}
      ${t.state!=="Baixada"?btn("label:"+t.id,"Imprimir etiqueta"):""}
      ${auth.role==="admin"&&t.state!=="Baixada"?btn("edit:"+t.id,"Editar cadastro"):""}
      ${auth.role==="admin"&&!t.out&&t.state!=="Baixada"?btn("retire:"+t.id,"Excluir do inventário","retire"):""}
      </section>`).join("");
    cards.push(`<article><small>${esc([first.category||"Sem categoria",first.unit].filter(Boolean).join(" · "))}</small><div class="row"><h3>${esc(first.name)}</h3><span class="badge">${first.mode==="quantity"?"Por quantidade":"Individual"}</span></div>
      <div class="stock-counts">${[["Disponíveis",sum("available")],["Emprestadas",sum("out")],["Avariadas",sum("damaged")],["Total",sum("total")]].map(([label,n])=>`<div><small>${label}</small><b>${n}</b></div>`).join("")}</div>
      ${group.length>1?`<details><summary>${group.length} cadastros</summary>${rows}</details>`:rows}</article>`);
  }
  const shown=[...groups.values()].flat();
  const units=shown.reduce((n,t)=>n+t.total,0);
  return `<div class="filters stock-filters">${auth.cloud?btn("excel","Baixar Excel"):""}${categories}${locations}<select id="filter" aria-label="Situação">${opts(["Todos","Disponível","Emprestada","Em manutenção","A conferir","Sem estoque","Extraviada","Baixada"])}</select></div><p class="stock-summary muted">${shown.length} cadastros · ${units.toLocaleString("pt-BR")} unidades</p><div class="grid">${cards.join("")||empty("Nenhuma ferramenta nesta seleção.")}</div>`;
}

function adjustStock(id){
  const t=tool(id);
  const minimum=Math.max(1,t.out+t.damaged);
  modal("Editar cadastro",`<p><strong>${esc(t.name)}</strong> · ${esc(t.asset)}</p>
    <small>Total atual ${t.total} · Emprestadas ${t.out} · Avariadas ${t.damaged}</small>
    ${input("total","Quantidade total",t.total,"type=number min="+minimum+" max=1000000 required")}
    <p class="muted" id="balance"></p>
    ${t.mode==="individual"?"<small>Acima de uma unidade, o controle passa para Por quantidade e o código é compartilhado.</small>":""}
    ${input("motivo","Motivo do ajuste","","required maxlength=180")}`,
    "Salvar quantidade",p=>api("ajustar",{id,total:Number(p.total),anterior:t.total,motivo:p.motivo}));
  const field=$("[name=total]");
  field.oninput=()=>{
    el("balance").textContent=field.validity.valid
      ? "Disponíveis após o ajuste · "+(field.valueAsNumber-t.out-t.damaged)
      : "Informe um total de "+minimum+" a 1.000.000.";
  };
  field.oninput();
  field.focus();
  field.select();
}
function retireTool(id){
  const t=tool(id);
  modal("Excluir do inventário",`<p><strong>${esc(t.name)}</strong> · ${esc(t.asset)} · ${t.total} unidade(s)</p><p class="muted">A ferramenta sairá do estoque ativo. A baixa ficará no histórico com seu usuário e o motivo.</p><label>Motivo da baixa<select name="motivo" required><option value="">Selecione o motivo</option>${opts(["Quebra sem reparo","Descarte","Extravio definitivo","Outro"])}</select></label>${input("observacao","Observação","","maxlength=180")}`,"Confirmar baixa",p=>{
    if(p.motivo==="Outro"&&!p.observacao.trim())throw Error("Descreva o motivo na observação.");
    return api("baixar",{id,motivo:[p.motivo,p.observacao.trim()].filter(Boolean).join(" · ")})
  })
}
function itemForm(id){let t=id?tool(id):{};modal(id?"Editar ferramenta":"Cadastrar ferramenta",`<div class="fields">${input("nome","Nome da ferramenta",t.name,"required")}${input("patrimonio","Patrimônio",t.asset,"required")}${input("categoria","Categoria",t.category)}${input("local","Local",t.location)}${input("unidade","Unidade de medida",t.unit,"maxlength=32")}${input("condicao","Conservação",t.condition)}${input("obs","Observações",t.notes)}
<label>Controle<select name="mode" ${t.mode==="quantity"?"disabled":""}><option value="individual">Individual</option><option value="quantity">Por quantidade</option></select></label>
${input("total","Quantidade total",t.total??1,`type=number min=${t.total===0?0:1} max=1000000 required`)}
${id&&t.mode==="quantity"?input("damaged","Unidades avariadas",t.damaged,"type=number min=0 required"):""}<label>Foto<input type="file" id="photo" accept="image/jpeg,image/png,image/webp"></label>${id?`<label>Situação<select name="estado">${opts([t.state,...["Disponível","Em manutenção","Extraviada"].filter(v=>v!==t.state)])}</select></label>${input("motivo","Motivo da alteração","","required")}`:""}</div>${scanbox(t)}`,"Salvar ferramenta",async p=>{p.total=Number(p.total);
if(id)p.anterior=t.total;
if(p.damaged!==undefined)p.damaged=Number(p.damaged);
let foto=t.photo||"";const file=el("photo").files[0];if(file){if(file.size>1048576)throw Error("Selecione uma foto de até 1 MB.");foto=await new Promise((r,j)=>{const fr=new FileReader;fr.onload=()=>r(fr.result);fr.onerror=j;fr.readAsDataURL(file)})}await api(id?"alterar":"ferramenta",{...p,foto,id})});
const mode=$("[name=mode]"), total=$("[name=total]");
mode.value=t.mode||"individual";
mode.onchange=()=>{
  if(mode.value==="individual")total.value=1;
  if(id){
    const state=$("[name=estado]");
    state.parentElement.hidden=mode.value==="quantity" && t.state!=="A conferir";
    if(mode.value==="quantity" && t.state==="A conferir")state.innerHTML=opts(["A conferir","Disponível"]);
  }
};
total.oninput=()=>{
  if(total.valueAsNumber>1 && mode.value==="individual"){
    mode.value="quantity";
    mode.onchange();
  }
};
mode.onchange();
operation=uid=>{if(data.tools.some(x=>x.uid===uid&&x.id!==id))throw Error("Etiqueta vinculada a outra ferramenta.");$("[name=uid]").value=uid;return "Etiqueta vinculada à conferência."}}
function quickScan(){
  const form=el("form");
  form.innerHTML=`<div class="row"><h2>Ler etiqueta</h2>${btn("close","Fechar ×")}</div>
    ${scanbox()}<div id="scan-result"></div>`;
  form.onsubmit=e=>{e.preventDefault();captureCode()};
  el("panel").showModal();
  operation=uid=>{
    const result=el("scan-result");
    result.replaceChildren();
    const t=data.tools.find(item=>item.uid===uid || item.asset.toUpperCase()===uid);
    if(!t)throw Error("Etiqueta sem cadastro.");
    const pending=data.items.filter(i=>i.tool===t.id && i.received<i.qty);
    result.innerHTML=`<h3>${esc(t.name)}</h3>
      <small>${esc([t.asset,t.location,t.state].filter(Boolean).join(" · "))}</small>
      <p>${t.available} disponíveis · ${t.out} emprestadas · ${t.damaged} avariadas</p>
      ${btn("stock-code","Ver no inventário")}
      ${t.available?btn("lend-code","Emprestar","primary"):""}
      ${pending.map(i=>{
        const loan=data.loans.find(l=>l.id===i.loan);
        return btn("receive-code:"+loan.id,esc("Devolver · "+details(loan).s.name+" · RM "+loan.rm+" · "+(i.qty-i.received)+" pendente(s) · "+date(loan.started)));
      }).join("")}`;
    result.onclick=e=>{
      const action=e.target.closest("button")?.dataset.do;
      if(!action)return;
      stopCamera();
      if(action==="stock-code"){
        el("panel").close();
        view="Inventário";
        term=t.uid;
        filter=t.state==="Baixada"?"Baixada":"";
        categoryFilter=locationFilter="";
        shell();
        window.scrollTo(0,0);
        return;
      }
      const loanId=Number(action.split(":")[1]);
      loanForm(loanId);
      read(t.uid);
      if(!loanId)$("[name=rm]").focus();
    };
    return "Etiqueta encontrada.";
  };
  toggleCamera(form.querySelector('[data-do="camera"]'));
}

async function damagePhoto(file){
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    await image.decode();
    const canvas=document.createElement("canvas");
    const scale=Math.min(1,1280/Math.max(image.width,image.height));
    canvas.width=Math.round(image.width*scale);
    canvas.height=Math.round(image.height*scale);
    canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.8,.6,.4]){
      const photo=canvas.toDataURL("image/jpeg",quality).split(",")[1];
      if(photo.length<=800000)return photo;
    }
    throw Error("Foto muito grande. Tente outra imagem.");
  }finally{URL.revokeObjectURL(url)}
}

function loanForm(id){const loan=id?data.loans.find(l=>l.id===id):null,items=new Map();
const due=new Date(Date.now()+4*3600000);due.setMinutes(due.getMinutes()-due.getTimezoneOffset());
modal(id?"Conferir devolução":"Novo empréstimo",id?`<p>${esc(details(loan).s.name)} · RM ${esc(loan.rm)}</p><small>Em aberto: ${details(loan).open.map(i=>(i.qty-i.received)+" × "+esc(tool(i.tool).name)).join(", ")}</small>`+scanbox()+`<div id="picked"></div><label class="check"><input type="checkbox" name="falta">Encerrar conferência e sinalizar itens faltantes</label>`:`<div class="fields">${input("rm","RM do aluno","","required list=rms")}<datalist id="rms">${data.students.map(s=>`<option value="${esc(s.rm)}">${esc(s.name)}</option>`).join("")}</datalist>${input("nome","Nome do aluno","","required")}${input("curso","Curso","","required")}${input("ano","Ano / turma","","required")}${input("prazo","Devolver até",due.toISOString().slice(0,16),"type=datetime-local required")}</div>${scanbox()}<div id="picked"></div>`,id?"Confirmar conferência":"Confirmar empréstimo",async p=>{
  const itens=[];
  let size=0;
  for(const {file,...item} of items.values()){
    if(file && item.bad>0){
      item.photo=await damagePhoto(file);
      size+=item.photo.length;
      if(size>1900000)throw Error("Envie as fotos em devoluções parciais. Limite de 1,9 MB por envio.");
    }
    itens.push(item);
  }
  if(id)return api("devolver",{id,itens,falta:!!p.falta});
  return api("emprestar",{...p,prazo:new Date(p.prazo).getTime()/1000,itens});
});
if(!id)$("[name=rm]").oninput=e=>{const s=data.students.find(s=>s.rm===e.target.value);for(const [k,v] of [["nome","name"],["curso","course"],["ano","year"]]){const f=$(`[name=${k}]`);f.value=s?s[v]:"";f.readOnly=!!s}};
function limit(t){
  if(!id)return t.available;
  const line=details(loan).open.find(i=>i.tool===t.id);
  return line ? line.qty-line.received : 0;
}
function picked(){
  const list=el("picked");
  list.innerHTML=[...items.values()].map(i=>{
    const t=tool(i.id);
    return `<div class="list"><div class="row"><strong>${esc(t.name)} · ${esc(t.asset)}</strong>
      <button type="button" data-drop="${i.id}">Remover</button></div>
      <small>${id?"Pendentes":"Disponíveis"} · ${limit(t)}</small>
      <div class="fields"><label>Quantidade ${t.unit?"("+esc(t.unit)+")":""}<input type="number" data-qty="${i.id}" min="1" max="${limit(t)}" value="${i.qty}" required ${t.mode==="individual"?"readonly":""}></label>
      ${id?`<label>Com avaria<input type="number" data-bad="${i.id}" min="0" max="${i.qty}" value="${i.bad}" required></label>
        <label data-evidence="${i.id}" ${i.bad?"":"hidden"}>Foto da avaria (opcional)
          <input type="file" accept="image/*" capture="environment" data-photo="${i.id}">
          <small>${i.file?"Foto selecionada":""}</small>
        </label>`:""}</div></div>`;
  }).join("");
  list.onclick=e=>{
    if(e.target.dataset.drop){items.delete(+e.target.dataset.drop);picked()}
  };
  list.oninput=e=>{
    const {qty,bad}=e.target.dataset;
    if(qty){
      const row=items.get(+qty);
      row.qty=e.target.valueAsNumber;
      if(id)list.querySelector(`[data-bad="${qty}"]`).max=row.qty;
    }
    if(bad){
      const row=items.get(+bad);
      row.bad=e.target.valueAsNumber;
      list.querySelector(`[data-evidence="${bad}"]`).hidden=!(row.bad>0);
    }
  };
  list.onchange=e=>{
    const key=e.target.dataset.photo;
    if(!key)return;
    const row=items.get(+key);
    row.file=e.target.files[0];
    e.target.nextElementSibling.textContent=row.file?"Foto selecionada":"";
  };
}
picked();
operation=uid=>{
  const t=data.tools.find(x=>x.uid===uid);
  if(!t)throw Error("Etiqueta sem cadastro.");
  const item=items.get(t.id)||{id:t.id,qty:0,bad:0};
  if(!limit(t))throw Error(id?"Sem pendência para este código neste empréstimo.":"Sem estoque disponível.");
  if(!Number.isInteger(item.qty)||item.qty<0||item.qty>=limit(t))throw Error(id?"Limite desta devolução atingido.":"Estoque insuficiente.");
  item.qty++;
  items.set(t.id,item);
  picked();
  return t.name+" · "+item.qty+" na conferência.";
};
if(!matchMedia("(pointer: coarse)").matches)el("barcode").focus();
}

function read(uid){if(!operation||!el("panel").open)return;let ok=true;try{if(!uid||uid.length>128)throw Error("Código inválido.");el("feedback").textContent=operation(uid)}catch(e){el("feedback").textContent=e.message;ok=false}el("feedback").className=ok?"good":"alert";const box=$(".scan");box.classList.remove("live");void box.offsetWidth;box.classList.add("live");try{tone??=new AudioContext();const osc=tone.createOscillator(),g=tone.createGain();osc.connect(g);g.connect(tone.destination);osc.frequency.value=ok?760:260;g.gain.value=.04;osc.start();osc.stop(tone.currentTime+.075)}catch{}}
let tone;
if("serviceWorker" in navigator){
  navigator.serviceWorker.register("/sw.js").catch(()=>msg("Falha ao preparar a instalação do aplicativo."));
}
async function usb(){if(port){msg("Leitor USB conectado.");return}if(!navigator.serial)throw Error("Abra o MakerScan no Edge ou Chrome para usar USB.");const device=await navigator.serial.requestPort();await device.open({baudRate:115200});port=device;shell();let buf="",decoder=new TextDecoder(),seen=new Set();const reader=device.readable.getReader();try{while(true){const {done,value}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});let n;while((n=buf.indexOf("\n"))>=0){const line=buf.slice(0,n);buf=buf.slice(n+1);try{const e=JSON.parse(line);if(e.event&&/^[0-9A-F]{8,20}$/.test(e.uid)&&!seen.has(e.event)){seen.add(e.event);if(seen.size>512)seen.delete(seen.values().next().value);read(e.uid)}}catch{}}if(buf.length>4096)buf=""}}finally{reader.releaseLock();await device.close().catch(()=>{});port=null;shell();if(el("feedback"))el("feedback").textContent="Leitor desconectado. Reconecte para continuar.";msg("USB desconectado.")}}
document.onclick=async e=>{const b=e.target.closest("[data-do]");if(!b)return;const [cmd,arg]=b.dataset.do.split(":");try{if(cmd==="nav"){window.scrollTo(0,0);view=arg;categoryFilter=locationFilter=filter=term="";await refresh();shell()}if(cmd==="scan"){await refresh();quickScan()}
if(cmd==="excel"){
  b.disabled=true;
  b.textContent="Gerando…";
  try{
    const [{downloadInventory},rows]=await Promise.all([
      import("/inventory-export.js"),api("inventario-excel")
    ]);
    await downloadInventory(rows);
  }finally{
    b.disabled=false;
    b.textContent="Baixar Excel";
  }
}
if(cmd==="service" || cmd==="release"){
  await refresh();
  maintenance(tool(+arg),cmd==="release");
}
if(cmd==="report")exportReport(arg);
if(cmd==="late"){
  view="Empréstimos";
  filter="Em atraso";
  term="";
  shell();
  window.scrollTo(0,0);
}
if(cmd==="label"){
  await refresh();
  const item=tool(Number(arg));
  if(!item || item.state==="Baixada")throw Error("Cadastro indisponível.");
  view="Etiquetas";
  filter=term="";
  shell(item);
  window.scrollTo(0,0);
}
if(cmd==="damage"){
  el("form").innerHTML=`<div class="row"><h2>Foto da avaria</h2>${btn("close","Fechar ×")}</div>
    <img class="damage-photo" src="/avarias/${Number(arg)}" alt="Avaria registrada na devolução">`;
  el("form").onsubmit=e=>e.preventDefault();
  el("panel").showModal();
}
if(cmd==="generate"){
  const field=el("barcode");
  if(field.value.trim()){el("feedback").textContent="Limpe o campo para gerar outro código.";return}
  do {
    field.value="MS"+crypto.randomUUID().slice(0,8).toUpperCase();
  } while(data.tools.some(t=>t.uid===field.value));
  el("feedback").textContent="Código gerado. Salve o cadastro para imprimir.";
}
if(cmd==="close")el("panel").close();if(cmd==="new"){await refresh();loanForm()}if(cmd==="return"){await refresh();loanForm(+arg)}if(cmd==="add")itemForm();if(cmd==="edit"){await refresh();if(tool(+arg).out)adjustStock(+arg);else itemForm(+arg)}if(cmd==="retire")retireTool(+arg);if(cmd==="reader")await usb();if(cmd==="include")captureCode();if(cmd==="camera")await toggleCamera(b);if(cmd==="user")modal("Cadastrar operador",input("usuario","Usuário","","required")+input("senha","Senha inicial","","type=password minlength=8 required"),"Criar acesso",p=>api("usuario",p));if(cmd==="logout"){await api("sair",{});location.reload()}if(cmd==="csv"){downloadCSV("historico",[["Data","Movimento","Ferramenta","Aluno / RM","Operador","Detalhe"],...hist().map(histrow)])}}catch(err){const f=$("#panel[open] .err");if(f)f.textContent=err.message;else msg(err.message)}};
el("panel").onclose=()=>{stopCamera();operation=null};setInterval(()=>{if(auth?.user&&!el("panel").open&&["Empréstimos","Inventário","Histórico","Gestão"].includes(view)&&!document.hidden&&data)refresh().then(changed=>{if(changed!==false || (["Gestão","Empréstimos"].includes(view) && data.loans.some(l=>l.due>lastDraw && l.due<=Date.now()/1000)))render()}).catch(e=>msg(e.message))},10000);start().catch(e=>msg(e.message))
})();
