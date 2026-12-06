import { loadExtendedCatalog, searchBodies } from './astronomy.ts';
import { planRoutes, type PlanRequest } from './routing.ts';

self.onmessage = async (event: MessageEvent<{
  id: number; type: 'route' | 'search';
  catalogUrl: string;
  input: PlanRequest | { query: string; page: number };
}>) => {
  const { id, type, input, catalogUrl } = event.data;
  try {
    if (type === 'search') {
      const { query, page } = input as { query: string; page: number };
      await loadExtendedCatalog(undefined,catalogUrl);
      const result = searchBodies(query,page);
      self.postMessage({ id, result });
    } else {
      const request = input as PlanRequest;
      self.postMessage({ id, result: planRoutes(request) });
    }
  } catch {
    self.postMessage({ id, error: true });
  }
};
