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
export type Block =
  | { kind: 'p'; nodes: Inline[] }
  | { kind: 'h'; level: number; id: string; nodes: Inline[] }
  | { kind: 'pre'; lang: string; code: string }
  | { kind: 'figure'; src: string; width: number; height: number; alt: string; caption: Inline[] | null }
  | { kind: 'quote'; paras: Inline[][] }
  | ({ kind: 'list' } & ListBlock);

export type Day = { iso: string; text: string };
export type Img = { src: string; width: number; height: number; alt: string; cls: string; lazy: boolean };
export type LinkItem = { kind: string | null; link: Inline; note: string | null };
export type ProjectMeta = { status: string; period: string | null; types: string };

export type PostView = {
  kind: 'post'; slug: string; title: string; description: string; published: Day; minutes: number; revised: Day | null; tags: string[];
  takeaways: Inline[][]; body: Block[]; changelog: { date: Day; kind: string; note: Inline[] }[];
  next: { slug: string; title: string; reason: Inline[] | null } | null;
};

export type BlogView = {
  kind: 'blog'; about: string; entries: { url: string; title: string; description: string; published: Day; minutes: number }[];
};

export type ProjectPart =
  | { kind: 'blocks'; blocks: Block[] }
  | { kind: 'p'; id: string; title: string; text: string }
  | { kind: 'list'; id: string; title: string; items: Inline[][] }
  | { kind: 'facts'; id: string; title: string; rows: { term: string; value: string; note: string | null }[] }
  | { kind: 'links'; id: string; title: string; items: LinkItem[] };

export type ProjectView = {
  kind: 'project'; slug: string; meta: ProjectMeta; title: string; summary: string; role: string | null; statusNote: string | null;
  technologies: string[]; cover: { img: Img; caption: string | null } | null; parts: ProjectPart[]; next: { slug: string; title: string } | null;
};

export type PortfolioView = {
  kind: 'portfolio'; intro: string;
  groups: { id: string; title: string; items: { slug: string; title: string; summary: string; quiet: boolean; meta: ProjectMeta }[] }[];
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
