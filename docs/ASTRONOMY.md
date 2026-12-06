# 天文資料與來源 · Astronomy data and provenance

## 天文測量及模擬 / Measurements and simulation

太陽系的 `src/data/solar.json` 記錄 2025-01-13 00:00 TDB、地心 ICRF、幾何位置及 AU 單位。建圖前會轉換為光年。星表中的赤經和赤緯以度數儲存。星系距離多為近似觀測估算。克卜勒和 TRAPPIST 系外行星採用母恆星的星際尺度座標。

`src/data/solar.json` contains geometric, geocentric ICRF positions in AU at 2025-01-13 00:00 TDB. The engine converts them to ly. Catalogue right ascension and declination are in degrees. Most extragalactic distances are rounded observational estimates. The Kepler and TRAPPIST exoplanets use host system positions at interstellar scale.

| 資料 / Data | 來源與使用 / Source and use |
| --- | --- |
| 太陽系位置 / Solar System vectors | Serial single-epoch NASA/JPL Horizons requests for the Sun, eight planets, Pluto and five natural satellites. [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html) |
| 行星半徑 / Planet radii | Mean radii from NASA/JPL physical parameter tables. [Planet physical data](https://ssd.jpl.nasa.gov/planets/phys_par.html) · [Satellite physical data](https://ssd.jpl.nasa.gov/sats/phys_par/) |
| 引力參數 / Gravitational parameters | Solar and planetary GM values in km³/s² from the DE440 table, with satellite values from JPL's physical parameters. [JPL astronomical parameters](https://ssd.jpl.nasa.gov/astro_par.html) · [JPL satellite parameters](https://ssd.jpl.nasa.gov/sats/phys_par/) |
| 天體識別與位置 / Sky identifiers and coordinates | A curated cross-section of published values and identifiers. Values for pairs, remnants and extended objects represent approximate catalogue centres. [CDS SIMBAD](https://simbad.cds.unistra.fr/simbad/) |
| 星雲與星系 / Nebulae and galaxies | Selected factual entries from NASA's Hubble Messier Catalogue. [Hubble Messier Catalogue](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/) |
| 銀心及 M87 / Galactic centre and M87 | Rounded sky positions and distances from Chandra, NASA and catalogue coordinates. [Chandra Sagittarius A*](https://chandra.si.edu/photo/2013/sgra_gas/index.html) · [NASA M87](https://www.nasa.gov/missions/spitzer/the-giant-galaxy-around-the-giant-black-hole/) |
| 系外行星 / Exoplanets | NASA Exoplanet Archive host distance and position. Kepler-186 f and Kepler-452 b still carry Archive caveats. [Kepler-186](https://exoplanetarchive.ipac.caltech.edu/overview/Kepler-186%20f) · [Kepler-452](https://exoplanetarchive.ipac.caltech.edu/overview/Kepler-452) · [TRAPPIST-1](https://exoplanetarchive.ipac.caltech.edu/overview/TRAPPIST-1) |
| 3C 273 | ICRF direction and redshift z = 0.158 from NED. The app numerically integrates a flat ΛCDM model with H₀ = 67.4 km/s/Mpc and Ωₘ = 0.315 for comoving and light-travel distances. [NED review](https://ned.ipac.caltech.edu/level5/Courvoisier/Cour1.html) · [Planck 2018 VI](https://doi.org/10.1051/0004-6361/201833910) |

路線使用與地球相同現今歷元的座標參考框架。近距離幾何位置在需要時作當前共動框架中的近似。對遠距離天體，光行距離為獨立欄位。對本星系群、拉尼亞凱亞等欠缺適用中心的資料保留空值。天體錨定的太空港、蟲洞及交通設施有各自的合成三維座標。

The route model places local positions on an approximate present-epoch spatial slice. For distant redshift-based objects, comoving distance sets the routing position, with light-travel distance exposed separately. Aggregates without an adopted route centre remain browseable, including the Local Group and Laniakea. Pictured planets, the star texture, traffic infrastructure, access regions and operating margins are illustrative or simulated.

## 軌道近似 / Orbital approximation

引擎在模擬軌道半徑 r 使用圓軌道速度 √(GM/r)、逃逸速度 √(2GM/r)，以及局部重力 GM/r²。軌道和速度變化影響分段時間與能源費。木星助推採用近心點估算的雙曲線偏折。沒有已知質量資料的深空站使用模擬的進場、減速及靠泊程序。俯視星圖放大港口附近軌跡，航行與避險則使用原始三維取樣點。

The engine uses circular speed √(GM/r), escape speed √(2GM/r) and local gravity GM/r² at the modeled orbital radius. Arc length and speed changes influence phase time and energy charges. The Jupiter flyby approximates hyperbolic deflection at periapsis. Deep-space stations without an adopted mass use simulated approach and docking procedures. The top-down view magnifies short local arcs, while playback and clearance checks use the original three-dimensional points. [NASA orbital flight reference](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/flight-to-orbit/) · [NASA gravity assists](https://science.nasa.gov/learn/basics-of-space-flight/chapter4-1/)

## 更新方式 / Updating the data

```sh
npm run data:solar -- 2025-01-13
npm test
```

可將日期改為任何 Horizons 可提供的歷元。程式逐項查證傳回的三維向量，在完整收到結果後才寫入檔案。擴展深空目錄可新增 `public/astronomical-data/deep-sky.json` 列，或實作 `CatalogAdapter`。請提供唯一 ID、雙語名稱、可核對的來源、距離類型及座標信心。未知值用 `null`。只有位置充分且使用可導航距離類型的天體會生成模擬港口。新增星表或外部資料整合時，請先核對資料集的引用和再分發條款。

For a new epoch, run the command with a Horizons-supported date. The script writes the snapshot only after all vectors have been parsed successfully. Add deep-sky rows to `public/astronomical-data/deep-sky.json` or implement `CatalogAdapter`. Provide a unique ID, bilingual names, source, distance definition and coordinate confidence. Preserve `null` where data is unavailable and check each added dataset's attribution and redistribution terms.

## 使用與授權 / Use and licensing

- 本專案整理可公開查閱的科學事實及少量衍生數值，資料列保留出處。原始資料庫、服務及出版物各自適用其條款。NASA、JPL、CDS 和作者名稱用於來源識別。 / The snapshot re-expresses publicly accessible factual measurements and credits their sources. Original catalogues, services and publications retain their respective terms. [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) · [CDS SIMBAD acknowledgement](https://simbad.cds.unistra.fr/simbad/) · [NASA Exoplanet Archive acknowledgement](https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html)
- The NASA Exoplanet Archive is operated by the California Institute of Technology for NASA under the Exoplanet Exploration Program. The values above were accessed through that service.
- `public/media/starfield.webp` 和 `public/media/bodies.webp` 為 ImageGen 生成的示意圖，已轉為 WebP。品牌、玩法和虛構太空港由此專案製作。 / The map background and planet tiles are original ImageGen illustrations encoded as WebP. The astronomy engine draws its positions and distances from the catalogue.
- React、TypeScript、Vite、Three.js、Lucide、Playwright 及相依套件的授權隨 npm 套件分發，依賴版本由 `package-lock.json` 記錄。 / Dependency licenses ship with their npm packages. The lockfile records the versions.

### ImageGen prompts

- `public/media/starfield.webp` was generated with built-in ImageGen. “Use case: photorealistic-natural. Asset: 3:2 landscape full-bleed background texture for a commercial astronomy navigation map. A dark navy-black view of deep space with natural small stars and a subtle, very dark indigo Milky Way dust band rising diagonally from lower left to upper right, faint blue-gray mottled clouds and a few crisp restrained star glints, beautifully photographic like a long exposure. The field stays predominantly near-black #080D18 and subdued so translucent orbit lines and white map labels will read clearly. Edge-to-edge field, no foreground planets, no sun discs, no icons, no UI, no layout, no borders, no text. Avoid bright pink, bright purple, heavy glow, sci-fi concept art and patterned repetition.”
- `public/media/bodies.webp` was generated with built-in ImageGen. “Use case: photorealistic-natural. Create a professional raster sprite atlas for an astronomy chart, 2:1 landscape canvas divided into exactly four equal columns and two equal rows. Each square tile should contain exactly one isolated object, centered precisely at the tile center, disc size about 68% of the tile width, with a perfectly black space background #000000 and no stars. Row 1 left to right: Earth with deep blue oceans and white clouds, grey cratered Moon, rusty orange Mars, banded cream-and-ochre Jupiter. Row 2 left to right: Saturn with pale natural beige rings within the tile, cyan Neptune, golden pale Venus, M31 Andromeda Galaxy at a diagonal with blue dust lanes and warm center. Render astronomically recognizable, naturalistic NASA-inspired color, consistent soft upper-left illumination and clear spherical outlines. These are eight separate circular or elliptical thumbnails. Absolutely no labels, grid lines, text, border, lettering, interface, frame, or extra objects.”
