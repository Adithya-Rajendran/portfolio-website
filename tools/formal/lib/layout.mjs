// The folder of the kit and its default website checkout: the folder site beside this one, or the repository around the kit.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const kit=fileURLToPath(new URL('..',import.meta.url));
export const defaultSite=existsSync(join(kit,'site'))?join(kit,'site'):resolve(kit,'..','..');
