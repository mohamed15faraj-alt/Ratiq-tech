import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { useStore, type CatalogPreset } from '../context/StoreContext';
import {
  buildRouteUrl,
  shouldHandleClientNavigation,
  type PdpTab,
} from '../lib/router';
import type { AccountTabId, PageId } from '../types/store';

export interface StoreLinkProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  page: PageId;
  sku?: string;
  variantId?: string;
  pdpTab?: PdpTab;
  preset?: CatalogPreset;
  accountTab?: AccountTabId;
  hrefOverride?: string;
  onBeforeNavigate?: () => void;
  children?: ReactNode;
}

/**
 * Semantic navigation link. Native browser actions (middle click, Ctrl/Cmd
 * click, Shift click, "Open in new tab") are never intercepted, while a normal
 * left click performs an in-app SPA transition and updates the History API.
 */
export function StoreLink({
  page,
  sku,
  variantId,
  pdpTab,
  preset,
  accountTab,
  hrefOverride,
  onBeforeNavigate,
  onClick,
  target,
  children,
  ...rest
}: StoreLinkProps) {
  const { navigate } = useStore();
  const href =
    hrefOverride ??
    buildRouteUrl(page, { sku, variantId, pdpTab, preset, accountTab });

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (target === '_blank' || !shouldHandleClientNavigation(e)) return;
    e.preventDefault();
    onBeforeNavigate?.();
    navigate(page, { sku, variantId, pdpTab, preset, accountTab });
  };

  return (
    <a href={href} target={target} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
