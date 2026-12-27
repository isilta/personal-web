import { compareContent } from './content-order.js';

import type { CollectionEntry } from 'astro:content';

type BlogLinkEntry = CollectionEntry<'blog'>;

export function publishedBlog(entries: BlogLinkEntry[], base: string) {
  return entries
    .filter((entry) => entry.data.status === 'published')
    .sort((a, b) => compareContent({ ...a.data, id: a.id }, { ...b.data, id: b.id }))
    .map((entry) => ({
      ...entry,
      href: entry.data.url ?? `${base}blog/${entry.id}/`,
    }));
}
