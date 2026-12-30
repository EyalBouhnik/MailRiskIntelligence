/**
 * Hash-based location so the browser Back button works on the single-pane mobile
 * layout and an email can be linked to. Two destinations do not justify a router.
 */
import { useEffect, useState } from 'react';

export type Route = { view: 'inbox' } | { view: 'new' } | { view: 'mail'; id: string };

export const INBOX_HREF = '#/';
export const NEW_HREF = '#/new';
export const mailHref = (id: string): string => `#/mail/${encodeURIComponent(id)}`;

export function parseRoute(hash: string): Route {
  if (hash === NEW_HREF) return { view: 'new' };
  const encoded = /^#\/mail\/([^/]+)$/.exec(hash)?.[1];
  if (encoded) {
    try {
      return { view: 'mail', id: decodeURIComponent(encoded) };
    } catch {
      return { view: 'inbox' };
    }
  }
  return { view: 'inbox' };
}

export function navigate(href: string): void {
  window.location.hash = href;
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return parseRoute(hash);
}
