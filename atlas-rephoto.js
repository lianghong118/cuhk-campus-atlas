// Linked institutional exhibits only. The pivot is a map target, not an
// identified photographer position. See collaboration/research/20261214-rephoto.md.
function atlasRephotos(lang){
  const t=(tc,sc,en)=>lang==='en'?en:lang==='zh-Hans'?sc:tc;
  const lib='https://www.lib.cuhk.edu.hk/tc/libraries/nal/nal50/';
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
  }];
}
