import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';
const validCalendarDate = (value: string) => {
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value.slice(0, 10);
};
const dateString = z.string().refine((value) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return validCalendarDate(value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  return validCalendarDate(value) && !Number.isNaN(new Date(value).getTime());
}, 'Expected a valid ISO date or timestamp');
const optionalDate = z.preprocess((value) => value === null ? undefined : value,
  z.union([z.date(), dateString]).transform((value) => value instanceof Date ? value : new Date(value)).optional());
const safeExternalUrl = z.string().refine((value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } }, 'URL must be an absolute HTTPS URL');
const writing = defineCollection({ loader: glob({ pattern: '**/*.md', base: './src/content/blog' }), schema: z.object({ title: z.string().min(1), topic: z.string().min(1), summary: z.string().min(1), status: z.enum(['draft', 'sample', 'published']).default('draft'), date: optionalDate, written: optionalDate, updated: optionalDate, order: z.number().default(100), url: safeExternalUrl.optional(), paper: z.string().optional(), sourceLabel: z.string().optional(), readLabel: z.string().optional() }) });
const artwork = defineCollection({ loader: glob({ pattern: '**/*.md', base: './src/content/artwork' }), schema: z.object({ title: z.string().min(1), topic: z.string().min(1), summary: z.string().min(1), status: z.enum(['draft', 'sample', 'published']).default('draft'), date: optionalDate, order: z.number().default(100), paper: z.string().optional(), review: z.object({ kind: z.enum(['film', 'book', 'essay', 'other']), work: z.string().min(1).optional(), credit: z.string().optional(), label: z.string().optional() }).optional(), media: z.array(z.object({ file: z.string().min(1).refine((value) => !value.startsWith('/') && !value.split(/[\\/]/).includes('..') && !value.includes(':'), 'must be a safe local asset filename'), alt: z.string().min(1), label: z.string().optional() })).optional() }) });
const photography = defineCollection({ loader: glob({ pattern: '**/*.md', base: './src/content/photography' }), schema: ({ image }) => z.object({ title: z.string().min(1), alt: z.string().min(1), image: image(), status: z.enum(['draft', 'published']).default('draft'), caption: z.string().optional(), credit: z.string().optional(), date: optionalDate, location: z.string().optional(), focalPoint: z.string().default('50% 50%') }) });
export const collections = { blog: writing, artwork, photography };
