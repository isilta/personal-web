import { z } from 'zod';
import YAML from 'yaml';
import siteSource from '../settings/site.yaml?raw';
import pagesSource from '../settings/pages.yaml?raw';
import researchSource from '../settings/research.yaml?raw';
import publicationsSource from '../settings/publications.yaml?raw';

const httpsUrl = z.string().refine((value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } }, 'must be an absolute HTTPS URL');
const iconName = z.enum(['home','cv','research','cells','tree','publications','paper','blog','about','artwork','photo','contact','orcid','rss','clock','heart']);
const siteSchema = z.object({
  name: z.string().min(1), role: z.string().min(1),
  location: z.object({ city: z.string().min(1), display: z.string().min(1), timeZone: z.string().min(1), clockLabel: z.string().min(1) }),
  email: z.email(),
  affiliations: z.array(z.object({ label: z.string().min(1), name: z.string().min(1), url: httpsUrl })).min(1),
  profiles: z.array(z.object({ label: z.string().min(1), name: z.string().min(1), url: httpsUrl, header: z.boolean().default(false), research: z.boolean().optional(), icon: z.enum(['orcid']).optional() })),
  portrait: z.string().regex(/^(?!\.{1,2}$)[^/\\:]+$/, 'must be a local filename under public/assets').nullable(),
  greeting: z.string().default('Hello'),
  templateCredit: z.object({ label: z.string().min(1), url: httpsUrl }).default({ label: 'Ink template by Gökay', url: 'https://gokay.biz/' }),
  labels: z.object({ research: z.string().default('Selected research'), latestPost: z.string().default('Latest post'), currently: z.string().default('Currently'), artwork: z.string().default('Artwork') }).default({ research: 'Selected research', latestPost: 'Latest post', currently: 'Currently', artwork: 'Artwork' }),
  navigation: z.array(z.object({ label: z.string().min(1), path: z.string().startsWith('/'), icon: iconName.default('paper'), shortLabel: z.string().min(1).optional(), activePaths: z.array(z.string().startsWith('/')).default([]) })).min(1),
  intro: z.string().min(1), currentInterests: z.array(z.object({ text: z.string().min(1), href: z.string().min(1) })), footer: z.string().min(1),
});
const pagesSchema = z.object({ notFoundTitle: z.string().min(1), notFoundNote: z.string().min(1), notFoundHome: z.string().min(1), about: z.string().min(1), aboutFrame: z.string().optional(), aboutReport: z.string().optional(), aboutReportLabel: z.string().min(1).optional(), cvQualification: z.string().optional(), cvTitle: z.string().default('Curriculum vitae'), cvSummary: z.string().min(1), cvExperienceLabel: z.string().min(1), cvExperience: z.array(z.object({ role: z.string().min(1), organization: z.string().min(1), description: z.string().min(1), period: z.string().optional(), report: z.string().optional() })).min(1), cvEducation: z.array(z.object({ degree: z.string().min(1), institution: z.string().min(1), year: z.string().optional(), description: z.string().optional() })).optional(), cvEducationLabel: z.string().default('Education'), cvMethods: z.string().optional(), cvMethodsLabel: z.string().default('Methods'), cvPublicationsLabel: z.string().min(1), contactText: z.string().min(1), blogTitle: z.string().default('My blog'), blogIntro: z.string().default(''), blogEmpty: z.string().default('No entries yet.'), blogEndnote: z.string().default('That’s the whole archive so far.'), blogArchiveLabel: z.string().default('Archive'), blogArtworkLabel: z.string().default('Art & reviews'), blogArtworkLink: z.string().default('Browse Artwork'), blogSubscribeLabel: z.string().default('Subscribe'), blogFeedLabel: z.string().default('RSS feed'), artworkTitle: z.string().default('Artwork'), artworkIntro: z.string().default(''), artworkGalleryLabel: z.string().default('Gallery'), artworkReviewsLabel: z.string().default('Reviews & notes'), artworkGalleryEmpty: z.string().default('No published artwork or photographs yet.'), artworkReviewsEmpty: z.string().default('No published reviews or notes yet.') });
const researchSchema = z.array(z.object({ id: z.string().min(1), title: z.string().min(1), field: z.string().min(1), methods: z.string().min(1), icon: iconName, intro: z.string().min(1), detail: z.string().min(1), paper: z.string().optional(), note: z.string().optional() }));
const publicationSchema = z.array(z.object({ id: z.string().min(1), type: z.string().min(1), year: z.number().int(), venue: z.string().min(1), authors: z.string().min(1), title: z.string().min(1), summary: z.string().min(1), doi: z.string().min(1), data: httpsUrl.optional(), code: httpsUrl.optional() }));
export type Site = z.infer<typeof siteSchema>;
export type Pages = z.infer<typeof pagesSchema>;
export type ResearchItem = z.infer<typeof researchSchema>[number];
export type Publication = z.infer<typeof publicationSchema>[number];
function load<T>(file: string, source: string, schema: z.ZodType<T>): T {
  let parsed: unknown;
  try { parsed = YAML.parse(source); } catch (error) { throw new Error(`settings/${file}: invalid YAML: ${String(error)}`); }
  const result = schema.safeParse(parsed);
  if (!result.success) throw new Error(`settings/${file}: ${result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'} ${issue.message}`).join('; ')}`);
  return result.data;
}
export const site = load('site.yaml', siteSource, siteSchema);
export const pages = load('pages.yaml', pagesSource, pagesSchema);
export const research = load('research.yaml', researchSource, researchSchema);
export const publications = load('publications.yaml', publicationsSource, publicationSchema);
try { new Intl.DateTimeFormat('en', { timeZone: site.location.timeZone }); } catch { throw new Error(`settings/site.yaml: location.timeZone is not a valid IANA time zone: ${site.location.timeZone}`); }
const publicationIds = new Set(publications.map(({ id }) => id));
for (const [index, item] of research.entries()) if (item.paper && !publicationIds.has(item.paper)) throw new Error(`settings/research.yaml: ${index}.paper references missing publication ${item.paper}`);
export const safeUrl = (value: string) => { if (!/^(https:\/\/|mailto:|\/|#)/i.test(value)) throw new Error(`Unsafe URL: ${value}`); return value; };
