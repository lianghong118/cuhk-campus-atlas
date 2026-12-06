'use strict';
const el=id=>document.getElementById(id);let data=null;
const pending=r=>/待核|衝突/.test(r.status), titles={bridge3d:'三維連橋線位與高程',bridge2d:'OSM 與現有路網橋線',entrances:'多層入口與樓層核對',contacts:'新增通道與原模型層位差' };
function render(){
 const q=el('filter').value.trim().toLowerCase(),status=el('status').value;el('sections').replaceChildren();
 for(const [section,title] of Object.entries(titles)){
  const rows=data.items.filter(r=>r.section===section&&(!q||JSON.stringify(r).toLowerCase().includes(q))&&(!status||(status==='pending')===pending(r)));
  const h=document.createElement('h2');h.textContent=title+' · '+rows.length;el('sections').append(h);
  const wrap=document.createElement('div');wrap.className='scroll';const table=document.createElement('table');const head=document.createElement('thead');head.innerHTML='<tr><th>位置／線段</th><th>狀態</th><th>依據與待核內容</th><th>查看</th></tr>';table.append(head);const body=document.createElement('tbody');
  for(const row of rows){const tr=document.createElement('tr');tr.dataset.case=row.id;
   for(const text of [row.name+' · '+row.code,row.status,row.note+(row.levels?' 高程 '+row.levels.join('–')+' mPD；高程來源：'+({2:'三維空間數據',9:'來源標記為實地核查',12:'土木工程拓展署'}[row.levelSource]||row.levelSource)+'；來源修訂 '+(row.sourceAmended||'未提供')+'。':'')]){const td=document.createElement('td');td.textContent=text;tr.append(td)}
   tr.children[1].className=pending(row)?'flag':'';const td=document.createElement('td'),a=document.createElement('a');a.href='orbit.html?place='+encodeURIComponent(row.place)+'&accessCase='+encodeURIComponent(row.id);a.textContent=pending(row)?'定位／看待核說明':'查看通道';td.append(a,document.createElement('br'));const source=document.createElement('a');source.href=row.source;source.target='_blank';source.rel='noopener';source.textContent='原始來源';td.append(source);tr.append(td);body.append(tr);
  }table.append(body);wrap.append(table);el('sections').append(wrap);
 }
}
fetch('evidence/campus-access/review.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(d=>{data=d;el('summary').textContent=`已盤點 ${d.networkCount} 條三維行人線、${d.bridge3dCount} 條三維橋線、${d.osmBridgeCount} 條平面橋線與 ${d.osmEntranceCount} 個 OSM 門點。本輪新增 ${d.newBridgeGroups} 組連橋（${d.newBridgeSegments} 條來源線段）及 ${d.newPassageGroups} 組分層扶梯通道。`;render()}).catch(e=>el('summary').textContent='記錄載入失敗：'+e.message);
el('filter').oninput=el('status').onchange=()=>{if(data)render()};
