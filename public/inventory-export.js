import "./jszip.min.js";

function number(value){
  if(value==null || value==="")return null;
  const raw=String(value).replace(/[^0-9.,-]/g,"");
  const parsed=Number(raw.includes(",")?raw.replaceAll(".","").replace(",","."):raw);
  return raw && Number.isFinite(parsed)?parsed:null;
}

function dateSerial(value){
  const parts=value?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if(!parts)return value;
  return Date.UTC(+parts[3],+parts[2]-1,+parts[1])/86400000+25569;
}

function inventoryRow(tool){
  const original=tool.original?JSON.parse(tool.original):[];
  const fields=new Map();
  const notes=[];
  for(const piece of (tool.notes||"").split(" · ")){
    const match=piece.match(/^(Fabricante \/ modelo|Estoque mínimo|Conferência|Valor unitário): (.*)$/);
    if(match)fields.set(match[1],match[2]);
    else if(piece && piece!=="Categoria a confirmar")notes.push(piece);
  }
  const model=fields.get("Fabricante / modelo")??original[2];
  const minimum=number(fields.get("Estoque mínimo")??original[6]);
  const price=number(fields.get("Valor unitário")??original[9]);
  const checked=dateSerial(fields.get("Conferência")??original[11]);
  const condition=tool.damaged && tool.condition!=="Danificado"?"Em manutenção":tool.condition;
  const status=tool.total===0?"Sem estoque":tool.total<=minimum?"Repor":"OK";
  if(original[12] && original[12]===original[8] && original[8]===condition)notes.push(original[12]);
  return [tool.name,tool.category,model,tool.location,tool.total,tool.unit,minimum,status,
    condition,price,tool.total*(price??0),checked,notes.join(" · ")];
}

// Change only cell contents. The source template owns styling, validation, filters and notes.
function worksheet(xml){
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  const rows=Array.from(doc.querySelectorAll("sheetData > row"));
  function rowAt(n,pattern){
    if(n<=rows.length && !pattern)return rows[n-1];
    const row=rows[pattern-1].cloneNode(true);
    row.setAttribute("r",n);
    for(const c of row.children)c.setAttribute("r",c.getAttribute("r").replace(/\d+$/,n));
    if(rows[n-1])rows[n-1].replaceWith(row);
    else rows[0].parentNode.append(row);
    rows[n-1]=row;
    return row;
  }
  function write(row,col,value,formula){
    const cell=row.children[col];
    cell.replaceChildren();
    cell.removeAttribute("t");
    function append(parent,tag,text){
      const el=doc.createElementNS(doc.documentElement.namespaceURI,tag);
      if(text!=null)el.textContent=String(text).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,"");
      parent.append(el);
      return el;
    }
    if(formula)append(cell,"f",formula);
    if(value==null || value==="")return;
    if(typeof value==="string" && !formula){
      cell.setAttribute("t","inlineStr");
      append(append(cell,"is"),"t",value);
    }else{
      if(typeof value==="string")cell.setAttribute("t","str");
      append(cell,"v",value);
    }
  }
  function list(col){
    return rows.slice(1).map(row=>row.children[col]?.textContent).filter(Boolean);
  }
  return {rowAt,write,list,serialize:()=>new XMLSerializer().serializeToString(doc)};
}

function fillInventory(sheet,items){
  items.forEach((values,index)=>{
    const n=index+2;
    const row=sheet.rowAt(n,n>1008?277:undefined);
    const formulas={
      7:'IF(A'+n+'="","",IF(E'+n+'<=0,"Sem estoque",IF(E'+n+'<=G'+n+',"Repor","OK")))',
      10:'IF(A'+n+'="","",E'+n+'*J'+n+')'
    };
    values.forEach((value,col)=>sheet.write(row,col,value,formulas[col]));
  });
}

function fillSummary(sheet,items,categories,end){
  const range=col=>"'Inventário'!$"+col+"$2:$"+col+"$"+end;
  const sum=(rows,col)=>rows.reduce((total,row)=>total+row[col],0);
  const reorder=row=>row[7]==="Sem estoque" || row[7]==="Repor";
  const damaged=row=>["Danificado","Em manutenção"].includes(row[8]);
  const metrics=[
    [items.length,"COUNTA("+range("A")+")"],
    [sum(items,4),"SUM("+range("E")+")"],
    [sum(items,10),"SUM("+range("K")+")"],
    [items.filter(reorder).length,`COUNTIF(${range("H")},"Repor")+COUNTIF(${range("H")},"Sem estoque")`],
    [items.filter(damaged).length,`COUNTIF(${range("I")},"Danificado")+COUNTIF(${range("I")},"Em manutenção")`]
  ];
  metrics.forEach(([v,f],i)=>sheet.write(sheet.rowAt(i+3),1,v,f));
  categories.forEach((category,index)=>{
    const n=index+10;
    const row=sheet.rowAt(n,n>25?25:undefined);
    const group=items.filter(item=>item[1]?.toLowerCase()===category.toLowerCase());
    const criteria=range("B")+",$A"+n;
    sheet.write(row,0,category,"Listas!A"+(index+2));
    sheet.write(row,1,group.length,"COUNTIF("+criteria+")");
    sheet.write(row,2,sum(group,4),"SUMIF("+criteria+","+range("E")+")");
    sheet.write(row,3,sum(group,10),"SUMIF("+criteria+","+range("K")+")");
    sheet.write(row,4,group.filter(reorder).length,
      `COUNTIFS(${criteria},${range("H")},"Repor")+COUNTIFS(${criteria},${range("H")},"Sem estoque")`);
  });
}

export async function downloadInventory(tools){
  const response=await fetch("/inventory-template.xlsx");
  if(!response.ok)throw Error("Não foi possível carregar o modelo de LINS.");
  const zip=await JSZip.loadAsync(await response.arrayBuffer());
  const paths=[1,2,3].map(i=>"xl/worksheets/sheet"+i+".xml");
  const end=Math.max(1008,tools.length+1);
  const sheets=await Promise.all(paths.map(async path=>worksheet(await zip.file(path).async("string"))));
  const [inventory,summary,lists]=sheets;
  const items=tools.map(inventoryRow);
  const options=[1,8,5].map((column,index)=>{
    const values=lists.list(index);
    const known=new Set(values.map(v=>v.toLowerCase()));
    for(const item of items){
      const value=item[column];
      if(value && !known.has(value.toLowerCase())){
        const n=values.length+2;
        lists.write(lists.rowAt(n,n>1000?18:undefined),index,value);
        known.add(value.toLowerCase());
        values.push(value);
      }
    }
    return values;
  });
  fillInventory(inventory,items);
  fillSummary(summary,items,options[0],end);
  let xml=inventory.serialize();
  if(end>1008){
    const expand=text=>text.replace(/(:\$?[A-M]\$?)1008\b/g,(_,prefix)=>prefix+end);
    xml=expand(xml);
    zip.file("xl/workbook.xml",expand(await zip.file("xl/workbook.xml").async("string")));
  }
  const listEnd=Math.max(100,...options.map(v=>v.length+1));
  xml=xml.replace(/(Listas!\$[ABC]\$2:\$[ABC]\$)100\b/g,(_,prefix)=>prefix+listEnd);
  zip.file(paths[0],xml);
  zip.file(paths[1],summary.serialize());
  zip.file(paths[2],lists.serialize());
  const blob=await zip.generateAsync({type:"blob",compression:"DEFLATE",
    mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const link=document.createElement("a");
  link.href=URL.createObjectURL(blob);
  link.download="Inventário MAKER "+new Date().getFullYear()+".xlsx";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
