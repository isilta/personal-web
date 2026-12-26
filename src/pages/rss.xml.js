import { getCollection } from 'astro:content';
import { site as profile } from '../data';
const xml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
export async function GET({ site }) {
  const posts = (await getCollection('blog')).filter((entry) => entry.data.status === 'published');
  const origin = site ? new URL(import.meta.env.BASE_URL, site).href : '';
  const itemUrl = (post) => new URL(`${import.meta.env.BASE_URL}blog/${post.id}/`, site).href;
  const items = origin ? posts.filter((post) => !post.data.url).map((post) => { const url = itemUrl(post); return `<item><title>${xml(post.data.title)}</title><link>${xml(url)}</link><guid>${xml(url)}</guid><description>${xml(post.data.summary)}</description></item>`; }).join('') : '';
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${xml(profile.name)} · Blog</title>${origin ? `<link>${xml(origin)}</link>` : ''}<description>${xml(profile.intro)}</description>${items}</channel></rss>`, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
