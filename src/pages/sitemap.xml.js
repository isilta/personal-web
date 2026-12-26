import { getCollection } from 'astro:content';
const xml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
export async function GET({ site }) {
  const base = import.meta.env.BASE_URL;
  const paths = ['', 'about/', 'cv/', 'research/', 'publications/', 'blog/', 'artwork/', 'photography/', 'contact/'];
  const [blog, artwork, photography] = await Promise.all([getCollection('blog'), getCollection('artwork'), getCollection('photography')]);
  paths.push(...blog.filter((entry) => entry.data.status === 'published' && !entry.data.url).map((entry) => `blog/${entry.id}/`));
  paths.push(...artwork.filter((entry) => entry.data.status === 'published').map((entry) => `artwork/${entry.id}/`));
  paths.push(...photography.filter((entry) => entry.data.status === 'published').map((entry) => `photography/${entry.id}/`));
  const links = site ? paths.map((path) => `<url><loc>${xml(new URL(`${base}${path}`, site).href)}</loc></url>`).join('') : '';
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${links}</urlset>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
