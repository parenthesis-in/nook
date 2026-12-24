import { SEARCH_ENGINES } from '../shared/defaults';
import type { SearchSettings } from '../shared/types';
import { isExtension, normalizeUrlInput } from './platform';

/** Builds the outbound search URL for the user's chosen engine. */
export function searchUrlFor(settings: SearchSettings, query: string): string {
  const engine = SEARCH_ENGINES[settings.engine] ?? SEARCH_ENGINES.google;
  const template = settings.engine === 'custom' && settings.customUrl.includes('%s') ? settings.customUrl : engine.url;
  return template.replace('%s', encodeURIComponent(query));
}

export function looksLikeUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/[.]/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) return null;
  return normalizeUrlInput(trimmed);
}

/** Deterministic, calm hue for link monograms so avatars feel intentional. */
export function hueForString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  return hash % 360;
}

export function monogramFor(title: string, url?: string): string {
  const source = (title || url || '?').trim();
  const match = /[\p{L}\p{N}]/u.exec(source);
  return (match ? match[0] : '?').toUpperCase();
}

/* ------------------------------------------------------------------ */
/* Bookmarks (read-only viewer, optional chrome.bookmarks permission)  */
/* ------------------------------------------------------------------ */

export interface BookmarkNode {
  id: string;
  title: string;
  url?: string;
  children?: BookmarkNode[];
  parentId?: string;
  dateGroupModified?: number;
}

export async function loadBookmarkTree(): Promise<{ ok: boolean; tree: BookmarkNode[]; error?: string }> {
  if (!isExtension || !chrome.bookmarks?.getTree) {
    return { ok: false, tree: [], error: 'Bookmarks are available inside the browser extension.' };
  }
  try {
    const tree = (await chrome.bookmarks.getTree()) as unknown as BookmarkNode[];
    return { ok: true, tree };
  } catch (err: any) {
    return { ok: false, tree: [], error: String(err?.message ?? err) };
  }
}

export function flattenBookmarks(node: BookmarkNode, out: BookmarkNode[] = []): BookmarkNode[] {
  if (node.url) out.push(node);
  if (node.children) for (const child of node.children) flattenBookmarks(child, out);
  return out;
}

export function folderBookmarkCount(node: BookmarkNode): number {
  if (node.url) return 1;
  let count = 0;
  for (const child of node.children ?? []) count += folderBookmarkCount(child);
  return count;
}

/** Walks up the tree to find the folder containing a bookmark id. */
export function findBookmarkPath(
  tree: BookmarkNode[],
  predicate: (node: BookmarkNode) => boolean,
  trail: BookmarkNode[] = [],
): BookmarkNode[] | null {
  for (const node of tree) {
    const nextTrail = [...trail, node];
    if (predicate(node)) return nextTrail;
    if (node.children) {
      const found = findBookmarkPath(node.children, predicate, nextTrail);
      if (found) return found;
    }
  }
  return null;
}
