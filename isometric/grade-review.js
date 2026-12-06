'use strict';
fetch('evidence/14-model-review.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(data=>{
 document.getElementById('grade-summary').textContent=data.summary+' '+data.limits;
 const table=document.createElement('table'),head=document.createElement('thead'),row=document.createElement('tr');
 for(const label of ['建築／模型','處理','外側最大差值：前 → 後','逐項判讀與預覽']){const h=document.createElement('th');h.textContent=label;row.append(h)}head.append(row);table.append(head);
 const body=document.createElement('tbody');
 for(const item of data.items){
  const tr=document.createElement('tr');tr.dataset.model=item.model;
  const name=document.createElement('td'),a=document.createElement('a');a.textContent=item.number+'. '+(item.code?item.code+' · ':'')+item.name;a.href='orbit.html?case='+encodeURIComponent(item.model);name.append(a);const id=document.createElement("small");id.className="model-id";id.textContent=item.model;name.append(id);
  const status=document.createElement('td');status.textContent=item.status+' · '+item.category;
  const gap=document.createElement('td');gap.textContent=item.beforeMaxGapM.toFixed(3)+' → '+item.currentMaxGapM.toFixed(3)+' m';
  const note=document.createElement('td');note.textContent=item.finding+' ';
  const profile=document.createElement('a');profile.href=item.profileImage;profile.textContent='接點剖面 ↗';profile.target='_blank';note.append(profile);for(const source of item.sources||[]){if(!source.url)continue;const link=document.createElement("a");link.href=source.url;link.textContent=" · "+source.title;link.target="_blank";link.rel="noopener";note.append(link)}
  tr.append(name,status,gap,note);body.append(tr);
 }
 table.append(body);document.getElementById('grade-exceptions').append(table);
}).catch(()=>{document.getElementById('grade-summary').textContent='14 個接點的覆核記錄尚未載入。'});
