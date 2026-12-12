# 中大山城圖誌 · 三維現況

[主地圖](https://lianghong118.github.io/cuhk-campus-atlas/?atlas=1)的立體模式沿用 Atlas 建築、道路及地形，疊加 2026 年 12 月 13 日 Blender 工程中的未圓湖、獅子亭、曲橋、仲門、百萬大道、合一亭及周邊山海。選「現況機位」可移至影片中六個取景點。地圖為即時渲染，材質、反射、植被、細節密度及視窗比例與影片不同。歷史圖版沿用示意體量。

## 資產

- `manifest.json` 記錄 Blender 源檔雜湊及三組地標，`region.json` 記錄遠景、5,000 個示意樹位與相機。在 WebGL 中，平面座標單位為米，向東、向南為正，Z 為 mPD。由 Blender 匯回時反轉 Y 並恢復繞序。
- 各組 `.bin.gz` 解壓後按每三個頂點一個三角面排列。每頂點 20 bytes，依次為小端 float32 XYZ、三個 snorm8 法線分量、材質編號及 RGBA8。單組缺失時保留相應的舊地圖幾何。網頁版 30 秒短片由 Blender 場景經 Metal 渲染後轉為 1080p，點開才載入。
- 舊圖的時間軸、步行網絡、立面及航拍圖層各有獨立資料來源。地標細節不能用來推斷通行許可、門禁、無障礙設施或精確測量。未圓湖及合一亭池面分別取估值 6.86 和 141.75 mPD。樹位、樹種、橋高、局部外牆及家具為示意。試走時會隱藏擋住路線的示意樹。

## 來源

- 香港特別行政區政府地政總署及相關機構，經 Atlas 處理的[三維模型與核對資料](https://lianghong118.github.io/cuhk-campus-atlas/isometric/review.html)、[五米地形](https://data.gov.hk/en-data/dataset/hk-landsd-openmap-5m-grid-dtm)及[影像底圖](https://mapapi.geodata.gov.hk/gs/api/v1.0.0/xyz/imagery/WGS84/17/107113/57152.png)。[CSDI 使用條款](https://portal.csdi.gov.hk/csdi-webpage/doc/TNC)。
- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，[地形圖磚與署名](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)，[中大地標資料](https://www.conferencecentre.cuhk.edu.hk/en/planner-resources/guide-for-foreign-visitors/explore-cuhk/landmarks/)。
- 校舍年表按公開檔案、年報及校圖整理。校圖首見限於已核圖版，文獻尚有缺口。逐條來源可從[校舍年表](https://lianghong118.github.io/cuhk-campus-atlas/?archive=1)查閱。
