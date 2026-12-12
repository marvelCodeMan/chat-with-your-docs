import { vi } from 'vitest';

export const nav = {
  pathname: '/documents',
  search: new URLSearchParams(),
  router: {
    replace: vi.fn(),
    push: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  },
};

export function setLocation(path: string): void {
  const url = new URL(path, 'http://localhost');
  nav.pathname = url.pathname;
  nav.search = new URLSearchParams(url.search);
  window.history.replaceState({}, '', `${url.pathname}${url.search}`);
  Object.values(nav.router).forEach((fn) => fn.mockReset());
}

export const navigationModule = {
  useRouter: () => nav.router,
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  redirect: vi.fn(),
};
