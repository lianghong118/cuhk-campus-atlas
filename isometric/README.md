# CUHK Campus Atlas · 校園環視與等距圖

入口：`orbit.html`（旋轉、高清近景、美化開關）、`index.html`（固定等距圖）、`review.html`（建築及坡面核對）、`access.html`（分層入口與連橋）。以一般靜態 HTTP 服務開啟，需要 WebGL 2；較舊瀏覽器可看固定等距圖。

2026-12-07：原生模型的 XYZ、UV、結構保持不變。309 個模型按需使用地政總署原始紋理；原圖最高 8192 px，GPU 單邊上限 4096 px，最多同時快取五個模型／192 MiB。遠景使用輕量圖集。田家炳樓保留先前依照片更新的立面，不以舊防護網照片覆蓋。介面可關閉 AI 材質及調整強度。AI 提供材質色調與細微質感，窗線清晰化依原始影像，不把生成細節當成實測事實。

資料及限制：310 個地政原模型、5 個參考占地與高度的補建體量；模型與各館冊地點的配對及不確定性見 `map-data.js`、`manifest.json` 及核對頁。地形採處理後地政 5 m DTM，湖面為估算 6.86 mPD；植被多為固定種子示意。已有入口及橋梁保留原始資料高程；寬度、欄杆、門框、部分絕對橋高及現時通行狀態仍待核。固定等距圖保留原實景紋理，不套環視的即時 AI 美化。

© 地政總署。原模型與紋理來源：[三維可視化地圖](https://data.gov.hk/en-data/dataset/hk-landsd-openmap-3d-visualisation-map-individualised-models)、[5 米數碼地形模型](https://data.gov.hk/en-data/dataset/hk-landsd-openmap-5m-grid-dtm)。每個高清模型的原始 ZIP URL、來源更新日期、圖像 CRC32/SHA256 見 `orbit-assets/hd-index.json`。來源更新日期不等同於照片拍攝日。

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，OSM 資料按 ODbL 使用。[地政三維行人路網](https://portal.csdi.gov.hk/server/rest/services/common/landsd_rcd_1637222018065_52265/FeatureServer/0)及校方入口來源見排查頁；查閱日為 2026-12-07。校方實物照片只保留來源連結，沒有重新發布照片。材質生成記錄見 `evidence/ai/provenance.json`；原模型 XYZ、UV 和影像來源校驗見 `evidence/hd-validation.json`。

此目錄只包含公開地圖運行所需資產、來源與核對數據，不包含私人協作文件。
