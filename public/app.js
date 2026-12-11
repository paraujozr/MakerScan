(function frontend(){
const $=s=>document.querySelector(s), el=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=t=>new Date(t*1000).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
let auth,data,view="Empréstimos",term="",filter="",from="",until="",port=null,operation=null,timer;
async function api(path,p){const r=await fetch("/"+path,p?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)}:{});const v=await r.json();if(!r.ok)throw Error(v.error);return v}
function msg(t){el("toast").textContent=t;clearTimeout(timer);timer=setTimeout(()=>el("toast").textContent="",4500)}
const input=(key,title,v="",attr="")=>`<label>${title}<input name="${key}" value="${esc(v)}" ${attr}></label>`;
const btn=(cmd,label,cls="")=>`<button type="button" class="${cls}" data-do="${esc(cmd)}">${label}</button>`;
const opts=xs=>xs.map(x=>`<option>${esc(x)}</option>`).join("");
const tool=id=>data.tools.find(t=>t.id===id);
function details(l){
  const items=data.items.filter(i=>i.loan===l.id),open=items.filter(i=>!i.returned);
  const s=data.students.find(s=>s.rm===l.rm);
  const damage=new Set(data.history.filter(h=>h.loan===l.id&&h.action==="Devolução"&&h.detail==="Em manutenção").map(h=>h.tool));
  for(const i of items)if(i.bad)damage.add(i.tool);
  const missing=open.length>0&&(l.flag||l.due<Date.now()/1000);
  const status=damage.size?"Com avaria":missing?"Pendente":!open.length?"Concluído":items.some(i=>i.received)?"Devolução parcial":"Em andamento";
  return {items,open,s,damage,missing,status};
}
function studentCard(l){
  const closed=!l.open.length, returned=l.items.reduce((n,i)=>n+i.received,0),total=l.items.reduce((n,i)=>n+i.qty,0);
  const tone=l.damage.size||l.missing?"issue":closed?"done":"out";
  const name=l.s.name.trim().split(/ +/);
  const initials=(name[0][0]+(name.length>1?name.at(-1)[0]:"")).toUpperCase();
  const label=l.damage.size?(closed?"Finalizado com avaria":"Com avaria"):l.status;
  const tools=l.items.map(i=>{
    const t=tool(i.tool), damaged=l.damage.has(i.tool);
    const state=damaged?"⚠ Avaria":i.returned?"✓ Devolvida":l.missing?"⚠ Falta":"Em uso";
    return `<li><div><strong>${esc(t.name)}</strong><small>${esc(t.asset)} · ${i.qty-i.received} em aberto${i.bad?" · "+i.bad+" com avaria":""}</small></div><span class="${damaged||(!i.returned&&l.missing)?"alert":i.returned?"good":""}">${state}</span></li>`
  }).join("");
  return `<article class="student-card ${tone}"><div class="card-cap"><small>#${String(l.id).padStart(3,"0")}</small><span class="status-chip">${label}</span></div><div class="student-id"><span class="avatar" aria-hidden="true">${esc(initials)}</span><div><h3>${esc(l.s.name)}</h3><small>RM ${esc(l.rm)} · ${esc(l.s.year)}</small><small>${esc(l.s.course)}</small></div></div><ul class="kit">${tools}</ul><div class="progress-label">Devolução <b>${returned} / ${total}</b></div><progress value="${returned}" max="${total}" aria-label="Ferramentas devolvidas"></progress><div class="meta">Retirada ${date(l.started)} · ${esc(l.operator)}<br>Prazo ${date(l.due)}</div>${closed?"":btn("return:"+l.id,"Registrar devolução →")}</article>`
}
function match(...vs){const norm=x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();return norm(vs.join(" ")).includes(norm(term))}
async function start(){auth=await api("status");if(!auth.user){el("app").innerHTML=`<form class="gate"><img class="logo" src="./brand.svg" alt="MakerScan"><div class="eyebrow">${auth.demo?"Demonstração · dados fictícios":"Maker Lab · acesso da equipe"}</div><h1>${auth.setup?"Criar administrador":"Entrar no laboratório"}</h1>${input("usuario","Usuário",auth.demo?"demo":"","required autocomplete=username")}${input("senha","Senha",auth.demo?"makerscan-demo":"","type=password required minlength=8")}<button class="primary">${auth.setup?"Criar e entrar":"Entrar"}</button><div class="err"></div></form>`;$(".gate").onsubmit=async e=>{e.preventDefault();try{await api(auth.setup?"iniciar":"entrar",Object.fromEntries(new FormData(e.target)));await start()}catch(err){$(".err").textContent=err.message}};return}await refresh();shell()}
async function refresh(){
  data=await api("dados");
  const outstanding=new Map();
  for(const i of data.items){
    outstanding.set(i.tool,(outstanding.get(i.tool)||0)+i.qty-i.received);
  }
  for(const t of data.tools){
    t.out=outstanding.get(t.id)||0;
    t.available=t.state==="Disponível"?t.total-t.out-t.damaged:0;
  }
}
function shell(){
  const account = esc(auth.user) + (auth.demo ? " · Demo" : "");
  const reader = btn("reader", auth.demo ? "Leitor USB" : port ? "Serial conectado" : "Conectar serial");
  const views = ["Empréstimos", "Inventário", "Histórico", ...(auth.role === "admin" ? ["Equipe"] : [])];
  const navigation = views.map(n => btn("nav:"+n,n,n===view?"on":"")).join("");
  const logout = btn("logout","Sair","exit");
  el("app").innerHTML = `<header>
    <img class="logo" src="./brand.svg" alt="MakerScan">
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
  render();
}
function render(){const loans=data.loans.map(l=>({...l,...details(l)})).reverse(),active=loans.filter(l=>l.open.length);
let html=`<div class="eyebrow">Maker Lab &nbsp;/&nbsp; ${esc(view)}</div><div class="heading"><h1>${view==="Empréstimos"?"Painel de empréstimos":view}</h1>${view==="Empréstimos"?btn("new","+ Novo empréstimo","primary"):view==="Inventário"?btn("add","+ Cadastrar ferramenta","primary"):view==="Histórico"?btn("csv","Exportar CSV"):""}</div>`;
if(view==="Empréstimos"){const stats=[[data.tools.reduce((n,t)=>n+t.available,0),"Disponíveis"],[data.tools.reduce((n,t)=>n+t.out,0),"Emprestadas"],[active.length,"Empréstimos ativos"],[loans.filter(l=>l.missing||l.damage.size).length,"Com pendência"]];html+=`<div class="stats">${stats.map(([n,k])=>`<div class="stat"><small>${k}</small><strong>${String(n).padStart(2,"0")}</strong></div>`).join("")}</div><div class="filters"><h2>Empréstimos da equipe</h2><select id="filter" aria-label="Filtrar situação">${opts(["Todos","Em andamento","Devolução parcial","Pendente","Com avaria","Concluído"])}</select></div>`;
const shown=loans.filter(l=>(!filter||filter==="Todos"||(filter==="Concluído"?!l.open.length:filter==="Pendente"?l.missing:filter==="Devolução parcial"?l.open.length&&l.items.some(i=>i.received):l.status===filter))&&match(l.s.name,l.rm,...l.items.map(i=>tool(i.tool).name+" "+tool(i.tool).asset)));
html+=`<div class="loan-grid">${shown.map(studentCard).join("")||empty("Nenhum empréstimo nesta seleção.")}</div>`}
if(view==="Inventário")html+=inventory();
if(view==="Histórico"){html+=`<div class="filters">${input("from","De",from,"type=date")}${input("until","Até",until,"type=date")}<select id="filter" aria-label="Movimento">${opts(["Todos",...new Set(data.history.map(h=>h.action))])}</select></div><div class="scroll"><table><thead><tr>${["Data","Movimento","Ferramenta","Aluno / RM","Operador","Detalhe"].map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${hist().map(h=>`<tr>${histrow(h).map(v=>`<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`}
if(view==="Equipe")html+=`<article style="margin-top:28px"><h2>Acesso da equipe</h2><p class="muted">Cada colaborador registra retiradas e devoluções com seu próprio usuário.</p>${btn("user","Cadastrar operador")}</article>`;
$("main").innerHTML=html;if(el("filter")){el("filter").value=filter||"Todos";el("filter").onchange=e=>{filter=e.target.value;render()}}for(const k of ["from","until"]){const f=$(`[name=${k}]`);if(f)f.onchange=()=>{if(k==="from")from=f.value;else until=f.value;render()}}}
function empty(t){return `<div class="empty">${t}</div>`}
function hist(){return data.history.filter(h=>match(h.student,h.rm,h.toolname,h.asset,h.operator,h.detail)&&(!filter||filter==="Todos"||h.action===filter)&&(!from||h.at*1000>=new Date(from+"T00:00").getTime())&&(!until||h.at*1000<=new Date(until+"T23:59:59.999").getTime()))}
function histrow(h){return [date(h.at),h.action,[h.asset,h.toolname].filter(Boolean).join(" · "),[h.student,h.rm].filter(Boolean).join(" · "),h.operator,h.detail]}
function modal(title,body,submit,save){const f=el("form");f.innerHTML=`<div class="row"><h2>${title}</h2>${btn("close","Fechar ×")}</div>${body}<div class="err" role="alert"></div><button class="primary">${submit}</button>`;el("panel").showModal();f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector("button.primary");b.disabled=true;try{await save(Object.fromEntries(new FormData(f)));el("panel").close();await refresh();render();msg("Registro salvo.")}catch(err){f.querySelector(".err").textContent=err.message}finally{b.disabled=false}}}
function scanbox(item){
  return `<div class="scan">
    <label>Código da etiqueta · USB ou digitação
      <input id="barcode" ${item?`name="uid" required value="${esc(item.uid)}"`:""} maxlength="128" autocomplete="off" placeholder="Leia o código ou digite e pressione Enter">
    </label>
    <div class="scan-actions">${item?"":btn("include","Adicionar código")}${btn("camera","Câmera")}</div>
    <video id="preview" playsinline muted hidden></video>
    <div id="feedback" role="status"></div>
    ${auth.demo?`<details><summary>Simular leitura</summary>
      <select id="sample" aria-label="Etiqueta simulada">${data.tools.filter(t=>t.state!=="Baixada").map(t=>`<option value="${esc(t.uid)}">${esc(t.asset+" · "+t.name)}</option>`).join("")}<option value="nova">Nova etiqueta</option></select>
      ${btn("simulate","Simular leitura")}</details>`:""}</div>`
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
function inventory(){
  const groups=new Map();
  for(const t of data.tools){
    const active=t.state!=="Baixada";
    if(active===(filter==="Baixada"))continue;
    const key=JSON.stringify([t.name.trim().toLowerCase(),t.category?.trim().toLowerCase()||"",t.mode]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(t);
  }
  const cards=[];
  for(const group of groups.values()){
    if(!group.some(t=>match(t.name,t.asset,t.uid,t.category,t.location)))continue;
    const sum=key=>group.reduce((n,t)=>n+t[key],0);
    const counts={"Disponível":sum("available"),"Emprestada":sum("out"),"Em manutenção":sum("damaged")};
    if(filter in counts && !counts[filter])continue;
    if(filter==="Extraviada"&&!group.some(t=>t.state===filter))continue;
    const first=group[0];
    const rows=group.map(t=>`<section class="stock-entry">
      <strong>${esc(t.asset)}</strong> · ${esc(t.state)}
      <small>Código ${esc(t.uid)} · ${esc(t.location||"")}</small>
      ${group.length>1&&t.mode==="quantity"?`<small>${t.available} de ${t.total} disponíveis · ${t.out} emprestadas · ${t.damaged} avariadas</small>`:""}
      ${t.photo?`<img class="thumb" src="${esc(t.photo)}" alt="">`:""}
      <small>${esc([t.condition,t.notes].filter(Boolean).join(" · "))}</small>
      ${auth.role==="admin"&&!["Baixada","Extraviada"].includes(t.state)?btn("stock:"+t.id,"Ajustar quantidade"):""}
      ${auth.role==="admin"&&!t.out&&t.state!=="Baixada"?btn("edit:"+t.id,"Editar cadastro")+btn("retire:"+t.id,"Excluir do inventário","retire"):""}
      </section>`).join("");
    cards.push(`<article><div class="row"><h3>${esc(first.name)}</h3><span class="badge">${first.mode==="quantity"?"Por quantidade":"Individual"}</span></div>
      <div class="stock-counts">${[["Disponíveis",sum("available")],["Emprestadas",sum("out")],["Avariadas",sum("damaged")],["Total",sum("total")]].map(([label,n])=>`<div><small>${label}</small><b>${n}</b></div>`).join("")}</div>
      ${group.length>1?`<details><summary>${group.length} cadastros</summary>${rows}</details>`:rows}</article>`);
  }
  return `<div class="filters"><select id="filter" aria-label="Situação">${opts(["Todos","Disponível","Emprestada","Em manutenção","Extraviada","Baixada"])}</select></div><div class="grid">${cards.join("")||empty("Nenhuma ferramenta nesta seleção.")}</div>`;
}

function adjustStock(id){
  const t=tool(id);
  const minimum=Math.max(1,t.out+t.damaged);
  modal("Ajustar quantidade",`<p><strong>${esc(t.name)}</strong> · ${esc(t.asset)}</p>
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
function itemForm(id){let t=id?tool(id):{};modal(id?"Editar ferramenta":"Cadastrar ferramenta",`<div class="fields">${input("nome","Nome da ferramenta",t.name,"required")}${input("patrimonio","Patrimônio",t.asset,"required")}${input("categoria","Categoria",t.category)}${input("local","Local",t.location)}${input("condicao","Conservação",t.condition)}${input("obs","Observações",t.notes)}
<label>Controle<select name="mode" ${t.mode==="quantity"?"disabled":""}><option value="individual">Individual</option><option value="quantity">Por quantidade</option></select></label>
${input("total","Quantidade total",t.total||1,"type=number min=1 max=1000000 required")}
${id&&t.mode==="quantity"?input("damaged","Unidades avariadas",t.damaged,"type=number min=0 required"):""}<label>Foto<input type="file" id="photo" accept="image/jpeg,image/png,image/webp"></label>${id?`<label>Situação<select name="estado">${opts([t.state,...["Disponível","Em manutenção","Extraviada"].filter(v=>v!==t.state)])}</select></label>${input("motivo","Motivo da alteração","","required")}`:""}</div>${scanbox(t)}`,"Salvar ferramenta",async p=>{p.total=Number(p.total);
if(id)p.anterior=t.total;
if(p.damaged!==undefined)p.damaged=Number(p.damaged);
let foto=t.photo||"";const file=el("photo").files[0];if(file){if(file.size>1048576)throw Error("Selecione uma foto de até 1 MB.");foto=await new Promise((r,j)=>{const fr=new FileReader;fr.onload=()=>r(fr.result);fr.onerror=j;fr.readAsDataURL(file)})}await api(id?"alterar":"ferramenta",{...p,foto,id})});
const mode=$("[name=mode]"), total=$("[name=total]");
mode.value=t.mode||"individual";
mode.onchange=()=>{
  if(mode.value==="individual")total.value=1;
  if(id)$("[name=estado]").parentElement.hidden=mode.value==="quantity";
};
total.oninput=()=>{
  if(total.valueAsNumber>1 && mode.value==="individual"){
    mode.value="quantity";
    mode.onchange();
  }
};
mode.onchange();
operation=uid=>{if(data.tools.some(x=>x.uid===uid&&x.id!==id))throw Error("Etiqueta vinculada a outra ferramenta.");$("[name=uid]").value=uid;return "Etiqueta vinculada à conferência."}}
function loanForm(id){const loan=id?data.loans.find(l=>l.id===id):null,items=new Map();
const due=new Date(Date.now()+4*3600000);due.setMinutes(due.getMinutes()-due.getTimezoneOffset());
modal(id?"Conferir devolução":"Novo empréstimo",id?`<p>${esc(details(loan).s.name)} · RM ${esc(loan.rm)}</p><small>Em aberto: ${details(loan).open.map(i=>(i.qty-i.received)+" × "+esc(tool(i.tool).name)).join(", ")}</small>`+scanbox()+`<div id="picked"></div><label class="check"><input type="checkbox" name="falta">Encerrar conferência e sinalizar itens faltantes</label>`:`<div class="fields">${input("rm","RM do aluno","","required list=rms")}<datalist id="rms">${data.students.map(s=>`<option value="${esc(s.rm)}">${esc(s.name)}</option>`).join("")}</datalist>${input("nome","Nome do aluno","","required")}${input("curso","Curso","","required")}${input("ano","Ano / turma","","required")}${input("prazo","Devolver até",due.toISOString().slice(0,16),"type=datetime-local required")}</div>${scanbox()}<div id="picked"></div>`,id?"Confirmar conferência":"Confirmar empréstimo",p=>id?api("devolver",{id,itens:[...items.values()],falta:!!p.falta}):api("emprestar",{...p,prazo:new Date(p.prazo).getTime()/1000,itens:[...items.values()]}));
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
      <div class="fields"><label>Quantidade<input type="number" data-qty="${i.id}" min="1" max="${limit(t)}" value="${i.qty}" required ${t.mode==="individual"?"readonly":""}></label>
      ${id?`<label>Com avaria<input type="number" data-bad="${i.id}" min="0" max="${i.qty}" value="${i.bad}" required></label>`:""}</div></div>`;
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
    if(bad)items.get(+bad).bad=e.target.valueAsNumber;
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
el("barcode").focus();
}

function read(uid){if(!operation||!el("panel").open)return;let ok=true;try{if(!uid||uid.length>128)throw Error("Código inválido.");el("feedback").textContent=operation(uid)}catch(e){el("feedback").textContent=e.message;ok=false}el("feedback").className=ok?"good":"alert";const box=$(".scan");box.classList.remove("live");void box.offsetWidth;box.classList.add("live");try{tone??=new AudioContext();const osc=tone.createOscillator(),g=tone.createGain();osc.connect(g);g.connect(tone.destination);osc.frequency.value=ok?760:260;g.gain.value=.04;osc.start();osc.stop(tone.currentTime+.075)}catch{}}
let tone;
async function usb(){if(auth.demo){msg("No cadastro ou na conferência, selecione o campo de código e use o leitor USB com Enter.");return}if(port){msg("Leitor USB conectado.");return}if(!navigator.serial)throw Error("Abra o MakerScan no Edge ou Chrome para usar USB.");const device=await navigator.serial.requestPort();await device.open({baudRate:115200});port=device;shell();let buf="",decoder=new TextDecoder(),seen=new Set();const reader=device.readable.getReader();try{while(true){const {done,value}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});let n;while((n=buf.indexOf("\n"))>=0){const line=buf.slice(0,n);buf=buf.slice(n+1);try{const e=JSON.parse(line);if(e.event&&/^[0-9A-F]{8,20}$/.test(e.uid)&&!seen.has(e.event)){seen.add(e.event);if(seen.size>512)seen.delete(seen.values().next().value);read(e.uid)}}catch{}}if(buf.length>4096)buf=""}}finally{reader.releaseLock();await device.close().catch(()=>{});port=null;shell();if(el("feedback"))el("feedback").textContent="Leitor desconectado. Reconecte para continuar.";msg("USB desconectado.")}}
document.onclick=async e=>{const b=e.target.closest("[data-do]");if(!b)return;const [cmd,arg]=b.dataset.do.split(":");try{if(cmd==="nav"){window.scrollTo(0,0);view=arg;filter=term="";await refresh();shell()}if(cmd==="close")el("panel").close();if(cmd==="new"){await refresh();loanForm()}if(cmd==="return"){await refresh();loanForm(+arg)}if(cmd==="add")itemForm();if(cmd==="stock"){await refresh();adjustStock(+arg)}if(cmd==="edit")itemForm(+arg);if(cmd==="retire")retireTool(+arg);if(cmd==="reader")await usb();if(cmd==="include")captureCode();if(cmd==="camera")await toggleCamera(b);if(cmd==="simulate"){const s=el("sample").value;read(s==="nova"?"04"+crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase():s)}if(cmd==="user")modal("Cadastrar operador",input("usuario","Usuário","","required")+input("senha","Senha inicial","","type=password minlength=8 required"),"Criar acesso",p=>api("usuario",p));if(cmd==="logout"){await api("sair",{});location.reload()}if(cmd==="csv"){const cell=v=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};const csv=[["Data","Movimento","Ferramenta","Aluno / RM","Operador","Detalhe"],...hist().map(histrow)].map(row=>row.map(cell).join(";")).join("\r\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));a.download="MakerScan-historico.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}}catch(err){const f=$("#panel[open] .err");if(f)f.textContent=err.message;else msg(err.message)}};
el("panel").onclose=()=>{stopCamera();operation=null};setInterval(()=>{if(auth?.user&&!el("panel").open&&view==="Empréstimos"&&data)refresh().then(render).catch(e=>msg(e.message))},30000);start().catch(e=>msg(e.message))
})();
