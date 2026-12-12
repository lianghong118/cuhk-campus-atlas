# 中大山城圖誌 · 三維現況

[打開影片首個機位](https://lianghong118.github.io/cuhk-campus-atlas/?atlas=1&layer=3d&camera=0) · [在池旁路試走](https://lianghong118.github.io/cuhk-campus-atlas/?walk=points&from=XMTRN&to=C11&layer=3d&start=1&metres=155) · [大學站至大學圖書館四梯線](https://lianghong118.github.io/cuhk-campus-atlas/?demo=station-library&layer=2d&start=1)

現況 3D 由 2026 年 12 月 13 日的 Blender 工程匯出。預設地圖先開 2D，選 3D 才載入原始場景。沿線試走會優先讀取大學站和沿途資料，之後載入校園及周邊山海。原始貼圖按視野載入，頂欄顯示進度。材質到達前部分立面會暫時留白。六個機位可在「現況機位」選擇，歷史圖版仍為各期示意體量。

## 原始資產與顯示限制

- 三份清單共用工程 SHA-256。平面座標單位為米，東、南為正，Z 為 mPD。合計 18,875 個網格物件及 28,070,463 個三角面，計入重複實例。分區保留完整三角面、原位置及高程。鏡頭視野外不繪製。分區尚未齊備時只顯示已載入的區域。
- `../stream/film.json` 記錄 558 個物件、六個機位和底圖分區。原始頂點、UV 與法線為 float32。553 項圖像引用使用原檔，另將地表原圖分頁，還原 3520 × 4096 RGB 像素。立面按顯示尺寸在 GPU 保留原圖產生的 mipmap 層，靠近時重讀原圖。沒有另製低清圖集。
- `native/manifest.json` 記錄未圓湖、百萬大道與天人合一共 100 個物件、679,107 個三角面、154 個材質槽和獨立 float32 法線。`forest/manifest.json` 記錄 18 個原樹型和 18,217 個實例。樹位與樹種屬示意。試走會暫隱擋路或落在車道的示意樹。舊版 `manifest.json` 和 `region.json` 只供舊頁及匯出工具查閱。
- WebGL 2 依原圖及材質參數即時繪製。日光、植被透光、陰影、水面、玻璃、程序紋理和空氣透視經即時著色器重現，與影片 Metal 渲染的反射、透射及採樣仍有差異。網頁影片為 1080p。立面清晰度受原始拍攝影像限制。未圓湖及合一亭池面估值為 6.86 和 141.75 mPD。橋高、局部立面、雕塑及家具細節為示意。
- 重建網頁程式後執行 `node tools/pack-page.cjs`。可用 `node tools/atlas-stream.test.cjs`、`node tools/atlas-release.test.cjs` 及 `node tools/walk-routes.test.cjs` 核對圖檔、面數、年代及路線。

## 路面與試走

`paving/` 依 2026 年 12 月 1 日 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) 快照編製，衍生路面資料依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。按道路類別、單雙向、行人路及材料標記區別地面道路。只在有圖徵的路段繪交通標線。路寬、磚縫、側石、排水與鋪裝色澤為估計。路面使用原地形高度，梯級與路緣紋理不代表實測結構。遮簷、架空層與橋面附近可能缺少鋪裝。

[池旁路](https://www.openstreetmap.org/way/33278102)與[北側行人路](https://www.openstreetmap.org/way/923320395)分開繪製。參考[校方位置圖](https://www.fed.cuhk.edu.hk/50/home/HTBLocation.pdf)、[圖書館](https://www.cuhk.edu.hk/english/images/campus/photos/large/buildings/58.jpg)及[眾志堂](https://www.cuhk.edu.hk/english/images/campus/photos/large/buildings/59.jpg)照片，拍攝日期待核。大學站至 C11 及經龐萬倫學生中心的四梯線按行人路調整。眾志堂前約 48 米只有兩端位置，樓牆與路緣間的中間走向和往學生中心的短接段為估算。西面出口起步沿用手繪。電梯、室內及遮擋處顯示平面示意。請按現場指示確認過路、通行時間、門禁和升降機服務。

## 來源

- 香港特別行政區政府地政總署及相關機構，經 Atlas 處理的[三維模型與核對資料](https://lianghong118.github.io/cuhk-campus-atlas/isometric/review.html)、[五米地形](https://data.gov.hk/en-data/dataset/hk-landsd-openmap-5m-grid-dtm)及[影像底圖](https://mapapi.geodata.gov.hk/gs/api/v1.0.0/xyz/imagery/WGS84/17/107113/57152.png)。[CSDI 使用條款](https://portal.csdi.gov.hk/csdi-webpage/doc/TNC)。
- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，[地形圖磚與署名](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)，[中大地標資料](https://www.conferencecentre.cuhk.edu.hk/en/planner-resources/guide-for-foreign-visitors/explore-cuhk/landmarks/)。
- 校舍年表按公開檔案、年報及校圖整理。校圖首見限於已核圖版，文獻尚有缺口。逐條來源可從[校舍年表](https://lianghong118.github.io/cuhk-campus-atlas/?archive=1)查閱。
