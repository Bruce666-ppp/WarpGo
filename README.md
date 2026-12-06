<div align="center">
  <img src="public/icons/app-192.png" alt="WarpGo logo" width="76" height="76">
  <h1>WarpGo | 躍行</h1>
  <p><strong>The universe is just a ride away.</strong></p>
  <h2><a href="https://bruce666-ppp.github.io/WarpGo/">Live Demo</a></h2>
  <p><strong>Scan to Experience</strong></p>
  <p>
    <a href="https://bruce666-ppp.github.io/WarpGo/"><img src="docs/warpgo-qr.png" alt="Scan to open the WarpGo live demo" width="180" height="180"></a>
  </p>
  <p><a href="README.md">繁體中文</a> · <a href="README.en.md">English</a></p>
</div>

## 項目簡介

WarpGo 是手機優先的星際出行模擬 PWA。你可以從地球的香港星際太空港出發，搜尋真實天體、比較航線及船型、呼叫飛船、登船、追蹤行程、支付星元並評價船長。首程前會獲發 100,000,000 GCR 模擬星元。預約、常用目的地、帳單、航線回放及出行統計均儲存在本機。

[天文資料、來源與授權](docs/ASTRONOMY.md) · [驗收報告](docs/TEST_REPORT.md) · [MIT 授權](LICENSE)

## 本機啟動

需 Node.js 22.18 或更新版本。請在 `WarpGo` 目錄執行。

```sh
npm ci
npm run dev
```

用瀏覽器開啟 [http://127.0.0.1:4173/](http://127.0.0.1:4173/)。體驗可安裝、可離線的版本，請先停止開發伺服器，再執行以下命令。

```sh
npm run build
npm run preview
```

要在實體手機測試，可用手機瀏覽器開啟同一份靜態建置的 HTTPS 網址，例如 GitHub Pages。

## GitHub Pages

1. 把 `WarpGo` 內的專案檔案放到專屬 GitHub 儲存庫根目錄。保留 `.github/workflows/pages.yml` 及 `package-lock.json`。
2. 在 GitHub 儲存庫的 **Settings → Pages → Build and deployment → Source** 選取 **GitHub Actions**。
3. 推送到 `main` 或手動執行 **Publish WarpGo**。工作流程會進行測試、建置並部署 `dist/`，部署工作會回傳網站網址。

應用使用相對資源路徑和雜湊路由 `#ride`、`#reserve`、`#trips`、`#account`。工作流程會讀取 Pages 的部署子路徑，產生可把舊網址導回應用的 `404.html`。其他靜態主機可直接上傳 `dist/`。自訂子路徑可在建置時設定 `WARPGO_PAGES_BASE`，例如 `/WarpGo`。部署到根目錄可設為空字串。瀏覽器透過 HTTP 或 HTTPS 讀取建置檔案。

[GitHub Pages 發佈流程](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 航線、蟲洞及安全

- 天體資料採光年作內部距離單位。短途會按距離顯示光秒、光分或光時。太陽系採用 Earth-centered ICRF 星曆快照。星圖的天體尺寸、軌道間距、背景和行星圖像為示意。
- 以虛構太空港、航道節點、蟲洞兩端、補給站及三維避讓點建圖。Dijkstra 分別計算時間、費用、風險和加權目標。重合方案會顯示相同航線，另可比較不經蟲洞的航程。
- 一般航段逐條計算球心到三維線段的最短距離。進入緩衝區的航段不加入航圖。人馬座 A* 和 M87* 以觀測位置作錨點，飛船安全級別和模擬事件會調整安全區域。
- 虛構蟲洞以唯一編號、入口、出口、跨距、延誤、穩定度、適用船型和費率描述。通過時飛船先在入口等候，完成躍遷後出現在出口。可用「星際交通動態」套用擠塞、關閉、引力區擴張等事件。航線不安全時會改道或暫停，原報價保持鎖定。
- 對高紅移天體以平直 ΛCDM 計算共動及光行距離。航線使用共動距離，光行距離在天文資料頁另外顯示。

## 計價、派船與錢包

| 欄目 | 計算 |
| --- | --- |
| 短途基礎費 | 參考距離低於 0.01 ly 時採 `80 + 120 × log10(1 + 普通航行的光秒)` |
| 長途基礎費及普通航行 | `800 + 普通航行光年 × 8` |
| 蟲洞運輸費 | `各蟲洞普通空間跨距之和 × 3` |
| 蟲洞通行費 | 逐個收取固定金額及 `跨距 × 1.5`，固定費由 2,000 至 2,000,000 GCR |
| 能源及港口費 | 能源按船型、乘客、里程、躍遷和模擬環境核算，另加兩端港口費 |
| 最終費用 | 小計乘以船型和區域供需系數，再扣優惠，最低為零 |

普通航行距離和蟲洞跨距在帳單中分開。星元以整數星分入帳，1 GCR 等於 100 星分。報價在建立訂單時鎖定並預留，取消會釋放預留金額。付款以訂單專用交易 ID 和單次狀態提交防止重扣。所有充值及付款完全在模擬錢包內完成。費率與船型參數集中在 `src/data/economy.ts`。

派船依據船型、載客量、航線權限、接駕時間、能源、可用狀態和船長評分，逐層擴大搜尋範圍。大部份星圖及行程播放採用壓縮的模擬時間。預約與旅程可按時間戳恢復，預約到期派船由開啟中的應用推進。

星際拼船會按餘下座位模擬最多兩名同行乘客，重量會計入能源費。完成 5 趟及 20 趟付款行程後，個人中心分別顯示領航和開拓會員等級。

| 縮寫 | 虛構註冊轄區 |
| --- | --- |
| 銀 | 銀河系聯合航區 |
| 太 | 太陽系港務區 |
| 麥 | 麥哲倫航運區 |
| 仙 | 仙女座星際都會區 |
| 獵 | 獵戶座航路區 |
| 宇 | 深空公共航運區 |

牌色依序覆蓋普通營運（藍）、高效推進（綠）、大型載客（黃）、高階商務（黑）及公共服務（白）。船長及飛船身份是模擬資料。

## 手機及離線

手機的星圖支援單指拖移、雙指縮放及旋轉、星圖操作鍵和可拖動的行程面板。介面包含安全區及動態視口支援，搜尋面板可在鍵盤彈出時獨立滾動。桌面保留同一流程與星圖。

React、TypeScript、Vite 與 Three.js WebGL 渲染器支援八級尺度。星圖使用三維空間索引、相機相對座標及圖層可見度篩選，將蟲洞、補給站及飛船的光點批次繪製。Web Worker 負責目錄搜尋及航線規劃。星圖支援畫質選項、低性能裝置降解析度及 WebGL 失效時的 Canvas 2D 降級。PWA 在首次成功載入後預快取星圖、目錄和應用檔案，並恢復同一瀏覽器來源的本機訂單。

## 測試

```sh
npm test
npm run build
npm run test:browser
```

瀏覽器測試優先使用系統 Chrome、Edge 或 Chromium，也可執行 `npx playwright install chromium` 並使用隨附瀏覽器。要額外檢查 WebKit，可執行 `npx playwright install webkit` 並設定 `WARPGO_WEBKIT=1`。瀏覽器測試在本機架起模擬 Pages 專案子路徑的靜態伺服器。[實測結果](docs/TEST_REPORT.md)

## 已知限制與後續版本

- 天文目錄包含已整理的快照。太陽系位置不會即時變動，沒有航線所需資料的天體只可搜尋、查看及收藏。
- 星際交通事件由應用內控制操作，預約及進度儲存於開啟頁面的同一裝置和瀏覽器。清除網站資料會清除模擬紀錄。
- 星圖以示意構圖呈現多層尺度，天體實際位置與繞行判定以資料引擎為準。Sgr A* 的紅色區域是模擬安全距離。
- 可繼續擴展 Gaia/VizieR 匯入、跨裝置儲存、全自動交通事件及拼船乘客配對。實機 iPhone 與 Android 的安裝、軟鍵盤及手勢測試仍可補充。
