// Request, console and navigation checks for browser profiles.
import { expect, test, type ConsoleMessage, type Page, type Request, type Response } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { live, reportOnly, telemetry } from '../suite.mjs';

const root = resolve(process.env.SITE_DIR || resolve(import.meta.dirname, '../../../dist'));
const misses = new WeakMap<Page, Set<string>>();

export function checkBytes(path: string, bytes: Buffer) {
  const file = resolve(root, '.' + path);
  if (!path.startsWith('/') || !file.startsWith(root + sep)) throw new Error('Invalid asset path');
  const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');
  expect(digest(bytes), path).toBe(digest(readFileSync(file)));
}

function note(type: string, path = '') {
  test.info().annotations.push({ type: 'qa:' + type, description: path });
}

export function beacon(url: URL) {
  return live && telemetry(url, process.env.ORIGIN);
}

function prefetch(request: Request) {
  const headers = request.headers();
  return live && !request.isNavigationRequest() && /\bprefetch\b/i.test(headers['sec-purpose'] || headers.purpose || '');
}

export function httpFailure(response: Response, page: Page) {
  if (response.status() < 400) return false;
  const url = new URL(response.url());
  if (beacon(url)) {
    note('telemetry');
    return false;
  }
  if (response.status() === 503 && url.origin === process.env.ORIGIN && prefetch(response.request())) {
    const urls = misses.get(page) ?? new Set<string>();
    urls.add(response.url());
    misses.set(page, urls);
    note('prefetch-503', url.pathname);
    return false;
  }
  return true;
}

export function consoleFailure(message: ConsoleMessage) {
  if (message.type() !== 'error') return false;
  if (!live) return true;
  const text = message.text(), url = message.location().url;
  if (reportOnly(text)) {
    note('report-only');
    return false;
  }
  const references = [url, ...(text.match(/https?:\/\/[^\s"“”]+/g) ?? [])];
  if (references.some((address) => URL.canParse(address) && beacon(new URL(address)))) {
    note(text.includes('integrity') ? 'telemetry-integrity' : 'telemetry-console');
    return false;
  }
  const page = message.page();
  if (page && /^Failed to load resource: .*status of 503\b/.test(text) && misses.get(page)?.delete(url)) return false;
  return true;
}

export function attachErrorCollector(page: Page, errors: string[] = [], cancelled?: (request: Request) => boolean) {
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message));
  page.on('console', (message) => {
    if (consoleFailure(message)) errors.push('console: ' + message.text().slice(0, 300));
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url()), failure = request.failure()?.errorText;
    if (beacon(url)) return note('telemetry');
    if (failure === 'net::ERR_ABORTED' && !request.isNavigationRequest()) {
      if (prefetch(request)) return note('prefetch-cancel', url.pathname);
      if (/^\/assets\/[^/]+\/tex\/[^/]+\.ktx2$/.test(url.pathname) || cancelled?.(request)) return;
    }
    const asset = url.pathname.startsWith('/assets/') && url.origin === new URL(page.url()).origin;
    errors.push('request failed: ' + (asset ? request.url() : url.origin + url.pathname) + ' ' + failure);
  });
  page.on('response', (response) => {
    if (httpFailure(response, page)) errors.push('http ' + response.status() + ': ' + new URL(response.url()).pathname);
  });
  return errors;
}
