import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const templatePath = join(root, 'public/landing/getting-started.html');
const outputPath = argv[2] ? resolve(argv[2]) : null;

if (!outputPath) {
  throw new Error('Usage: node scripts/render-landing-docs.js <output-html-path>');
}
if (outputPath === templatePath) {
  throw new Error('The output path must not overwrite the documentation template.');
}

const documents = [
  { id: 'getting-started', title: 'Getting started', group: 'Start here', path: 'docs/GETTING_STARTED.md' },
  { id: 'helm-deployment', title: 'Helm deployment', group: 'Install and deploy', path: 'docs/HELM_DEPLOYMENT.md' },
  { id: 'kubernetes-deployment', title: 'Kubernetes deployment', group: 'Install and deploy', path: 'docs/KUBERNETES_DEPLOYMENT.md' },
  { id: 'configuration', title: 'Configuration', group: 'Configure and secure', path: 'docs/CONFIGURATION.md' },
  { id: 'sso-setup', title: 'SSO setup', group: 'Configure and secure', path: 'docs/SSO_SETUP.md' },
  { id: 'sso-protocols', title: 'OIDC and SAML', group: 'Configure and secure', path: 'docs/SSO_PROTOCOLS.md' },
  { id: 'features', title: 'Features', group: 'Use Crossview', path: 'docs/FEATURES.md' },
  { id: 'api', title: 'API reference', group: 'Reference', path: 'docs/API.md' },
  { id: 'troubleshooting', title: 'Troubleshooting', group: 'Support', path: 'docs/TROUBLESHOOTING.md' },
];

const documentByPath = new Map(documents.map((document) => [document.path, document]));
const copiedAssets = new Map([
  ['public/favicon.ico', 'assets/favicon.ico'],
  ['public/images/logos/logo-white.png', 'assets/logo-white.png'],
  ['public/images/dashboard.png', 'assets/dashboard.png'],
  ['public/images/global-search.png', 'assets/global-search.png'],
  ['public/images/composition-resources.png', 'assets/composition-resources.png'],
]);

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function resolveRepoPath(sourcePath, relativePath) {
  const resolved = posix.normalize(posix.join(posix.dirname(sourcePath), relativePath));
  if (resolved === '..' || resolved.startsWith('../') || resolved.startsWith('/')) {
    throw new Error(`Markdown link escapes the repository: ${sourcePath} -> ${relativePath}`);
  }
  return resolved;
}

function githubUrl(path, fragment, image) {
  const type = image ? 'raw' : (path.endsWith('/') ? 'tree' : 'blob');
  const suffix = fragment ? `#${fragment}` : '';
  return `https://github.com/crossplane-contrib/crossview/${type}/main/${path}${suffix}`;
}

function rewriteUrl(rawUrl, sourcePath, attribute) {
  if (rawUrl.startsWith('#')) {
    const sourceDocument = documentByPath.get(sourcePath);
    if (!sourceDocument) return rawUrl;
    let fragment;
    try {
      fragment = slugify(decodeURIComponent(rawUrl.slice(1)));
    } catch {
      fragment = slugify(rawUrl.slice(1));
    }
    return fragment ? `#doc-${sourceDocument.id}-${fragment}` : `#doc-${sourceDocument.id}`;
  }
  if (rawUrl.startsWith('//')) return rawUrl;
  const protocol = rawUrl.match(/^([a-z][a-z\d+.-]*):/i)?.[1]?.toLowerCase();
  if (protocol) {
    if (['http', 'https', 'mailto', 'tel'].includes(protocol)) return rawUrl;
    if (attribute === 'src' && /^data:image\/(?:png|gif|jpeg|webp);/i.test(rawUrl)) return rawUrl;
    return '#';
  }

  const decodedUrl = rawUrl.replaceAll('&amp;', '&');
  const separator = decodedUrl.indexOf('#');
  const pathname = separator === -1 ? decodedUrl : decodedUrl.slice(0, separator);
  const rawFragment = separator === -1 ? '' : decodedUrl.slice(separator + 1);
  let fragment = '';
  try {
    fragment = rawFragment ? slugify(decodeURIComponent(rawFragment)) : '';
  } catch {
    fragment = slugify(rawFragment);
  }
  if (!pathname) return rawUrl;

  let repoPath;
  try {
    repoPath = resolveRepoPath(sourcePath, decodeURIComponent(pathname));
  } catch {
    return rawUrl;
  }

  const targetDocument = documentByPath.get(repoPath);
  if (targetDocument) return fragment ? `#doc-${targetDocument.id}-${fragment}` : `#doc-${targetDocument.id}`;

  if (attribute === 'src' && copiedAssets.has(repoPath)) return copiedAssets.get(repoPath);
  return githubUrl(repoPath, fragment, attribute === 'src');
}

function slugify(text) {
  return text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/<[^>]*>/g, '').replace(/&[a-z0-9#]+;/gi, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');
}

function addHeadingIds(html, documentId) {
  const seen = new Map();
  return html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (_match, levelText, contents) => {
    const text = contents.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    const base = slugify(text) || 'section';
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    const level = Math.min(Number(levelText) + 1, 6);
    return `<h${level} id="doc-${documentId}-${id}">${contents}</h${level}>`;
  });
}

async function renderDocument(document) {
  const source = await readFile(join(root, document.path), 'utf8');
  const parsed = await marked.parse(source, { gfm: true, breaks: false, html: false });
  const rewritten = parsed.replace(/\b(href|src)="([^"]*)"/g, (match, attribute, url) => {
    const rewrittenUrl = rewriteUrl(url, document.path, attribute);
    return `${attribute}="${rewrittenUrl}"`;
  });
  const safeHtml = addHeadingIds(rewritten, document.id);
  return `<section class="markdown-section" id="doc-${document.id}"><div class="markdown-body">${safeHtml}</div></section>`;
}

function buildNavigation() {
  const groups = new Map();
  for (const document of documents) {
    const group = groups.get(document.group) ?? [];
    group.push(document);
    groups.set(document.group, group);
  }

  return [...groups].map(([groupName, groupDocuments]) => (
    `<li class="toc-group"><span>${escapeHtml(groupName)}</span><ol>${groupDocuments.map((document) => (
      `<li><a href="#doc-${document.id}">${escapeHtml(document.title)}</a></li>`
    )).join('')}</ol></li>`
  )).join('\n');
}

const template = await readFile(templatePath, 'utf8');
const content = (await Promise.all(documents.map(renderDocument))).join('\n');
const output = template
  .replace('<!-- DOCS_NAV -->', buildNavigation())
  .replace('<!-- DOCS_CONTENT -->', content);

if (output.includes('<!-- DOCS_')) {
  throw new Error('Documentation template is missing a rendering placeholder.');
}

await writeFile(outputPath, output);
