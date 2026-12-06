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

## Overview

A mobile-first interstellar ride-hailing simulator featuring real astronomical data, intelligent route planning, wormhole travel, black hole avoidance, and a fictional galactic economy. Start at the fictional Hong Kong Interstellar Port on Earth with 100,000,000 GCR. Compare ship classes, book a pickup, track your flight and pay in Galactic Credits. Reservations, saved places, wallet transactions, trip replays and travel statistics stay on the device.

[Astronomy and data provenance](docs/ASTRONOMY.md) · [Verification](docs/TEST_REPORT.md) · [MIT license](LICENSE)

## Run locally

Use Node.js 22.18 or newer, then run these commands from the `WarpGo` directory.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:4173/](http://127.0.0.1:4173/). For the installable and offline-capable build, stop the dev server and run the production preview.

```sh
npm run build
npm run preview
```

## Deploy to GitHub Pages

Place the contents of this project in a dedicated repository root. Select **GitHub Actions** under **Settings → Pages → Build and deployment → Source**. Push to `main` or run **Publish WarpGo** manually. The workflow runs the engine tests, builds and uploads `dist/`, then reports the published URL.

Static assets use relative URLs and the app uses hash routes. The workflow supplies the Pages base path for the deep-link fallback in `404.html`. Other static hosts can serve `dist/`, optionally setting `WARPGO_PAGES_BASE` at build time, for example `/WarpGo`. Serve the build over HTTP or HTTPS. For mobile hardware testing and PWA installation, use HTTPS.

[GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Routing and dispatch

The route engine builds a graph of ports, gates, transit nodes, safety waypoints and refueling stops. Dijkstra finds the recommended, fastest, lowest-fare and lowest-risk paths using separate cost functions. Routes with the same path are marked accordingly. Flights can be compared with a conventional-only route.

Ordinary legs are checked against three-dimensional simulated exclusion volumes using the closest point on each segment. Known black-hole coordinates anchor the Sagittarius A* and M87* exclusions. Ship class and traffic change the clearance required. Fictional gates have a fixed and variable charge, access limits, queue and transit times, stability and availability. Jumps hold the ship at the entry and resume from the exit. A simulated traffic event can close a gate, impose delays or expand a risk zone, triggering a reroute or pause.

Geometric, comoving and light-travel distances have distinct definitions. The flat ΛCDM integration for 3C 273 forms a comoving route coordinate. The underlying science sources and update method are documented separately.

Dispatch scores eligible ships by pickup distance, ETA, clearance, remaining energy and captain score, expanding the search radius when needed. Each simulated ship has a unique registration. The fictional prefixes 銀, 太, 麥, 仙, 獵 and 宇 stand for Milky Way, Solar, Magellanic, Andromeda, Orion and deep-space registration districts. Blue plates denote general service, green efficient propulsion, yellow high capacity, black premium service and white public service.

Shared shuttles simulate up to two additional riders when seats are available, with their load reflected in energy charges. Account status recognizes five paid trips with Navigator membership and twenty with Pioneer membership.

## Economy and simulation

Short fares use `80 + 120 × log10(1 + normal-space light-seconds)` under 0.01 ly. Long fares start at 800 GCR and add 8 GCR per normal-space ly. A gate trip adds 3 GCR per ly of linked span, a 1.5 GCR per ly variable toll and the gate's fixed toll. The energy and port subtotal is adjusted by class and demand, then reduced by any coupon. The fare is locked at booking and remains locked after safety rerouting.

The wallet stores integer credit cents, applies order holds, releases a hold on cancellation and records payment with a unique transaction ID. The playback multiplier changes simulation time only. The browser persists the order and clock, so current trips can resume and due reservations can enter dispatch when the app opens.

## Mobile and offline

The mobile map supports one-finger pan and pinch/rotate, with a draggable ride sheet, safe-area padding and keyboard-aware dialogs. It has eight scale levels and a desktop side panel. Map drawing is demand-driven, with a lower-resolution mode and Canvas 2D fallback for WebGL failure. Workers handle catalogue search and route calculation. A Web App Manifest, iOS startup assets and a scoped service worker support installation and offline use after the first successful visit.

## Tests and current limits

```sh
npm test
npm run build
npm run test:browser
```

Browser checks use installed Chrome, Edge or Chromium, with Playwright Chromium as a fallback. Install WebKit via `npx playwright install webkit` and set `WARPGO_WEBKIT=1` to run the optional engine check. The browser tests serve the production build under a project subpath. [Recorded results](docs/TEST_REPORT.md)

The catalogue is a curated snapshot. Scales and artwork are schematic and some objects lack usable route coordinates. The app uses device-local storage and applies traffic events through its traffic controls. Follow-up work could add larger Gaia/VizieR snapshots, automatic incident scheduling, richer shared-rider matching and iOS/Android hardware checks.
