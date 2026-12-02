import { QueryCache, QueryClient, queryOptions, useQuery, type DefaultOptions } from '@tanstack/react-query';
import { getAddresses, getMe, getOrders, getPaymentMethods, getStock, type Stock } from '../api';
import { getFooter, getHeaders, getPage, getProducts } from '../cms';
import { useShop } from '../store';

// Server state (TanStack Query): CMS content and account API data. Components call useQuery(productsQuery) and get
// loading / error / cached data; screens asking for the same key share one request. Client state is Zustand, see src/store.

// App.tsx, Storybook and the Jest render wrapper each make one, so they all log failures the same way
export const createQueryClient = (defaultOptions?: DefaultOptions) =>
  new QueryClient({
    queryCache: new QueryCache({ onError: (error, query) => console.error(`Loading ${JSON.stringify(query.queryKey)} failed:`, error) }),
    defaultOptions,
  });

export const productsQuery = queryOptions({ queryKey: ['products'], queryFn: getProducts });
export const headersQuery = queryOptions({ queryKey: ['headers'], queryFn: getHeaders });
export const footerQuery = queryOptions({ queryKey: ['footer'], queryFn: getFooter });

// The signed-in account's data. The uid in the key keeps one account's data out of another's cache;
// signed out (no uid) they don't load at all.
export const addressesQuery = (uid?: string) => queryOptions({ queryKey: ['addresses', uid], queryFn: getAddresses, enabled: !!uid });
export const ordersQuery = (uid?: string) => queryOptions({ queryKey: ['orders', uid], queryFn: getOrders, enabled: !!uid });
export const paymentMethodsQuery = (uid?: string) => queryOptions({ queryKey: ['paymentMethods', uid], queryFn: getPaymentMethods, enabled: !!uid });

export const meQuery = (uid?: string) => queryOptions({ queryKey: ['me', uid], queryFn: getMe, enabled: !!uid });

export const useUid = () => useShop((s) => s.user?.uid);
export const useIsAdmin = () => useQuery(meQuery(useUid())).data?.role === 'admin';

// Stock per product (tracked products only; missing = unlimited). Anyone can read it, signed in or not.
export const stockQuery = queryOptions({ queryKey: ['stock'], queryFn: getStock });
const NO_STOCK: Stock = {};
export const useStock = () => useQuery(stockQuery).data ?? NO_STOCK;
export const useAddresses = () => useQuery(addressesQuery(useUid()));
// where to deliver: the saved address picked last (shop.selectAddress), else the first one
export function useDeliveryAddress() {
  const { data: addresses } = useAddresses();
  const picked = useShop((s) => s.selectedAddressId);
  return addresses?.find((a) => a.id === picked) ?? addresses?.[0];
}

// null when no page has that slug
export const pageQuery = (slug: string) =>
  queryOptions({
    queryKey: ['page', slug],
    queryFn: async () => {
      const page = await getPage(slug);
      if (!page) console.warn(`No Contentful page with slug "${slug}"`);
      return page;
    },
  });
