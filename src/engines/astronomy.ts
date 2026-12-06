import { getBodies, getPorts, registerBody } from '../data/catalog.ts';
import type { Body, ObjectType } from '../types.ts';
import { equatorial } from './geometry.ts';

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\p{P}\p{Z}]/gu, '');
const index = new WeakMap<Body, string[]>();
export function searchBodies(query: string, page = 0, size = 12, type?: ObjectType) {
  const term = fold(query);
  const scores = getBodies().filter(body => !type || type === body.objectType).map(body => {
    let keywords = index.get(body);
    if (!keywords) {
      keywords = [body.officialName, body.chineseName, ...body.aliases, ...getPorts(body.id).flatMap(port => Object.values(port.names))].map(fold);
      index.set(body, keywords);
    }
    const rank = !term ? 3 : keywords.includes(term) ? 0
      : keywords.some(word => word.startsWith(term)) ? 1 : keywords.some(word => word.includes(term)) ? 2 : 4;
    return { id: body.id, rank };
  }).filter(result => result.rank < 4).sort((a, b) => a.rank - b.rank);
  return { ids: scores.slice(page * size, (page + 1) * size).map(result => result.id), more: scores.length > (page + 1) * size };
}

export interface CatalogAdapter {
  id: string;
  load: (signal?: AbortSignal, url?: string) => Promise<Body[]>;
}

let catalogLoad: Promise<number> | undefined;
const snapshot: CatalogAdapter = {
  id: 'warpgo-deep-sky',
  async load(signal,url) {
    const response = await fetch(url ?? import.meta.env.BASE_URL + 'astronomical-data/deep-sky.json', { signal });
    if (!response.ok) throw new Error('Catalogue snapshot unavailable');
    const raw: unknown = await response.json();
    if (!Array.isArray(raw)) return [];
    return raw.filter(isCatalogRow).map(body => ({
      ...body,
      availableSpaceports: [],
      position: body.distanceFromEarthLy !== null && body.rightAscension !== null && body.declination !== null &&
        ['geometric','comoving'].includes(body.distanceType)
        ? equatorial(body.rightAscension, body.declination, body.distanceFromEarthLy) : null,
    }));
  },
};
const objectTypes = new Set(['planet','dwarf','moon','exoplanet','star','binary','system','redDwarf','neutron','pulsar','whiteDwarf',
  'blackHole','nebula','cluster','galaxy','group','galaxyCluster','supercluster','quasar','other']);
function isCatalogRow(value: unknown): value is Body {
  if (!value || typeof value !== 'object') return false;
  const x = value as Body;
  const finiteOrNull = (n: unknown) => n === null || Number.isFinite(n);
  return /^[a-z0-9-]+$/.test(x.id) && typeof x.officialName === 'string' && typeof x.chineseName === 'string'
    && objectTypes.has(x.objectType) && Array.isArray(x.aliases) && x.aliases.every(a => typeof a === 'string') && x.isFictional === false
    && typeof x.dataSource?.title === 'string' && /^https:\/\//.test(x.dataSource?.url)
    && finiteOrNull(x.distanceFromEarthLy) && (x.distanceFromEarthLy ?? 0) >= 0 && (x.distanceFromEarthLy ?? 0) <= 50e9
    && finiteOrNull(x.rightAscension) && (x.rightAscension ?? 0) >= 0 && (x.rightAscension ?? 0) < 360
    && finiteOrNull(x.declination) && Math.abs(x.declination ?? 0) <= 90
    && ['geometric','comoving','lookback','luminosity','unknown'].includes(x.distanceType)
    && ['snapshot','catalog','approximate','unknown'].includes(x.coordinateConfidence);
}
export function loadExtendedCatalog(adapter = snapshot, url?: string) {
  if (adapter !== snapshot) return adapter.load().then(rows => { rows.forEach(registerBody); return rows.length; });
  if (!catalogLoad) {
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),6500);
    catalogLoad = adapter.load(controller.signal,url).then(rows => { rows.forEach(registerBody); return rows.length; })
      .catch(() => { catalogLoad = undefined; return 0; }).finally(()=>clearTimeout(timer));
  }
  return catalogLoad;
}
