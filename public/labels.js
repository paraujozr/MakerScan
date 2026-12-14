function createLabelCenter({esc, match, refresh, tools, user}) {
  const selected = new Map();
  const settings = {format:"qr", size:"60", title:"Maker Lab", asset:true, location:false};
  const sizes = {"60":{height:35, columns:3, perPage:21}, "90":{height:45, columns:2, perPage:10}};
  const byId = id => document.getElementById(id);
  const key = () => "makerscan.labels.v1." + location.pathname + "." + user();
  const active = () => tools().filter(t => t.state !== "Baixada");
  const visible = () => active().filter(t => match(t.name,t.asset,t.uid,t.category,t.location));
  const copies = t => Math.max(1, Math.min(t.total, 500));

  function qr(code) {
    const hints = new Map([[ZXing.EncodeHintType.CHARACTER_SET,"UTF-8"]]);
    const grid = new ZXing.QRCodeWriter().encode(code, ZXing.BarcodeFormat.QR_CODE, 0, 0, hints);
    const width = grid.getWidth();
    let path = "";
    for(let y=0; y<width; y++){
      for(let x=0; x<width; x++){
        if(grid.get(x,y)) path += `M${x} ${y}h1v1h-1z`;
      }
    }
    return `<svg role="img" aria-label="QR Code" viewBox="0 0 ${width} ${width}" shape-rendering="crispEdges"><path d="${path}"/></svg>`;
  }

  function barcode(code) {
    const reader = ZXing.Code128Reader;
    if(!/^[ -~]+$/.test(code)) throw Error("Use QR Code para códigos com acentos ou caracteres especiais.");
    // O conjunto C codifica dois dígitos por símbolo, inclusive zeros iniciais.
    const numeric = /^([0-9]{2})+$/.test(code);
    const symbols = numeric
      ? [reader.CODE_START_C, ...code.match(/../g).map(Number)]
      : [reader.CODE_START_B, ...Array.from(code, char => char.charCodeAt(0)-32)];
    const check = symbols.reduce((sum,n,index) => sum + n*index);
    symbols.push(check%103, reader.CODE_STOP);
    let x = 10, path = "";
    for(const symbol of symbols){
      reader.CODE_PATTERNS[symbol].forEach((width,index)=>{
        if(index%2===0) path += `M${x} 0h${width}v40h-${width}z`;
        x += width;
      });
    }
    const width = x+10;
    if((Number(settings.size)-6)/width < 0.2) throw Error("Código muito longo para esta largura. Escolha 90 mm ou QR Code.");
    return `<svg role="img" aria-label="Code 128" viewBox="0 0 ${width} 40" preserveAspectRatio="none"><path d="${path}"/></svg>`;
  }

  function sticker(t) {
    const info = [settings.asset && t.asset, settings.location && t.location].filter(Boolean).join(" · ");
    return `<div class="sticker ${settings.format}" data-size="${settings.size}">
      ${settings.format==="qr" ? qr(t.uid) : barcode(t.uid)}
      <div class="sticker-text">
        ${settings.title ? `<span>${esc(settings.title)}</span>` : ""}
        <strong>${esc(t.name)}</strong>
        ${info ? `<span>${esc(info)}</span>` : ""}
      </div>
      <code>${esc(t.uid)}</code></div>`;
  }

  function select(t, count=1) {
    selected.set(t.id,{id:t.id, uid:t.uid, count});
  }

  function lastJob() {
    try {
      const job=JSON.parse(localStorage.getItem(key()));
      if(!job || !Array.isArray(job.items) || !job.items.length) return null;
      const options=job.settings;
      if(!["60","90"].includes(options.size) || !["qr","bars"].includes(options.format)) return null;
      if(typeof options.title!=="string" || typeof options.asset!=="boolean" || typeof options.location!=="boolean")return null;
      if(!job.items.every(item=>Number.isInteger(item.count)&&Number.isInteger(item.id)))return null;
      return job;
    }
    catch { return null; }
  }

  function batch() {
    const index = new Map(active().map(t=>[t.id,t]));
    const rows = [];
    let count = 0;
    for(const item of selected.values()){
      const t = index.get(item.id);
      if(!t || t.uid!==item.uid) throw Error("Um cadastro mudou ou foi baixado. Limpe a seleção e confira os códigos.");
      if(!Number.isInteger(item.count) || item.count<1) throw Error("Informe um número inteiro de cópias a partir de 1.");
      count += item.count;
      if(count>500) throw Error("Divida a impressão em lotes de até 500 etiquetas.");
      rows.push({t,count:item.count});
    }
    return {rows,count};
  }

  function update() {
    const print = byId("print-labels");
    const preview = byId("label-preview");
    const status = byId("label-status");
    print.disabled = true;
    status.className = "muted";
    preview.replaceChildren();
    byId("label-paper").replaceChildren();
    try {
      const {rows,count} = batch();
      const pages = Math.ceil(count/sizes[settings.size].perPage);
      status.textContent = count ? `${count} ${count===1?"etiqueta":"etiquetas"} · ${pages} ${pages===1?"folha":"folhas"} A4` : "Selecione uma ferramenta para imprimir.";
      const t = rows[0]?.t || visible()[0];
      if(t) preview.innerHTML = sticker(t);
      print.disabled = !count;
    } catch(error) {
      status.className = "alert";
      status.textContent = error.message;
    }
  }

  function list() {
    const rows = visible();
    byId("label-items").innerHTML = rows.map(t=>{
      const current = selected.get(t.id);
      return `<div class="label-row">
        <label><input type="checkbox" data-pick="${t.id}" ${current?"checked":""}>
          <span><b>${esc(t.name)}</b><small>${esc(t.asset)} · ${esc(t.uid)}</small>
          <small>${t.mode==="quantity"?`Lote de ${t.total} · Código compartilhado`:"Individual"}</small></span>
        </label>
        <label>Cópias<input type="number" data-copies="${t.id}" min="1" max="500" value="${current?.count??copies(t)}" aria-label="Cópias de ${esc(t.asset)}"></label>
      </div>`;
    }).join("") || '<p class="muted">Nenhuma ferramenta encontrada.</p>';
    byId("pick-visible").disabled = !rows.length;
    update();
  }

  async function printBatch(){
    const button = byId("print-labels");
    const status = byId("label-status");
    button.disabled = true;
    try {
      await refresh();
      if(!button.isConnected) return;
      const {rows,count} = batch();
      if(!count) return;
      const {perPage,columns,height} = sizes[settings.size];
      const pages = [];
      let page;
      let n = 0;
      for(const {t,count} of rows){
        const html = sticker(t);
        for(let i=0;i<count;i++){
          if(n++%perPage===0){
            page = document.createElement("div");
            page.className = "label-page";
            page.style.gridTemplateColumns = `repeat(${columns}, ${settings.size}mm)`;
            page.style.gridAutoRows = height+"mm";
            pages.push(page);
          }
          page.insertAdjacentHTML("beforeend",html);
        }
      }
      byId("label-paper").replaceChildren(...pages);
      try {
        localStorage.setItem(key(),JSON.stringify({settings,items:[...selected.values()]}));
        byId("repeat-labels").disabled=false;
      } catch { status.textContent="Sem espaço para lembrar este lote neste navegador."; }
      window.print();
    } catch(error){
      status.className="alert";
      status.textContent=error.message;
    } finally {
      button.disabled=false;
    }
  }

  function render(root, single){
    if(single){selected.clear();select(single)}
    root.innerHTML = `<div class="heading"><h1>Central de Etiquetas</h1>
      <button id="repeat-labels" ${lastJob()?"":"disabled"}>Reimprimir último lote</button></div>
      <div class="label-layout">
        <section class="label-panel"><div class="row"><h2>Ferramentas</h2>
          <div class="label-buttons"><button id="pick-visible">Selecionar visíveis</button><button id="clear-labels">Limpar</button></div>
        </div><div id="label-items"></div></section>
        <section class="label-panel label-options">
          <h2>Personalizar</h2>
          <div class="fields"><label>Formato<select id="label-format"><option value="qr">QR Code</option><option value="bars">Código de barras</option></select></label>
          <label>Tamanho<select id="label-size"><option value="60">60 × 35 mm</option><option value="90">90 × 45 mm</option></select></label></div>
          <label>Cabeçalho<input id="label-title" maxlength="32" value="${esc(settings.title)}"></label>
          <div class="label-buttons"><label class="check"><input type="checkbox" id="label-asset">Patrimônio</label>
          <label class="check"><input type="checkbox" id="label-location">Local</label></div>
          <div id="label-preview"></div>
          <div id="label-status" role="status"></div>
          <button id="print-labels" class="primary">Imprimir etiquetas</button>
          <small>Use papel A4 e escala de 100%. Para repor uma etiqueta, selecione o item e informe uma cópia.</small>
        </section>
      </div><div id="label-paper"></div>`;
    for(const prop of Object.keys(settings)){
      const field=byId("label-"+prop);
      const attr=field.type==="checkbox"?"checked":"value";
      field[attr]=settings[prop];
      field.oninput=()=>{settings[prop]=field[attr];update()};
    }
    byId("label-items").oninput=e=>{
      const field=e.target;
      const id=Number(field.dataset.pick||field.dataset.copies);
      const row=field.closest(".label-row");
      const box=row.querySelector("[data-pick]");
      if(field.dataset.copies)box.checked=true;
      if(box.checked)select(tools().find(t=>t.id===id), row.querySelector("[data-copies]").valueAsNumber);
      else selected.delete(id);
      update();
    };
    byId("pick-visible").onclick=()=>{
      for(const t of visible())if(!selected.has(t.id))select(t,copies(t));
      list();
    };
    byId("clear-labels").onclick=()=>{selected.clear();list()};
    byId("print-labels").onclick=printBatch;
    byId("repeat-labels").onclick=()=>{
      const job=lastJob();
      if(!job?.items?.length)return;
      if(!byId("label-items"))return;
      selected.clear();
      for(const item of job.items)selected.set(item.id,item);
      for(const prop of Object.keys(settings))settings[prop]=job.settings[prop];
      render(root);
    };
    list();
  }
  return {render};
}
