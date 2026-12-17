// Local interface walkthroughs, screenshot comparisons and offline gallery files.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bookMarkerIssue, labelContrast } from '../../tests/e2e/helpers/browser.ts';
import { inspectFrame } from './media.mjs';
import { auditViewport, checkContrast } from './interface-checks.mjs';
import { visitInterface } from './interface-tour.mjs';

function previous(folder, out) {
  if (!folder) return () => null;
  const home = realpathSync(folder);
  const prior = JSON.parse(readFileSync(join(home, 'results.json'), 'utf8'));
  assert.equal(prior.kind, 'interface', 'Expected an interface review');
  mkdirSync(join(out, 'before'));
  const views = new Map(prior.views.map(item => [item.file, item]));
  return (file, profile) => {
    const earlier = views.get(file);
    const previousProfile = prior.profiles.find(item => item.id === profile.id);
    if (!earlier || previousProfile?.width !== profile.width || previousProfile?.height !== profile.height) return null;
    const source = realpathSync(join(home, file));
    assert.equal(source, resolve(home, file));
    const image = readFileSync(source);
    const hash = inspectFrame(image);
    assert.equal(hash, earlier.sha256, 'Changed comparison image ' + file);
    const name = file.replace('screens/', 'before/');
    writeFileSync(join(out, name), image);
    return { file: name, sha256: hash };
  };
}

async function captureInterface(browser, origin, out, { profiles, compare }) {
  const reference = previous(compare, out);
  const report = { kind: 'interface', profiles, views: [], failures: [] };
  const save = () => writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  for (const profile of profiles) {
    const { id, width, height, touch = false } = profile;
    const page = await browser.newPage({ baseURL: origin, viewport: { width, height }, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
    page.setDefaultTimeout(45_000);
    page.on('pageerror', error => { console.error(error); report.failures.push(id + ' page error'); });
    page.on('response', response => {
      if (response.status() >= 400 && new URL(response.url()).origin === origin) {
        console.error(id, response.status(), new URL(response.url()).pathname);
        report.failures.push(id + ' HTTP ' + response.status());
      }
    });
    const capture = async (group, key, title, delay = 560) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(delay);
      const file = 'screens/' + id + '-' + key + '.jpg';
      const frame = await page.screenshot({ type: 'jpeg', quality: 93, path: join(out, file) });
      const before = reference(file, profile);
      const audit = await page.evaluate(auditViewport);
      if (key === 'book' || key === 'reopened') {
        const issue = await page.evaluate(bookMarkerIssue, { width, height });
        if (issue) audit.issues.push(issue);
      }
      const label = page.locator('dialog[open] .trial-head p');
      if (await label.isVisible()) checkContrast(audit, await label.evaluate(labelContrast));
      const view = { profile: id, group, key, title, file, sha256: inspectFrame(frame), before, ...audit };
      report.views.push(view);
      report.failures.push(...view.issues.map(reason => id + ' ' + key + ' ' + reason));
      save();
      console.log(id, key, view.controls.length, 'controls', ...view.issues);
    };
    try {
      await visitInterface(page, profile, capture);
    } catch (error) {
      report.failures.push(id + ' walkthrough stopped');
      console.error(id, error);
    } finally {
      await page.close();
      save();
    }
  }
  if (compare && !report.views.some(view => view.before)) throw Error('No matching comparison images');
  return report;
}

export async function reviewInterface(browser, origin, out, config) {
  const report = await captureInterface(browser, origin, out, config);
  const views = report.views.map(({ profile, key, title, group, file, before }) => ({ profile, key, title, group, file, before: before?.file }));
  writeFileSync(join(out, 'views.js'), 'window.gallery = ' + JSON.stringify({ profiles: report.profiles, views }) + ';\n');
  for (const name of ['index.html', 'gallery.css', 'gallery.js']) {
    copyFileSync(new URL('./gallery/' + name, import.meta.url), join(out, name));
  }
  if (report.failures.length) console.error(report.failures.join('\n'));
  assert.deepEqual(report.failures, []);
  const { verifyGallery } = await import('./interface-preview.mjs');
  await verifyGallery(browser, out, report);
}
