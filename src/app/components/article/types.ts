// The data of an article that the plain pages and the reader draw: the Markdown nodes and the view of each kind of page
export const VIEW_FILE = 'article.json';

export type Target = [href: string, external: boolean] | null;
export type Inline =
  | ['text', string]
  | ['code', string]
  | ['strong', Inline[]]
  | ['em', Inline[]]
  | ['link', Target, Inline[]];

export type ListBlock = { tag: 'ul' | 'ol'; start: number; items: Item[] };
export type Item = { nodes: Inline[]; lists: ListBlock[] };
export type ImageSource = { src: string; width: number; height: number; srcset?: string; sizes?: string };
export type Block =
  | { kind: 'p'; nodes: Inline[] }
  | { kind: 'h'; level: number; id: string; nodes: Inline[] }
  | { kind: 'pre'; lang: string; code: string }
  | ({ kind: 'figure'; alt: string; caption: Inline[] | null } & ImageSource)
  | { kind: 'quote'; paras: Inline[][] }
  | ({ kind: 'list' } & ListBlock);

export type Day = { iso: string; text: string };
export type Img = ImageSource & { alt: string; cls: string; lazy: boolean };
export type LinkItem = { kind: string | null; link: Inline; note: string | null };
export type ProjectMeta = { status: string; period: string | null; types: string };

export type PostView = {
  kind: 'post'; slug: string; title: string; description: string; published: Day; minutes: number; revised: Day | null; tags: string[];
  takeaways: Inline[][]; body: Block[]; changelog: { date: Day; kind: string; note: Inline[] }[];
  projects?: { slug: string; title: string }[];
  next: { slug: string; title: string; reason: Inline[] | null } | null;
};

export type BlogView = {
  kind: 'blog'; about: string; entries: { url: string; title: string; description: string; published: Day; minutes: number }[];
};

export type Comparison = {
  title: string;
  caption: string;
  heading: string;
  columns: { label: string; unit: string }[];
  rows: { name: string; detail?: string; values: string[] }[];
  note: string;
};

export type ProjectPart =
  | { kind: 'blocks'; blocks: Block[] }
  | { kind: 'p'; id: string; title: string; text: string }
  | { kind: 'list'; id: string; title: string; items: Inline[][] }
  | ({ kind: 'comparison'; id: string } & Comparison)
  | { kind: 'facts'; id: string; title: string; rows: { term: string; value: string; note: string | null }[] }
  | { kind: 'links'; id: string; title: string; items: LinkItem[] };

export type ShelfView = { label: string; description: string };
export type ProjectContext = { heading: string; detail?: string; url: string; label: string };

export type ProjectView = {
  context?: ProjectContext;
  kind: 'project'; slug: string; meta: ProjectMeta; title: string; summary: string; role: string | null; statusNote: string | null;
  technologies: string[]; cover: { id: string; img: Img; caption: string | null; shelf?: ShelfView[] } | null; parts: ProjectPart[]; next: { slug: string; title: string } | null;
};

export type PortfolioView = {
  kind: 'portfolio'; intro: string; resources?: { url: string; label: string }[];
  groups: { id: string; title: string; items: { slug: string; title: string; summary: string; quiet: boolean; meta: ProjectMeta; demo?: { action: string; url: string } }[] }[];
};

export type Part =
  | { kind: 'p'; text: string }
  | { kind: 'h2'; id: string; title: string }
  | { kind: 'h3'; id: string; title: string }
  | { kind: 'ul'; cls: string | null; items: string[] }
  | { kind: 'updated'; date: Day }
  | { kind: 'curiosities'; items: { title: string; note: string | null; project: Inline | null }[] }
  | { kind: 'availability'; status: string; label: string; updated: Day | null }
  | { kind: 'cta'; text: string }
  | { kind: 'featured'; url: string; title: string; description: string }
  | { kind: 'links'; items: LinkItem[] }
  | { kind: 'entry'; id: string; of: string; logo: Img | null; title: string; facts: string; summary: string | null; highlights: string[] }
  | { kind: 'credentials'; items: { badge: Img | null; name: Inline; meta: string }[] }
  | { kind: 'talks'; items: { title: string; kind: string; date: Day; extra: string[]; abstract: string | null; links: LinkItem[] }[] };

export type PageView = { kind: 'page'; slug: string; meta: string | null; title: string; lede: string; body: Part[] };

export type View = PostView | BlogView | ProjectView | PortfolioView | PageView;
