import { loadExtendedCatalog, searchBodies } from './astronomy.ts';
import { getBody } from '../data/catalog.ts';
import { planRoutes, type PlanRequest, type RouteResults } from './routing.ts';

let worker: Worker | undefined;
let blocked = false;
let counter = 0;
const pending = new Map<number, { resolve: (value: unknown) => void; reject: () => void }>();

function closeWorker() {
  blocked = true;
  worker?.terminate();
  worker = undefined;
  pending.forEach(request => request.reject());
  pending.clear();
}
function request(type: 'route' | 'search', input: unknown) {
  if (blocked || typeof Worker === 'undefined') return Promise.reject();
  if (!worker) {
    try {
      worker = new Worker(new URL('./worker.ts',import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const item = pending.get(data.id);
        if (data.error) item?.reject();
        else item?.resolve(data.result);
        pending.delete(data.id);
      };
      worker.onerror = closeWorker;
    } catch { closeWorker(); return Promise.reject(); }
  }
  return new Promise<unknown>((resolve,reject) => {
    const id = ++counter;
    pending.set(id,{ resolve,reject });
    const catalogUrl = new URL('astronomical-data/deep-sky.json',document.baseURI).href;
    worker!.postMessage({ id,type,input,catalogUrl });
    setTimeout(() => {
      if (pending.get(id)) closeWorker();
    },8500);
  });
}
export async function queryCatalog(query: string, page: number) {
  const [result] = await Promise.all([
    request('search',{query,page}).catch(async () => { await loadExtendedCatalog(); return searchBodies(query,page); }),
    loadExtendedCatalog(),
  ]);
  return result as ReturnType<typeof searchBodies>;
}
export async function computeRoutes(input: PlanRequest): Promise<RouteResults> {
  // Extended entries carry their positional snapshots in the Port. The main catalogue owns their reference metadata.
  const base = getBody(input.from.bodyId);
  const dest = getBody(input.to.bodyId);
  if ([base,dest].some(body => !body || body.coordinateConfidence === 'catalog')) return planRoutes(input);
  return request('route',input).catch(() => planRoutes(input)) as Promise<RouteResults>;
}
