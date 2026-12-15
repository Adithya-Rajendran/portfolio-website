// furnish(): what the rooms say from the published posts, projects and profile.
const up = (s) => s.toUpperCase();
const role = (e) => (e.title.length > 44 ? e.title.split(' (')[0] : e.title);
const fill = (v, from) => (typeof v === 'string' ? v.replace(/\{(\w+)\}/g, (m, k) => (from[k] != null && from[k] !== '' ? String(from[k]).replace(/[{}]/g, '') : m)) : Array.isArray(v) ? v.map((x) => fill(x, from)) : v);

export function profileLines(lines, profile) {
  const words = { name: profile.name, headline: profile.headline, location: profile.location, tagline: profile.tagline };
  return fill(lines, words).filter((line) => !/\{\w+\}/.test(line));
}

export function furnish(content, { posts, projects, profile }) {
  const R = content.rooms;
  const library = R.writing;
  library.volumes = posts;

  {
    const P = R.projects, by = new Map(projects.map((p) => [p.slug, p]));
    const ranked = [...projects].sort((a, b) => (a.featured ?? 99) - (b.featured ?? 99) || a.quiet - b.quiet || projects.indexOf(b) - projects.indexOf(a));
    const named = P.exhibits.map((slug) => by.get(slug) ?? null), rest = ranked.filter((p) => !named.includes(p)), shown = named.map((p) => p ?? rest.shift() ?? null);
    P.exhibits = shown.map((p) => (p ? { url: p.url, name: p.name } : null));
    for (const k of ['facts', 'cta']) P[k] = fill(P[k], { count: projects.length, shown: shown.filter(Boolean).length });
    if (!projects.length) { delete P.cta; delete P.ctaReads; }
  }
  if (!profile) { R.experience.facts = R.experience.facts.slice(0, 1); R.lobby.sub = R.about.sub = []; delete R.about.cta; delete R.about.ctaReads; return; }

  if (profile.timeline.length) {
    const X = R.experience, line = [...profile.timeline].reverse();
    X.stations = line.map((e, i) => ({ title: e.current ? X.now : e.year, sub: up(e.org_short), model: i === line.length - 1 ? X.models.at(-1) : X.models[i % (X.models.length - 1)], url: e.url,
      specs: [['ROLE', role(e)], ['AT', e.organization], ['FROM – TO', up(e.period)], e.location ? ['PLACE', up(e.location)] : ['KIND', up(e.kind)]] }));
    X.facts = fill(X.facts, { stations: line.length === 1 ? '1 station' : `${line.length} stations`, since: line[0].year });
  }

  const A = R.about;
  for (const r of [A, R.lobby]) r.sub = profileLines(r.sub, profile);

  const C = R.comms.comms, sought = profile.availability?.status === 'open' ? profile.availability.seeking ?? [] : [];
  const contactLinks = profile.contact.links ?? profile.links ?? [];
  Object.assign(C, { name: profile.name, intro: profile.contact.intro, invitation: profile.contact.invitation ?? '', seeking: sought,
    links: [...contactLinks.slice(0, profile.resume ? 5 : 6).map((l) => [l.label, l.url]), ...(profile.resume ? [[C.resume, profile.resume]] : [])] });

}
