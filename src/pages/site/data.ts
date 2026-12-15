// The facts that the pages and the JSON files share: dates, periods, the project listing, the profile JSON and its version
import { createHash } from 'node:crypto';
import { exhibit, modelPath, study } from '../../content/locations.ts';
import { SITE } from './paths.ts';
import { dumps } from './py.ts';

export type Rec = { [key: string]: any };

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const SHORT_MONTHS = MONTHS.map((m) => m.slice(0, 3));
export const STATUS: Record<string, string> = { active: 'Active', completed: 'Complete' };
export const TYPES: Record<string, string> = { software: 'Software', infrastructure: 'Infrastructure', research: 'Research', hardware: 'Hardware' };
export const SELECTED = 3;
export const PERSON_ID = SITE + '/#person';
const LT_ESCAPE = '\\' + 'u' + '003c';

export function humanDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return d + ' ' + MONTHS[m! - 1] + ' ' + y;
}

export function monthYear(iso: string, precision: string | null): string {
  return precision === 'year' ? iso.slice(0, 4) : SHORT_MONTHS[Number(iso.slice(5, 7)) - 1] + ' ' + iso.slice(0, 4);
}

export function period(start: string | null, end: string | null, startPrecision: string | null, endPrecision: string | null, now = false,
  approximate = false): string | null {
  if (!start) return null;
  const a = monthYear(start, startPrecision), b = end ? monthYear(end, endPrecision) : end;
  const text = now ? a + ' – now' : !b || a === b ? a : a + ' – ' + b;
  return approximate ? 'c. ' + text : text;
}

export function projectPeriod(p: Rec): string | null {
  return period(p.started, p.ended, p.date_precision, p.date_precision, p.status === 'active' && !p.ended, Boolean(p.dates_approximate));
}

export function entryPeriod(e: Rec): string | null {
  return period(e.start_date, e.end_date, e.start_precision, e.end_precision, Boolean(e.is_current) && !e.end_date);
}

export function listing(projects: Iterable<Rec>): [Rec[], Rec[]] {
  const key = (p: Rec): [number, number] => [p.featured || Infinity, p.order];
  const ranked = [...projects].sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return x[0] !== y[0] ? (x[0] < y[0] ? -1 : 1) : x[1] !== y[1] ? (x[1] < y[1] ? -1 : 1) : 0;
  });
  const quietless = ranked.filter((p) => !p.quiet);
  const loud = quietless.length ? quietless : ranked;
  const first = loud.length ? loud.find((p) => p.featured === 1) ?? loud[0]! : null;
  const selected = [...(first ? [first] : []), ...loud.filter((p) => p !== first).slice(0, SELECTED - 1)];
  return [selected, ranked.filter((p) => !selected.includes(p))];
}

export function ordered(projects: Iterable<Rec>): Rec[] {
  return listing(projects).flat();
}

const stories = new Map<string, [string, string, string]>([
  ['driving-detection-evaluation', ['Driving perception', 'A sensor rover in the fabrication bay.',
    'I enabled multi-label NMS on 3,769 KITTI frames. YOLO26m rose from 26.2 to 27.8 AP, overtaking its NMS-free head at 26.9.']],
  ['robot-scene-memory', ['Object memory', 'A simulated robot arm beside a chess clock and books.',
    'I tested a detector and my verifier on the same 12 images. The detector missed all ten views of the clock. My verifier caught all ten. What about a hidden object?']],
  ['local-coding-agent-benchmarks', ['Local AI', 'The GB10 compute exhibit.',
    'I ran the same 18 tasks on one ASUS GX10. Seven setups fixed 8 to 13 bugs each. I published timings and GPU energy readings.']],
]);

export function homeSelection(projects: Rec[], posts: Rec[]) {
  const [selected] = listing(projects);
  const featured = selected.map(({ slug, title, summary }) => {
    const [name, alt, result] = stories.get(slug) ?? ['Project', 'The fabrication bay.', summary];
    const model = exhibit(slug);
    return { title, name, alt, result, image: model ?? 'projects', url: '/portfolio/' + slug + '/',
      inspect: modelPath(slug) };
  });
  const focus = projects.find((project) => project.slug === 'robot-scene-memory');
  const trial = study(focus?.slug);
  const pilot = focus && trial ? { ...trial, path: '/portfolio/' + focus.slug + '/' } : null;
  return { featured, recent: posts.slice(0, 4), pilot };
}

export function contactLinks(profile: Rec): Rec[] {
  if (!profile.contact_links || !profile.contact_links.length) return profile.social_links;
  const byLabel = new Map<string, Rec>(profile.social_links.map((l: Rec) => [l.label, l]));
  return profile.contact_links.map((k: string) => byLabel.get(k)!);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

export function employment(e: Rec): string | null {
  if (!e.employment) return null;
  const label = e.employment.slice(0, 1).toUpperCase() + e.employment.slice(1);
  const word = escapeRegExp(label.replace(/ship$/i, ''));
  const found = new RegExp('(?<![\\p{L}\\p{N}_])' + word + '(?![\\p{L}\\p{N}_])', 'iu').test(e.title);
  return found ? null : label;
}

export function person(profile: Rec, more: Rec = {}): Rec {
  return { '@type': 'Person', '@id': PERSON_ID, name: profile.name, url: SITE + '/', ...more };
}

export function credentialLd(c: Rec): Rec {
  const ld: Rec = {
    '@type': 'EducationalOccupationalCredential', name: c.title, credentialCategory: 'certification',
    recognizedBy: { '@type': 'Organization', name: c.issuer }, validFrom: c.issued_on,
  };
  if (c.expires_on && !c.lifetime) ld.validUntil = c.expires_on;
  if (c.verification_url) ld.url = c.verification_url;
  return ld;
}

export function linkAddress(link: Rec): string {
  return link.url || (link.post && '/blog/' + link.post + '/') || (link.project && '/portfolio/' + link.project + '/') || '../assets/files/' + link.file;
}

export function jsonLdText(data: Rec): string {
  return dumps(data, { indent: 1 }).replace(/</g, LT_ESCAPE);
}

export function sha8(value: unknown): string {
  return createHash('sha256').update(dumps(value, { sortKeys: true }), 'utf8').digest('hex').slice(0, 8);
}

export function versioned(key: string | null, value: Rec | Rec[]): Buffer {
  const v = sha8(value);
  const body = key ? { v, [key]: value } : { v, ...(value as Rec) };
  return Buffer.from(dumps(body, { indent: 1 }) + '\n', 'utf8');
}

export function portfolioJson(projects: Rec[]): Rec[] {
  return projects.map((p) => ({
    slug: p.slug, url: '/portfolio/' + p.slug + '/', name: p.name, title: p.title, summary: p.summary,
    status: p.status, status_label: STATUS[p.status], period: projectPeriod(p),
    year: p.started && p.started.slice(0, 4), types: p.types, role: p.role, technologies: p.technologies,
    featured: p.featured, quiet: Boolean(p.quiet),
  }));
}

export function profileJson(profile: Rec, resumeUrl: string | null): Rec {
  const a = profile.availability;
  return {
    name: profile.name, headline: profile.headline, tagline: profile.tagline, location: profile.location,
    introduction: profile.introduction, focus: profile.focus_areas,
    availability: { status: a.status, label: a.cta, seeking: a.seeking },
    curiosities: profile.current_curiosities.map((c: Rec) => ({
      kind: c.title.endsWith('?') ? 'question' : null, title: c.title, note: c.note,
      url: c.project && '/portfolio/' + c.project + '/',
    })),
    timeline: profile.timeline.map((e: Rec) => ({
      id: e.id, url: '/experience/#' + e.id, kind: e.kind, title: e.title,
      organization: e.organization, org_short: e.org_short, period: entryPeriod(e),
      year: e.start_date.slice(0, 4), current: Boolean(e.is_current), location: e.location,
      employment: e.employment, summary: e.summary,
    })),
    links: profile.social_links.map((l: Rec) => ({ label: l.label, url: l.url })),
    contact: {
      intro: profile.contact_intro, invitation: profile.contact_invitation,
      links: contactLinks(profile).map((l) => ({ label: l.label, url: l.url })),
      routes: Object.entries(profile.contact_routes as Record<string, Rec>).map(([k, r]) => ({ id: k, title: r.title, prompt: r.prompt })),
    },
    resume: resumeUrl,
  };
}
