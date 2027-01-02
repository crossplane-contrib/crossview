import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('landing sync renders project docs and preserves the Helm repository index', async () => {
  const pages = await mkdtemp(join(tmpdir(), 'crossview-pages-'));
  const index = 'apiVersion: v1\nentries: {}\n';
  try {
    await writeFile(join(pages, 'index.yaml'), index);
    execFileSync('bash', ['scripts/sync-github-pages-landing.sh', pages]);

    assert.match(await readFile(join(pages, 'index.html'), 'utf8'), /See your platform/);
    const gettingStarted = await readFile(join(pages, 'getting-started.html'), 'utf8');
    for (const section of [
      'doc-getting-started',
      'doc-helm-deployment',
      'doc-kubernetes-deployment',
      'doc-configuration',
      'doc-sso-setup',
      'doc-sso-protocols',
      'doc-features',
      'doc-api',
      'doc-troubleshooting',
    ]) {
      assert.match(gettingStarted, new RegExp(`id="${section}"`));
    }
    assert.match(gettingStarted, /Crossview API Reference/);
    assert.match(gettingStarted, /\/api\/health/);
    assert.match(gettingStarted, /href="#doc-api"/);
    assert.match(gettingStarted, /href="#doc-configuration"/);
    assert.match(gettingStarted, /src="assets\/dashboard\.png"/);
    assert.doesNotMatch(gettingStarted, /href="(?:\.\.\/)?docs\/[A-Z_]+\.md/);
    assert.doesNotMatch(gettingStarted, /<script\b/i);
    assert.doesNotMatch(gettingStarted, /href="javascript:/i);
    assert.doesNotMatch(gettingStarted, /<!-- DOCS_(?:NAV|CONTENT) -->/);
    assert.equal(await readFile(join(pages, 'index.yaml'), 'utf8'), index);
    for (const asset of [
      'favicon.ico', 'logo-white.png',
      'dashboard.png', 'global-search.png', 'composition-resources.png',
    ]) {
      await stat(join(pages, 'assets', asset));
    }
  } finally {
    await rm(pages, { recursive: true, force: true });
  }
});
