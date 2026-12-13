// CUHK entrance references, checked 2026-12-13. Keys follow building-names.js.
// These are dated observations, not routing edges, door coordinates or access grants.
// Only put supported levels in floor: the UI lists them in the building summary.
// A dash also covers disputed levels and facility or access notes without a confirmed door.
(function(){
  'use strict';
  const wacc='https://wacc.osa.cuhk.edu.hk/wp-content/uploads/SENS/';
  const newsletter='https://www.iso.cuhk.edu.hk/images/publication/archive/newsletter/';
  const sources={
    lower:{url:wacc+'accessibility-accessible-entrance-lower.pdf',title:'WACC · 下校園 Lower · 2018'},
    central:{url:wacc+'accessibility-accessible-entrance-central.pdf',title:'WACC · 中央 Central · 2014'},
    upper:{url:wacc+'accessibility-accessible-entrance-upper.pdf',title:'WACC · 上校園 Upper · 2014'},
    tactile:{url:wacc+'accessibility-tactile-path_new.pdf',title:'WACC · 觸覺引路帶 Tactile paths · 2021'},
    walks:{url:'https://www.scu.cuhk.edu.hk/wp-content/uploads/useful-information/Campus-Map-Walking-Routes-Aug-2025.pdf',title:'中大步行圖 Walking routes · 2025'},
    oldWalks:{url:'https://www.cuhk.edu.hk/cpso/documents/walking_routes_eng.pdf',title:'中大舊步行圖 Earlier walking routes'},
    cse:{url:'https://www.cse.cuhk.edu.hk/about/visiting-us/',title:'中大計算機科學與工程學系 CSE · Visiting Us'},
    bridge:{url:'https://www.ccc.cuhk.edu.hk/tc/content.php?wid=1285',title:'崇基學生發展綜合大樓 Chung Chi Student Development Complex'},
    united:{url:'https://www.uc.cuhk.edu.hk/tc/about/transportation-and-map/',title:'聯合書院 United College · Directions'},
    hostel:{url:'https://www02.iso.cuhk.edu.hk/images/publication/archive/bulletin/200501/pdf/bulletin_200501_tc.pdf#page=37',title:'中大校刊 CUHK Bulletin · 2005'},
    engineering:{url:newsletter+'291/pdf/NSL291_full.pdf#page=4',title:'中大通訊 CUHK Newsletter · 291'},
    newAsia:{url:'https://www.iso.cuhk.edu.hk/chinese/publications/sustainable-campus/news.aspx?newsid=218',title:'續綠中大 Sustainable Campus · 2017'},
    asia:{url:newsletter+'295/pdf/NSL295_full.pdf#page=2',title:'中大通訊 CUHK Newsletter · 295'},
    naBridge:{url:'https://www.iso.cuhk.edu.hk/images/publication/archive/annual-report/2002-2003/pdf/2002-2003.pdf#page=102',title:'中大年報 Annual Report · 2002–03'},
    museum:{url:'https://www.artmuseum.cuhk.edu.hk/en/download/form/Application_FGVS_E.pdf#page=2',title:'文物館 Art Museum · Group visits'},
    library:{url:'https://cloud.itsc.cuhk.edu.hk/enewsasp/app/article-details.aspx/97161EF1B3CA62048D487829F04F8C66/',title:'中大圖書館 CUHK Library · E-newsletter'},
    hoLift:{url:'https://www.cdo.cuhk.edu.hk/portfolio/accessibility-improvement-works-for-barrier-free-access-installation-of-lift-in-madam-s-h-ho-hall/',title:'校園發展處 CDO · Ho Hall lift · 2026'},
    lifts:{url:'https://www.cdo.cuhk.edu.hk/portfolio/accessibility-improvement-works-for-barrier-free-access/',title:'校園發展處 CDO · Lift works · 2022–23'},
    naRules:{url:'https://www.na.cuhk.edu.hk/wp-content/uploads/2025/12/香港中文大學新亞書院學生宿舍章則-2025年5月修訂.pdf#page=1',title:'新亞書院 New Asia · 宿章 2.2.1'},
    pgLobbies:{url:'https://www.pgh.cuhk.edu.hk/wp-content/uploads/documents/Declaration/Declaration-4-6.pdf#page=4',title:'研究生宿舍 PGH 4–6 · 2021/22'},
    libraryExams:{url:'https://www.lib.cuhk.edu.hk/en/about/news/ls-exam-support/',title:'中大圖書館 Exam arrangements · 2026-12'},
    naDirections:{url:'https://www.na.cuhk.edu.hk/access-to-new-asia/',title:'新亞書院 Access to New Asia · C'},
    ucWalk:{url:'https://www.uc.cuhk.edu.hk/tc/story/new-buildings-unveil-where-sustainability-meets-innovation/',title:'聯合書院 United College · 蔡繼有宿舍'},
    shawBlocks:{url:'https://www.shaw.cuhk.edu.hk/en/content/introduction',title:'逸夫書院 Shaw College · Hostels'},
    shawRules:{url:'https://cuhk.edu.hk/shaw/hostel/files/regulations_chi.pdf#page=3',title:'逸夫書院 Shaw College · 訪客規則'},
    ccLifts:{url:'https://ccc.cuhk.edu.hk/tc/content.php?wid=121',title:'崇基學院 Chung Chi · 宿舍設施'},
    ccRules:{url:'https://www.ccc.cuhk.edu.hk/attachment/upload/files/Student%20Development/Hostels/PDF/Reg_Chi.pdf#page=1',title:'崇基學院 Chung Chi · 宿規 2.3.1'},
    pgRules:{url:'https://www.pgh.cuhk.edu.hk/wp-content/uploads/documents/Hall-Regulations-2026-27.pdf#page=3',title:'研究生宿舍 PGH · 2026/27'},
    ihRules:{url:'https://www.cuhk.edu.hk/osa/lces/HubsLibrary/IH_ResidentRegulations_2023Aug.pdf#page=2',title:'國際生舍堂 I-House · Art. 4.1'},
    sport:{url:'https://infoday.cuhk.edu.hk/storage/files/List-of-easily-accessible-water-dispensers-in-CUHK.pdf#page=3',title:'中大資訊日 Info Day · 飲水機位置'},
    gates:{url:'https://www.oalglobal.cuhk.edu.hk/cuhkentrancemap/',title:'中大校門 CUHK Entrance Map'}
  };
  const buildings={};
  function add(code,source,floor,tc,sc,en){
    (buildings[code] ||= []).push({floor,tc,sc,en,source});
  }
  function main(code,source,floor='G/F'){
    add(code,source,floor,'正門','正门','Main door');
  }
  function entrance(code,source,...floors){
    for(const floor of floors)add(code,source,floor,'出入口','出入口','Entrance');
  }
  function tactile(code,floor,tc,sc,en){
    add(code,'tactile',floor,tc+'有引路帶通往升降機大堂',sc+'有引路带通往电梯大堂',en+' → lift lobby via tactile path');
  }

  // Lower campus. PGH3 in the old table is Inter-University Hall (C30).
  entrance('C1','lower','LG/F','G/F');
  main('C2','lower');
  entrance('C2','lower','LG/F');
  entrance('C3','lower','G/F');
  add('C3','lower','1/F','經信和樓 3/F 進入','经信和楼 3/F 进入','Enter from Sino Building 3/F');
  entrance('C3A','lower','LG/F','G/F');
  for(const code of ['C3B','C3D']){
    add(code,'lower','LG/F','停車場升降機大堂入口','停车场电梯大堂入口','Entry at car park lift lobby');
    entrance(code,'lower','1/F');
  }
  add('C3C','lower','UG/F','往課室請由王福元樓或信和樓 LG/F 進入','往教室请由王福元楼或信和楼 LG/F 进入','Classrooms via LG/F of Wong Foo Yuan or Sino Building');
  add('C4','lower','—','左後方入口，近神學院','左后方入口，近神学院','Rear left door near the Divinity School');
  entrance('C6','lower','G/F');
  add('C8','lower','B/F','池旁路一側的底層正門','池旁路一侧的底层正门','Basement main door on Pond Crescent');
  // Shen’s Centre is beside the library, with no separate atlas code. Do not assign it to C11.
  // https://www.ccc.cuhk.edu.hk/sc/content.php?wid=181
  add('C11','lower','LG/F','謝昭杰室正門','谢昭杰室正门','C.K. Tse Room main door');
  add('C11','lifts','—','校方記錄已改善升降機大堂，停層未列','校方记录已改善电梯大堂，停层未列','Lift lobby upgraded. Served floors unspecified');
  add('C23','hoLift','G/F','客梯由地下至天台，宿舍訪客安排另查','客梯由地下至天台，宿舍访客安排另查','Passenger lift from ground to roof. Check hostel access');
  entrance('C12','lower','G/F','1/F');
  entrance('C30','lower','G/F');
  for(const code of ['C32','C34A','C34B','C38','C39A','C39C'])main(code,'lower');
  add('C34B','oldWalks','4/F','舊圖指乘升降機至此，再經天橋往高座，現況待核','旧图指乘电梯至此，再经天桥往高座，现况待核','Earlier route by lift, then bridge to High Block. Check current access');
  add('C34A','oldWalks','—','舊圖指從低座 4/F 經天橋抵達，高座橋口樓層待核','旧图指从低座 4/F 经天桥抵达，高座桥口楼层待核','Earlier route from Low Block 4/F by bridge. Arrival level unverified');
  entrance('C38','lower','4/F');
  add('C38','tactile','G/F','正門引路帶通往摸讀地圖','正门引路带通往触摸地图','Tactile path from main door to tactile map');
  tactile('C39A','G/F','左側正門','左侧正门','Left main door');
  add('C39A','walks','—','由大學站 A 出口經康本多層扶梯往何善衡夫人宿舍','由大学站 A 出口经康本多层扶梯往何善衡夫人宿舍','Station Exit A → YIA escalators → Madam S.H. Ho Hall');
  entrance('C39B','lower','1/F','5/F');
  add('C39B','oldWalks','—','舊圖指從康本經本樓扶梯往文質堂，未列停層','旧图指从康本经本楼扶梯往文质堂，未列停层','Earlier route from YIA via escalator towards Wen Chih Tang. Levels unspecified');
  tactile('C39B','5/F','入口','入口','Entrance');
  // AIT was renamed Lee Shau Kee Architecture Building, not Lee Shau Kee Building (H23A).
  // https://www.iso.cuhk.edu.hk/english/publications/CUHKUPDates/article.aspx?articleid=2470
  tactile('C39C','G/F','正門','正门','Main door');
  add('C41A','bridge','—','雙層天橋連接龔約翰學生中心，橋口樓層待核','双层天桥连接龚约翰学生中心，桥口楼层待核','Two-level bridge to Kunkle Student Centre. Landing floors unverified');
  add('C41B','bridge','—','雙層天橋連接梁鳳儀樓，橋口樓層待核','双层天桥连接梁凤仪楼，桥口楼层待核','Two-level bridge to Leung Fung Yee Building. Landing floors unverified');
  add('E8','lower','Level 1','澤祥街正門，中文表稱地下','泽祥街正门，中文表称地下','Chak Cheung Street main door. Chinese table calls it ground level');
  add('H21','lower','G/F','正門。表列輪椅不能到室外運動場','正门。表列轮椅不能到室外运动场','Main door. WACC reports no wheelchair route to the outdoor field');
  add('CW2','lower','G/F','由書院正門進入','由书院正门进入','Use the college main door');
  tactile('CW2','G/F','正門','正门','Main door');
  for(const code of ['SH1','SH2'])entrance(code,'lower','G/F','1/F');
  add('PGH1','lower','G/F','中文表列側門，英文列後門，方位待核','中文表列侧门，英文列后门，方位待核','Side door in Chinese, rear in English. Check signage');
  main('MC1','lower');
  for(const code of ['MC1','MC2'])add(code,'lower','G/F','升降機大堂入口','电梯大堂入口','Lift lobby entrance');
  add('XMTRN','oldWalks','—','舊圖由北面出口經方潤華堂往康本扶梯','旧图由北面出口经方润华堂往康本扶梯','Earlier route from north exit via Fong Yun Wah Hall towards YIA escalators');
  add('XMTRW','oldWalks','—','舊圖由西面出口往利黃瑤璧樓，再往許讓成樓','旧图由西面出口往利黄瑶璧楼，再往许让成楼','Earlier route from west exit towards Esther Lee Building, then Hui Yeung Shing Building');
  add('A8','gates','—','樓後有校園入口，樓宇門口待核','楼后有校园入口，楼宇门口待核','Campus gate behind building. Building door unverified');

  // Central campus. H4 is shared by ICS and the museum. Keep each location named.
  for(const code of ['H1','H3','H8','H17B','H29','H30','IH1','IH2','PGH4'])main(code,'central');
  add('H2','walks','—','由范克廉樓經行政樓階梯往大學圖書館及林蔭大道','由范克廉楼经行政楼台阶往大学图书馆及林荫大道','Steps on the route from Benjamin Franklin Centre to the library and Mall');
  add('H3','library','—','正門設輪椅適用的自動門','正门设轮椅适用的自动门','Wheelchair-accessible automatic door at main entrance');
  add('H4','central','LG/F','研究所及東座側門在停車場。表列輪椅不能到 ICS L1 講室','研究所及东座侧门在停车场。表列轮椅不能到 ICS L1 讲室','ICS and East Wing side doors at car park. No wheelchair route listed to ICS L1');
  for(const code of ['H4A','H4B'])add(code,'museum','—','團體參觀指引列明可從文物館東翼或西翼進入展廳','团体参观指引列明可从文物馆东翼或西翼进入展厅','Group visit guide lists gallery access via East or West Wing');
  add('H7','central','G/F','後門在潤昌堂對面','后门在润昌堂对面','Rear door facing Y.C. Liang Hall');
  tactile('H7','G/F','後門','后门','Rear door');
  add('H9','central','—','正門在大堂，禮堂內另有 D、E 出口','正门在大堂，礼堂内另有 D、E 出口','Main door in foyer. Auditorium exits D and E');
  add('H10','central','LG/F','南座入口','南座入口','South Block entry');
  add('H10A','central','LG/F','東座入口','东座入口','East Block entry');
  add('H11','central','LG/F','貨梯大堂入口。表列輪椅不能到 BMS 1、2 課室','货梯大堂入口。表列轮椅不能到 BMS 1、2 教室','Goods lift lobby. WACC reports no wheelchair route to BMS 1 or 2');
  add('H11A','central','—','表列有無障礙通道往新翼 BMS-LT 講堂，未註明門口樓層','表列有无障碍通道往新翼 BMS-LT 讲堂，未注明门口楼层','WACC lists an accessible path to BMS-LT. Door level unspecified');
  add('H23','central','G/F','正門在升降機大堂','正门在电梯大堂','Main door at lift lobby');
  add('H23','central','—','另可從李兆基樓 2/F 或 3/F 進入，抵達層未列','另可从李兆基楼 2/F 或 3/F 进入，抵达层未列','Also via Lee Shau Kee Building 2/F or 3/F. Arrival level unspecified');
  entrance('H23A','central','LG/F','3/F');
  tactile('H23A','UG/F','正門','正门','Main door');
  add('H23A','walks','3/F','乘快捷升降機到天橋，往聯合書院水塔','乘快捷电梯到天桥，往联合书院水塔','Express lift to footbridge towards United College Water Tower');
  add('H23A','united','3/F','過天橋後右轉沿聯合路前行，再左轉入聯合書院','过天桥后右转沿联合路前行，再左转入联合书院','Cross bridge, turn right along United Road, then left into United College');
  add('H24','central','LG1/F','從停車場經升降機大堂進入','从停车场经电梯大堂进入','Enter via the car park lift lobby');
  for(const floor of ['G/F','R/F'])add('H24','central',floor,'入口近升降機大堂','入口近电梯大堂','Door near lift lobby');
  add('H24','oldWalks','—','舊步行圖列由何善衡工程學大樓過橋抵達，橋口樓層待核','旧步行图列由何善衡工程学大楼过桥抵达，桥口楼层待核','Earlier route by bridge from Ho Sin-Hang Engineering. Landing level unverified');
  add('H25','central','G/F','從停車場進入','从停车场进入','Entry from car park');
  add('H25','cse','5/F','天橋入口，從邵逸夫堂可循 W2 路線抵達','天桥入口，从邵逸夫堂可循 W2 路线抵达','Footbridge entrance via W2 from Sir Run Run Shaw Hall');
  add('H27','central','G/F','中文列側門，英文列後門。輪椅不能到 LG/F 太古堂 1、2','中文列侧门，英文列后门。轮椅不能到 LG/F 太古堂 1、2','Side (Chinese) or rear (English) door. No wheelchair route to LG/F SWH 1 or 2');
  entrance('H28','central','LG/F');
  add('H30','naDirections','7/F','新亞書院指引由此層直行往書院','新亚书院指引由此层直行往书院','New Asia College directs walkers straight ahead from this level');
  add('H30','newAsia','7/F','新亞書院入口','新亚书院入口','New Asia College entrance');
  add('H30','asia','7/F','通訊記載乘升降機至此往新亞，舊圖標層有異','通讯记载乘电梯至此往新亚，旧图标层有异','Newsletter route by lift towards New Asia. Older map differs');
  add('H30','oldWalks','—','舊圖標 8/F，現行書院指引為 7/F，未證實 8/F 有出口','旧图标 8/F，现行书院指引为 7/F，未证实 8/F 有出口','Old map says 8/F. College directions say 7/F. No 8/F exit verified');
  entrance('H32','central','G/F','9/F');
  add('H32','engineering','9/F','舊記載從地下乘特快升降機至此，過橋往何善衡工程學大樓','旧记载从地下乘特快电梯至此，过桥往何善衡工程学大楼','Earlier route by express lift from G/F, then bridge to Ho Sin-Hang Engineering');
  add('H32','engineering','4/F','舊記載列為特快升降機停層，未確認橋口','旧记载列为特快电梯停层，未确认桥口','Historical express lift stop. Bridge landing unconfirmed');
  add('S5','central','—','大講堂側門','大讲堂侧门','Side door of lecture theatre');

  // Upper campus. A common hostel entrance does not identify a specific block.
  for(const code of ['N4','N5','N9','U1','U2','U4','U5'])main(code,'upper');
  add('N1','upper','G/F','後門','后门','Rear door');
  add('N2','upper','2/F','正門近錢穆圖書館正門','正门近钱穆图书馆正门','Main door near Ch’ien Mu Library main entrance');
  main('N3','upper');
  add('N3','upper','LG/F','升降機出入口','电梯出入口','Lift access');
  main('N8','upper','4/F');
  for(const code of ['N7','U6'])add(code,'upper','G/F','側門','侧门','Side door');
  for(const code of ['N7','N8','U6']){
    add(code,'tactile','G/F','引路帶通往升降機大堂，中文列側門，英文列後門','引路带通往电梯大堂，中文列侧门，英文列后门','Tactile path to lifts from side (Chinese) or rear (English) door');
  }
  add('N8','naBridge','—','舊年報記載有橋連接紫霞樓，橋口及通行權待核','旧年报记载有桥连接紫霞楼，桥口及通行权待核','Annual report records a bridge to Daisy Li Hall. Landing and access unverified');
  add('N9','naBridge','—','舊年報記載有橋連接志文樓，橋口及通行權待核','旧年报记载有桥连接志文楼，桥口及通行权待核','Annual report records a bridge to Grace Tien Hall. Landing and access unverified');
  add('U3','upper','G/F','近講室的入口','近讲室的入口','Door by the lecture theatres');
  add('U5','lifts','—','校方記錄已加裝升降機，停層及通行權待核','校方记录已加装电梯，停层及通行权待核','New lifts installed. Stops and hostel access unverified');
  entrance('U8','upper','G/F');
  for(const code of ['U1','U4','U8'])tactile(code,'G/F','正門','正门','Main door');
  entrance('U11','upper','G/F','10/F');
  add('U11','hostel','10/F','正門，經天橋接聯合書院，宿舍通行權待核','正门，经天桥接联合书院，宿舍通行权待核','Main door linked by bridge to United College. Check hostel access');
  tactile('U11','10/F','入口','入口','Entrance');
  add('S3','upper','1/F','多用途學習中心正門','多用途学习中心正门','Main door of the Multi-Purpose Learning Centre');
  for(const code of ['S1','S2'])add(code,'upper','G/F','國楙樓正門，未指明高座或低座','国楙楼正门，未指明高座或低座','Kuo Mou Hall main door. Block unspecified');
  // S6 is the named high block of Hostel II. https://www.shaw.cuhk.edu.hk/zh/content/introduction
  for(const code of ['S6','S8'])add(code,'upper','6/F','第二學生宿舍正門，未指明高座或低座','第二学生宿舍正门，未指明高座或低座','Hostel II main door. Block unspecified');
  for(const code of ['YS1','YS2']){
    add(code,'upper','UG/F','兩座宿舍共列東座入口','两座宿舍共列东座入口','East Wing entrance listed for both wings');
    add(code,'tactile','UG/F','由正門沿引路帶往東、西座升降機大堂','由正门沿引路带往东、西座电梯大堂','Tactile path from main door to lifts in both wings');
  }
  for(const code of ['WS1','WS2']){
    add(code,'upper','G/F','和聲宿舍正門，未指明座別','和声宿舍正门，未指明座别','Lee Woo Sing hostel main door. Block unspecified');
    add(code,'tactile','G/F','宿舍正門引路帶通往顧鐵華費肇芬伉儷樓及北座升降機大堂','宿舍正门引路带通往顾铁华费肇芬伉俪楼及北座电梯大堂','Tactile path from hostel main door to lifts in Koo Building and North Block');
  }
  add('U9','ucWalk','—','沿「小百萬大道」往宿舍公共空間，門口樓層未列','沿“小百万大道”往宿舍公共空间，门口楼层未列','The “Little University Mall” leads to shared spaces. Door level unspecified');
  for(const code of ['S6','S8']){
    add(code,'shawBlocks','—','第二學生宿舍高低座有天橋相連，橋口樓層及通行權待核','第二学生宿舍高低座有天桥相连，桥口楼层及通行权待核','Footbridge between the two blocks of Hostel II. Levels and access unverified');
  }
  add('XSPORT','sport','—','校方設施表提及運動場入口樓梯，未列方位','校方设施表提及运动场入口楼梯，未列方位','Facility list identifies steps at the field entrance. Side unspecified');

  add('H3B','libraryExams','—','2026 年 12 月考試期間可用閉館後入口，請查當日開放安排','2026 年 12 月考试期间可用闭馆后入口，请查当日开放安排','Dec 2026 exam notice lists an After Hours Entrance. Check library hours for your date');
  for(const code of ['PGH4','PGH5','PGH6']){
    add(code,'pgLobbies','—','舊宿舍資料列有大堂正門及升降機大堂，未列入口樓層','旧宿舍资料列有大堂正门及电梯大堂，未列入口楼层','Earlier guide lists main lobby doors and lift lobbies. Entry floor unspecified');
  }

  // College-wide rules apply to the hostel, not adjoining paths, bridges or classrooms.
  for(const code of ['N5','N7','N8','N9','N12']){
    add(code,'naRules','—','新亞宿舍訪客須按各舍探訪時間，由宿生或職員陪同進入','新亚宿舍访客须按各舍探访时间，由宿生或职员陪同进入','New Asia visitors must enter with a resident or staff member during hostel visiting hours');
  }
  for(const code of ['S1','S2','S6','S7','S8']){
    add(code,'shawRules','—','按逸夫宿規，訪客如非中大全日制學生，進出須在詢問處登記','按逸夫宿规，访客如非中大全日制学生，进出须在询问处登记','Shaw rules require visitors other than full-time CUHK students to sign in and out at reception');
  }
  for(const code of ['C20','C21','C22','C24','C31']){
    add(code,'ccLifts','—','崇基宿舍表列此宿舍沒有升降機','崇基宿舍表列此宿舍没有电梯','Chung Chi lists no lift for this hostel');
  }
  for(const code of ['C5','C23','C32','C34A','C34B']){
    add(code,'ccLifts','—','崇基宿舍表列有升降機，表內未列停層','崇基宿舍表列有电梯，表内未列停层','Chung Chi lists a hostel lift without specifying stops');
  }
  for(const code of ['C5','C20','C21','C22','C23','C24','C31','C32','C34A','C34B']){
    add(code,'ccRules','—','崇基宿規要求宿生攜學生證出入宿舍大門','崇基宿规要求宿生携学生证出入宿舍大门','Chung Chi residents must carry their student ID to enter or leave the hostel');
  }
  for(const code of ['PGH1','PGH2','PGH3','PGH4','PGH5','PGH6']){
    add(code,'pgRules','—','宿生用中大通進入，訪客須到辦事處登記領證','宿生用中大通进入，访客须到办事处登记领证','Residents enter with CU Link. Visitors must register at the office for a visitor card');
  }
  for(const code of ['IH1','IH2','IH3','IH4','IH5']){
    add(code,'ihRules','—','國際生舍堂訪客須在探訪時間內由宿生全程陪同','国际生舍堂访客须在探访时间内由宿生全程陪同','International House visits require a resident escort throughout visiting hours');
  }
  window.atlasAccess={sources,buildings};
})();
