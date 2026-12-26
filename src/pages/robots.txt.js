export function GET() {
  const base = import.meta.env.BASE_URL;
  return new Response(`User-agent: *\nAllow: ${base}\nSitemap: ${base}sitemap.xml\n`);
}
