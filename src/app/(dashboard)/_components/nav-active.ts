/**
 * Single source of truth for nav active-state matching, shared by the
 * desktop pill nav + left rail (top-nav), the mobile bottom nav and the
 * mobile header. Keeping one matcher prevents the surfaces drifting apart
 * (e.g. one highlighting Sales Channels while another highlights Settings).
 *
 * Rules:
 * - Exact match, or a nested route under the item (href + '/...').
 * - Dashboard is exact-only so it never stays lit on other pages.
 * - Grouped routes light their parent item: Sales Channels covers the
 *   Store pages (/website); Finance covers its tab pages and Vendors
 *   (vendor purchases/payments).
 */
const ROUTE_GROUPS: Record<string, string[]> = {
  '/marketplace': ['/marketplace', '/website'],
  '/finance': [
    '/finance',
    '/payments',
    '/expenses',
    '/reconciliation',
    '/wholesale-pricing',
    '/vendors',
  ],
};

export function isNavItemActive(href: string, pathname: string | null | undefined): boolean {
  const currentPath = pathname ?? '';
  if (!currentPath) return false;
  if (href === '/dashboard') return currentPath === '/dashboard';
  const group = ROUTE_GROUPS[href] ?? [href];
  return group.some((p) => currentPath === p || currentPath.startsWith(p + '/'));
}
