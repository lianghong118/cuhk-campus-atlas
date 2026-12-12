'use strict';
/* Story cards read the source table plus the per-building research supplement. */
(function(){
  const copy={
    'zh-Hans':{
      '建築故事':'建筑故事','大事年表':'大事年表','文獻有興建年份':'文献有兴建年份','有事件紀錄，興建年份待查':'有事件纪录，兴建年份待查',
      '只知最早見於校圖，興建年份待查':'只知最早见于校图，兴建年份待查','興建及翻新年份待查':'兴建及翻新年份待查',
      '已人工核實':'已人工核实','資料所載，未經人工核實':'资料所载，未经人工核实','最早見於 {0} 年校圖':'最早见于 {0} 年校图','另見 {0} 年校圖':'另见 {0} 年校图',
      '早於 {0} 年已有紀錄':'早于 {0} 年已有纪录','校圖 ↗':'校图 ↗','來源 ↗':'来源 ↗','此節點之後':'此节点之后',
      '資料：中大校舍興建與翻新核實表（{0} 匯出）。日期以原文為準，未核實項目請按來源複核。':'资料：中大校舍兴建与翻新核实表（{0} 导出）。日期以原文为准，未核实项目请按来源复核。',
      '核實表暫無這棟樓的興建或翻新紀錄。':'核实表暂无这栋楼的兴建或翻新纪录。','關閉':'关闭'
    },
    en:{
      '建築故事':'Building story','大事年表':'Key dates','文獻有興建年份':'Build year documented','有事件紀錄，興建年份待查':'Events recorded, build year unconfirmed',
      '只知最早見於校圖，興建年份待查':'Only first seen on a campus map; build year unconfirmed','興建及翻新年份待查':'Build and renovation years not yet found',
      '已人工核實':'Checked by hand','資料所載，未經人工核實':'As recorded in sources; not yet checked by hand','最早見於 {0} 年校圖':'First seen on the {0} campus map','另見 {0} 年校圖':'Also shown on the {0} campus map',
      '早於 {0} 年已有紀錄':'Recorded by {0}','校圖 ↗':'Map ↗','來源 ↗':'Source ↗','此節點之後':'after this map date',
      '資料：中大校舍興建與翻新核實表（{0} 匯出）。日期以原文為準，未核實項目請按來源複核。':'Data: CUHK building construction and renovation table (exported {0}). Dates follow the cited source; check unverified items against it.',
      '核實表暫無這棟樓的興建或翻新紀錄。':'The table has no construction or renovation record for this building yet.','關閉':'Close'
    }
  };
  // Loaded after translations.js, so page text (title, folio) is translated on first paint.
  let ready=false;
  function setup(){
    if(ready)return;ready=true;
    if(typeof atlasTranslations==='object')for(const [lang,entries] of Object.entries(copy))Object.assign(atlasTranslations[lang]||(atlasTranslations[lang]={}),entries);
    const style=document.createElement('style');style.id='building-story-style';
    style.textContent=`.story{margin:10px 0 4px;padding:9px 10px;border:1px solid #cdd3c2;border-radius:6px;background:#fbfaf3}
.story:not([hidden])~#building-events{display:none}
.story-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px;justify-content:space-between}.story-head .eyebrow{margin:0}
.story-basis{font-size:11px;padding:2px 7px;border-radius:10px;background:#e7e2d3;color:#5b4b2c}
.story-basis[data-basis=documented]{background:#dbe9dc;color:#1f5137}.story-basis[data-basis=unknown]{background:#eee;color:#666}
.story-lead{font-size:13px;line-height:1.5;margin:7px 0}
.story-events{list-style:none;margin:6px 0;padding:0 0 0 10px;border-left:2px solid #c9b48a;font-size:12.5px;line-height:1.45}
.story-events li{margin:0 0 7px}.story-events li.later{opacity:.55}
.story-events time{font-weight:700;margin-right:6px}.story-kind{display:inline-block;margin-right:6px;padding:0 5px;border-radius:3px;background:#efe6d2;font-size:11px}
.story-card{position:absolute;left:12px;bottom:64px;z-index:6;width:min(330px,calc(100% - 24px));max-height:min(58%,430px);overflow:auto;box-shadow:0 4px 18px #0002}
.story-card .eyebrow{font-weight:700}.story-close{border:0;background:none;font-size:18px;line-height:1;padding:0 2px;color:#445}
.story-map{font-size:12px;margin:4px 0}.story-trust{font-size:11px;color:#6b6f64;margin:6px 0 0}`;
    document.head.append(style);
  }
  setup();

  const basisLabel={documented:'文獻有興建年份',partial:'有事件紀錄，興建年份待查',seen:'只知最早見於校圖，興建年份待查',unknown:'興建及翻新年份待查'};
  // Planning or map-only events are kept in the list but left out of the key-dates line.
  const notWorks=/規劃|設計|舊址圖載|路線已見|遷校可辨/;
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function when(year,stamp,language,t){
    const m=/^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(stamp||'');
    if(m){
      const [,y,mo,d]=m;
      if(language==='en')return (d?Number(d)+' ':'')+months[Number(mo)-1]+' '+y;
      return y+' 年 '+Number(mo)+' 月'+(d?' '+Number(d)+' 日':'');
    }
    if(stamp)return t(stamp);
    if(!year)return '';
    return language==='en'?String(year):year+' 年';
  }
  function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
  function link(label,url){const a=node('a','',label);a.href=url;a.target='_blank';a.rel='noopener';return a;}

  // 側欄「地標紀錄」內的故事卡（校園圖層模式），隨年代節點把之後的事件淡化。
  window.renderBuildingStory=function(b,{t,language,year}){
    setup();
    const box=document.getElementById('building-story');
    if(box)fill(box,b,{t,language,year});
  };
  // 地圖上的浮動故事卡（立體地圖／步行模式點選建築時），顯示全部事件。
  window.showBuildingStoryCard=function(b,{t,language}){
    setup();
    let card=document.getElementById('building-story-card');
    if(!card){
      const map=document.getElementById('map');
      if(!map)return;
      card=node('section','story story-card');card.id='building-story-card';card.setAttribute('aria-live','polite');
      map.append(card);
      document.getElementById('history-mode')?.addEventListener('click',()=>{card.hidden=true});
    }
    if(!fill(card,b,{t,language,year:Infinity},true))return;
    card.scrollTop=0;
  };
  function fill(box,b,{t,language,year},closable=false){
    const data=typeof buildingStories==='object'&&b?buildingStories.records[b.id]:null;
    box.replaceChildren();
    box.hidden=!data;
    if(!data)return false;
    const head=node('div','story-head');
    head.append(node('p','eyebrow',closable?t('建築故事')+' · '+(language==='en'?b.en:t(b.name)):t('建築故事')));
    if(closable){const x=node('button','story-close','×');x.type='button';x.setAttribute('aria-label',t('關閉'));x.onclick=()=>{box.hidden=true};head.append(x);}
    const badge=node('span','story-basis',t(basisLabel[data.basis]||basisLabel.unknown));
    badge.dataset.basis=data.basis;
    head.append(badge);
    box.append(head);
    const phases=window.atlasTools?.phaseList(b.id,year);
    if(phases)box.append(phases);
    const l=(tc,sc,en)=>language==='en'?en:language==='zh-Hans'?sc:tc;
    if(data.aliasOf)box.append(node('p','hint',l('別名沿用原樓宇的紀錄，改名年份另待查。','别名沿用原楼宇的记录，改名年份另待查。','Alias of the recorded building. Date of renaming unconfirmed.')));
    if(data.mapPredatesCompletion)box.append(node('p','hint',l('校圖收錄早於文獻落成年份。早期節點只標示位置。','校图收录早于文献落成年份。早期节点只标示位置。','The building appears on a map before documented completion. Earlier snapshots show its location only.')));
    if(data.editionPending){
      const p=node('p','hint',l('舊圖版次待核，不作竣工依據。','旧图版次待核，不作竣工依据。','Map edition unconfirmed. No completion date inferred. '));
      p.append(link(t('來源 ↗'),data.editionPending[1]));box.append(p);
    }
    const events=data.events||[];
    const works=events.filter(e=>!notWorks.test(e[1]));
    if(works.length&&!phases){
      const line=works.slice(0,6).map(([y,kind,,,stamp])=>when(y,stamp,language,t)+(language==='en'?' · ':' ')+t(kind));
      const p=node('p','story-lead');
      p.append(node('b','',t('大事年表')+(language==='en'?': ':'：')),line.join(language==='en'?'; ':'；'));
      box.append(p);
    }
    if(events.length){
      const list=node('ol','story-events');
      for(const [y,kind,note,url,stamp] of events){
        const li=node('li',y&&y>year?'later':'');
        li.append(node('time','',when(y,stamp,language,t)),node('span','story-kind',t(kind)),node('span','',t(note)+' '));
        if(url)li.append(link(t('來源 ↗'),url));
        if(y&&y>year)li.append(node('small','',' · '+t('此節點之後')));
        list.append(li);
      }
      box.append(list);
    }else{
      box.append(node('p','hint',t('核實表暫無這棟樓的興建或翻新紀錄。')));
    }
    if(data.map){
      const p=node('p','story-map',t(data.basis==='documented'?'另見 {0} 年校圖':'最早見於 {0} 年校圖',data.map[0])+' ');
      p.append(link(t('校圖 ↗'),data.map[1]));
      box.append(p);
    }else if(data.seen&&!data.events){
      box.append(node('p','story-map',t('早於 {0} 年已有紀錄',data.seen)));
    }
    if(data.note)box.append(node('p','hint',t(data.note)));
    const rest=(data.sources||[]).filter(u=>u&&u!==data.map?.[1]&&u!==data.editionPending?.[1]&&!events.some(e=>e[3]===u));
    if(rest.length){
      const refs=node('details','story-map');refs.append(node('summary','',l('其他出處','其他出处','Other references')+' · '+rest.length));
      rest.forEach((u,i)=>{const a=link((i+1)+' · '+new URL(u,location.href).hostname+' ↗',u);a.style.display='block';refs.append(a)});
      box.append(refs);
    }
    const trust=node('p','story-trust',l('校舍核實表及公開資料，逐項來源見上。校圖首見不代表落成。','校舍核实表及公开资料，逐项来源见上。校图首见不代表落成。','Evidence table and public sources linked above. First map appearance is distinct from completion.')+' · '+(window.buildingEvidence?.meta.checked||buildingStories.meta.built));
    box.append(trust);
    return true;
  }
})();
