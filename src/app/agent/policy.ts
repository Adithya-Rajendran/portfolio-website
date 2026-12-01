// The rules of the agent bridge: the steps an agent may take in the rooms, the steps that also need a person, and the marks on controls that leave the site.
export interface AgentAsk {
  component: string;
  action: string;
  label?: string;
  ref?: string;
  args?: unknown[];
  confirm?: string;
}

export type Ask = (question: string) => boolean | Promise<boolean>;

export const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  station: ['enter', 'close'],
  'scene-picks': ['inspect', 'read'],
  listbox: ['setValue'],
  toolbar: ['press'],
  menu: ['press', 'setOpen'],
  button: ['press'],
};

const SENDS = new Set(['submit', 'send', 'upload', 'post']);
const SENDERS = new Set(['form', 'input', 'textarea', 'file-input', 'password-input', 'otp-input', 'number-input']);
const OFF_SITE = 'a[href], area[href], form[action], button[formaction], input[formaction]';
const CONTROL = new RegExp('[\\x00-\\x1f\\x7f-\\x9f' + String.fromCharCode(0x2028, 0x2029) + ']+', 'g');

const target = (value: unknown, base: string): URL | null => {
  try {
    return new URL(String(value), base);
  } catch {
    return null;
  }
};

export function leaves(value: unknown, base: string): boolean {
  const url = target(value, base);
  return !url || (url.protocol !== 'http:' && url.protocol !== 'https:') || url.origin !== new URL(base).origin;
}

const plain = (text: string, max: number): string => {
  const flat = text.replace(CONTROL, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

export function placeOf(value: unknown, base: string): string {
  const url = target(value, base);
  if (!url) return 'another site';
  if (url.protocol === 'http:' || url.protocol === 'https:') return plain(url.host, 60) || 'another site';
  return `a ${plain(url.protocol.replace(/[^a-z0-9+.:-]/gi, ''), 20)} link`;
}

export const permitted = (step: AgentAsk): boolean => ALLOWED[step.component]?.includes(step.action) ?? false;

export function question(step: AgentAsk, base: string): string | null {
  const away = (step.args ?? []).find((a) => leaves(a, base));
  if (away !== undefined) return `Allow an agent to open ${placeOf(away, base)}?`;
  if (step.confirm) return `Allow an agent to do this: ${plain(step.confirm, 120)}?`;
  if (SENDS.has(step.action) || SENDERS.has(step.component)) return 'Allow an agent to send data from this page?';
  return null;
}

export function decide(step: AgentAsk, base: string, ask: Ask): boolean | Promise<boolean> {
  if (!permitted(step)) return false;
  const words = question(step, base);
  return words === null ? true : ask(words);
}

const linkOf = (el: Element): string | null => el.getAttribute('href') ?? el.getAttribute('action') ?? el.getAttribute('formaction');

export const offSite = (root: ParentNode, base: string): Element[] => [...root.querySelectorAll(OFF_SITE)].filter((el) => leaves(linkOf(el), base));

export const unmarked = (root: ParentNode, base: string): Element[] => offSite(root, base).filter((el) => !el.closest('[data-agent-confirm]'));

export function markOffSite(root: ParentNode, base: string): void {
  for (const el of unmarked(root, base)) el.setAttribute('data-agent-confirm', `Opens ${placeOf(linkOf(el), base)}`);
}
