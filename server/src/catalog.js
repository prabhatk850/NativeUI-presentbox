import { readFile } from 'node:fs/promises';

// Product names, prices (INR) and images for pricing orders, from the same place the app shows them:
// Contentful, or without a delivery token the app's mock catalog. The server never takes a price from the app.
// ponytail: cached for 5 minutes, so a price edited in Contentful applies to new orders after that.
const MOCK_CATALOG = new URL('../../src/mocks/productPage.json', import.meta.url);
const TTL = 5 * 60_000;

async function loadContentful({ spaceId, environment, token }) {
  const url = `https://cdn.contentful.com/spaces/${spaceId}/environments/${environment}/entries?content_type=product&limit=1000&include=1`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Contentful ${res.status}`);
  const { items, includes } = await res.json();
  const images = new Map((includes?.Asset ?? []).map((a) => [a.sys.id, a.fields.file?.url]));
  return items.map(({ fields: f }) => {
    const image = images.get(f.image?.sys.id);
    return [f.productId, { name: f.name, price: f.price, img: image ? `https:${image}` : '' }];
  });
}

async function loadMocks() {
  const { data } = JSON.parse(await readFile(MOCK_CATALOG, 'utf8'));
  return data.map((p) => [p.id, { name: p.name, price: Number(p.price.replace(/[^\d.]/g, '')), img: p.img }]); // "INR 1,499" → 1499
}

// → getProduct(productId): { name, price, img } or undefined
export function createCatalog({ spaceId, environment = 'master', token } = {}) {
  let products = null;
  let loadedAt = 0;
  return async (productId) => {
    if (!products || Date.now() - loadedAt > TTL) {
      products = new Map(token ? await loadContentful({ spaceId, environment, token }) : await loadMocks());
      loadedAt = Date.now();
    }
    return products.get(productId);
  };
}
