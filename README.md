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

<img src="docs/route-overview.png" alt="WarpGo mobile top-down route map from Earth to Mars" width="245"> <img src="docs/navigation.png" alt="WarpGo mobile 3D chase view of a Moon ride" width="245">

## Features

- Search a bilingual catalogue of planets, stars, galaxies and deep-space destinations. Select pickup and drop-off spaceports, or use orbital observation stations around destinations such as Sagittarius A*.
- Compare recommended, fastest, lowest-fare and lower-risk routes. Inspect the phase timeline and orbital speeds, switch between a top-down map and 3D chase view, or compare a wormhole itinerary with all-conventional travel.
- Book a ship, board, track the evolving ETA and route, then pay and rate the flight. Reservations, saved places, trip replay, wallet history and in-progress rides are saved on the device.
- Switch between Traditional Chinese and English. Use touch to pan, pinch and rotate the chart. Account settings include sharing, a demo QR code, graphics quality and optional live traffic events. Canvas 2D keeps search, ride planning and payment available if WebGL fails.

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

Solar System locations come from a fixed JPL Horizons snapshot, and the orbital model uses local two-body approximations. The chart magnifies short orbital arcs for readability. Spaceports, lanes, traffic, safety margins, travel times, faster-than-light propulsion, wormholes and the GCR economy are part of the simulation. Hardware performance and installation on physical iOS and Android devices remain unverified. [Data sources and assumptions](docs/ASTRONOMY.md) · [MIT license](LICENSE)
