// Linked institutional exhibits only. The pivot is a map target, not an
// identified photographer position. See collaboration/research/20261214-rephoto.md.
function atlasRephotos(lang){
  const t=(tc,sc,en)=>lang==='en'?en:lang==='zh-Hans'?sc:tc;
  const root='https://www.lib.cuhk.edu.hk/',lib=root+'tc/libraries/nal/nal50/';
  const ul=root+'en/libraries/ul/ul50/',ucl=root+'en/libraries/ucl/ucl50/';
  return [{
    code:'N3',from:1973,to:1994,view:[971,791,32,1.3,.39],
    title:t('錢穆圖書館的屋頂線','钱穆图书馆的屋顶线','Ch’ien Mu Library roofline'),
    url:lib+'gallery-1970s/',
    source:t('中大圖書館 · 1973 側面（圖 5）','中大图书馆 · 1973 侧面（图 5）','CUHK Library · 1973 side view (no. 5)'),
    caption:t('從東南偏東望向圖書館，沿牆頂比較 1994 年加建前後的高度。','从东南偏东望向图书馆，沿墙顶比较 1994 年加建前后的高度。','Look west-northwest and compare the roofline before and after the 1994 extension.'),
    uncertainty:t('按館舍位置及圖注估計取景，原拍攝點與方向未核。舊屋頂及地形為示意，牆面沿用現況。','按馆舍位置及图注估计取景，原拍摄点与方向未核。旧屋顶及地形为示意，墙面沿用现况。','Framing inferred from the building and caption. Original camera position and direction unknown. The earlier roof and ground are approximate, with modern wall textures.'),
    afterUrl:lib+'gallery-1990s/',
    afterSource:t('1994 加建（圖 1）','1994 加建（图 1）','1994 extension (no. 1)')
  },{
    // The archival pair is 1975/2012. Do not invent a 1975 snapshot.
    code:'H7',from:1973,to:2012,view:[830,982,7.2,-1.86,.46],
    title:t('沿百萬大道看科學館','沿百万大道看科学馆','Science Centre from the Mall'),
    url:'https://www.iso.cuhk.edu.hk/chinese/publications/newsletter/article.aspx?articleid=54179',
    source:t('《中大通訊》1975 及 2012 照片','《中大通讯》1975 及 2012 照片','CUHK Newsletter · 1975 and 2012 photos'),
    caption:t('照片攝於 1975 和 2012 年。地圖以 1973 年作早期參照，2012 年可見 1977 年落成的碧秋樓。','照片摄于 1975 和 2012 年。地图以 1973 年作早期参照，2012 年可见 1977 年落成的碧秋楼。','The photos date from 1975 and 2012. The earlier map is from 1973. Look for Pi Ch’iu Building, completed in 1977, on the 2012 map.'),
    uncertainty:t('沿大道向東南偏東取景，原機位待核。地形及立面沿用現況，校徽未分期。','沿大道向东南偏东取景，原机位待核。地形及立面沿用现况，校徽未分期。','Estimated view east-southeast. The terrain, façades and crest use modern data.'),
    afterUrl:'https://www.iso.cuhk.edu.hk/images/publication/archive/newsletter/403/pdf/NSL403.pdf#page=9',
    afterSource:t('第 403 期 · 頁 9','第 403 期 · 页 9','No. 403 · p. 9')
  },{
    code:'H3',from:1972,to:2012,view:[586,994,16,2.30,.74],
    title:t('大學圖書館與北側新翼','大学图书馆与北侧新翼','University Library and its north wing'),
    url:ul+'gallery-opening/',
    source:t('1972 館舍及開幕','1972 馆舍及开幕','1972 library and opening'),
    caption:t('1972 年主樓啟用。1993 年館舍擴至田家炳樓。原停車場上建起的新翼於 2012 年 9 月開放。','1972 年主楼启用。1993 年馆舍扩至田家炳楼。原停车场上建起的新翼于 2012 年 9 月开放。','The library opened in 1972 and expanded into Tin Ka Ping Building in 1993. The new wing on the former car park opened in September 2012.'),
    uncertainty:t('視角估算。舊北牆沿現況模型接縫示意，未復原窗戶、停車場或地形。','视角估算。旧北墙沿现况模型接缝示意，未复原窗户、停车场或地形。','Estimated viewpoint. The plain north wall follows present model joints. Original windows, car park and terrain are not reconstructed.'),
    afterUrl:ul+'gallery-2010-2022/',
    afterSource:t('原址與 2010–12 年施工','原址与 2010–12 年施工','Site and 2010–12 construction')
  },{
    code:'U2',from:1972,to:2018,view:[587,870,24,.76,.55],
    title:t('胡忠圖書館的地下正門','胡忠图书馆的地下正门','Wu Chung Library entrance'),
    url:ucl+'gallery-1970s/',
    source:t('1970 年代外觀','1970 年代外观','Exterior in the 1970s'),
    caption:t('1972 年 1 月 3 日啟用。2018 年夏天翻新，地下正門換成透明玻璃外牆。請對照兩組館藏照片。','1972 年 1 月 3 日启用。2018 年夏天翻新，地下正门换成透明玻璃外墙。请对照两组馆藏照片。','The library opened on 3 January 1972. See the gallery photographs for the glazed main entrance installed in summer 2018.'),
    uncertainty:t('早期外觀照片只知年代。視角估算，兩側共用現況模型，舊門待考。','早期外观照片只知年代。视角估算，两侧共用现况模型，旧门待考。','The earlier photograph is dated only to the decade. The estimated view uses the same modern model on both sides.'),
    afterUrl:ucl+'gallery-2018/',
    afterSource:t('2018 外觀及重開','2018 外观及重开','2018 exterior and reopening')
  },{
    code:'C11',from:1977,to:1994,view:[987,1336,16,.79,.47],
    title:t('牟路思怡圖書館加建二樓','牟路思怡图书馆加建二楼','A new floor at Chung Chi College Library'),
    url:root+'tc/libraries/ccl/ccl50/gallery-1970s/',
    source:t('七十年代 · 荷花池畔','七十年代 · 荷花池畔','From the pond in the 1970s'),
    caption:t('二樓擴建於 1992 年完成，1994 年 10 月交還圖書館。請從兩組館藏照片看加建前後的屋頂。','二楼扩建于 1992 年完成，1994 年 10 月交还图书馆。请从两组馆藏照片看加建前后的屋顶。','The 2/F extension was completed in 1992 and returned to the library in October 1994. Compare the rooflines in the two official galleries.'),
    uncertainty:t('1977 與 1994 是地圖年份。取景估算，兩側沿用現況模型，舊屋頂與荷花池岸線待考。','1977 与 1994 是地图年份。取景估算，两侧沿用现况模型，旧屋顶与荷花池岸线待考。','1977 and 1994 are map dates. Both estimated views use the modern model. The old roof and shoreline are unverified.'),
    afterUrl:root+'tc/libraries/ccl/ccl50/gallery-1990s/',
    afterSource:t('九十年代 · 擴建完成','九十年代 · 扩建完成','Extension in the 1990s')
  }];
}

// Source labels use the dates on the exhibits. These links add no event,
// placement, rendering rule or remote image request to the map.
function atlasExteriorSources(code,lang){
  const t=(tc,sc,en)=>lang==='en'?en:lang==='zh-Hans'?sc:tc;
  const pair=atlasRephotos(lang).find(p=>p.code===code);
  const links=pair?[[pair.source,pair.url],[pair.afterSource,pair.afterUrl]]:[];
  const lib='https://www.lib.cuhk.edu.hk/',ul=lib+'en/libraries/ul/ul50/gallery-';
  const iso='https://www.iso.cuhk.edu.hk/chinese/publications/newsletter/article.aspx?articleid=';
  if(code==='H1')links.push([t('1983 / 2013 · 停車場與文化廣場','1983 / 2013 · 停车场与文化广场','1983 / 2013 · Car park and Cultural Square'),iso+'56076']);
  if(code==='H10')links.push([t('1975 / 2012 · 從百萬大道看科學館','1975 / 2012 · 从百万大道看科学馆','1975 / 2012 · Science Centre from the Mall'),iso+'54179']);
  if(code==='H3'){
    links.splice(1,0,[t('1987 · 大學廣場與雕塑','1987 · 大学广场与雕塑','1987 · The square and sculpture'),ul+'1980s/']);
  }
  if(code==='H3A')links.push([t('1993 · 圖書館向田家炳樓擴展','1993 · 图书馆向田家炳楼扩展','1993 · Library expansion into Tin Ka Ping Building'),ul+'1990s/']);
  if(code==='H3B')links.push([t('2010–12 · 北翼施工','2010–12 · 北翼施工','2010–12 · Building the north wing'),ul+'2010-2022/']);
  if(['H1','H3','H3A','H3B'].includes(code))links.push([t('約 1973 / 2013 · 校園本部遠景','约 1973 / 2013 · 校园本部远景','c. 1973 / 2013 · Central Campus skyline'),iso+'56264']);
  if(code==='N3'){
    const gallery=lib+'tc/libraries/nal/nal50/gallery-';
    links.push(['2000–03 · '+t('側面和正門','侧面和正门','Side view and entrance'),gallery+'2000-2003/'],
      ['2015–19 · '+t('正面和正門','正面和正门','Front and entrance'),gallery+'2015-2019/'],
      [t('2020 年代 · 正面與側面','2020 年代 · 正面与侧面','2020s · Front and side views'),gallery+'2020s/']);
  }
  if(code==='N1'||code==='XNAWT')links.push([t('1973 · 誠明館與水塔','1973 · 诚明馆与水塔','1973 · Cheng Ming Building and water tower'),
    'https://www.na.cuhk.edu.hk/social_media_columns/%E3%80%90campus-tour-new-asia-water-tower%E3%80%91/?lang=zh-hans']);
  if(code==='N12')links.push([t('校園發展處 · 工程資料','校园发展处 · 工程资料','Campus Development Office · Project record'),
    'https://www.cdo.cuhk.edu.hk/portfolio/student-hostel-at-new-asia-college/'],
    [t('2023 · 梅雲堂開幕','2023 · 梅云堂开幕','2023 · Opening of Mei Yun Tang'),
    'https://www.na.cuhk.edu.hk/e_newsletter/opening-ceremony-of-mei-yun-tang/?lang=zh-hant']);
  return links;
}
