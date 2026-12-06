import type { Body, Names, ObjectType, Port, Vec } from '../types.ts';
import { add, AU_LY, cosmology, deg, equatorial, KM_LY, norm, PC_LY, scale, unit } from '../engines/geometry.ts';
import solar from './solar.json' with {type:'json'};

export const names = (zh: string, en: string): Names => ({ zh, en });
export const MILKY_WAY = names('銀河系', 'Milky Way');
export const SOL = names('太陽系', 'Solar System');
const HOL = { title: 'NASA / JPL Horizons', url: 'https://ssd.jpl.nasa.gov/horizons/' };
const MESSIER = { title: 'NASA Hubble Messier Catalog', url: 'https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/' };
const CDS = (id: string) => ({ title: 'CDS SIMBAD', url: 'https://simbad.cds.unistra.fr/simbad/sim-id?Ident=' + encodeURIComponent(id) });
const ARCHIVE = (id: string) => ({ title: 'NASA Exoplanet Archive', url: 'https://exoplanetarchive.ipac.caltech.edu/overview/' + encodeURIComponent(id) });
export const PLANCK = { title: 'Planck 2018 cosmological parameters', url: 'https://doi.org/10.1051/0004-6361/201833910' };
export const solarEpoch = solar.epoch;
const ra = (h: number, m: number, s: number) => 15 * (h + m / 60 + s / 3600);
const dec = (d: number, m: number, s: number) => (d < 0 || Object.is(d, -0) ? -1 : 1) * (Math.abs(d) + m / 60 + s / 3600);
const solarBodies: [keyof typeof solar.vectors, string, string, ObjectType, number, string[], number?][] = [
  ['earth', 'Earth', '地球', 'planet', 6371.0, ['Terra', '香港', 'Hong Kong']],
  ['sun', 'Sun', '太陽', 'star', 695700, ['Sol', '太阳']],
  ['mercury', 'Mercury', '水星', 'planet', 2439.7, []],
  ['venus', 'Venus', '金星', 'planet', 6051.8, []],
  ['moon', 'Moon', '月球', 'moon', 1737.4, ['Luna', '月亮']],
  ['mars', 'Mars', '火星', 'planet', 3389.5, ['Red Planet', 'Olympus', '奧林帕斯']],
  ['jupiter', 'Jupiter', '木星', 'planet', 69911, []],
  ['saturn', 'Saturn', '土星', 'planet', 58232, []],
  ['uranus', 'Uranus', '天王星', 'planet', 25362, []],
  ['neptune', 'Neptune', '海王星', 'planet', 24622, [], 1846],
  ['pluto', 'Pluto', '冥王星', 'dwarf', 1188.3, [], 1930],
  ['io', 'Io', '木衛一', 'moon', 1821.6, ['木卫一'], 1610],
  ['europa', 'Europa', '木衛二', 'moon', 1560.8, ['木卫二'], 1610],
  ['titan', 'Titan', '泰坦 · 土衛六', 'moon', 2574.7, ['土卫六'], 1655],
  ['triton', 'Triton', '海衛一', 'moon', 1353.4, ['海卫一'], 1846],
];

const solarCatalog: Body[] = solarBodies.map(([id, officialName, chineseName, objectType, radius, aliases, year]) => {
  const [x, y, z] = solar.vectors[id];
  const position: Vec = scale([x, y, z], AU_LY);
  const distanceFromEarthLy = norm(position);
  return {
    id, officialName, chineseName, objectType, aliases, radius, parentSystem: SOL, galaxy: MILKY_WAY,
    distanceFromEarthLy, rightAscension: distanceFromEarthLy ? (deg(Math.atan2(y, x)) + 360) % 360 : null,
    declination: distanceFromEarthLy ? deg(Math.atan2(z, Math.hypot(x, y))) : null, distanceType: 'geometric',
    distanceUncertainty: null, discoveryYear: year ?? null, habitabilityStatus: id === 'earth' ? 'inhabited' : 'unknown',
    dataSource: HOL, coordinateConfidence: 'snapshot', isFictional: false, availableSpaceports: [], position, epoch: solarEpoch,
  };
});

type SkyInput = [
  id: string, officialName: string, chineseName: string, objectType: ObjectType,
  distanceLy: number | null, rightAscension: number | null, declination: number | null, aliases: string[],
];

const entries: SkyInput[] = [
  ['proxima', 'Proxima Centauri', '比鄰星', 'redDwarf', 4.2465, ra(14,29,42.95), dec(-62,40,46.1), ['Alpha Centauri C', '比邻星', '半人馬座α C', '半人马座']],
  ['alpha', 'Alpha Centauri', '半人馬座 Alpha', 'binary', 4.37, ra(14,39,36.5), dec(-60,50,2.3), ['Rigil Kentaurus', '半人馬座α', '南門二', '南门二', '半人马座']],
  ['sirius', 'Sirius', '天狼星', 'binary', 8.60, ra(6,45,8.92), dec(-16,42,58), ['Alpha Canis Majoris']],
  ['sirius-b', 'Sirius B', '天狼星 B', 'whiteDwarf', 8.60, ra(6,45,9), dec(-16,42,58), ['WD 0642-166']],
  ['barnard', "Barnard’s Star", '巴納德星', 'redDwarf', 5.96, ra(17,57,48.50), dec(4,41,36.1), ['Barnard Star', "Barnard's Star", '巴纳德星', 'GJ 699']],
  ['trappist', 'TRAPPIST-1', 'TRAPPIST-1 系統', 'system', 12.43 * PC_LY, ra(23,6,30.33), dec(-5,2,36.46), ['2MASS J23062928-0502285']],
  ['trappist-e', 'TRAPPIST-1 e', 'TRAPPIST-1 e', 'exoplanet', 12.43 * PC_LY, ra(23,6,30.33), dec(-5,2,36.46), []],
  ['k186', 'Kepler-186 f', '克卜勒-186f', 'exoplanet', 177.594 * PC_LY, ra(19,54,36.66), dec(43,57,17.96), ['Kepler-186f', '开普勒-186f', '開普勒-186f']],
  ['k452', 'Kepler-452 b', '克卜勒-452b', 'exoplanet', 551.727 * PC_LY, ra(19,44,0.90), dec(44,16,39.31), ['Kepler-452b', '开普勒-452b', '開普勒-452b']],
  ['vega', 'Vega', '織女星', 'star', 25.0, ra(18,36,56.34), dec(38,47,1.3), ['织女星', 'Alpha Lyrae', '織女一']],
  ['polaris', 'Polaris', '北極星', 'star', 447, ra(2,31,49.09), dec(89,15,50.8), ['北极星', 'Alpha Ursae Minoris']],
  ['betelgeuse', 'Betelgeuse', '參宿四', 'star', 548, ra(5,55,10.31), dec(7,24,25.4), ['参宿四', 'Alpha Orionis']],
  ['aldebaran', 'Aldebaran', '畢宿五', 'star', 65.1, ra(4,35,55.24), dec(16,30,33.5), ['Alpha Tauri', '毕宿五']],
  ['eta-car', 'Eta Carinae', '海山二', 'binary', 7500, ra(10,45,3.6), dec(-59,41,4.3), ['Eta Car', 'η Carinae']],
  ['m42', 'Orion Nebula', '獵戶座星雲', 'nebula', 414 * PC_LY, ra(5,35,17.3), dec(-5,23,28), ['猎户座星云', 'M42', 'NGC 1976']],
  ['m1', 'Crab Nebula', '蟹狀星雲', 'nebula', 6500, ra(5,34,31.94), dec(22,0,52.2), ['蟹状星云', 'M1', 'NGC 1952']],
  ['crab-pulsar', 'Crab Pulsar', '蟹狀星雲脈衝星', 'pulsar', 6500, ra(5,34,31.97), dec(22,0,52.07), ['PSR B0531+21']],
  ['rxj1856', 'RX J1856.5−3754', 'RX J1856.5−3754', 'neutron', 400, ra(18,56,35.11), dec(-37,54,30.9), ['RX J1856', 'Magnificent Seven']],
  ['m45', 'Pleiades', '昴星團', 'cluster', 444, ra(3,47,24), dec(24,7,0), ['M45', 'Seven Sisters', '昴星团']],
  ['m13', 'Hercules Globular Cluster', '武仙座球狀星團', 'cluster', 25000, ra(16,41,41.24), dec(36,27,35.5), ['M13', 'NGC 6205']],
  ['sgr-a', 'Sagittarius A*', '人馬座 A*', 'blackHole', 26000, ra(17,45,40), dec(-29,0,28), ['Sagittarius A', 'Sgr A*', '人马座 A*', '銀河系中心', '银河系中心', 'Galactic Center', '銀心']],
  ['lmc', 'Large Magellanic Cloud', '大麥哲倫星系', 'galaxy', 163000, ra(5,23,34.6), dec(-69,45,22), ['LMC', '大麦哲伦星系', '大麥哲倫雲']],
  ['smc', 'Small Magellanic Cloud', '小麥哲倫星系', 'galaxy', 200000, ra(0,52,44.8), dec(-72,49,43), ['SMC', '小麦哲伦星系', '小麥哲倫雲']],
  ['m31', 'Andromeda Galaxy', '仙女座星系', 'galaxy', 2_500_000, ra(0,42,44.33), dec(41,16,7.5), ['M31', 'NGC 224', '仙女座', 'Andromeda']],
  ['m33', 'Triangulum Galaxy', '三角座星系', 'galaxy', 2_730_000, ra(1,33,50.9), dec(30,39,36.8), ['M33', 'NGC 598', 'Triangulum']],
  ['m81', 'Bode’s Galaxy', '波德星系', 'galaxy', 11_700_000, ra(9,55,33.2), dec(69,3,55), ['M81', 'NGC 3031', 'Bode Galaxy']],
  ['m51', 'Whirlpool Galaxy', '渦狀星系', 'galaxy', 31_000_000, ra(13,29,52.7), dec(47,11,43), ['M51', 'NGC 5194', '涡状星系']],
  ['m87', 'Messier 87', 'M87 星系', 'galaxy', 55_000_000, ra(12,30,49.4), dec(12,23,28), ['M87', 'Virgo A', 'NGC 4486']],
  ['m87-black-hole', 'M87*', 'M87* 黑洞', 'blackHole', 55_000_000, ra(12,30,49.4), dec(12,23,28), ['Pōwehi', 'M87 black hole']],
  ['local-group', 'Local Group', '本星系群', 'group', null, null, null, ['本星系群']],
  ['virgo-cluster', 'Virgo Cluster', '室女座星系團', 'galaxyCluster', 54_000_000, null, null, ['室女座星系团', 'Virgo']],
  ['laniakea', 'Laniakea Supercluster', '拉尼亞凱亞超星系團', 'supercluster', null, null, null, ['Laniakea', '拉尼亚凯亚超星系团']],
  ['3c273', '3C 273', '類星體 3C 273', 'quasar', null, ra(12,29,6.7), dec(2,3,8), ['3C273', '类星体', 'Quasar', 'J1229+0203']],
];
const sources: Record<string, Body['dataSource']> = {
  ...Object.fromEntries(['m42','m1','m45','m13','m31','m33','m51','m81'].map(id => [id, MESSIER])),
  trappist: ARCHIVE('TRAPPIST-1'), 'trappist-e': ARCHIVE('TRAPPIST-1 e'), k186: ARCHIVE('Kepler-186 f'), k452: ARCHIVE('Kepler-452 b'),
  'sgr-a': { title: 'NASA Chandra X-ray Observatory', url: 'https://chandra.si.edu/photo/2013/sgra_gas/index.html' },
  '3c273': { title: 'NASA/IPAC NED · Courvoisier', url: 'https://ned.ipac.caltech.edu/level5/Courvoisier/Cour1.html' },
  m42: { title: 'Menten et al. 2007, Astronomy & Astrophysics', url: 'https://doi.org/10.1051/0004-6361:20078450' },
  betelgeuse: { title: 'Joyce et al. 2020, The Astrophysical Journal', url: 'https://doi.org/10.3847/1538-4357/abb8db' },
  m87: { title: 'NASA / Spitzer', url: 'https://www.nasa.gov/missions/spitzer/the-giant-galaxy-around-the-giant-black-hole/' },
  'laniakea': { title: 'Tully et al. 2014, Nature', url: 'https://doi.org/10.1038/nature13674' },
};
sources['m87-black-hole'] = sources.m87;

const skyCatalog = entries.map(([id, officialName, chineseName, objectType, estimate, rightAscension, declination, aliases]): Body => {
  const redshift = id === '3c273' ? .158 : undefined;
  const modeled = redshift === undefined ? undefined : cosmology(redshift);
  const distanceFromEarthLy = modeled?.comoving ?? estimate;
  const position = rightAscension !== null && declination !== null && distanceFromEarthLy !== null
    ? equatorial(rightAscension, declination, distanceFromEarthLy) : null;
  const local = distanceFromEarthLy !== null && distanceFromEarthLy < 100_000;
  let parentSystem = null;
  if (['proxima', 'alpha'].includes(id)) parentSystem = names('半人馬座 Alpha', 'Alpha Centauri');
  if (id.startsWith('sirius')) parentSystem = names('天狼星系統', 'Sirius system');
  if (id.startsWith('trappist')) parentSystem = names('TRAPPIST-1 系統', 'TRAPPIST-1');
  if (id === 'k186') parentSystem = names('克卜勒-186', 'Kepler-186');
  if (id === 'k452') parentSystem = names('克卜勒-452', 'Kepler-452');
  return {
    id, officialName, chineseName, aliases, objectType, parentSystem, galaxy: local ? MILKY_WAY : null,
    distanceFromEarthLy, rightAscension, declination, distanceType: modeled ? 'comoving' : estimate === null ? 'unknown' : 'geometric',
    distanceUncertainty: id === 'k186' ? .774 * PC_LY : id === 'k452' ? 5.236 * PC_LY : id === 'm42' ? 7 * PC_LY : null,
    radius: null, discoveryYear: id === 'k186' ? 2014 : id === 'k452' ? 2015 : null, habitabilityStatus: 'unknown',
    dataSource: sources[id] ?? CDS(officialName), coordinateConfidence: position ? 'approximate' : 'unknown',
    position, isFictional: false, availableSpaceports: [], redshift, lookbackLy: modeled?.lookback,
  };
});

const custom: Record<string, Names> = {
  earth: names('香港星際太空港', 'Hong Kong Interstellar Port'),
  moon: names('靜海太空港', 'Tranquility Port'),
  mars: names('奧林帕斯太空港', 'Olympus Spaceport'),
  proxima: names('曙光軌道站', 'Dawn Orbital'),
  m31: names('仙女座中央太空港', 'Andromeda Central Port'),
  'sgr-a': names('銀心外環觀測站', 'Galactic Centre Outer Observatory'),
  'm87-black-hole': names('M87 外環觀測站', 'M87 Outer Observatory'),
  '3c273': names('深空 273 觀測站', 'Deep Sky 273 Observatory'),
};
const noLanding = new Set(['sun','jupiter','saturn','uranus','neptune']);
const catalog = new Map<string, Body>();
const ports = new Map<string, Port>();

export function registerBody(body: Body) {
  if (catalog.has(body.id)) return;
  catalog.set(body.id, body);
  if (!body.position || !['geometric','comoving'].includes(body.distanceType) || body.coordinateConfidence === 'unknown') return;
  const kind = ['blackHole','nebula','pulsar','neutron','quasar'].includes(body.objectType) ? 'observatory'
    : noLanding.has(body.id) || ['galaxy','star','redDwarf','binary','system','whiteDwarf','exoplanet','cluster'].includes(body.objectType)
      ? 'orbital' : 'surface';
  const offset = body.id === 'sgr-a' ? 450 : body.id === 'm87-black-hole' ? 6500 : body.id === 'm87' ? 9000
    : body.radius ? body.radius * KM_LY * (kind === 'surface' ? 1 : 2.5) : Math.max(1e-7, norm(body.position) * 1e-9);
  const position = add(body.position, scale(unit(body.position), offset));
  const port: Port = {
    id: body.id + '-main', bodyId: body.id, kind, position,
    names: custom[body.id] ?? names(body.chineseName + (kind === 'surface' ? '太空港' : kind === 'orbital' ? '軌道站' : '外圍觀測站'),
      body.officialName + (kind === 'surface' ? ' Spaceport' : kind === 'orbital' ? ' Orbital' : ' Outer Observatory')),
    fee: body.id === 'earth' ? 18 : (body.distanceFromEarthLy ?? 0) < .01 ? 15 : 30 + 90 * Math.log10(1 + (body.distanceFromEarthLy ?? 0)),
    traffic: ['earth','mars','m31','alpha','m87'].includes(body.id) ? 1.3 : .85,
    rating: ['earth','mars','m31'].includes(body.id) ? 4.9 : 4.7,
    isFictional: true,
  };
  ports.set(port.id, port);
  body.availableSpaceports = [port.id];
}
for (const body of [...solarCatalog, ...skyCatalog]) registerBody(body);

for (const [id, main, label, position] of [
  ['earth-pacific','earth',names('太平洋軌道太空港','Pacific Orbital Port'), [0, 48_000 * KM_LY, 0]],
  ['mars-phobos','mars',names('福波斯轉運港','Phobos Transfer Port'), add(solarCatalog.find(b => b.id === 'mars')!.position!, [0, 0, 9400 * KM_LY])],
] as [string, string, Names, Vec][]) {
  const base = ports.get(main + '-main')!;
  ports.set(id, { ...base, id, names: label, kind: 'orbital', position, fee: base.fee + 7, rating: 4.8 });
  catalog.get(main)!.availableSpaceports.push(id);
}

export const getBody = (id: string) => catalog.get(id);
export const getPort = (id: string) => ports.get(id);
export const getBodies = () => Array.from(catalog.values());
export const getPorts = (id: string) => (getBody(id)?.availableSpaceports ?? []).map(id => ports.get(id)!);
export const DEFAULT_PORT = ports.get('earth-main')!;
export const SUGGESTED = ['moon','mars','m31'];
export const SOLAR_IDS: readonly string[] = solarBodies.map(b => b[0]);

export function referenceDistance(from: Port, to: Port) {
  const origin = getBody(from.bodyId);
  const destination = getBody(to.bodyId);
  const type = origin?.distanceType === 'comoving' || destination?.distanceType === 'comoving' ? 'comoving' : 'geometric';
  if (from.bodyId !== to.bodyId && origin?.position && destination?.position) {
    return { value: norm([origin.position[0] - destination.position[0], origin.position[1] - destination.position[1], origin.position[2] - destination.position[2]]), type } as const;
  }
  return { value: norm([from.position[0] - to.position[0], from.position[1] - to.position[1], from.position[2] - to.position[2]]), type } as const;
}
