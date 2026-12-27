import { getCollection } from 'astro:content';
import { site as profile } from '../data';

const xml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);

export async function GET({ site, request }) {
  const base = import.meta.env.BASE_URL;
  const configuredOrigin = site ? new URL(base, site).origin : undefined;
  const devOrigin = import.meta.env.DEV && !site ? new URL(base, request.url).origin : undefined;
  const origin = configuredOrigin ?? devOrigin;
  if (!site && !import.meta.env.DEV) console.warn('[rss] SITE_URL is unset; feed entries are included, but set SITE_URL before deployment to provide absolute channel and local item links.');

  const blog = (await getCollection('blog'))
    .filter((entry) => entry.data.status === 'published')
    .map((entry) => ({ kind: 'blog', id: entry.id, ...entry.data }));
  const artwork = (await getCollection('artwork'))
    .filter((entry) => entry.data.status === 'published')
    .map((entry) => ({ kind: 'artwork', id: entry.id, ...entry.data }));
  const entries = [...blog, ...artwork].sort((a, b) => {
    const dateOrder = (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0);
    if (dateOrder) return dateOrder;
    return (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id);
  });
  const itemXml = entries.map((entry) => {
    const localPath = entry.kind === 'blog' ? `blog/${entry.id}/` : `artwork/${entry.id}/`;
    const url = entry.url ?? (origin ? new URL(`${base}${localPath}`, origin).href : undefined);
    const guid = url ?? `${entry.kind}:${entry.id}`;
    return `<item><title>${xml(entry.title)}</title>${url ? `<link>${xml(url)}</link>` : ''}<guid${url ? '' : ' isPermaLink="false"'}>${xml(guid)}</guid><description>${xml(entry.summary)}</description>${entry.date ? `<pubDate>${xml(entry.date.toUTCString())}</pubDate>` : ''}</item>`;
  }).join('');
  const channelUrl = origin ? new URL(base, origin).href : undefined;
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${xml(profile.name)} · Blog and Artwork</title>${channelUrl ? `<link>${xml(channelUrl)}</link><atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="${xml(new URL(`${base}rss.xml`, origin).href)}" rel="self" type="application/rss+xml"/>` : ''}<description>${xml(profile.intro)}</description>${itemXml}</channel></rss>`, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
