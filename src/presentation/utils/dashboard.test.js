import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCreationActivity, buildDashboardSummary, layoutKindHealth } from './dashboard.js';
import { defaultDashboardLayout, normalizeDashboardLayout } from './dashboardLayout.js';
import { colors } from './theme.js';
import { loadSnapshot } from './snapshotCache.js';
import { GetDashboardOverviewUseCase } from '../../domain/usecases/GetDashboardOverviewUseCase.js';

const resource = (kind, apiVersion, status) => ({
  kind, apiVersion, name: `${kind}-${status}`,
  conditions: status === 'unknown' ? [] : [{ type: 'Ready', status: status === 'ready' ? 'True' : 'False' }],
  spec: {},
});

const kindHealth = resources => buildDashboardSummary({
  compositeResources: [], claims: [], managedResources: resources, providers: [], functions: [], compositions: [],
}).kindHealth;

test('health graph uses the shared cached dashboard snapshot without extra requests', async () => {
  const calls = [];
  const repository = {
    async getResources(apiVersion, kind) {
      calls.push(kind);
      if (kind === 'CompositeResourceDefinition') return { items: [{
        metadata: { name: 'examples.example.org' },
        spec: { group: 'example.org', names: { kind: 'XExample', plural: 'xexamples' }, versions: [{ name: 'v1', referenceable: true }] },
      }] };
      return { items: kind === 'XExample' ? [{
        apiVersion, kind, metadata: { name: 'example' }, status: { conditions: [{ type: 'Ready', status: 'True' }] },
      }] : [] };
    },
    async getManagedResources(context, force) {
      calls.push(`managed:${context}:${force}`);
      return { items: [{
        apiVersion: 'example.org/v1', kind: 'Bucket', metadata: { name: 'bucket' },
        status: { conditions: [{ type: 'Ready', status: 'True' }] },
      }], totalCount: 1, fromCache: true };
    },
  };
  const load = () => new GetDashboardOverviewUseCase(repository).execute('demo');
  const [first, concurrent] = await Promise.all([
    loadSnapshot(repository, 'dashboard:demo', load),
    loadSnapshot(repository, 'dashboard:demo', load),
  ]);
  assert.equal(first, concurrent);
  assert.equal(first.managedFromCache, true);
  const requestCount = calls.length;
  assert.deepEqual(buildDashboardSummary(first).kindHealth.map(entry => entry.kind), ['Bucket', 'XExample']);
  assert.equal(await loadSnapshot(repository, 'dashboard:demo', load), first);
  assert.equal(calls.length, requestCount);
  await loadSnapshot(repository, 'dashboard:demo', load, true);
  assert.equal(calls.length, requestCount * 2);
  assert.equal(calls.filter(call => call === 'managed:demo:false').length, 2);
});

test('kind health uses exact failure percentage bands and separates unknown health', () => {
  const cases = [
    { ready: 4, notReady: 0, unknown: 0, severity: 'green', percentage: 0 },
    { ready: 3, notReady: 1, unknown: 3, severity: 'yellow', percentage: 25 },
    { ready: 2, notReady: 1, unknown: 0, severity: 'orange', percentage: 100 / 3 },
    { ready: 1, notReady: 1, unknown: 0, severity: 'orange', percentage: 50 },
    { ready: 1, notReady: 2, unknown: 0, severity: 'red', percentage: 200 / 3 },
    { ready: 1, notReady: 3, unknown: 0, severity: 'red', percentage: 75 },
    { ready: 0, notReady: 1, unknown: 0, severity: 'darkRed', percentage: 100 },
    { ready: 1, notReady: 0, unknown: 1, severity: 'unknown', percentage: 0 },
    { ready: 0, notReady: 0, unknown: 1, severity: 'unknown', percentage: null },
  ];
  for (const entry of cases) {
    const resources = ['ready', 'notReady', 'unknown'].flatMap(status =>
      Array.from({ length: entry[status] }, () => resource('Bucket', 's3.example.org/v1', status)));
    const [group] = kindHealth(resources);
    assert.equal(group.severity, entry.severity);
    if (entry.percentage === null) assert.equal(group.failurePercent, null);
    else assert.ok(Math.abs(group.failurePercent - entry.percentage) < 1e-10);
    assert.equal(group.unknown, entry.unknown);
  }
  assert.deepEqual(kindHealth([]), []);
});

test('kind health includes XRs, claims and managed resources, excluding packages and definitions', () => {
  const data = {
    updatedAt: '2026-01-01T00:00:00Z',
    compositeResources: [resource('Object', 'example.org/v1', 'ready')],
    claims: [resource('ExampleClaim', 'example.org/v1', 'ready')],
    managedResources: [
      resource('Object', 'example.org/v2', 'notReady'), resource('Object', 'other.org/v1', 'unknown'),
      resource('ManagedResourceDefinition', 'pkg.crossplane.io/v1beta1', 'ready'),
      resource('ManagedResourceActivationPolicy', 'pkg.crossplane.io/v1alpha1', 'ready'),
    ],
    providers: [{
      kind: 'Provider', apiVersion: 'pkg.crossplane.io/v1', name: 'provider', spec: {},
      conditions: [{ type: 'Installed', status: 'True' }, { type: 'Healthy', status: 'True' }],
    }],
    functions: [{
      kind: 'Function', apiVersion: 'pkg.crossplane.io/v1', name: 'function', spec: {},
      conditions: [{ type: 'Installed', status: 'True' }, { type: 'Healthy', status: 'False' }],
    }],
    compositions: [],
  };
  const groups = buildDashboardSummary(data).kindHealth;
  assert.deepEqual(groups.map(({ group, kind, total, severity }) => ({ group, kind, total, severity })), [
    { group: 'example.org', kind: 'ExampleClaim', total: 1, severity: 'green' },
    { group: 'example.org', kind: 'Object', total: 2, severity: 'orange' },
    { group: 'other.org', kind: 'Object', total: 1, severity: 'unknown' },
  ]);
});

test('kind health separates Kubernetes Objects by the wrapped kind and retains wrapper readiness', () => {
  const wrapped = (apiVersion, kind, status) => ({
    ...resource('Object', 'kubernetes.crossplane.io/v1alpha2', status),
    spec: { forProvider: { manifest: { apiVersion, kind } } },
  });
  const namespaced = {
    ...wrapped('apps/v1', 'Deployment', 'ready'),
    apiVersion: 'kubernetes.m.crossplane.io/v1alpha1',
  };
  const groups = kindHealth([
    wrapped('v1', 'ConfigMap', 'ready'),
    wrapped('v1', 'Service', 'notReady'),
    wrapped('apps/v1', 'Deployment', 'unknown'),
    namespaced,
    resource('Object', 'kubernetes.crossplane.io/v1alpha2', 'ready'),
    { ...resource('Object', 'other.org/v1', 'ready'), spec: { forProvider: { manifest: { kind: 'Service', apiVersion: 'v1' } } } },
  ]);
  assert.deepEqual(groups.map(({ group, kind, total, severity }) => ({ group, kind, total, severity })), [
    { group: 'core', kind: 'ConfigMap', total: 1, severity: 'green' },
    { group: 'apps', kind: 'Deployment', total: 2, severity: 'unknown' },
    { group: 'kubernetes.crossplane.io', kind: 'Object', total: 1, severity: 'green' },
    { group: 'other.org', kind: 'Object', total: 1, severity: 'green' },
    { group: 'core', kind: 'Service', total: 1, severity: 'darkRed' },
  ]);
});

test('kind health drill-down retains exactly the resources counted for each group', () => {
  const wrapped = (group, kind, name) => ({
    ...resource('Object', 'kubernetes.crossplane.io/v1alpha2', 'ready'), name,
    spec: { forProvider: { manifest: { apiVersion: `${group}/v1`, kind } } },
  });
  const deployment = wrapped('apps', 'Deployment', 'deployment-object');
  const otherDeployment = wrapped('other.example', 'Deployment', 'other-object');
  const composite = resource('Deployment', 'apps/v1', 'notReady');
  const claim = resource('Deployment', 'apps/v2', 'unknown');
  const definition = resource('ManagedResourceDefinition', 'pkg.crossplane.io/v1beta1', 'ready');
  const groups = buildDashboardSummary({
    compositeResources: [composite], claims: [claim],
    managedResources: [deployment, otherDeployment, definition], providers: [], functions: [], compositions: [],
  }).kindHealth;
  assert.deepEqual(groups.find(group => group.key === 'apps/Deployment').resources, [composite, claim, deployment]);
  assert.deepEqual(groups.find(group => group.key === 'other.example/Deployment').resources, [otherDeployment]);
  assert.equal(groups.some(group => group.resources.includes(definition)), false);
  for (const group of groups) assert.equal(group.resources.length, group.total);
});

test('summary retains stable recent ordering and composition counts', () => {
  const managedResources = Array.from({ length: 10 }, (_, index) => ({
    ...resource('Bucket', 'example.org/v1', index === 2 ? 'notReady' : 'ready'),
    name: `bucket-${index}`,
    creationTimestamp: index < 2 ? '2026-12-30T00:00:00Z' : `2026-12-${String(index + 10).padStart(2, '0')}T00:00:00Z`,
  }));
  managedResources.push({ ...resource('Bucket', 'example.org/v1', 'unknown'), name: 'invalid-date' });
  const composite = {
    ...resource('XExample', 'example.org/v1', 'ready'), name: 'composite',
    creationTimestamp: '2026-12-29T00:00:00Z',
    spec: { crossplane: { compositionRef: { name: 'example' } } },
  };
  const summary = buildDashboardSummary({
    compositeResources: [composite], claims: [], managedResources, providers: [], functions: [],
    compositions: [{ ...resource('Composition', 'apiextensions.crossplane.io/v1', 'unknown'), name: 'example' }],
  });
  assert.deepEqual(summary.recent.map(item => item.name), [
    'bucket-0', 'bucket-1', 'composite', 'bucket-9', 'bucket-8', 'bucket-7', 'bucket-6', 'bucket-5',
  ]);
  assert.equal(summary.compositions[0].count, 1);
  assert.deepEqual(summary.health, { ready: 10, notReady: 1, unknown: 1 });
});

test('creation activity counts resources by UTC day for the selected period', () => {
  const data = {
    updatedAt: '2026-12-31T12:00:00Z',
    compositeResources: [{ creationTimestamp: '2026-12-31T00:00:00Z' }],
    claims: [{ creationTimestamp: '2026-12-30T23:59:59Z' }],
    managedResources: [{ creationTimestamp: '2026-12-29T23:59:59Z' }, { creationTimestamp: 'invalid' }],
  };
  assert.deepEqual(buildCreationActivity(data, 2), [
    { date: '2026-12-30', compositeResources: 0, claims: 1, managedResources: 0 },
    { date: '2026-12-31', compositeResources: 1, claims: 0, managedResources: 0 },
  ]);
  assert.equal(buildCreationActivity(data, 3)[0].managedResources, 1);
});

test('new health grid is available to both new and saved dashboard layouts', () => {
  assert.ok(defaultDashboardLayout().order.includes('kindHealth'));
  const saved = normalizeDashboardLayout({ version: 1, order: ['metrics'], hidden: ['metrics'], sizes: {} });
  assert.ok(saved.order.includes('kindHealth'));
  assert.ok(!saved.hidden.includes('kindHealth'));
});

test('saved layouts discard the removed needs-attention panel', () => {
  const saved = normalizeDashboardLayout({
    version: 1, order: ['attention', 'metrics'], hidden: ['attention'],
    sizes: { attention: { span: 6, height: 300 }, metrics: { span: 12, height: 400 } },
  });
  assert.ok(!saved.order.includes('attention'));
  assert.ok(!saved.hidden.includes('attention'));
  assert.equal(saved.sizes.attention, undefined);
  assert.deepEqual(saved.sizes.metrics, { span: 12, height: 400 });
});

test('treemap fills the panel without overlaps and scales area by resource count', () => {
  const groups = [
    { key: 'a', total: 9 }, { key: 'b', total: 3 }, { key: 'c', total: 2 }, { key: 'd', total: 1 },
  ];
  assert.deepEqual(layoutKindHealth([], 800, 300), []);
  for (const [width, height] of [[800, 300], [300, 800], [200, 200]]) {
    const tiles = layoutKindHealth(groups, width, height);
    const total = groups.reduce((sum, group) => sum + group.total, 0);
    assert.equal(tiles.length, groups.length);
    for (const tile of tiles) {
      assert.ok(Math.abs(tile.width * tile.height - 10000 * tile.group.total / total) < 1e-8);
      assert.ok(tile.x >= 0 && tile.y >= 0 && tile.x + tile.width <= 100 + 1e-8 && tile.y + tile.height <= 100 + 1e-8);
    }
    for (let i = 0; i < tiles.length; i++) {
      for (let j = i + 1; j < tiles.length; j++) {
        const a = tiles[i], b = tiles[j];
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        assert.ok(overlapX <= 1e-8 || overlapY <= 1e-8);
      }
    }
  }
});

test('treemap forms multiple rows and columns on a wide dashboard panel', () => {
  const groups = Array.from({ length: 6 }, (_, index) => ({ key: String(index), total: 1 }));
  const tiles = layoutKindHealth(groups, 1500, 220);
  assert.ok(new Set(tiles.map(tile => tile.y)).size > 1);
  assert.ok(new Set(tiles.map(tile => tile.x)).size > 1);
});

test('health tile labels remain readable over each gradient', () => {
  const rgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  const luminance = channels => channels.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  for (const { background, text } of Object.values(colors.resourceHealth)) {
    const foreground = luminance(rgb(text));
    for (const overlay of [0, 255]) {
      const shade = rgb(background).map(channel => channel * 0.9 + overlay * 0.1);
      const surface = luminance(shade);
      const contrast = (Math.max(foreground, surface) + 0.05) / (Math.min(foreground, surface) + 0.05);
      assert.ok(contrast >= 4.5, `${background} on ${text}: ${contrast}`);
    }
  }
});
