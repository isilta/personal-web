# Işıl Takan — static site

Astro static site; no runtime service, database, remote fonts or analytics. Run on Node 24 (minimum Node 22.23.4 required by Astro 7) with `npm ci`, `npm run check`, `npm test`, `npm run build`, then `npm run dev` for local preview.

## Editing

- `content/site.yaml`: name, role, affiliations, profile links, location and IANA time zone, greeting, badge target/stamp, section labels, navigation labels and icon names, intro, interests and footer. Nav icons are independent from labels (for example `{ label: Work, path: /research/, icon: research }`); supported icon names are validated. Use `affiliations` as generic `{label,name,url}` records; configured profile/affiliation URLs must be HTTPS. `email` is separately validated. Invalid fields and time zones fail the build with the source YAML path and field name; use a valid IANA name, e.g. `Europe/Helsinki`. YAML schemas also validate required page/research/publication fields and research-to-publication references.
- `content/pages.yaml`: about/CV/contact text, CV section labels and experience records, plus Artwork title, introduction, Gallery/Reviews & notes labels and empty states. Edit `cvExperience` (each item has `role`, `organization`, and `description`) rather than editing the Astro template.
- `content/site.yaml`: navigation entries (including optional `activePaths` for routes grouped under a section) and profile links. Set `header: true` on independently configured profiles to show them in the header; `icon: orcid` adds the ORCID mark. Affiliations are separate metadata and do not control profile labels or destinations.
- `content/research.yaml` and `content/publications.yaml`: research and paper collections.
- `src/content/blog/*.md`, `artwork/*.md`: Markdown entries. Missing status defaults to draft; only `status: published` generates routes, homepage entries or RSS items. Samples/drafts remain out of production.
- `src/content/photography/*.md`: local photo records; require descriptive `alt`, local `image` file, and optional caption/credit/date/location/focalPoint. Add local image beside its Markdown file. `example.md` is explicitly a draft showing an AI illustration, not a photograph. Rights-clear every actual image before publishing. Build performs Astro image processing and fails when a required source is missing.
- Three published, clearly labelled Markdown demonstrations are included: `src/content/blog/example-research-note.md`, `src/content/artwork/example-artwork.md` and `src/content/artwork/example-art-note.md`. They are demo content, not personal claims. Copy the file that matches your entry, edit its title/topic/summary/body and supported frontmatter, and set `status: draft` to remove it from public listings and generated routes. Artwork entries with `media` appear in the Gallery; entries with a `review` and no media appear in Reviews & notes. The gallery example uses an existing supplied AI-generated illustration, not a new photograph.
- Markdown links are relative to the generated page URL: use `#section` for same-page anchors and the appropriate `../` depth for local pages (for example, `../../about/` from a Blog detail). Do not author root-relative `/about/` links in Markdown, because the deployment base path may be `/isiltakan/`. The browser fixture checks this rule at both root and subpath.

Copyable Markdown entries (change all sample values; keep status as draft until reviewed):

```md
---
title: "A day in the field"
topic: Field notes
summary: "A short description for the listing."
status: draft
date: 2026-06-01
order: 10
---

Write the post here. Local published entries get a detail route and RSS item.
```

```md
---
title: "A study in blue"
topic: Color study
summary: "A short description for the gallery."
status: draft
order: 20
media:
  - file: art/my-study.webp
    alt: "Abstract blue shapes on a pale background"
    label: "Digital illustration"
---

Optional longer description.
```

Blog `url` is optional and must be an HTTPS URL; external-only posts do not get local detail routes or sitemap entries. Artwork `media.file` is relative to `public/assets/` and cannot contain traversal. Use trusted, rights-cleared local media; while upstream SVG optimizer advisories remain, do not feed untrusted SVG or image files to the build.
- Portrait is intentionally not copied because republication rights were not established. The homepage uses a neutral initials fallback. To use a rights-cleared local portrait, set `portrait: portrait.jpg` in site.yaml and place it in `public/assets/`; missing images fall back to initials. Never copy the unlicensed reference portrait.

To publish an item, review its facts and media rights, then set `status: published`. Review `content/site.yaml`, replace the ORCID/affiliation/email only when verified, and set `SITE_URL` to the final HTTPS origin before launch. RSS includes published Blog and Artwork entries (including externally linked Blog posts); without a configured site URL, static builds keep summaries and stable opaque IDs but cannot provide a standards-valid channel link or absolute links for local entries. Set `SITE_URL` before deployment/subscription. During local development, the feed uses the actual request origin.

## Deployment and path base

Netlify uses `netlify.toml` and the default root base. GitHub Pages workflow reads repository Variables `SITE_URL` (real HTTPS origin) and `ASTRO_BASE` (path including leading/trailing slash). Defaults use `/` for an account-site repository and `/<repo>/` otherwise. Set `/` for a custom domain or account site. Netlify uses its root base; set `SITE_URL` and `ASTRO_BASE=/` in the Netlify environment when canonical, RSS and sitemap absolute links are wanted. For local subpath validation use `SITE_URL=https://example.test ASTRO_BASE=/isiltakan/ npm run build`. Without `SITE_URL`, no canonical origin or absolute sitemap/feed links are fabricated; the static build warns that `SITE_URL` is needed for a subscribable production feed, while robots still advertises the base-aware sitemap path. Inspect `dist/` before deployment. Font licences are alongside bundled fonts in `public/assets/`.

## Prelaunch

Get approval for bio, CV, affiliation, email and all publication details; confirm portrait and photo permissions; replace or remove example assets; set real site URL; verify time zone; inspect root and project-subpath builds; test keyboard navigation and a screen reader. Do not copy `references/` or deploy review-only materials.

## Design credit

Adapted from the user-supplied local Ink reference design and assets. The supplied Biz Fineliner font is bundled locally for the Ink heading/navigation lettering; this attribution makes no additional licence claim. Bundled Caveat and DM Mono include their OFL licence text. The photo example is explicitly marked as an AI illustration.
