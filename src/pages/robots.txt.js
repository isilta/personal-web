export function GET({ site }) {
  const base = import.meta.env.BASE_URL;
  const sitemap = site ? `Sitemap: ${new URL(`${base}sitemap.xml`, site).href}\n` : '';
  return new Response(`User-agent: *\nAllow: ${base}\n${sitemap}`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
