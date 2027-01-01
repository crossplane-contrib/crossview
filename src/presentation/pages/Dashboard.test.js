import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);

test('health graph shows a grid while loading and supports resource selection', async () => {
  const resource = {
    apiVersion: 'example.org/v1', kind: 'Bucket', name: 'bucket', namespace: 'team',
    conditions: [{ type: 'Ready', status: 'True' }], spec: {},
  };
  const data = {
    compositeResources: [], claims: [], managedResources: [resource], providers: [], functions: [],
    compositions: [], xrds: [], errors: [], updatedAt: '2026-01-01T00:00:00Z',
  };
  const slots = [];
  let cursor = 0;
  let loading = false;
  const noop = () => null;
  const component = () => () => null;
  const mocks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => {
        slots[index] = typeof value === 'function' ? value(slots[index]) : value;
      }];
    },
    useMemo: fn => fn(), useEffect: noop, useLocation: () => ({ pathname: '/' }), Link: noop,
    useAppContext: () => ({ kubernetesRepository: {}, selectedContext: 'cluster', colorMode: 'light' }),
    useDashboardOverview: () => ({ data: loading ? null : data, loading, refreshing: false, error: null, refresh: noop }),
    useDashboardLayout: () => ({ layout: {}, move: noop, reorder: noop, resize: noop }),
    ResourceDetails: component(), Container: component(), DataTable: component(), CreationChart: component(),
    NamespaceChart: component(), ReadinessChart: component(), DashboardGrid: component(), DashboardPanelMenu: component(),
    ResourceKindHealthGrid: component(),
  };
  const replacements = {
    react: ['useState', 'useMemo', 'useEffect'],
    'react-router-dom': ['Link', 'useLocation'],
    '../providers/AppProvider.jsx': ['useAppContext'],
    '../hooks/useDashboardOverview.js': ['useDashboardOverview'],
    '../hooks/useDashboardLayout.js': ['useDashboardLayout'],
    '../components/common/ResourceDetails.jsx': ['ResourceDetails'],
    '../components/common/Container.jsx': ['Container'],
    '../components/common/DataTable.jsx': ['DataTable'],
    '../components/widgets/DashboardCharts.jsx': ['CreationChart', 'NamespaceChart', 'ReadinessChart'],
    '../components/widgets/DashboardLayout.jsx': ['DashboardGrid', 'DashboardPanelMenu'],
    '../components/widgets/ResourceKindHealthGrid.jsx': ['ResourceKindHealthGrid'],
  };
  const result = await build({
    entryPoints: [new URL('./Dashboard.jsx', import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', packages: 'external',
    external: ['dashboard-test-mocks'],
    plugins: [{
      name: 'dashboard-test',
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, args =>
          replacements[args.path] ? { path: args.path, namespace: 'dashboard-test' } : undefined);
        builder.onLoad({ filter: /.*/, namespace: 'dashboard-test' }, args => ({
          contents: `export const { ${replacements[args.path].join(', ')} } = require('dashboard-test-mocks');`,
        }));
      },
    }],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    name => name === 'dashboard-test-mocks' ? mocks : require(name), module, module.exports,
  );
  const find = (element, predicate) => {
    if (!element || typeof element !== 'object') return null;
    if (predicate(element)) return element;
    const children = Array.isArray(element.props?.children) ? element.props.children : [element.props?.children];
    for (const child of children.flat(Infinity)) {
      const found = find(child, predicate);
      if (found) return found;
    }
    return null;
  };
  const renderPanel = resizeControl => {
    cursor = 0;
    const dashboard = module.exports.Dashboard();
    const panel = find(dashboard, element => element.props?.id === 'kindHealth');
    return panel.type({ ...panel.props, resizeControl });
  };
  const resizeControl = 'resize control';
  let panel = renderPanel(resizeControl);
  const [scrollableContent, footer] = panel.props.children;
  assert.equal(scrollableContent.props.overflow, 'auto');
  assert.equal(footer.props.flexShrink, 0);
  assert.equal(footer.props.children, resizeControl);
  find(panel, element => element.type === mocks.ResourceKindHealthGrid).props.onSelect('example.org/Bucket');
  panel = renderPanel();
  let table = find(panel, element => element.type === mocks.DataTable);
  assert.deepEqual(table.props.data, [resource]);
  table.props.onRowClick(resource);
  panel = renderPanel();
  assert.equal(find(panel, element => element.type === mocks.ResourceDetails).props.resource, resource);

  table = find(panel, element => element.type === mocks.DataTable);
  let stopped = false;
  table.props.columns[0].render(resource).props.onClick({ stopPropagation: () => { stopped = true; } });
  assert.equal(stopped, true);
  panel = renderPanel();
  assert.equal(find(panel, element => element.type === mocks.ResourceDetails), null);

  loading = true;
  panel = renderPanel();
  const skeletonGrid = find(panel, element => element.props?.display === 'grid' && element.props['aria-hidden']);
  assert.ok(skeletonGrid);
  assert.equal(skeletonGrid.props.children.length, 8);
  assert.equal(skeletonGrid.props.flex, 1);
});
