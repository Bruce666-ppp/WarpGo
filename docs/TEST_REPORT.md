# WarpGo 1.0 驗收報告 / Verification report

驗收使用 Windows 上的 Chrome Chromium 與 Playwright WebKit。手機尺寸、觸控和直橫方向使用瀏覽器模擬。實體 iOS 和 Android 裝置的安裝、軟鍵盤行為及 GPU 效能待實機驗證。

最終建置成功。18 項引擎測試及 11 組瀏覽器檢查全部通過，涵蓋任務書的 A–J 場景。Production build passed. All 18 engine tests and 11 browser checks passed, including acceptance scenarios A–J.

## 功能測試 / Engine tests

執行 `npm test`。18 個測試覆蓋以下功能。

- 搜尋首版指定天體、雙語別名、搜尋分頁、上船點修改和缺少可靠座標時的處理。
- 以三維幾何做黑洞碰撞檢查，驗證避讓路段、無安全航線和暫停恢復。
- 四種路線目標、方案重合、普通航行比較、蟲洞跨距及逐閘收費。
- 短途對數計費、船型系數、供需上下限、折扣、共動距離及大額整數星分。
- 船長及飛船配對、搜索半徑擴張、預約恢復、付款冪等、取消釋放預留及充值。
- 蟲洞入口與出口位置切換、改道鎖價和播放倍速。

## 手機及桌面視口 / Browser viewport coverage

| 視口 / Viewport | 驗收方式 / Check |
| --- | --- |
| 320 × 568 | Chromium 觸控及搜尋輸入可見性 |
| 375 × 667 | Chromium 觸控，雙語、預約及取消 |
| 390 × 844 | Chromium 觸控，完整火星行程及手勢。WebKit 重跑月球全流程 |
| 393 × 852 | Chromium PWA 離線載入和搜尋 |
| 430 × 932 | Chromium 觸控版面 |
| 768 × 1024 | Chromium 平板版面 |
| 1440 × 900 | Chromium 桌面版面及跨星系流程 |
| 844 × 390 | Chromium 橫向版面 |

## 端到端驗收 / End-to-end scenarios

| 場景 | 實際驗收內容 |
| --- | --- |
| A | 香港星際太空港至火星，核對短途計價、派船、登船、到達、付款及評價。 |
| B | 地球至比鄰星，核對約 4.25 光年及完成支付。 |
| C | 往銀心外環觀測站，檢查人馬座 A* 的拒絕航段、繞行距離及每段三維淨空。 |
| D | 前往仙女座，比較無蟲洞與穿越兩個蟲洞的航線和報價。 |
| E | 3C 273 共動距離、百億級星元、兩位小數的自訂充值及落地付款。 |
| F | 航行中關閉原定蟲洞，驗證自動更新航段，同時保留鎖定報價。 |
| G | 手機尺寸用觸控完成叫船、登船、付款、評價及航線回放。 |
| H | 航行中刷新並續程，核對行程 ID、航線、付款狀態、餘額及交易筆數。 |
| I | 切換繁體中文及英語，驗證搭船、預約、訂單、個人中心和預約取消。 |
| J | 主動使 WebGL context 遺失，確認 Canvas 2D 接手，搜尋、規劃和叫船仍可用。 |

額外檢查涵蓋單指移動、雙指縮放、旋轉、拖動操作面板、GitHub Pages 專案子路徑、404 導回及 PWA 離線重載。離線後仍能搜尋擴展目錄、計算草帽星系航線和充值模擬星元。

## 重跑驗收 / Reproduce

```powershell
npm test
$env:WARPGO_PAGES_BASE = '/WarpGo'
npm run build
npm run test:browser
```

將測試指向 GitHub Pages，可直接檢查公開網站和 HTTPS 下的離線存取。 / Point the same checks at the public deployment to test the hosted experience over HTTPS.

```powershell
$env:WARPGO_TEST_URL = 'https://bruce666-ppp.github.io/WarpGo/'
npm run test:browser
```

README 頂部的 QR Code 以 [PNG](warpgo-qr.png) 和 [SVG](warpgo-qr.svg) 隨專案發佈。兩個檔案以 180 × 180 像素顯示時均解碼至 [WarpGo 線上體驗](https://bruce666-ppp.github.io/WarpGo/)。

額外執行 WebKit 時，先安裝 Playwright WebKit，再以 `WARPGO_WEBKIT=1` 執行瀏覽器測試。在 Windows 使用 PowerShell 時可設定 `$env:WARPGO_WEBKIT = '1'`。截圖寫在 `test-results/`，其中含 320 px、390 px、1440 px 的首頁及仙女座改道畫面。
