'use strict';
const el=id=>document.getElementById(id);let data=null;
const pending=r=>/待核|衝突/.test(r.status), titles={bridge3d:'三維連橋線位與高程',bridge2d:'OSM 與現有路網橋線',entrances:'多層入口與樓層核對',contacts:'新增通道與原模型層位差' };
// Keep the evidence file intact. Shared modelling notes appear above the table.
const summaries=new Map([
 ['沿用來源 XYZ；寬度及欄杆示意，樓層只在有校方依據時標示。',''],
 ['OSM 線位已存；尚未建立可信的門點／樓層／高程配對。既有示意橋線不算實測模型。','OSM 線位，門點、樓層與標高待核。'],
 ['對應已建連橋；以三維來源或已記錄的原模型推估為準。','已對應連橋，按三維資料或原模型推算。'],
 ['道路橋，與樓宇入口連橋分開；保留道路層示意。','道路橋，見道路圖層。']
]);
function description(row){
 const source={2:'三維空間數據',9:'來源標記為實地核查',12:'土木工程拓展署'}[row.levelSource]||row.levelSource;
 const elevation=row.levels?[row.levels.join('–')+' mPD',source,row.sourceAmended].filter(Boolean).join(' · '):'';
 const note=summaries.get(row.note)??row.note.replace('可能含樓梯或樓層跳變，不能直接當作斜橋。','可能有樓梯或樓層變化，橋面坡度待核。');
 return [note,elevation].filter(Boolean).join(' ');
}
function render(){
 const q=el('filter').value.trim().toLowerCase(),status=el('status').value;el('sections').replaceChildren();
 for(const [section,title] of Object.entries(titles)){
  const rows=data.items.filter(r=>r.section===section&&(!q||(JSON.stringify(r)+description(r)).toLowerCase().includes(q))&&(!status||(status==='pending')===pending(r)));
  const h=document.createElement('h2');h.textContent=title+' · '+rows.length;el('sections').append(h);
  const wrap=document.createElement('div');wrap.className='scroll';const table=document.createElement('table');const head=document.createElement('thead');head.innerHTML='<tr><th>位置／線段</th><th>狀態</th><th>依據與待核內容</th><th>查看</th></tr>';table.append(head);const body=document.createElement('tbody');
  for(const row of rows){const tr=document.createElement('tr');tr.dataset.case=row.id;
   for(const text of [row.name+' · '+row.code,row.status,description(row)]){const td=document.createElement('td');td.textContent=text;tr.append(td)}
   tr.children[1].className=pending(row)?'flag':'';const td=document.createElement('td'),a=document.createElement('a');a.href='orbit.html?place='+encodeURIComponent(row.place)+'&accessCase='+encodeURIComponent(row.id);a.textContent=pending(row)?'查看位置':'查看通道';td.append(a,document.createElement('br'));const source=document.createElement('a');source.href=row.source;source.target='_blank';source.rel='noopener';source.textContent='原始來源';td.append(source);tr.append(td);body.append(tr);
  }table.append(body);wrap.append(table);el('sections').append(wrap);
 }
}
fetch('evidence/campus-access/review.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(d=>{data=d;el('summary').textContent=`已盤點 ${d.networkCount} 條三維行人線、${d.bridge3dCount} 條三維橋線、${d.osmBridgeCount} 條平面橋線與 ${d.osmEntranceCount} 個 OSM 門點。本輪新增 ${d.newBridgeGroups} 組連橋（${d.newBridgeSegments} 條來源線段）及 ${d.newPassageGroups} 組分層扶梯通道。`;render()}).catch(e=>el('summary').textContent='記錄載入失敗：'+e.message);
el('filter').oninput=el('status').onchange=()=>{if(data)render()};
