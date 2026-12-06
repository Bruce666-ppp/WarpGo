# WarpGo 2.1 verification / 驗收報告

The production build serves the app under `/WarpGo/`. Browser checks use Chromium and Playwright WebKit on Windows. The emulated phone tests cover viewport and touch behavior, with a separate check for Chromium's native viewport zoom outside the map. The WebKit check uses real touchscreen taps and separately dispatches the Safari gesture event to verify its scope. Physical iOS and Android installation, backgrounding, keyboard behavior and GPU performance remain unverified.

正式建置在 `/WarpGo/` 路徑下驗收。測試使用 Windows 上的 Chromium 和 Playwright WebKit 及手機觸控模擬。Chromium 另測試星圖外的原生瀏覽器縮放。WebKit 以觸控點按測試雙擊，再發送 Safari 手勢事件，確認只在星圖內擋下預設行為。iOS 與 Android 實機安裝、背景切換、軟鍵盤和 GPU 效能仍待驗證。

## 2.1 acceptance / 本次驗收

| Scenario / 場景 | Verification / 驗收內容 |
| --- | --- |
| A | Pinch with one finger starting on a planet marker. Verify chart zoom changes while the visual viewport, top bar, wallet, ride sheet and bottom navigation stay at their original sizes. 雙指由天體標記開始，只有星圖放大。 |
| B | Pan, add a second finger without a scale jump, pinch and twist, double-tap a chart point, and drag and scroll the ride sheet independently. 平移、換手、旋轉、雙擊與面板操作互不干擾。 |
| C | Earth → Moon. Observe launch, curved orbital acceleration and arrival, settle the fare and verify the destination. 月球短程航行、減速抵達及結算。 |
| D | Earth → Mars. Verify the angular size of Earth decreases and Mars grows on approach. 地球逐漸離開，火星在進場時變大。 |
| E | Compare motion intensity during acceleration and braking. Unit tests keep simulated speed independent of playback rate. 加速及減速的空間動態，及航速與播放倍率的區分。 |
| F | Andromeda. Observe entrance queue, tunnel progress and exit. Verify the modeled entry and exit coordinates, jump count and a single wallet debit. 仙女座的蟲洞進出、訂單價格及結算。 |
| G | Apply congestion to an active Mars order. Verify ETA and delay notices, a stationary hold and slower traffic along corridor paths. 擠塞後的抵達時間、提示、等候及航道船流。 |
| H | Reach the Sagittarius A* detour in the 3D view. Check clearance on the sampled 3D route. 在 3D 跟隨銀心繞行，逐段檢查禁航區淨空。 |
| I | Switch among all six cameras during the same ride. Verify order ID, status and route stay consistent. 航行途中切換六種視角並保持原訂單。 |
| J | Signal a hidden document and foreground restoration. Verify rendering stops and resumes, then force a WebGL context loss and confirm Canvas 2D booking and restoration. 模擬背景事件與恢復，並驗證 GPU context 遺失及復原。 |
| K | Enable low power and the system reduced-motion preference. Finish booking, boarding, payment and rating. 在低效能和低動態設定下完成訂單。 |
| L | Inspect Traditional Chinese and English settings and confirm persistence, opt-in audio and intensity controls. 驗證兩種介面文字、效果強度、音量與音效授權。 |

## Coverage / 測試範圍

- The engine and wallet suite contains 33 tests, covering all 15 order-driven environments and the existing gravity, safe routing, traffic, quote, reservations and payment logic.
- The browser suite covers viewports from 320 × 568 to 1440 × 900, including 844 × 390 landscape and an English 320 × 488 compact 3D check. It also checks order recovery on refresh, mid-flight rerouting with a locked fare, reservations, deep-space fares, and offline PWA use.
- 33 項引擎及錢包測試涵蓋 15 個航行場景、引力、避險、交通、報價、預約和付款。瀏覽器驗收包含窄手機、平板、桌面及橫向視口，並重跑刷新續程、鎖價改道及離線操作。

## Reproduction / 重跑驗收

```powershell
npm ci
npm test
$env:WARPGO_PAGES_BASE = '/WarpGo'
npm run build
npx playwright install webkit
$env:WARPGO_WEBKIT = '1'
npm run test:browser
```

To test the public deployment over HTTPS, set `WARPGO_TEST_URL` and run the same suite. Screenshots are written to `test-results/`. / 設定 `WARPGO_TEST_URL` 可驗收正式站，截圖存放於 `test-results/`。

```powershell
$env:WARPGO_TEST_URL = 'https://bruce666-ppp.github.io/WarpGo/'
npm run test:browser
```

The demo link in the README and the repository About website point to the same public address as the original QR. The repository retains the [PNG](warpgo-qr.png) and [SVG](warpgo-qr.svg) assets.
