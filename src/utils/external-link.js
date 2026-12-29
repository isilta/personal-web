/** @param {string} href */
export const isWebUrl = href => /^(?:https?:)?\/\//i.test(href.trim());

/**
 * @param {string} href
 * @param {string | URL | undefined} site
 */
export function externalLinkAttributes(href, site) {
  if (!isWebUrl(href)) return {};
  const origin = site ? new URL(site).origin : undefined;
  const url = URL.parse(href, origin ?? 'https://localhost');
  if (!url || url.origin === origin) return {};
  return { target: '_blank', rel: 'noopener noreferrer' };
}
