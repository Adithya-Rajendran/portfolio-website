// The rules of the agent bridge: the steps an agent may take in the rooms, the steps that ask a person, and the steps that it refuses.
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

export function leaves(value: unknown, origin: string): boolean {
  if (typeof value !== 'string') return false;
  const text = value.trim();
  if (!/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(text)) return false;
  try {
    return new URL(text, origin).origin !== origin;
  } catch {
    return true;
  }
}

export function question(step: AgentAsk, origin: string): string | null {
  if (step.confirm) return step.confirm;
  const away = (step.args ?? []).find((a) => leaves(a, origin));
  if (away !== undefined) return `An agent asks to follow a link that leaves the site: ${String(away)}. Allow it?`;
  if (SENDS.has(step.action) || SENDERS.has(step.component)) return `An agent asks to send data with "${step.label ?? step.component}". Allow it?`;
  return null;
}

export function decide(step: AgentAsk, origin: string, ask: Ask): boolean | Promise<boolean> {
  const words = question(step, origin);
  if (words !== null) return ask(words);
  return ALLOWED[step.component]?.includes(step.action) ?? false;
}
