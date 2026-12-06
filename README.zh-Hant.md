<div align="center">
  <img src="public/icons/app-192.png" alt="WarpGo logo" width="76" height="76">
  <h1>WarpGo | 躍行</h1>
  <p><strong>The universe is just a ride away.</strong></p>
  <h2><a href="https://bruce666-ppp.github.io/WarpGo/">Live Demo · 線上體驗</a></h2>
  <p><strong>Scan to Experience · 手機掃碼體驗</strong></p>
  <p><a href="https://bruce666-ppp.github.io/WarpGo/"><img src="docs/warpgo-qr.png" alt="掃描二維碼開啟 WarpGo" width="180" height="180"></a></p>
  <p><a href="README.md">English</a> · <a href="README.zh-Hant.md">繁體中文</a></p>
</div>

## 項目簡介

WarpGo 躍行是手機優先的星際叫船模擬平台。從地球的香港星際太空港出發，選擇目的地、比較航線及船型，再呼叫飛船。登船後可追蹤離港、巡航及靠泊，最後使用模擬星元（GCR）付款。公開體驗版可直接在瀏覽器使用，無需登入或安裝。

<img src="docs/route-overview.png" alt="WarpGo 手機版地球至火星的俯視航線" width="220"> <img src="docs/navigation.png" alt="WarpGo 軌道飛行中的 3D 追蹤視角" width="220"> <img src="docs/wormhole-flight.png" alt="WarpGo 仙女座航程中的蟲洞穿梭畫面" width="220">

## 2.1 · 沉浸式領航

- 乘客回報，用手機放大星圖時，整個介面有時跟著放大。星圖和天體標記現在接管拖動、捏合、旋轉及以點擊位置為中心的雙擊縮放。星圖外仍可使用瀏覽器縮放。
- 乘客回報，3D 航行的背景像是靜止的。透視相機現在沿實際航線移動，分層顯示遠方星空、天體及近處航道交通。空間動態依模擬航速與加速度變化，播放倍率獨立調整。
- 航行途中可切換乘客第一人稱、飛船追蹤、3D 航道導航、自由觀察、全局星圖和 2D 路線。六種視角共用同一筆訂單。蟲洞場景依照當前閘口的等候、穿梭及出閘進度切換。
- 在 **我的 → 沉浸式航行** 可調整動態背景、速度線、相機震動、引擎尾跡、蟲洞強度、音量、自動跟隨、低動態及低效能模式。行程音效以 Web Audio 生成，預設關閉。系統低動態偏好亦會生效。[手機驗收報告](docs/TEST_REPORT.md)

## 功能

- 搜尋雙語天體目錄，選擇上船點及下船點。前往人馬座 A* 等天體時，可選擇軌道觀測站。
- 比較智能推薦、最快抵達、最低費用及較低風險航線。查看航行階段、軌道速度、航道轉換和下一個閘口，也可比較蟲洞與全程普通航行。
- 叫船、登船、查看即時航線和預計抵達時間，並於抵達後付款和評價。預約、常用地點、行程回放、錢包交易及進行中行程均儲存在裝置上。
- 支援繁體中文與英語。個人中心可分享網址、顯示二維碼、調整畫質及啟用模擬即時交通。WebGL 中斷時，Canvas 2D 仍支援搜尋、規劃航線及付款。

## 軌道領航與交通

行星港口的起飛、入軌、在軌加速、逃逸、匯入主航道均有獨立曲線。引擎根據天體引力參數和模擬軌道半徑，計算圓軌道速度和逃逸速度。抵達時會減速、捕獲入軌並靠泊。星際巡航前另有恆星逃逸階段，部分航線可選擇借助木星的重力助推。星圖與行程回放使用相同的航線取樣點。[天文資料與模型來源](docs/ASTRONOMY.md)

航線引擎會比較軌道支線、行星轉運航道、星際幹道、蟲洞閘口及安全繞行支線，逐段核對與三維危險區域的距離。綠色為暢通、黃色為緩慢、紅色為擠塞、深紅色為嚴重擠塞、灰色為封閉、紫色為蟲洞路段。交通變化可增加等候時間及能源用量、改變航線推薦，或在航道封閉後重新規劃行程和抵達時間。

報價分列基本費、普通航行、蟲洞運輸與通行費、能源、太空港費、船型、需求和加購優先靠泊。平台改道後保留預訂時鎖定的價格。深空航程可達數百萬星元或以上，錢包使用模擬餘額。

## 在本機執行

使用 Node.js 22.18 或更新版本，在專案根目錄執行以下指令。開發伺服器使用 [4173 連接埠](http://127.0.0.1:4173/)。

```sh
npm ci
npm run dev
```

用 `npm test` 執行引擎與錢包測試，`npm run build` 建立正式版本，`npm run test:browser` 重跑瀏覽器驗收。首次成功載入後，可選擇安裝 PWA 及使用離線功能。[驗收報告及重跑指令](docs/TEST_REPORT.md)

## 部署

推送至 `main` 時會觸發 **Publish WarpGo**，執行引擎測試並部署至上方連結的 GitHub Pages。在 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**。[部署工作流程](.github/workflows/pages.yml)

## 模型範圍

太陽系位置取自固定歷元的 JPL Horizons 資料，軌道採用近似二體模型。星圖放大局部軌跡，3D 畫面調整天體視大小以方便閱讀。太空港、交通、蟲洞、超光速推進及星元經濟均為模擬設定。黑洞透鏡以示意的背景光線扭曲呈現。實體 iOS 與 Android 裝置的安裝及效能仍待驗證。[資料與模型假設](docs/ASTRONOMY.md) · [MIT 授權](LICENSE)
