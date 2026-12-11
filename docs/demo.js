// Dados fictícios isolados por navegador. Cada gravação confirma a operação inteira.
(() => {
  const key = "makerscan.pages.demo.v1";
  const now = () => Date.now()/1000;
  const requireValue = (value, message) => { if (!value) throw Error(message); };
  function seed() {
    const tools = ["Multímetro digital","Alicate universal","Paquímetro","Chave Phillips","Estação de solda","Parafusadeira"].map((name,i)=>({
      id:i+1,name,asset:"MK-"+String(i+1).padStart(3,"0"),uid:"04"+String(i+1).padStart(12,"0"),
      category:"",location:"Bancada 01",condition:"",notes:"",photo:"",state:i<2?"Emprestada":"Disponível"
    }));
    return {tools,students:[{rm:"DEMO01",name:"Marina Costa",course:"Mecatrônica",year:"2º ano"}],loans:[{id:1,rm:"DEMO01",operator:"demo",started:now(),due:now()+7200,flag:0}],items:[1,2].map(tool=>({loan:1,tool,returned:null})),history:[]};
  }
  async function run(path,p={}) {
    const active=sessionStorage.getItem(key)==="on";
    if(path==="status")return {demo:true,setup:false,user:active?"demo":null,role:"admin"};
    if(path==="entrar"){sessionStorage.setItem(key,"on");return {}}
    if(path==="sair"){sessionStorage.removeItem(key);return {}}
    requireValue(active,"Entre na demonstração.");
    const raw=localStorage.getItem(key), d=raw?JSON.parse(raw):seed();
    if(!raw)localStorage.setItem(key,JSON.stringify(d));
    for(const t of d.tools){
      t.mode ??= "individual";
      t.total ??= 1;
      t.damaged ??= Number(t.state==="Em manutenção");
    }
    for(const i of d.items){
      i.qty ??= 1;
      i.received ??= i.returned ? i.qty : 0;
      i.bad ??= 0;
    }
    if(path==="dados")return d;
    const borrowed = id => d.items.reduce((sum,i)=>sum+(i.tool===id ? i.qty-i.received : 0),0);
    const count = (n,min=1) => {
      requireValue(Number.isInteger(n)&&n>=min&&n<=1000000,"Quantidade inválida.");
      return n;
    };
    const get=id=>d.tools.find(t=>t.id===id);
    function log(action,t,detail,loan=null){
      const rm=d.loans.find(l=>l.id===loan)?.rm;
      d.history.unshift({id:d.history.length+1,at:now(),operator:"demo",action,detail,loan,tool:t.id,toolname:t.name,asset:t.asset,rm,student:d.students.find(s=>s.rm===rm)?.name});
    }
    if(path==="ajustar"){
      const t=get(p.id), out=borrowed(p.id), total=count(p.total);
      requireValue(t&&!["Baixada","Extraviada"].includes(t.state)&&p.motivo?.trim(),"Confira o item e o motivo.");
      requireValue(t.total===p.anterior,"O estoque mudou. Reabra o ajuste.");
      requireValue(total>=out+t.damaged,"Total abaixo das unidades emprestadas e avariadas.");
      const previous=t.total;
      t.total=total;
      if(total>1)t.mode="quantity";
      t.state=total>out+t.damaged?"Disponível":out?"Emprestada":"Em manutenção";
      log("Ajuste de estoque",t,previous+" → "+total+" · "+p.motivo.trim());
    } else if(path==="baixar"){
      const t=get(p.id);requireValue(t&&!borrowed(t.id)&&!["Emprestada","Baixada"].includes(t.state)&&p.motivo,"Baixa indisponível.");
      t.state="Baixada";log("Baixa de inventário",t,p.motivo);
    } else if(path==="ferramenta"||path==="alterar"){
      p.uid=p.uid.trim().toUpperCase();
      p.nome=p.nome.trim();
      p.patrimonio=p.patrimonio.trim();
      requireValue(p.nome&&p.patrimonio&&p.uid&&p.uid.length<=128,"Informe nome, patrimônio e etiqueta.");
      requireValue(!d.tools.some(t=>t.id!==p.id&&(t.uid===p.uid||t.asset===p.patrimonio)),"Etiqueta ou patrimônio já cadastrado.");
      const t=path==="alterar"?get(p.id):{id:Math.max(0,...d.tools.map(t=>t.id))+1};
      requireValue(t&&!borrowed(t.id)&&!["Emprestada","Baixada"].includes(t.state),"Item indisponível.");
      if(path==="alterar"){
        requireValue(p.anterior===undefined||p.anterior===t.total,"O estoque mudou. Reabra o cadastro.");
        requireValue(t.state!=="Extraviada"||p.mode!=="quantity","Regularize o extravio antes de converter.");
      }
      t.mode=t.mode==="quantity"?"quantity":p.mode??"individual";
      t.total=count(p.total??t.total??1);
      requireValue(t.mode==="quantity" || (t.mode==="individual"&&t.total===1),"Controle inválido.");
      t.damaged=t.mode==="quantity"?count(p.damaged??t.damaged??0,0):Number(p.estado==="Em manutenção");
      requireValue(t.damaged<=t.total,"Avarias acima do total.");
      if(t.mode==="quantity")p.estado=t.total===t.damaged?"Em manutenção":"Disponível";
      else requireValue(["Disponível","Em manutenção","Extraviada"].includes(p.estado||"Disponível"),"Situação inválida.");
      Object.assign(t,{name:p.nome,asset:p.patrimonio,uid:p.uid,category:p.categoria,location:p.local,condition:p.condicao,notes:p.obs,photo:p.foto,state:p.estado||"Disponível"});
      if(path==="ferramenta")d.tools.push(t);log(path==="ferramenta"?"Cadastro":"Correção",t,p.motivo||t.name);
    } else if(path==="emprestar"){
      requireValue(p.itens?.length&&new Set(p.itens.map(i=>i.id??i)).size===p.itens.length&&p.prazo>now(),"Confira os itens e o prazo.");
      if(!d.students.some(s=>s.rm===p.rm))d.students.push({rm:p.rm,name:p.nome,course:p.curso,year:p.ano});
      const id=Math.max(0,...d.loans.map(l=>l.id))+1;
      d.loans.push({id,rm:p.rm,operator:"demo",started:now(),due:p.prazo,flag:0});
      for(const entry of p.itens){
        const t=get(entry.id??entry), qty=count(entry.qty??1);
        requireValue(t?.state==="Disponível"&&qty<=t.total-t.damaged-borrowed(t.id),"Estoque insuficiente ou item indisponível.");
        d.items.push({loan:id,tool:t.id,qty,received:0,bad:0,returned:null});
        if(t.total===borrowed(t.id)+t.damaged)t.state="Emprestada";
        log("Retirada",t,p.rm+" · "+qty+" un.",id);
      }
    } else if(path==="devolver"){
      const loan=d.loans.find(l=>l.id===p.id);
      requireValue(loan&&(p.itens.length||p.falta),"Confira a devolução.");
      requireValue(d.items.some(i=>i.loan===p.id&&!i.returned),"Empréstimo concluído.");
      for(const x of p.itens){
        const i=d.items.find(i=>i.loan===p.id&&i.tool===x.id&&!i.returned);
        const qty=count(x.qty??1), bad=count(x.bad??(x.avaria?qty:0),0);
        requireValue(i&&qty<=i.qty-i.received&&bad<=qty,"Confira a devolução e as avarias.");
        i.received+=qty;
        i.bad+=bad;
        if(i.received===i.qty)i.returned=now();
        const t=get(x.id);
        t.damaged+=bad;
        const out=borrowed(t.id);
        t.state=t.total>t.damaged+out?"Disponível":out?"Emprestada":"Em manutenção";
        log("Devolução",t,t.mode==="quantity"?qty+" devolvida(s) · "+bad+" avariada(s)":t.state,p.id);
      }
      if(p.falta)loan.flag=1;
    } else throw Error("A gestão da equipe está disponível na instalação do laboratório.");
    localStorage.setItem(key,JSON.stringify(d));return {};
  }
  window.demoAPI=(path,p)=>navigator.locks?navigator.locks.request(key,()=>run(path,p)):run(path,p);
})();
