(function frontend(){
const $=s=>document.querySelector(s), el=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=t=>new Date(t*1000).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
let auth,data,view="Empréstimos",term="",filter="",from="",until="",port=null,operation=null,timer;
const api=window.demoAPI;
function msg(t){el("toast").textContent=t;clearTimeout(timer);timer=setTimeout(()=>el("toast").textContent="",4500)}
const input=(key,title,v="",attr="")=>`<label>${title}<input name="${key}" value="${esc(v)}" ${attr}></label>`;
const btn=(cmd,label,cls="")=>`<button type="button" class="${cls}" data-do="${esc(cmd)}">${label}</button>`;
const opts=xs=>xs.map(x=>`<option>${esc(x)}</option>`).join("");
const tool=id=>data.tools.find(t=>t.id===id);
function details(l){
  const items=data.items.filter(i=>i.loan===l.id),open=items.filter(i=>!i.returned);
  const s=data.students.find(s=>s.rm===l.rm);
  const damage=new Set(data.history.filter(h=>h.loan===l.id&&h.action==="Devolução"&&h.detail==="Em manutenção").map(h=>h.tool));
  const missing=open.length>0&&(l.flag||l.due<Date.now()/1000);
  const status=damage.size?"Com avaria":missing?"Pendente":!open.length?"Concluído":open.length<items.length?"Devolução parcial":"Em andamento";
  return {items,open,s,damage,missing,status};
}
function studentCard(l){
  const closed=!l.open.length, returned=l.items.length-l.open.length;
  const tone=l.damage.size||l.missing?"issue":closed?"done":"out";
  const name=l.s.name.trim().split(/ +/);
  const initials=(name[0][0]+(name.length>1?name.at(-1)[0]:"")).toUpperCase();
  const label=l.damage.size?(closed?"Finalizado com avaria":"Com avaria"):l.status;
  const tools=l.items.map(i=>{
    const t=tool(i.tool), damaged=l.damage.has(i.tool);
    const state=damaged?"⚠ Avaria":i.returned?"✓ Devolvida":l.missing?"⚠ Falta":"Em uso";
    return `<li><div><strong>${esc(t.name)}</strong><small>${esc(t.asset)}</small></div><span class="${damaged||(!i.returned&&l.missing)?"alert":i.returned?"good":""}">${state}</span></li>`
  }).join("");
  return `<article class="student-card ${tone}"><div class="card-cap"><small>#${String(l.id).padStart(3,"0")}</small><span class="status-chip">${label}</span></div><div class="student-id"><span class="avatar" aria-hidden="true">${esc(initials)}</span><div><h3>${esc(l.s.name)}</h3><small>RM ${esc(l.rm)} · ${esc(l.s.year)}</small><small>${esc(l.s.course)}</small></div></div><ul class="kit">${tools}</ul><div class="progress-label">Devolução <b>${returned} / ${l.items.length}</b></div><progress value="${returned}" max="${l.items.length}" aria-label="Ferramentas devolvidas"></progress><div class="meta">Retirada ${date(l.started)} · ${esc(l.operator)}<br>Prazo ${date(l.due)}</div>${closed?"":btn("return:"+l.id,"Registrar devolução →")}</article>`
}
function match(...vs){const norm=x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();return norm(vs.join(" ")).includes(norm(term))}
async function start(){auth=await api("status");if(!auth.user){el("app").innerHTML=`<form class="gate"><img class="logo" src="./brand.svg" alt="MakerScan"><div class="eyebrow">${auth.demo?"Demonstração · dados fictícios":"Maker Lab · acesso da equipe"}</div><h1>${auth.setup?"Criar administrador":"Entrar no laboratório"}</h1>${input("usuario","Usuário",auth.demo?"demo":"","required autocomplete=username")}${input("senha","Senha",auth.demo?"makerscan-demo":"","type=password required minlength=8")}<button class="primary">${auth.setup?"Criar e entrar":"Entrar"}</button><div class="err"></div></form>`;$(".gate").onsubmit=async e=>{e.preventDefault();try{await api(auth.setup?"iniciar":"entrar",Object.fromEntries(new FormData(e.target)));await start()}catch(err){$(".err").textContent=err.message}};return}await refresh();shell()}
async function refresh(){data=await api("dados")}
function shell(){
  const account = esc(auth.user) + (auth.demo ? " · Demo" : "");
  const reader = btn("reader", auth.demo ? "Leitor simulado" : port ? "USB conectado" : "Conectar USB");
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
if(view==="Empréstimos"){const stats=[[data.tools.filter(t=>t.state==="Disponível").length,"Disponíveis"],[data.tools.filter(t=>t.state==="Emprestada").length,"Emprestadas"],[active.length,"Empréstimos ativos"],[loans.filter(l=>l.missing||l.damage.size).length,"Com pendência"]];html+=`<div class="stats">${stats.map(([n,k])=>`<div class="stat"><small>${k}</small><strong>${String(n).padStart(2,"0")}</strong></div>`).join("")}</div><div class="filters"><h2>Empréstimos da equipe</h2><select id="filter" aria-label="Filtrar situação">${opts(["Todos","Em andamento","Devolução parcial","Pendente","Com avaria","Concluído"])}</select></div>`;
const shown=loans.filter(l=>(!filter||filter==="Todos"||(filter==="Concluído"?!l.open.length:filter==="Pendente"?l.missing:l.status===filter))&&match(l.s.name,l.rm,...l.items.map(i=>tool(i.tool).name+" "+tool(i.tool).asset)));
html+=`<div class="loan-grid">${shown.map(studentCard).join("")||empty("Nenhum empréstimo nesta seleção.")}</div>`}
if(view==="Inventário"){html+=`<div class="filters"><select id="filter" aria-label="Situação">${opts(["Todos","Disponível","Emprestada","Em manutenção","Extraviada","Baixada"])}</select></div><div class="grid">${data.tools.filter(t=>((!filter||filter==="Todos")?t.state!=="Baixada":t.state===filter)&&match(t.name,t.asset,t.uid,t.category,t.location)).map(t=>`<article><div class="row"><span class="eyebrow">${esc(t.asset)}</span><span class="badge">${esc(t.state)}</span></div><h3>${esc(t.name)}</h3>${t.photo?`<img class="thumb" src="${esc(t.photo)}" alt="">`:""}<small>${esc([t.category,t.location,t.condition].filter(Boolean).join(" · "))}<br>UID ${esc(t.uid)}<br>${esc(t.notes)}</small>${auth.role==="admin"&&!["Emprestada","Baixada"].includes(t.state)?btn("edit:"+t.id,"Editar cadastro")+btn("retire:"+t.id,"Excluir do inventário","retire"):""}</article>`).join("")||empty("Cadastre a primeira ferramenta para começar.")}</div>`}
if(view==="Histórico"){html+=`<div class="filters">${input("from","De",from,"type=date")}${input("until","Até",until,"type=date")}<select id="filter" aria-label="Movimento">${opts(["Todos",...new Set(data.history.map(h=>h.action))])}</select></div><div class="scroll"><table><thead><tr>${["Data","Movimento","Ferramenta","Aluno / RM","Operador","Detalhe"].map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${hist().map(h=>`<tr>${histrow(h).map(v=>`<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`}
if(view==="Equipe")html+=`<article style="margin-top:28px"><h2>Acesso da equipe</h2><p class="muted">Cada colaborador registra retiradas e devoluções com seu próprio usuário.</p>${btn("user","Cadastrar operador")}</article>`;
$("main").innerHTML=html;if(el("filter")){el("filter").value=filter||"Todos";el("filter").onchange=e=>{filter=e.target.value;render()}}for(const k of ["from","until"]){const f=$(`[name=${k}]`);if(f)f.onchange=()=>{if(k==="from")from=f.value;else until=f.value;render()}}}
function empty(t){return `<div class="empty">${t}</div>`}
function hist(){return data.history.filter(h=>match(h.student,h.rm,h.toolname,h.asset,h.operator,h.detail)&&(!filter||filter==="Todos"||h.action===filter)&&(!from||h.at*1000>=new Date(from+"T00:00").getTime())&&(!until||h.at*1000<=new Date(until+"T23:59:59.999").getTime()))}
function histrow(h){return [date(h.at),h.action,[h.asset,h.toolname].filter(Boolean).join(" · "),[h.student,h.rm].filter(Boolean).join(" · "),h.operator,h.detail]}
function modal(title,body,submit,save){const f=el("form");f.innerHTML=`<div class="row"><h2>${title}</h2>${btn("close","Fechar ×")}</div>${body}<div class="err" role="alert"></div><button class="primary">${submit}</button>`;el("panel").showModal();f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector("button.primary");b.disabled=true;try{await save(Object.fromEntries(new FormData(f)));el("panel").close();await refresh();render();msg("Registro salvo.")}catch(err){f.querySelector(".err").textContent=err.message}finally{b.disabled=false}}}
function scanbox(){return `<div class="scan"><div class="eyebrow">${auth.demo?"Leitor simulado":"Leitor USB"}</div><div id="feedback" aria-live="polite">Aproxime a etiqueta da ferramenta.</div>${auth.demo?`<select id="sample" aria-label="Etiqueta simulada">${data.tools.filter(t=>t.state!=="Baixada").map(t=>`<option value="${esc(t.uid)}">${esc(t.asset+" · "+t.name)}</option>`).join("")}<option value="nova">Nova etiqueta</option></select>${btn("simulate","Simular leitura")}`:btn("reader",port?"USB conectado":"Conectar leitor USB")}</div>`}
function retireTool(id){
  const t=tool(id);
  modal("Excluir do inventário",`<p><strong>${esc(t.name)}</strong> · ${esc(t.asset)}</p><p class="muted">A ferramenta sairá do estoque ativo. A baixa ficará no histórico com seu usuário e o motivo.</p><label>Motivo da baixa<select name="motivo" required><option value="">Selecione o motivo</option>${opts(["Quebra sem reparo","Descarte","Extravio definitivo","Outro"])}</select></label>${input("observacao","Observação","","maxlength=180")}`,"Confirmar baixa",p=>{
    if(p.motivo==="Outro"&&!p.observacao.trim())throw Error("Descreva o motivo na observação.");
    return api("baixar",{id,motivo:[p.motivo,p.observacao.trim()].filter(Boolean).join(" · ")})
  })
}
function itemForm(id){let t=id?tool(id):{};modal(id?"Editar ferramenta":"Cadastrar ferramenta",`<div class="fields">${input("nome","Nome da ferramenta",t.name,"required")}${input("patrimonio","Patrimônio",t.asset,"required")}${input("categoria","Categoria",t.category)}${input("local","Local",t.location)}${input("condicao","Conservação",t.condition)}${input("obs","Observações",t.notes)}${input("uid","UID da etiqueta",t.uid,"readonly required") }<label>Foto<input type="file" id="photo" accept="image/jpeg,image/png,image/webp"></label>${id?`<label>Situação<select name="estado">${opts([t.state,...["Disponível","Em manutenção","Extraviada"].filter(v=>v!==t.state)])}</select></label>${input("motivo","Motivo da alteração","","required")}`:""}</div>${scanbox()}`,"Salvar ferramenta",async p=>{let foto=t.photo||"";const file=el("photo").files[0];if(file){if(file.size>1048576)throw Error("Selecione uma foto de até 1 MB.");foto=await new Promise((r,j)=>{const fr=new FileReader;fr.onload=()=>r(fr.result);fr.onerror=j;fr.readAsDataURL(file)})}await api(id?"alterar":"ferramenta",{...p,foto,id})});operation=uid=>{if(data.tools.some(x=>x.uid===uid&&x.id!==id))throw Error("Etiqueta vinculada a outra ferramenta.");$("[name=uid]").value=uid;return "Etiqueta vinculada à conferência."}}
function loanForm(id){const loan=id?data.loans.find(l=>l.id===id):null,items=new Map();
const due=new Date(Date.now()+4*3600000);due.setMinutes(due.getMinutes()-due.getTimezoneOffset());
modal(id?"Conferir devolução":"Novo empréstimo",id?`<p>${esc(details(loan).s.name)} · RM ${esc(loan.rm)}</p><small>Em aberto: ${details(loan).open.map(i=>esc(tool(i.tool).name)).join(", ")}</small>`+scanbox()+`<div id="picked"></div><label class="check"><input type="checkbox" name="falta">Encerrar conferência e sinalizar itens faltantes</label>`:`<div class="fields">${input("rm","RM do aluno","","required list=rms")}<datalist id="rms">${data.students.map(s=>`<option value="${esc(s.rm)}">${esc(s.name)}</option>`).join("")}</datalist>${input("nome","Nome do aluno","","required")}${input("curso","Curso","","required")}${input("ano","Ano / turma","","required")}${input("prazo","Devolver até",due.toISOString().slice(0,16),"type=datetime-local required")}</div>${scanbox()}<div id="picked"></div>`,id?"Confirmar conferência":"Confirmar empréstimo",p=>id?api("devolver",{id,itens:[...items.values()],falta:!!p.falta}):api("emprestar",{...p,prazo:new Date(p.prazo).getTime()/1000,itens:[...items.keys()]}));
if(!id)$("[name=rm]").oninput=e=>{const s=data.students.find(s=>s.rm===e.target.value);for(const [k,v] of [["nome","name"],["curso","course"],["ano","year"]]){const f=$(`[name=${k}]`);f.value=s?s[v]:"";f.readOnly=!!s}};
function picked(){el("picked").innerHTML=`<small>${items.size} ferramenta(s) na conferência</small>`+[...items.values()].map(i=>`<div class="list"><div class="row"><span>${esc(tool(i.id).name)}</span>${id?`<label class="check"><input type="checkbox" data-damage="${i.id}" ${i.avaria?"checked":""}>Avaria</label>`:""}<button type="button" data-drop="${i.id}">Remover</button></div></div>`).join("");el("picked").onclick=e=>{const n=e.target.dataset;if(n.drop){items.delete(+n.drop);picked()}if(n.damage)items.get(+n.damage).avaria=e.target.checked}}
picked();operation=uid=>{const t=data.tools.find(x=>x.uid===uid);if(!t)throw Error("Etiqueta sem cadastro.");if(items.has(t.id))throw Error("Item já conferido.");if(id&&!details(loan).open.some(i=>i.tool===t.id)){const other=data.items.find(i=>i.tool===t.id&&!i.returned);throw Error(other?"Ferramenta vinculada ao empréstimo #"+other.loan:"Item fora desta devolução.")}if(!id&&t.state!=="Disponível")throw Error("Ferramenta "+t.state.toLowerCase()+".");items.set(t.id,{id:t.id,avaria:false});picked();return t.name+" conferida."}}
function read(uid){if(!operation||!el("panel").open)return;let ok=true;try{el("feedback").textContent=operation(uid)}catch(e){el("feedback").textContent=e.message;ok=false}el("feedback").className=ok?"good":"alert";const box=$(".scan");box.classList.remove("live");void box.offsetWidth;box.classList.add("live");try{tone??=new AudioContext();const osc=tone.createOscillator(),g=tone.createGain();osc.connect(g);g.connect(tone.destination);osc.frequency.value=ok?760:260;g.gain.value=.04;osc.start();osc.stop(tone.currentTime+.075)}catch{}}
let tone;
async function usb(){if(auth.demo){msg("Demonstração com etiquetas simuladas.");return}if(port){msg("Leitor USB conectado.");return}if(!navigator.serial)throw Error("Abra o MakerScan no Edge ou Chrome para usar USB.");const device=await navigator.serial.requestPort();await device.open({baudRate:115200});port=device;shell();let buf="",decoder=new TextDecoder(),seen=new Set();const reader=device.readable.getReader();try{while(true){const {done,value}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});let n;while((n=buf.indexOf("\n"))>=0){const line=buf.slice(0,n);buf=buf.slice(n+1);try{const e=JSON.parse(line);if(e.event&&/^[0-9A-F]{8,20}$/.test(e.uid)&&!seen.has(e.event)){seen.add(e.event);if(seen.size>512)seen.delete(seen.values().next().value);read(e.uid)}}catch{}}if(buf.length>4096)buf=""}}finally{reader.releaseLock();await device.close().catch(()=>{});port=null;shell();if(el("feedback"))el("feedback").textContent="Leitor desconectado. Reconecte para continuar.";msg("USB desconectado.")}}
document.onclick=async e=>{const b=e.target.closest("[data-do]");if(!b)return;const [cmd,arg]=b.dataset.do.split(":");try{if(cmd==="nav"){view=arg;filter=term="";await refresh();shell()}if(cmd==="close")el("panel").close();if(cmd==="new")loanForm();if(cmd==="return")loanForm(+arg);if(cmd==="add")itemForm();if(cmd==="edit")itemForm(+arg);if(cmd==="retire")retireTool(+arg);if(cmd==="reader")await usb();if(cmd==="simulate"){const s=el("sample").value;read(s==="nova"?"04"+crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase():s)}if(cmd==="user")modal("Cadastrar operador",input("usuario","Usuário","","required")+input("senha","Senha inicial","","type=password minlength=8 required"),"Criar acesso",p=>api("usuario",p));if(cmd==="logout"){await api("sair",{});location.reload()}if(cmd==="csv"){const cell=v=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};const csv=[["Data","Movimento","Ferramenta","Aluno / RM","Operador","Detalhe"],...hist().map(histrow)].map(row=>row.map(cell).join(";")).join("\r\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));a.download="MakerScan-historico.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}}catch(err){const f=$("#panel[open] .err");if(f)f.textContent=err.message;else msg(err.message)}};
el("panel").onclose=()=>{operation=null};setInterval(()=>{if(auth?.user&&!el("panel").open&&view==="Empréstimos"&&data)refresh().then(render).catch(e=>msg(e.message))},30000);start().catch(e=>msg(e.message))
})();
