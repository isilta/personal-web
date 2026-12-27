# Işıl Takan — static site

Astro static site; no runtime service, database, remote fonts or analytics. Run on Node 24 (minimum Node 22.23.4 required by Astro 7) with `npm ci`, `npm run check`, `npm test`, `npm run build`, then `npm run dev` for local preview.

## Edit in the browser

1. Clone the repository. Open a terminal in the project folder. Use Node 24 and run `npm ci` once.
2. Run `npm run cms`. Check the project path in the terminal.
3. Open http://127.0.0.1:4179/ in Chrome or Edge. The editor loads that checkout directly. No folder selection, permissions dialog or GitHub login is needed.
4. Choose **Blog**, **Settings**, or the **Artwork** group. Artwork separates **Gallery**, **Reviews & notes**, and **Photography**; the two Artwork collections use the presence of the first media file to keep records in the correct list. New entries start as drafts. Set **Status** to **published** only when ready. Paper, report and topic fields use searchable relationship choices; select a publication or Blog title instead of typing its ID.
5. In another terminal, run `npm run dev` to preview published entries. Drafts remain available in the editor only.
6. Review `git status` and `git diff`. Check any new files, including media. Run `npm run build` before you commit. Commit only the files you intend to share. See [deployment](#deployment-and-path-base) before pushing.

Stop the editor with Ctrl-C. To switch projects, stop the first editor before starting the second. Reload the tab after every restart. Old tabs cannot save to a new session. If a file changed on disk, copy your unsaved text, reload the editor and reconcile the changes before saving again.

The local Node server reads and writes only the configured settings, Markdown, supported media and tag files. It does not commit or push. Use it only on a trusted computer. Do not forward port 4179. Once dependencies are installed, editing works offline. The public site does not include the editor or its server.

The adapter in `tools/editor/build.mjs` targets Sveltia CMS 5.25.0. It changes the local file transport in the editor build, not the installed package. The build stops if the expected hooks change. Review those hooks and run both editor tests before upgrading. Restart the editor after configuration changes.

### Upload and tag images

Choose a file in the editor. You do not need to type its path.

| Editor field | Upload folder |
| --- | --- |
| Artwork → Gallery media file (images, audio or video) | `public/assets/art/` |
| Photography → Photography image | `src/content/photography/uploads/` |
| Blog or Artwork → Body | `src/content/blog/uploads/` or `src/content/artwork/uploads/` |

Body image browsing offers existing shared images from `public/assets/art/` (Global Assets) and section-local files in `uploads/` (Entry Assets). Saved Markdown references to `/assets/...` are adjusted for the configured Astro base path. Gallery media remains a bare filename relative to `public/assets/art/`; Photography keeps `./uploads/...` paths. The optional **Stock assets** tab in Body is intentional online use only: it enables Lorem Picsum and Wikimedia Commons (and their image hosts). Picsum images are saved as remote Markdown URLs (hotlinks), so they require an internet connection when displayed; use a local upload if the image must be stored in this repository. Commons images are downloaded locally. Gallery and Photography only offer local files. All other editing, browsing local files and saving remain offline; no remote scripts are loaded. The editor Content Security Policy permits only those providers’ required image/API origins.

Upload PNG, JPEG, GIF, WebP or AVIF images. The gallery also accepts MP3, OGG, MP4 and WebM files. Keep each save below 64 MiB after encoding (about 47 MiB of files). Rename files manually and update their references outside the editor.

**Do not upload private files to `public/`.** The build copies them even if the entry is a draft.

1. Upload the image, fill in the entry’s alt text, then save the entry.
2. Reopen the entry. Select **Edit Metadata** on the image.
3. Enter a tag and select **Add Tag**. Select **Done**, then save the entry again.
4. Commit the image, the Markdown file and the matching JSON file under `.sveltia/media/` together.

Use tags to find images in the editor. Tags and other asset metadata do not appear on the website, but anyone with repository access can read them. The site uses the entry’s alt text.

## Editing the files directly

- `settings/site.yaml`: name, role, affiliations, profile links, location and IANA time zone, greeting, editable template credit, section labels, navigation labels and icon names, intro, interests and footer. Nav icons are independent from labels (for example `{ label: Work, path: /research/, icon: research }`); supported icon names are validated. Use `affiliations` as generic `{label,name,url}` records; configured profile/affiliation URLs must be HTTPS. `email` is separately validated. Invalid fields and time zones fail the build with the source YAML path and field name; use a valid IANA name, e.g. `Europe/Helsinki`. YAML schemas also validate required page/research/publication fields and research-to-publication references.
- `settings/pages.yaml`: about/CV/contact text, CV section labels and experience records, plus Artwork title, introduction, Gallery/Reviews & notes labels and empty states. Edit `cvExperience` (each item has `role`, `organization`, and `description`) rather than editing the Astro template.
- `settings/site.yaml`: navigation entries (including optional `activePaths` for routes grouped under a section) and profile links. Set `header: true` on independently configured profiles to show them in the header; `icon: orcid` adds the ORCID mark. Affiliations are separate metadata and do not control profile labels or destinations.
- `settings/research.yaml` and `settings/publications.yaml`: research and paper collections. Select paper titles in the editor; the stored ID (for example `doga`) is the stable link key, so avoid renaming publication IDs without updating every reference.
- `settings/categories.yaml`: separate editable lists for Blog topics, Artwork topics, research fields and publication types. Add each choice to the matching list; Blog and Artwork choices are intentionally separate. Direct Markdown edits are not constrained by these editor choices.
- `src/content/blog/*.md`: Blog posts and external reports. `url` makes a post link-only (HTTPS destination, empty body, no local detail route); omit it for a local article. `written`, `date` (shown as Published and used for publication chronology), and `updated` are independent optional author-entered ISO dates. They never change visibility; leave unknown dates unset. Missing status defaults to draft; only `status: published` generates routes, homepage entries or RSS items. Samples/drafts remain out of production.
- `src/content/photography/*.md`: local photo records; require descriptive `alt`, local `image` file, and optional caption/credit/date/location/focalPoint. Add local image beside its Markdown file. `example.md` is explicitly a draft showing an AI illustration, not a photograph. Rights-clear every actual image before publishing. Build performs Astro image processing and fails when a required source is missing.
- Three published, clearly labelled Markdown demonstrations are included: `src/content/blog/example-research-note.md`, `src/content/artwork/example-artwork.md` and `src/content/artwork/example-art-note.md`. They are demo content, not personal claims. Copy the file that matches your entry, edit its title/topic/summary/body and supported frontmatter, and set `status: draft` to remove it from public listings and generated routes. Artwork entries with `media` appear in the Gallery; every published entry without media appears in Reviews & notes, whether or not optional `review` metadata is supplied. Optional review `work`, `credit`, and `label` are displayed when present. Gallery media may be image (`webp`, `png`, `jpg`, `jpeg`, `avif`), audio (`mp3`, `ogg`), or video (`mp4`, `webm`); media controls are native and do not autoplay. The gallery example uses an existing supplied AI-generated illustration, not a new photograph.
- For research notes, a selected Publication takes precedence over the optional Blog note when rendering the publication link; use Note as a fallback when no paper is selected. Blog relationship choices retain slug IDs, including existing draft/external references; only published posts receive public links.

Markdown links are relative to the generated page URL: use `#section` for same-page anchors and the appropriate `../` depth for local pages (for example, `../../about/` from a Blog detail). Do not author root-relative `/about/` links in Markdown, because the deployment base path may be `/isiltakan/`. The browser fixture checks this rule at both root and subpath.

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
  - file: my-study.webp
    alt: "Abstract blue shapes on a pale background"
    label: "Digital illustration"
---

Optional longer description.
```

Blog and Artwork `date` metadata is optional and must be a real ISO date or timestamp. Undated Blog posts follow dated entries using `order` then stable ID; homepage and RSS use the same chronology. Artwork and Blog manual order remains available for entries without dates. No dates are filled in automatically. Blog `url` is optional and must be an HTTPS URL; external-only posts do not get local detail routes or sitemap entries. Artwork `media.file` is relative to `public/assets/art/` and cannot contain traversal. Use trusted, rights-cleared local media; while upstream SVG optimizer advisories remain, do not feed untrusted SVG or image files to the build.
- `settings/site.yaml` controls the profile portrait with `portrait: isil-takan.png`. Place the configured local filename in `public/assets/`; the supplied portrait is `public/assets/isil-takan.png`. Set `portrait: null` to show initials, and missing files or failed image requests also fall back to initials.

To publish an item, review its facts and media rights, then set `status: published`. Review `settings/site.yaml`, replace the ORCID/affiliation/email only when verified, and confirm the final HTTPS origin before launch. The Pages workflow sets `SITE_URL` automatically. RSS includes published Blog and Artwork entries (including externally linked Blog posts); without a configured site URL, static builds keep summaries and stable opaque IDs but cannot provide a standards-valid channel link or absolute links for local entries. Set `SITE_URL` before deployment/subscription. During local development, the feed uses the actual request origin.

## Deployment and path base

Netlify uses `netlify.toml` and the default root base. For GitHub Pages:

1. Check who can read the repository. A public repository exposes draft source files even when Astro excludes them from the website. Do not push private material to a public repository.
2. On GitHub, select **Settings → Pages → Build and deployment → Source → GitHub Actions**.
3. Push reviewed changes to `main`, or run **Check and publish Astro** manually on `main`. Pull requests run checks and a static build without deployment permissions.
4. Check the deployment URL in Actions. The workflow reads the actual origin and base path from Pages, including project paths and custom domains. To override them, set repository variables `SITE_URL` (HTTPS origin only) and `ASTRO_BASE` (for example `/isiltakan/` or `/`).

Only the contents of `dist/` go to Pages. The editor runs separately. Netlify uses its root base; set `SITE_URL` and `ASTRO_BASE=/` in the Netlify environment when canonical, RSS and sitemap absolute links are wanted. For local subpath validation use `SITE_URL=https://example.test ASTRO_BASE=/isiltakan/ npm run build`. Without `SITE_URL`, no canonical origin or absolute sitemap/feed links are fabricated; the static build warns that `SITE_URL` is needed for a subscribable production feed, while robots still advertises the base-aware sitemap path. Inspect `dist/` before deployment. Font licences are alongside bundled fonts in `public/assets/`.

## Prelaunch

Get approval for bio, CV, affiliation, email and all publication details; confirm portrait and photo permissions; replace or remove example assets; set real site URL; verify time zone; inspect root and project-subpath builds; test keyboard navigation and a screen reader. Do not copy `references/` or deploy review-only materials.

## Design credit

Adapted from the user-supplied local Ink reference design and assets. The supplied Biz Fineliner font is bundled locally for the Ink heading/navigation lettering; the footer credit links to Gökay at https://gokay.biz/. This attribution makes no additional licence claim. Bundled Caveat and DM Mono include their OFL licence text. The photo example is explicitly marked as an AI illustration.
## Editor verification

Run `node --test tests/cms-workspace.test.mjs` to check file access, concurrent edits and expired sessions. Run `npx playwright install chromium` once, then `npm run test:cms`. Chromium edits real files in a temporary project without a folder picker. The test checks stale saves and builds the edited content under `/isiltakan/`. It does not write to your content files.
