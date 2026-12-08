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
    if(path==="dados")return d;
    const get=id=>d.tools.find(t=>t.id===id);
    function log(action,t,detail,loan=null){
      const rm=d.loans.find(l=>l.id===loan)?.rm;
      d.history.unshift({id:d.history.length+1,at:now(),operator:"demo",action,detail,loan,tool:t.id,toolname:t.name,asset:t.asset,rm,student:d.students.find(s=>s.rm===rm)?.name});
    }
    if(path==="baixar"){
      const t=get(p.id);requireValue(t&&!["Emprestada","Baixada"].includes(t.state)&&p.motivo,"Baixa indisponível.");
      t.state="Baixada";log("Baixa de inventário",t,p.motivo);
    } else if(path==="ferramenta"||path==="alterar"){
      requireValue(p.nome&&p.patrimonio&&p.uid,"Informe nome, patrimônio e etiqueta.");
      requireValue(!d.tools.some(t=>t.id!==p.id&&(t.uid===p.uid||t.asset===p.patrimonio)),"Etiqueta ou patrimônio já cadastrado.");
      const t=path==="alterar"?get(p.id):{id:Math.max(0,...d.tools.map(t=>t.id))+1};
      requireValue(t&&!["Emprestada","Baixada"].includes(t.state),"Item indisponível.");
      Object.assign(t,{name:p.nome,asset:p.patrimonio,uid:p.uid,category:p.categoria,location:p.local,condition:p.condicao,notes:p.obs,photo:p.foto,state:p.estado||"Disponível"});
      if(path==="ferramenta")d.tools.push(t);log(path==="ferramenta"?"Cadastro":"Correção",t,p.motivo||t.name);
    } else if(path==="emprestar"){
      requireValue(p.itens?.length&&new Set(p.itens).size===p.itens.length&&p.prazo>now(),"Confira os itens e o prazo.");
      if(!d.students.some(s=>s.rm===p.rm))d.students.push({rm:p.rm,name:p.nome,course:p.curso,year:p.ano});
      const id=Math.max(0,...d.loans.map(l=>l.id))+1;
      d.loans.push({id,rm:p.rm,operator:"demo",started:now(),due:p.prazo,flag:0});
      for(const tid of p.itens){const t=get(tid);requireValue(t?.state==="Disponível","Ferramenta indisponível.");t.state="Emprestada";d.items.push({loan:id,tool:tid,returned:null});log("Retirada",t,p.rm,id)}
    } else if(path==="devolver"){
      const loan=d.loans.find(l=>l.id===p.id);
      requireValue(loan&&(p.itens.length||p.falta),"Confira a devolução.");
      for(const x of p.itens){const i=d.items.find(i=>i.loan===p.id&&i.tool===x.id&&!i.returned);requireValue(i,"Item fora desta devolução.");i.returned=now();const t=get(x.id);t.state=x.avaria?"Em manutenção":"Disponível";log("Devolução",t,t.state,p.id)}
      if(p.falta)loan.flag=1;
    } else throw Error("A gestão da equipe está disponível na instalação do laboratório.");
    localStorage.setItem(key,JSON.stringify(d));return {};
  }
  window.demoAPI=(path,p)=>navigator.locks?navigator.locks.request(key,()=>run(path,p)):run(path,p);
})();
