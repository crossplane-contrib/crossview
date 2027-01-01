import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PropTypes from 'prop-types';

const require = createRequire(import.meta.url);
const { ChakraProvider, defaultSystem } = require('@chakra-ui/react');

test('health graph renders labeled, proportionally sized accessible tiles', async () => {
  const result = await build({
    entryPoints: [new URL('./ResourceKindHealthGrid.jsx', import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', packages: 'external',
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    require, module, module.exports,
  );
  const groups = [
    { key: 'apps/Deployment', group: 'apps', kind: 'Deployment', total: 3, ready: 1, notReady: 1, unknown: 1, failurePercent: 50, severity: 'orange' },
    { key: 'core/Service', group: 'core', kind: 'Service', total: 2, ready: 2, notReady: 0, unknown: 0, failurePercent: 0, severity: 'green' },
  ];
  const selected = [];
  const onSelect = key => selected.push(key);
  const html = renderToStaticMarkup(React.createElement(ChakraProvider, { value: defaultSystem },
    React.createElement(module.exports.ResourceKindHealthGrid, { groups, onSelect })));
  assert.match(html, /position:relative/);
  assert.match(html, /height:60%/);
  assert.match(html, /height:40%/);
  assert.match(html, /padding:1px/);
  assert.match(html, /<button[^>]*aria-label="Deployment \(apps\): 1 healthy, 1 unhealthy, 1 unknown, 3 total\. Show resources"/);
  assert.match(html, /<button[^>]*aria-label="Service \(core\): 2 healthy, 0 unhealthy, 0 unknown, 2 total\. Show resources"/);
  assert.match(html, />Deployment</);
  assert.match(html, />Service</);

  const fragment = ({ children }) => React.createElement(React.Fragment, null, children);
  const TooltipContent = ({ children }) => React.createElement('div', { role: 'tooltip' }, children);
  TooltipContent.propTypes = { children: PropTypes.node };
  const triggers = [];
  const Trigger = ({ children }) => {
    triggers.push(children);
    return children;
  };
  Trigger.propTypes = { children: PropTypes.node };
  const Tooltip = {
    Root: fragment, Trigger, Positioner: fragment,
    Content: TooltipContent,
  };
  const mockedModule = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    name => name === '@chakra-ui/react' ? { ...require(name), Tooltip, Portal: fragment } : require(name),
    mockedModule, mockedModule.exports,
  );
  const tooltipHtml = renderToStaticMarkup(React.createElement(ChakraProvider, { value: defaultSystem },
    React.createElement(mockedModule.exports.ResourceKindHealthGrid, { groups, onSelect })));
  triggers[0].props.onClick();
  triggers[1].props.onClick();
  assert.deepEqual(selected, ['apps/Deployment', 'core/Service']);
  const tooltipText = tooltipHtml.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, '');
  assert.match(tooltipText, /Deploymentapps/);
  assert.match(tooltipText, /Healthy1/);
  assert.match(tooltipText, /Unhealthy1/);
  assert.match(tooltipText, /Unknown1/);
  assert.match(tooltipText, /Total3/);
});
