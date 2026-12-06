<div align="center">
  <img src="public/icons/app-192.png" alt="WarpGo logo" width="76" height="76">
  <h1>WarpGo | 躍行</h1>
  <p><strong>The universe is just a ride away.</strong></p>
  <h2><a href="https://bruce666-ppp.github.io/WarpGo/">Live Demo</a></h2>
  <p><strong>Scan to Experience</strong></p>
  <p><a href="https://bruce666-ppp.github.io/WarpGo/"><img src="docs/warpgo-qr.png" alt="Scan to open the WarpGo live demo" width="180" height="180"></a></p>
  <p><a href="README.md">English</a> · <a href="README.zh-Hant.md">繁體中文</a></p>
</div>

## Overview

WarpGo is a mobile-first interstellar ride-hailing simulator. Start at Hong Kong Interstellar Spaceport on Earth, pick a destination, compare routes and ship classes, and request a ride. Track the ship through departure, transit and docking, then pay in simulated Galactic Credits (GCR). The public demo opens in a browser and requires no account or installation.

<img src="docs/route-overview.png" alt="WarpGo mobile top-down route map from Earth to Mars" width="220"> <img src="docs/navigation.png" alt="WarpGo 3D chase view during orbital flight" width="220"> <img src="docs/wormhole-flight.png" alt="WarpGo in a wormhole during an Andromeda ride" width="220">

## 2.1 · Immersive navigation

- Riders reported that pinching the map could zoom the entire phone interface. The chart now handles pan, pinch, rotation and anchored double-tap across the map surface, including celestial markers. Browser zoom remains available elsewhere on the page.
- Riders reported that the 3D backdrop felt stationary. A perspective camera now follows the modeled track through a distant sky, moving bodies and nearby corridor traffic. Motion and effects respond to simulated flight speed and acceleration, with the playback multiplier handled separately.
- Switch among passenger, ship chase, 3D corridor navigation, free look, global chart and 2D route views during a ride. The same order drives all views, from boarding through docking. Wormhole visuals follow the current jump's queue, transit and exit.
- **Account → Immersive flight** controls the background, speed lines, camera shake, trails, wormhole intensity, sound volume, auto-follow, reduced motion and low power. Trip sounds are opt-in and generated with Web Audio. The system reduced-motion preference also applies. [Mobile verification](docs/TEST_REPORT.md)

## Features

- Search a bilingual catalogue of planets, stars, galaxies and deep-space destinations. Select pickup and drop-off spaceports, or use orbital observation stations around destinations such as Sagittarius A*.
- Compare recommended, fastest, lowest-fare and lower-risk routes. Inspect the phase timeline, orbital speeds, lane changes and upcoming gates, or compare a wormhole itinerary with all-conventional travel.
- Book a ship, board, track the evolving ETA and route, then pay and rate the flight. Reservations, saved places, trip replay, wallet history and in-progress rides are saved on the device.
- Switch between Traditional Chinese and English. Account settings include sharing, a demo QR code, graphics quality and optional live traffic events. Canvas 2D keeps search, ride planning and payment available during a WebGL interruption.

## Orbital navigation and traffic

Each planetary departure generates curved launch, insertion, orbit, escape and corridor-merge legs. The engine derives circular and escape speeds from the body's gravitational parameter and the simulated orbital radius. Arrival includes braking, orbital capture and docking. Solar escape is modeled separately before interstellar cruise, and supported itineraries offer an optional Jupiter flyby. The map and flight playback use the same sampled route. [Astronomy and model sources](docs/ASTRONOMY.md)

Route planning compares a graph of orbital connectors, transfer lanes, interstellar trunks, wormhole gates and safety detours. Three-dimensional exclusion checks sample the flown path around hazards. Green marks smooth travel, yellow marks slow traffic, red marks congestion, dark red marks severe congestion, gray marks closures and purple marks wormhole legs. Traffic can add holding time and energy use, change the recommended path, or close a lane and reroute an active trip with an updated ETA.

The quote itemizes the base fare, conventional travel, wormhole transport and tolls, energy, spaceport fees, ship class, demand and optional priority docking. A platform reroute preserves the fare agreed at booking. Deep-space itineraries may cost millions of GCR or more. The wallet uses simulated funds.

## Run locally

With Node.js 22.18 or newer, run these commands from the repository root. The development server opens on [port 4173](http://127.0.0.1:4173/).

```sh
npm ci
npm run dev
```

Run `npm test` for engine and wallet tests, `npm run build` for the production build, and `npm run test:browser` for browser checks. The app can be installed as a PWA, with offline support after the first successful visit. [Verification and reproduction commands](docs/TEST_REPORT.md)

## Deployment

Push to `main` to run the **Publish WarpGo** workflow. It runs the engine tests and publishes the compiled site to GitHub Pages at the demo link above. This deployment uses **Settings → Pages → Build and deployment → Source → GitHub Actions**. [Deployment workflow](.github/workflows/pages.yml)

## Model scope

Solar System locations come from a fixed JPL Horizons snapshot, and the orbital model uses local two-body approximations. The chart magnifies short orbital arcs, and the 3D view adjusts apparent scale for readability. Spaceports, traffic, wormholes, faster-than-light propulsion and the GCR economy are simulated. Black-hole lensing is an illustrative sky distortion. Hardware performance and installation on physical iOS and Android devices remain unverified. [Data sources and assumptions](docs/ASTRONOMY.md) · [MIT license](LICENSE)
