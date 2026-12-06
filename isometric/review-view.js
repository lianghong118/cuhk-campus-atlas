'use strict';
const $=id=>document.getElementById(id),qs=new URLSearchParams(location.search),places=new Map(ATLAS.places.map(p=>[p.key,p]));
let current=qs.get('place')||'C31';
const modelEntries=Object.entries(REVIEW.models).map(([k,m])=>({key:k,name:places.get(m.atlas)?.name||'未具名地政模型',en:'',type:'model',code:k}));
const entries=[...places.values(),...modelEntries];
function node(tag,txt){const n=document.createElement(tag);n.textContent=txt;return n}
function link(text,url){const a=node('a',text);a.href=url;return a}
function photo(img,caption,source){const f=node('figure','');if(img&&img.startsWith('detail/')){const im=new Image();im.src=img;im.alt=caption;f.append(im)}const c=node('figcaption',caption+' ');if(source){const a=link('開啟來源影像 ↗',source);a.target='_blank';a.rel='noopener';c.append(a)}f.append(c);return f}
function scope(k){return REVIEW.assignments[k]?.models||[]}
function select(k){
 const p=entries.find(o=>o.key===k);if(!p)return;current=k;showProfile(k,scope(k));history.replaceState(null,'',location.pathname+'?place='+encodeURIComponent(k));$('title').textContent=p.name+' · '+p.code;
 const ref=REVIEW.photos[k]||REVIEW.photos[REVIEW.models[k]?.atlas],a=REVIEW.aerial[k],imgs=$('images');imgs.replaceChildren();
 if(ref)imgs.append(photo(ref.file,(ref.context?'工程項目參考圖':'校方或公共機構影像')+' · '+ref.title+' · '+(ref.captureDate||'拍攝日期未載'),ref.article||ref.source));
 if(a)imgs.append(photo(a.file,'地政總署正射影像 · 屋頂及平面參考，航攝日期未載',a.tiles[0]));
 const original=REVIEW.models[k]||REVIEW.models[scope(k)[0]];
 if(original?.images?.length)imgs.append(photo(original.images[0],'地政原模型紋理圖集 · 含各面的舊影像，採集日期未載',original.images[0]));
 if(REVIEW.models[k]){$('desc').textContent='沿用地政總署實景紋理模型。'+(REVIEW.models[k].atlas?'已配對館冊 '+REVIEW.models[k].atlas+'。':'項目未能核實此模型的正式樓名。');}
 else $('desc').textContent=p.note||({H3A:'田家炳樓按校方照片及使用者現況描述改繪白色立面與橫向窗帶。幾何保持原位。背立面、窗距和入口細節仍為近似。',N12:'梅雲堂採 CSDI 占地、基底 123.3 mPD、建築高度 24.6 米。OSM 記七層，校園發展處照片顯示白色翼樓及有節奏的直窗。三個翼樓與高架連橋按正射圖和落成照分區；西翼屋頂低約兩層為照片推算，橋底及各翼標高待實測。',C31:'文林堂保留原模型 63.09–78.40 mPD。舊模型的高、低牆腳重疊，公開照片主要顯示面路一側。'}[k]||({model:'沿用原生地政紋理模型。影像供對照，立面逐面現況仍需核實。',volume:'有已知輪廓及高度，細部屬示意。',point:'館冊只有地點依據。',colocated:'同址有模型，名稱與個別建築的配對仍待核。'}[p.type]||''));
 const gaps={E13:'同名的校方接收站照片所標位置相距約 821 米，已排除。',IH5:'館冊寫 H18 職工宿舍第三座，舊照標為第一座，尚待確認。',H21A:'校方館冊有運動場一號室條目，未附單體照片。',H46:'校方館冊有物業管理處總部條目，未附單體照片。',C29A:'廣場範圍與港鐵各出口分開記錄。',XMTRN:'北面出口的館冊標記與 OSM 出入口並非同點，入口外觀仍待核實。'};
 if(gaps[k])$('desc').textContent+=' '+gaps[k];
 if(!ref)$('desc').textContent+=' 此項暫缺可直接歸屬的地面實物圖。';
 if(ref?.context)$('desc').textContent+=' '+ref.context;
 if(places.has(k)&&(['model','landmark','volume','connection'].includes(p.type)))imgs.append(photo('detail/'+k+'-color.png','本版等距模型'));
 const l=$('links');l.replaceChildren();if(places.has(k)){for(const [t,path] of [['旋轉查看','orbit.html'],['等距定位','index.html']]){const a=link(t,path+'?place='+encodeURIComponent(k));a.className='action';l.append(a)}}
 const s=$('sources');s.replaceChildren(document.createTextNode('資料檢索於 2026-12-07。 '));
 if(ref)s.append(link('來源原圖 ↗',ref.source),document.createTextNode('　'));if(REVIEW.landmarkSources[k])s.append(link('校方說明 ↗',REVIEW.landmarkSources[k]),document.createTextNode('　'));
 if(REVIEW.assignments[k]?.osmWay)s.append(link('OSM 占地 ↗','https://www.openstreetmap.org/way/'+REVIEW.assignments[k].osmWay),document.createTextNode('　'));
 if(k==='N12')s.append(link('OSM 七層記錄 ↗','https://www.openstreetmap.org/way/1243363293'));
 const supplement=(REVIEW.buildings?.items||[]).find(r=>r.code===k), connection=(REVIEW.connections?.items||[]).find(r=>r.key===k);
 if(supplement)s.append(link('書院現行介紹 ↗',supplement.source),document.createTextNode('　'));
 if(connection)s.append(link('入口與連橋依據 ↗',connection.source),document.createTextNode('　'+connection.elevationBasis+'　'));
 if(k==='U9')imgs.append(photo('evidence/field-review/u9-court.jpg','聯合書院庭院實景；階梯存在可核，尺寸未測','https://www.uc.cuhk.edu.hk/wp-content/uploads/Courtyard_01.jpg'));
 if(k==='C39A')imgs.append(photo('evidence/field-review/yia--01.jpg','校方實景：大階梯及柱下通道','https://www.cdo.cuhk.edu.hk/wp-content/uploads/2021/07/TITB-01.jpg'));
 if(scope(k).length)s.append(document.createTextNode('模型 '+scope(k).join('、')));
}
function listing(){
 const q=$('query').value.toLowerCase(),list=$('list');list.replaceChildren();let n=0;
 for(const p of ($('dataset').value==='models'?modelEntries:[...places.values()])){
 const f=REVIEW.photos[p.key]||REVIEW.photos[REVIEW.models[p.key]?.atlas];if($('onlymissing').checked&&f&&!f.context)continue;
 if(![p.key,p.name,p.en,...(p.search||[]),...scope(p.key)].some(s=>String(s).toLowerCase().includes(q)))continue;
 const b=node('button',p.name+' · '+p.code);b.onclick=()=>select(p.key);list.append(b);n++;
 }$('count').textContent=n+' 筆';
}
$('query').oninput=$('onlymissing').onchange=$('dataset').onchange=listing;
const num=v=>(v>0?'+':'')+v.toFixed(2);
for(const r of REVIEW.walls){const tr=node('tr','');for(const s of [r.number,r.label,r.wall.toFixed(2),num(r.before),num(r.after),r.note])tr.append(node('td',s));if(Math.abs(r.after)>.5)tr.children[4].className='flag';$('wallbody').append(tr)}
let bottom=0,roof=0,wrongBase=0,wrongRoof=0,supported=0,wrongSupport=0,floatingSupport=0;
for(const [k,r] of Object.entries(REVIEW.underside)){
 const h=REVIEW.holdout[k]||{},code=REVIEW.models[k]?.atlas||k,p=places.get(code);supported+=r.supports?.samples||0;floatingSupport+=r.supports?.below20cm||0;wrongSupport+=r.supports?.above1cm||0;bottom+=r.samples||0;roof+=h.samples||0;wrongBase+=r.above1cm||0;wrongRoof+=h.afterAbove50cm||0;
 const tr=node('tr',''),td=node('td',''),a=link((p?p.name+' · ':'')+k,'review.html?place='+encodeURIComponent(code));td.append(a);tr.append(td);
 for(const v of [r.samples||0,r.above1cm||0,r.supports?.samples||0,r.supports?.below20cm||0,h.samples||0,h.afterAbove50cm||0])tr.append(node('td',v));$('soilbody').append(tr);
}
$('soil-stats').textContent='共 '+Object.keys(REVIEW.underside).length+' 個模型或輪廓體量。於 '+bottom.toLocaleString()+' 個原模型底面樣點核對，土層高於底面 1 cm 的有 '+wrongBase+' 處。另查可接地的原模型下表面 '+supported.toLocaleString()+' 點，超出 1 cm 的有 '+wrongSupport+' 處，離地超過 20 cm 的有 '+floatingSupport+' 處。另以偏移網格獨立檢查 '+roof.toLocaleString()+' 個屋頂位置，超過屋頂半米的有 '+wrongRoof+' 處。';
function tab(k){for(const v of ['photos','walls','soil']){$(v).hidden=k!==v;$(v+'-tab').setAttribute('aria-pressed',String(k===v))}if(k!=='photos')history.replaceState(null,'',location.pathname+'?tab='+k)}
for(const k of ['photos','walls','soil'])$(k+'-tab').onclick=()=>tab(k);
if(REVIEW.models[current])$('dataset').value='models';listing();select(current);tab(qs.get('tab')||'photos');
