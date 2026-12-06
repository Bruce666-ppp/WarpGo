# WarpGo 2.0 verification / 驗收報告

The production build is tested under the `/WarpGo/` project path. Chromium and Playwright WebKit run with touch and mobile viewport emulation. Physical iOS and Android installation, software keyboards and GPU performance remain unverified.

正式建置在 `/WarpGo/` 專案路徑下驗收。Chromium 與 Playwright WebKit 使用觸控及手機尺寸模擬。iOS 與 Android 實機安裝、軟鍵盤及 GPU 效能仍待驗證。

## Automated coverage / 自動測試範圍

- 27 engine and wallet tests cover catalogue search, local gravity and escape speeds, continuous motion, 3D clearance, orbital and corridor geometry, the Jupiter flyby, live traffic and departure-safe rerouting, fare locking and wallet settlement.
- The browser suite checks load and layout at 320 × 568, 375 × 667, 390 × 844, 393 × 852, 430 × 932, 768 × 1024, 1440 × 900 and 844 × 390. Compact 3D layouts are checked for collisions between the phase readout and map controls, including a 320 × 488 viewport in English. The suite also checks gestures, both languages, reservations, WebGL context loss, multi-billion credit top-ups and offline PWA access.
- 27 項引擎及錢包測試涵蓋搜尋、引力、軌道速度、逃逸、黑洞淨空、木星助推、交通改道、鎖價與結算。瀏覽器驗收涵蓋八種尺寸及橫向模式，另檢查觸控手勢、雙語、預約、取消、WebGL 降級及 PWA 離線功能。

| Scenario / 場景 | Verification / 驗收內容 |
| --- | --- |
| A | Earth → Moon. Observe launch, orbit, escape and approach in the live flight. Check capture, docking and payment. 地球至月球，驗證起飛、入軌、逃逸、抵達及付款。 |
| B | Earth → Mars. Verify curved departure and Solar System transfer legs contribute to modeled distance and fare. 地球至火星，驗證離港、轉運航道及計價。 |
| C | Earth → Proxima Centauri. Verify solar escape, interstellar corridor use, ETA and fare. 地球至比鄰星，驗證恆星逃逸、航道及報價。 |
| D | Earth → Andromeda. Compare conventional flight with a multi-wormhole itinerary and a large GCR quote. 地球至仙女座，比較普通航行與多重蟲洞及大額報價。 |
| E | Sagittarius A* observatory. Check the rejected course and clearance for each sampled segment of the detour. 人馬座 A*，檢查禁航區與三維繞行淨空。 |
| F | Close an upcoming Andromeda gate during a ride. Verify automatic reroute, updated ETA, closure color and locked fare. 航行中封閉蟲洞，驗證改道、提示及鎖價。 |
| G | Apply corridor congestion during a Mars ride. Verify updated conditions, route coloring, delay warning and increased ETA. 套用航道擠塞，驗證顏色、等候提示及抵達時間。 |
| H | Use touch for pickup, search, route selection, booking, boarding, payment, rating and replay. 以觸控完成叫船至評價及回放流程。 |
| I | Refresh during a flight and continue with the same order and route. Verify one wallet debit after payment. 刷新後恢復原行程，並驗證錢包僅扣款一次。 |
| J | Read the README's top demo link and decode the repository's 180 px PNG and SVG to the same public site. 核對 README 頂部連結及 PNG、SVG 二維碼。 |

## Reproduce / 重跑

```powershell
npm ci
npm test
$env:WARPGO_PAGES_BASE = '/WarpGo'
npm run build
npm run test:browser
```

Set `WARPGO_TEST_URL` to run the same browser suite against GitHub Pages. Install Playwright WebKit and set `WARPGO_WEBKIT` for the additional mobile search and full booking check. Screenshots are written to `test-results/`.

設定 `WARPGO_TEST_URL` 可驗收 GitHub Pages。安裝 Playwright WebKit 並設定 `WARPGO_WEBKIT` 後，可加跑手機搜尋及完整叫船流程。截圖位於 `test-results/`。

```powershell
npx playwright install webkit
$env:WARPGO_WEBKIT = '1'
$env:WARPGO_TEST_URL = 'https://bruce666-ppp.github.io/WarpGo/'
npm run test:browser
```

The static [PNG](warpgo-qr.png) and [SVG](warpgo-qr.svg) contain the public [WarpGo demo address](https://bruce666-ppp.github.io/WarpGo/).
