import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const { ChakraProvider, defaultSystem } = require('@chakra-ui/react');
test('sidebar groups navigation in expanded and collapsed layouts', async () => {
  const mocks = {
    useAppContext: () => ({ colorMode: 'light', isInClusterMode: true, authMode: 'session' }),
    useVersionCheck: () => null,
    useNavigate: () => () => {},
    useLocation: () => ({ pathname: '/providers' }),
  };
  const replacements = {
    '../../providers/AppProvider.jsx': ['useAppContext'],
    '../../hooks/useVersionCheck.js': ['useVersionCheck'],
    'react-router-dom': ['useNavigate', 'useLocation'],
  };
  const result = await build({
    entryPoints: [new URL('./Sidebar.jsx', import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', packages: 'external',
    external: ['sidebar-test-mocks'],
    plugins: [{
      name: 'sidebar-test',
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, args =>
          replacements[args.path] ? { path: args.path, namespace: 'sidebar-test' } : undefined);
        builder.onLoad({ filter: /.*/, namespace: 'sidebar-test' }, args => ({
          contents: `export const { ${replacements[args.path].join(', ')} } = require('sidebar-test-mocks');`,
        }));
      },
    }],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    name => name === 'sidebar-test-mocks' ? mocks : require(name), module, module.exports,
  );
  const groups = {
    Overview: ['Dashboard', 'Graph'],
    Configuration: ['Providers', 'Functions', 'XRDs', 'Compositions', 'MRDs', 'MRAPs'],
    Resources: ['Composite Resources', 'Claims', 'Managed Resources'],
    System: ['Settings'],
  };
  for (const initialCollapsed of [false, true]) {
    const html = renderToStaticMarkup(React.createElement(ChakraProvider, { value: defaultSystem },
      React.createElement(module.exports.Sidebar, { initialCollapsed })));
    const sections = [...html.matchAll(/<section\b[^>]*aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)];
    assert.deepEqual(sections.map(section => section[1]), Object.keys(groups));
    for (const [, label, content] of sections) {
      for (const item of groups[label]) {
        assert.ok(content.includes(initialCollapsed ? `aria-label="${item}"` : `>${item}</`), `${item} missing from ${label}`);
      }
    }
  }
});
