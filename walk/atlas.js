'use strict';
const {rows,stats,legs}=ATLAS,$=s=>document.querySelector(s),page=$('#page'),opts=$('#options');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pick=id=>rows.find(r=>r.placeId===id), tour=Object.keys(STUDIES);
const link=(url,label,cls='')=>'<a class="'+cls+'" href="'+esc(url)+'">'+esc(label)+'</a>';
const outside=(url,label)=>/^https?:\/\//i.test(url)?'<a class="cite" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':'';
const cite=(k,detail=false)=>{const [label,date,url]=SOURCES[k];return outside(url,label+(detail?' · '+date:''))};
const shared=DAPOShared;
const publicReadNotes={"V1":{"title":"汉园：大学住宅的历史","body":"中大校刊记载汉园于1970年落成，作为大学校长住宅。此记录服务于大学发展史的阅读。","note":"仅供历史阅读。不公开定位、不提供普通步行导航。非公开住宅不能作为公众通行目的地。","refs":["han1970","publicAccess"]},"XALUM":{"title":"普通校友园：四十周年与校友支持","body":"2003年开辟的校友园，位于中央校区大学泳池西侧。","note":"与2013年东校区金禧校友园不同。现有路网未接驳，实际公共入口及步行连接尚待实测。","refs":["alumni03","gardens17"]},"E12":{"title":"金禧校友园：金禧纪念","body":"2013年金禧校庆设园，校友导览确认其在东校区，CDO编号E12。","note":"与普通校友园及金禧承泽园不是同一地点。当前只提供档案阅读，入口通行待核。","refs":["gardens17","cdoCodes"]},"H8B":{"title":"金禧承泽园：校友关爱自然径","body":"金禧校庆时设立的承泽园是校友关爱自然径的起点，CDO编号H8b。","note":"不与普通校友园或金禧校友园合并。当前只提供档案阅读。","refs":["gardens17","cdoCodes"]},"H2A":{"title":"名字比会堂晚来一步","body":"大学行政楼的会议厅于 1971 年开幕。捐建人关祖尧爵士去世后，校方把会议厅改名纪念他。沿途读到的今天这个名字，未必会出现在最初的图纸上。","note":"会堂开幕有据，改名确日、独立竣工和翻修时间待核。会议厅与行政楼分别建档。","refs":["hall71","hall92"]},"H2":{"title":"办公室从哪里迁来？","body":"行政楼在 1970 年 4 月开工，1971 年 9 月落成。此前，校本部曾借用范克廉楼办公。两处校舍的历史，在办公室的迁移中接了起来。","note":"工程表可查，首次办公和分批迁入的准确日期仍待核。","refs":["cal72","cal71"]}};Object.assign(SOURCES,{"han1970":["汉园史料","中大通讯 · 2013","https://www.iso.cuhk.edu.hk/chinese/publications/cuhk-newsletter/article.aspx?articleid=55912"],"publicAccess":["校园公众访问守则","中大 · 2026-12-28 核对","https://www.cuhk.edu.hk/en/university/visitors.html"],"alumni03":["校友园揭幕","中大通讯 · 2003，第2页","https://www.iso.cuhk.edu.hk/images/publication/archive/newsletter/232/pdf/NSL232_full.pdf#page=2"],"gardens17":["校友园、金禧校友园和金禧承泽园","中大校友 · 2017","https://www.alumni.cuhk.edu.hk/magazine/201703/txt/feature2.html"],"cdoCodes":["楼宇目录","校园发展处 · 2026-12-28 核对","https://www.cuhk.edu.hk/cdo/bldgdir.htm"],"hall71":["祖堯堂（1971與2012）","《中大通讯》第 410 期 · 2012","https://www.iso.cuhk.edu.hk/chinese/publications/newsletter/article.aspx?articleid=55424"],"hall92":["行政大楼会议厅的名字","《中大通讯》1992-09 · 第 5 页","https://www.iso.cuhk.edu.hk/images/publication/archive/newsletter/034/pdf/NSL034_tc.pdf#page=5"],"cal72":["大学校历 1972–73","工程表 · PDF 104 附近","https://www.iso.cuhk.edu.hk/images/publication/archive/calendar/1972-1973/pdf/1972-1973_en.pdf#page=104"],"cal71":["大学校历 1971–72","工程回顾 · PDF 102","https://www.iso.cuhk.edu.hk/images/publication/archive/calendar/1971-1972/pdf/1971-1972_en.pdf#page=102"]});
const nav=(from='H1',to='H3',view='map',back='home')=>{
 const q=shared.query({from,to},view);
 return q?'navigation/index.html?'+q+'&back='+encodeURIComponent(back):null;
};
function reach(b,mode){
 if(b.placeId==='V1')return '<small data-status="content_only">住宅仅供历史阅读，不提供公开定位或导航。</small>';
 const result=shared.card(b.placeId,b.atlasId),r=result.route;
 if(!r)return '<small data-status="'+result.status+'">'+(result.status==='blocked'?'排除待核接驳后，默认起点不能到达此图点。':result.reason==='restricted'?'仅供阅读，住宿及受限地点不提供导航。':'仅保留图志，未绑定公共寻路入口。')+'</small>';
 const level=shared.place(r.to);
 return '<a class="solid" data-status="compute_only" data-route-id="'+esc(r.routeId)+'" href="'+esc(nav(r.from,r.to,'map',mode+'/'+b.placeId))+'">查看到'+(level.scope==='model_door'?'模型门位':'附近')+'的图线 →</a><small>入口及通行待核</small>';
}
function walkLeg(i,id){
 const stops=tour.map(k=>({storyId:k,atlasId:pick(k).atlasId})), result=shared.tour(stops).legs[Math.min(i,1)],r=result.route;
 if(!r)return '<div class="leg" data-status="'+result.status+'">'+tag('阅读延伸　/　第三站')+'<h3>'+esc(pick(tour[2]).name)+'</h3><p>此站涉及住宿，仅提供史料与文学导读。行走图线止于前一站，没有后续寻路连接。</p>'+link('#book/'+tour[2],'阅读第三站 →','solid')+'</div>';
 return '<div class="leg" data-status="compute_only" data-route-id="'+esc(r.routeId)+'">'+tag('现况图线　/　第一段')+'<h3>'+pick(tour[0]).name+' → '+pick(tour[1]).name+'</h3><p>约 '+Math.round(r.xyM)+' 米平面距离 · '+r.steps.length+' 段 · '+r.steps.filter(s=>s.kind==='stairs').length+' 段标示楼梯</p><div class="actions">'+[['map','二维路线'],['white','白模漫游'],['aerial','航拍候选']].map(([v,t])=>link(nav(r.from,r.to,v,'walk/'+id),t+' →',v==='map'?'solid':'')).join('')+link(nav(r.from,r.to,'map','walk/'+id)+'&read=1','沿途读史 →','more')+'</div><small>图线止于大学图书馆附近。门禁与实际通行待核，航拍缺失处自动回退。</small></div>';
}
const topics=(where,id)=>'<nav class="topics" aria-label="读山城">'+[['time','时光地图'],['book','建筑图志'],['walk','山城漫游']].map(([k,v])=>link('#'+k+'/'+(k==='walk'&&!STUDIES[id]?'H1':id),v,k===where?'on':'')).join('')+'</nav>';
const tag=s=>'<div class="kicker">'+esc(s)+'</div>';
const headline=(t,where,id)=>'<div class="head"><h1>'+t+'</h1>'+topics(where,id)+'</div>';
const destinations=['#explore/H3',nav(),'#book/H3'],sections=['探索校园','可信寻路','读山城'];
const sampleChips=id=>'<div class="chips">'+tour.map(k=>link('#book/'+k,pick(k).name,k===id?'on':'')).join('')+'</div>';
function map(id,kind='',year=0,to='explore/ID'){
 const title=kind==='heroMap'?'专题三站，现况位置示意':(year?'截至 '+year+' 的图证分布':'现况目录点图');
 return '<div class="map '+kind+'" data-id="'+esc(id)+'" data-year="'+year+'" data-to="'+esc(to)+'"><canvas aria-label="'+title+'"></canvas><span class="north">↑<br>N</span>'+
 (kind==='heroMap'?tour.map((id,i)=>'<a data-pin="'+id+'" href="#book/'+id+'"><b>0'+(i+1)+'</b><span>'+pick(id).name+'</span></a>').join('')+'<small>现况地形　/　按地点读档</small>':
 '<button class="zoom" '+(!pick(id)?.xy?'disabled':'')+'>局部放大</button>')+'</div>';
}
function home(){
 return '<div class="cover"><div class="intro">'+tag('香港中文大学　·　DAPO 2026 / 27')+
 '<h1>读一座山，<br>也读一所大学。</h1><p>从校图找一栋楼，从档案读一次迁移，<br>再沿着今天的山路走一程。</p><div class="entries">'+
 sections.map((n,i)=>'<a href="'+destinations[i]+'"><i>0'+(i+1)+'</i><strong>'+n+'</strong><span>'+['找楼宇与地标','选择起终点 · 通行待核','校图、建筑与文学'][i]+'</span><b>↗</b></a>').join('')+'</div></div>'+
 '<section class="plate">'+map('','heroMap')+'<a class="caption" href="#walk/H1"><div>'+tag('首辑　/　山城漫游　01')+'<h2>从借来的馆舍，到山上的家</h2></div><span>读三站　→</span></a></section></div>';
}
function finder(id,mode){
 return '<aside class="finder"><label for="q">查找地点 <span id="count" aria-live="polite"></span></label><input id="q" type="search" placeholder="楼名、英文或编号，例如 BFC" autocomplete="off"><div id="list"></div></aside>';
}
function search(id,mode){
 const input=$('#q');if(!input)return;
 input.value=sessionStorageSafe('get',mode);
 const update=()=>{
  const key=input.value.trim().toLowerCase(), list=$('#list');
  sessionStorageSafe('set',mode,input.value);
  const hits=rows.filter(r=>[r.name,r.zh,r.en,r.code,r.atlasId,r.placeId,...r.aliases.flat(),r.placeId==='H1'?'BFC 范楼':r.placeId==='H3'?'UL 大图':''].join(' ').toLowerCase().includes(key));
  const score=r=>r.placeId.toLowerCase()===key?0:STUDIES[r.placeId]?1:2;
  hits.sort((a,b)=>score(a)-score(b));$('#count').textContent=hits.length+' / '+rows.length;
  list.innerHTML=hits.map(r=>'<a href="#'+(r.placeId==='V1'?'book':mode)+'/'+esc(r.placeId)+'" class="'+(r.placeId===id?'on':'')+'"><i>'+esc(r.code)+'</i><span>'+esc(r.name)+'</span><em>'+(STUDIES[r.placeId]?'专题':!r.xy?'文字':'')+'</em></a>').join('')||'<p>找不到此地点。试试楼宇编号或英文名。</p>';
  const active=list.querySelector('.on');
  if(active&&active.offsetTop>list.clientHeight)list.scrollTop=active.offsetTop-list.clientHeight/2;
 };
 input.oninput=update;input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#list a')?.click()};update();
}
function sessionStorageSafe(action,key,v){
 try{if(action==='set')sessionStorage.setItem('atlas-'+key,v);else return sessionStorage.getItem('atlas-'+key)||''}catch{return ''}
}
function actions(b,mode){
 const id=b.placeId;
 return '<div class="actions">'+(mode!=='explore'&&b.xy?link('#explore/'+id,'定位地图'):'')+(mode!=='book'?link('#book/'+id,'查阅图志'):'')+
 reach(b,mode)+'</div>';
}
function title(b){return tag(b.placeId+'　/　'+b.atlasId+(b.code!==b.placeId?'　·　原编号 '+b.code:''))+'<h2>'+esc(b.name)+'</h2><span class="en">'+esc(b.en)+'</span>'+(b.aliases.length?'<p>同址编号　'+esc(b.aliases.flat().join(' '))+'</p>':'')}
function explore(b){
 return '<div class="head"><h1>探索校园</h1><span class="sub">点选地图或搜索目录　/　'+stats.points+' 个现况点</span></div><div class="frame explore">'+finder(b.placeId,'explore')+
 '<div class="atlasMap">'+map(b.placeId)+'<small>现代高程参考 · 圆点为地政总署建筑资料对应的图志位置。密集处可放大或从目录选取。</small></div>'+
 '<section class="about">'+title(b)+'<p>'+(b.xy?'图志位置仅供辨认楼宇。寻路采用路网吸附点，入口、楼层与通行状态尚待核实。':'该条目仅供查阅文字。未采用旧址估位、参考点或未经确认的轮廓。')+'</p>'+actions(b,'explore')+
 '<hr>'+tag('从这里读起')+'<h3>'+(STUDIES[b.placeId]?.question||'这栋楼在哪一版校图里可辨？')+'</h3>'+mapRef(b)+link('#time/'+b.placeId,'比较两个年代 →','more')+'</section></div>';
}
function mapRef(b){
 return b.map?'<p>项目已索引的最早校图线索　'+outside(b.map[1],b.map[0]+' 年图页')+'<br><small>只说明该版有图证线索，不能据此推定完工。</small></p>':'<p>所收校图中尚无可定位的图页记录。未收录不代表当时不存在。</p>';
}
function timeline(b){
 const study=STUDIES[b.placeId];
 return '<section class="timeline"><h3>楼宇生命史</h3><p class="sub">逐项列出来源和适用范围。所列年月是事件时间。</p>'+
 study.events.map(([date,type,claim,src,level])=>'<div class="event"><time>'+date+'</time><div><b>'+type+'</b> <small class="'+(level==='有分歧'?'warn':'')+'">'+level+'</small><p>'+claim+'</p>'+cite(src,true)+'</div></div>').join('')+
 '<h3 class="mapTitle">校图线索</h3><div class="event"><time>'+b.map[0]+'</time><div><b>校图可辨</b> <small>索引线索</small>'+mapRef(b)+(b.placeId==='WS2'?'':('<p>另见 '+cite('plan83',true)+'。1 为图书馆，9 为范楼。</p>'))+'</div></div><p class="note"><b>未知与待查</b>　'+study.gap+'</p></section>';
}
function narrative(b){
 const st=STUDIES[b.placeId],[lit,strength,review]=st.reading;
 return '<section class="essay">'+tag(st.era)+'<h2>'+st.question+'</h2><p>'+st.context+'</p><div class="citations">'+st.contextRefs.map(k=>cite(k)).join('')+'</div></section>'+
 '<section class="literature">'+tag('文学地景　/　'+strength)+'<h3>'+cite(lit,true)+'</h3><p>'+review+'</p><small>原创导读。标注比赛年度，写作与刊登日未知。未确认收录于'+cite('maplit')+'。</small></section>'+timeline(b)+link('#walk/'+b.placeId,'进入三站主题漫游 →','more');
}
function ordinary(b){
 const dict={planning:'规划',start:'开工',construction:'施工',done:'落成',open:'启用',works:'改建或翻新',ceremony:'典礼',demolition:'拆除',map:'校图可辨'};
 return '<h3>项目原索引　·　待复核</h3><p>下列为原表分类，涉及附翼、邻近工程或多楼共用时，需查阅原文界定范围。引用专题短读时请同时核对所列来源。</p><div class="phases">'+Object.entries(dict).map(([k,label])=>'<div><small>'+label+'</small><b>'+esc(b.phases[k].join(' / ')||'未知')+'</b></div>').join('')+'</div>'+mapRef(b);
}
function excerpt(b){
 const note=publicReadNotes[b.placeId];if(!note)return '';
 return '<h3>'+esc(note.title)+'</h3><p>'+esc(note.body)+'</p><p>'+esc(note.note)+'</p><p>'+note.refs.map(k=>cite(k,true)).join(' · ')+'</p>';
}
function book(b){
 if(b.placeId==='V1')return headline('读山城','book','H3')+'<div class="frame book">'+finder('V1','book')+'<article>'+title(b)+reach(b,'book')+excerpt(b)+'</article></div>';
 const id=b.placeId;
 return headline('读山城','book',id)+'<div class="frame book">'+finder(id,'book')+'<article><div class="bookTitle"><div>'+title(b)+'</div><span class="flag">人工核实待填</span></div>'+actions(b,'book')+
 (STUDIES[id]?narrative(b):excerpt(b)+ordinary(b))+
 '<details><summary>原站事件与出处索引　·　'+b.events.length+' 条</summary><p>原分类保留为检索线索，可能合并事件或含周边设施。图志导读独立整理。</p>'+
 b.events.map(e=>'<p>'+outside(e.url,e.date+'　'+e.type)+'</p>').join('')+
 b.refs.filter(url=>!b.events.some(e=>e.url===url)).map((url,i)=>'<p>'+outside(url,'参考 '+(i+1)+'　'+new URL(url).hostname)+'</p>').join('')+'</details></article>'+
 '<aside class="related">'+tag('专题　/　三站共读')+sampleChips(id)+'<hr><h3>如何读这份档案</h3><p>开工、落成、开幕、首次使用与图上可见，各有自己的证据。档案线索与通行核验分别记录。</p>'+link('#time/'+id,'对照校图年份 →','more')+link('#method','证据等级与资料来源 →','more')+'</aside></div>';
}
const years=[1963,1968,1969,1972,1977,1981,1993,2005,2009,2012,2015,2019,2022,2026];
function time(b,args){
 const [a,c]=[0,1].map(i=>years.includes(Number(args[i]))?Number(args[i]):i?2026:1972);
 const unit=(y,index)=>{
  const dated=rows.filter(b=>b.map&&b.map[0]<=y),yes=!!(b.map&&b.map[0]<=y),list=STUDIES[b.placeId]?.events.filter(e=>parseInt(e[0])<=y)||[],item=list.at(-1);
  return '<section><div class="period"><select aria-label="'+(index?'右':'左')+'侧年份" data-slot="'+index+'">'+years.map(n=>'<option '+(n===y?'selected':'')+'>'+n+'</option>').join('')+'</select><div><b>'+dated.length+'</b> 项有图证线索<br><small>其中 '+dated.filter(b=>b.xy).length+' 项可标点</small></div></div>'+
  map(b.placeId,'mini',y,'time/ID/'+a+'/'+c)+'<div class="periodNote"><b>'+esc(b.name)+'</b>　'+(yes?outside(b.map[1],b.map[0]+' 图证'):'截至该年未收图证')+
  '<p>'+(item?'专题最近一笔　'+item[0]+' '+item[1]+'　'+cite(item[3]):'暂无截至该年的专题事件。可另查原站索引。')+'</p></div></section>';
 };
 return headline('读山城','time',b.placeId)+'<div class="lede"><h2>时光地图</h2><p>比较所收校图截至各年的累计记录。<b>实心</b>为已索引，空心为尚未收录，红圈为选中地点。点位始终采用现代参考，无法由此计算当年楼宇存量。</p></div>'+
 '<div class="compare">'+unit(a,0)+unit(c,1)+'</div><div class="timeLinks">'+tour.map(k=>link('#time/'+k+'/'+a+'/'+c,pick(k).name,k===b.placeId?'on':'')).join('')+link('#book/'+b.placeId,'查阅本楼生命史 →')+'</div><p class="sub">所收最早图证分属 1977、1981、2005、2009、2015、2019 六个年份。1972 年没有本批图证，可另看馆史。'+(!b.xy?'该条目无采用的现况点。':'')+'　'+link('#method','研究札记 · 72 项年份对读 →','cite')+'</p>';
}
function walk(b){
 if(!STUDIES[b.placeId])b=pick('H1');
 const id=b.placeId,i=tour.indexOf(id),st=STUDIES[id];
 return headline('读山城','walk',id)+'<div class="trail"><section class="plate">'+map('','heroMap')+'<div class="caption">'+tag('现况参考　/　按站号读图')+'<small>点选地名打开建筑图志</small></div></section><article>'+
 tag('主题漫游　/　01　·　学习与居住')+'<h2>从借来的馆舍，到山上的家</h2><p>先看图书馆如何迁移，再转向学生在哪里度过夜晚。三站以阅读次序安排。只展示第一段现况图线，第三站仅供阅读。</p>'+
 '<div class="stops">'+tour.map((k,j)=>link('#walk/'+k,'0'+(j+1)+' '+pick(k).name,k===id?'on':'')).join('')+'</div><h3>'+st.chapter+'　·　'+b.name+'</h3><p>'+st.prompt+'</p><div class="actions">'+link('#book/'+id,'读史料与文学')+link('#explore/'+id,'定位地图')+link('#walk/'+tour[(i+1)%3],i===2?'回到首站 ↺':'读下一站 →')+'</div>'+
 walkLeg(i,id)+'</article></div>';
}
function analysis(){
 const {groups,labels,denominator}=COMPARISON;
 const part=key=>'<details '+(key==='earlier'?'open':'')+'><summary><span>'+labels[key]+'</span><span class="track"><i style="width:'+groups[key].length/rows.length*100+'%"></i></span><b>'+groups[key].length+' 项</b></summary><div class="matches">'+groups[key].map(r=>link('#book/'+r.placeId,r.placeId+'　'+r.name+'　·　校图 '+(r.map||'未知')+'　/　落成 '+(r.done||'未知'))).join('')+'</div></details>';
 return '<section class="comparison">'+tag('研究札记　01　/　校图与工程')+'<h2>校图上的年份，能当作落成年吗？</h2><p>在 '+rows.length+' 个独立单位中，'+denominator+' 项同时记录了两种年份，只有 '+groups.same.length+' 项同年。其余 '+(denominator-groups.same.length)+' 项中，'+groups.later.length+' 项的已索引校图年更晚，'+groups.earlier.length+' 项更早。</p><small>点击分类展开名单，再按地点回看图志。条形长度以 198 项为分母。</small>'+
 Object.keys(labels).map(part).join('')+'<p>这里比较的是原站索引中最早的校图线索和唯一的落成年份。地图选版、图例中的规划状态、改建及同名迁址都可能影响结果。需复核图版、工程对象与图例，不能据此认定哪项记载有误。</p>'+
 '<div class="actions">'+link('#time/H3','回到时光地图')+'<a href="研究数据_v20261227_1.json" download>下载逐项研究数据 ↓</a></div></section>';
}
function method(){
 return '<article class="method">'+tag('RESEARCH NOTE　/　2026-12-27')+'<h1>资料与方法</h1><h2>一条记录能回答什么？</h2><p>读山城对读校历图页、学校工程记录与校园写作。建筑工程可查档，宿舍生活可追问，今天怎样走仍须现场验证。'+cite('archive')+' 与 '+cite('finding')+' 是下一轮查档入口。'+cite('dapo')+' 列出的 '+cite('cmap')+' 涵盖 1963–2019 年，当前索引只覆盖其中部分年份，尚未逐幅比对馆藏。</p>'+
 analysis()+'<h3>原站有多少材料？</h3><p>198 个独立单位与 2 个同址编号。工作簿 534 条证据和背景记录。基础层 128 条事件，补证层 246 条，加载修订后 291 条。正式人工核实 0 项。专题手记另列，未回填核实表。</p>'+
 '<h3>怎样理解证据强弱？</h3><p>同期校刊与校历可直接支持其所述事项。馆方回顾与年表须留意对象和时间精度。地图索引仅提供校图线索。文学、个人回忆反映经验，导读是编辑解读。冲突日期并列，未知留空。项目尚未逐一复查全部来源。</p>'+
 '<p>仅 '+stats.points+' 个独立单位使用有地政总署建筑资料来源的现况位置，'+stats.nav+' 个可以从默认起点算出图线，实际通行待核。地形来自香港特别行政区政府地政总署，原站重采样，图中等高距 5 米。未复原历史形态。航拍与白模只供现况预览。</p>'+
 '<p>© 香港特别行政区政府地政总署及有关机构。原数据及副本的知识产权归政府和有关机构所有。航拍数据来自 Open3Dhk 和 Common Spatial Data Infrastructure (CSDI) Portal，按各平台条款提供。© OpenStreetMap 贡献者，ODbL。 <a href="https://3d.map.gov.hk/mapviewer/app/download-api/" target="_blank" rel="noopener noreferrer">Open3Dhk</a> · <a href="https://portal.csdi.gov.hk/csdi-webpage/doc/TNC" target="_blank" rel="noopener noreferrer">CSDI Portal 条款</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap 版权</a></p><h3>专题引用与延伸阅读</h3><p>核对日为 2026-12-27，含官方索引可见片段。年份按原来源标注。外部网页须联网，版权归原作者与机构。</p><div class="sources">'+Object.keys(SOURCES).map(k=>cite(k,true)).join('')+'</div><p>'+link('#book/H3','回到图志 →')+'</p></article>';
}
function render(){
 const [mode,id,...args]=location.hash.slice(1).split('/'),b=pick(id)||pick(mode==='walk'?'H1':'H3');
 if(b.placeId==='V1'&&mode!=='book'){location.replace(location.pathname+'#book/V1');return}
 const pages={explore,book,time,walk,method,home},view=Object.hasOwn(pages,mode)?mode:'home';
 opts.close();document.body.dataset.page=view;
 $('#mainNav').innerHTML=view==='home'?'':sections.map((v,i)=>link(i===1?nav('H1','H3','map',view+'/'+b.placeId):destinations[i],v,view==='explore'&&i===0||['book','walk','time'].includes(view)&&i===2?'on':'')).join('');
 page.innerHTML=pages[view](b,args);
 if(b.placeId!=='V1'&&old.has('resume')&&old.has('sid')&&old.get('read')==='1'&&old.get('resume')===old.get('routeId')&&['schemaVersion','graphRevision','revision'].every(k=>old.get(k)===shared.version[k])){
  const r=shared.resolve({from:old.get('from'),to:old.get('to'),mode:old.get('mode'),routeId:old.get('routeId')}).route;
  if(r?.orderedStepIds.includes(old.get('sid'))&&Number.isFinite(Number(old.get('m')))){
   const resume=document.createElement('a'),params=new URLSearchParams();
   for(const k of ['from','to','view','mode','read','resume','sid','m','service','schemaVersion','graphRevision','revision','routeId','back'])if(old.has(k))params.set(k,old.get(k));
   resume.href='navigation/index.html?'+params;resume.id='resumeRoute';resume.className='more';resume.textContent='← 返回沿途读史 · 恢复路线进度';page.prepend(resume);
  }
 }
 search(b.placeId,view);terrain.bind();
 document.querySelectorAll('[data-slot]').forEach(s=>s.onchange=()=>location.hash='time/'+b.placeId+'/'+[...document.querySelectorAll('[data-slot]')].map(s=>s.value).join('/'));
 document.querySelectorAll('.zoom').forEach(btn=>btn.onclick=()=>{
  const el=btn.parentNode,zoom=el.dataset.zoom!=='1';
  const targets=view==='time'?document.querySelectorAll('.mini'):[el];
  for(const target of targets){target.dataset.zoom=zoom?'1':'0';target.querySelector('button').textContent=zoom?'显示全图':'局部放大';terrain.paint(target)}
 });
 page.dataset.path=location.hash.slice(1);window.scrollTo(0,0);page.focus({preventScroll:true});
}
$('#more').onclick=()=>opts.showModal();opts.addEventListener('click',e=>{if(e.target.closest('a'))opts.close()});
const old=new URLSearchParams(location.search);
if(!location.hash&&old.get('demo')==='station-library')location.replace(nav('XMTRN','H3'));
else{
 if(!location.hash&&old.has('atlas'))history.replaceState(null,'',(old.has('compare')?'#time/H3/1972/2026':old.has('catalogue')?'#book/H3':old.has('camera')?'#walk/H1':'#explore/H3'));
 addEventListener('hashchange',render);render();
}
