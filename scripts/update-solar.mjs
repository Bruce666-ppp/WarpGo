import { writeFile } from 'node:fs/promises';

const epoch = process.argv[2] || '2025-01-13';
if (!/^\d{4}-\d{2}-\d{2}$/.test(epoch) || !Number.isFinite(Date.parse(epoch))) {
  throw new Error('Use an epoch in YYYY-MM-DD format.');
}
const bodies = {
  sun: 10, mercury: 199, venus: 299, moon: 301, mars: 499,
  jupiter: 599, saturn: 699, uranus: 799, neptune: 899, pluto: 999,
  io: 501, europa: 502, titan: 606, triton: 801,
};
const vectors = { earth: [0, 0, 0] };
const jd = (Date.parse(epoch) / 86_400_000 + 2440587.5).toString();
for (const [body, id] of Object.entries(bodies)) {
  const url = new URL('https://ssd.jpl.nasa.gov/api/horizons.api');
  const options = {
    COMMAND: id, CENTER: '500@399', EPHEM_TYPE: 'VECTORS', TLIST: jd, TLIST_TYPE: 'JD',
    VEC_TABLE: 2, OUT_UNITS: 'AU-D', REF_PLANE: 'FRAME', REF_SYSTEM: 'ICRF',
    VEC_CORR: 'NONE', CSV_FORMAT: 'YES', OBJ_DATA: 'NO',
  };
  url.searchParams.set('format', 'text');
  for (const [key, value] of Object.entries(options)) url.searchParams.set(key, "'" + value + "'");
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const text = await response.text();
  const row = text.match(/\$\$SOE\s*([^\n]+)/)?.[1];
  const position = row?.split(',').slice(2, 5).map(Number);
  if (!response.ok || position?.length !== 3 || !position.every(Number.isFinite)) {
    throw new Error('Horizons returned no vector for ' + body + ' (' + response.status + ').');
  }
  vectors[body] = position;
}
const snapshot = { epoch: epoch + ' 00:00 TDB', reference: 'Earth-centered ICRF, geometric, AU', vectors };
await writeFile(new URL('../src/data/solar.json', import.meta.url), JSON.stringify(snapshot, null, 2) + '\n');
