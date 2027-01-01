const RESOURCE_COLLECTIONS = ['compositeResources', 'claims', 'managedResources'];
const RESOURCE_CONDITIONS = ['Ready', 'Synced'];
const PACKAGE_CONDITIONS = ['Installed', 'Healthy'];
const MANAGED_DEFINITIONS = new Set(['ManagedResourceDefinition', 'ManagedResourceActivationPolicy']);

export const getReadiness = (resource) => {
  const conditions = resource.conditions || [];
  const packageResource = resource.kind === 'Provider' || resource.kind === 'Function';
  const types = packageResource ? PACKAGE_CONDITIONS : RESOURCE_CONDITIONS;
  const relevant = conditions.filter(condition => types.includes(condition.type));
  if (relevant.some(condition => condition.status === 'False')) return 'notReady';
  const primary = conditions.find(condition => condition.type === (packageResource ? 'Healthy' : 'Ready'));
  if (primary?.status === 'True' && relevant.every(condition => condition.status === 'True')) {
    if (packageResource && !conditions.some(condition => condition.type === 'Installed' && condition.status === 'True')) {
      return 'unknown';
    }
    return 'ready';
  }
  return 'unknown';
};

export const resourceKey = (resource) =>
  `${resource.apiVersion}/${resource.kind}/${resource.namespace || ''}/${resource.name}`;

const addKindHealth = (groups, resource, status) => {
  const wrapperGroup = resource.apiVersion?.split('/')[0];
  const manifest = resource.kind === 'Object'
    && ['kubernetes.crossplane.io', 'kubernetes.m.crossplane.io'].includes(wrapperGroup)
    ? resource.spec?.forProvider?.manifest : null;
  const apiVersion = manifest?.kind ? manifest.apiVersion || '' : resource.apiVersion || '';
  const group = apiVersion.includes('/') ? apiVersion.split('/')[0] : apiVersion ? 'core' : 'Unknown API group';
  const kind = manifest?.kind || resource.kind || 'Unknown kind';
  const key = `${group}/${kind}`;
  if (!groups.has(key)) groups.set(key, { key, group, kind, ready: 0, notReady: 0, unknown: 0, resources: [] });
  const entry = groups.get(key);
  entry[status]++;
  entry.resources.push(resource);
};

const finishKindHealth = groups =>
  [...groups.values()].map(entry => {
    const known = entry.ready + entry.notReady;
    const failurePercent = known ? entry.notReady / known * 100 : null;
    let severity = 'unknown';
    if (entry.notReady) {
      severity = failurePercent <= 25 ? 'yellow'
        : failurePercent <= 50 ? 'orange'
          : failurePercent <= 75 ? 'red' : 'darkRed';
    } else if (!entry.unknown) {
      severity = 'green';
    }
    return { ...entry, total: known + entry.unknown, failurePercent, severity };
  }).sort((a, b) => a.kind.localeCompare(b.kind) || a.group.localeCompare(b.group));

export const layoutKindHealth = (groups, width, height) => {
  const rectangles = [];
  const ordered = [...groups].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
  const place = (items, x, y, w, h, depth) => {
    if (items.length === 1) {
      rectangles.push({ group: items[0], x, y, width: w, height: h });
      return;
    }
    const total = items.reduce((sum, item) => sum + item.total, 0);
    let firstTotal = 0;
    let split = 0;
    while (split < items.length - 1) {
      const next = firstTotal + items[split].total;
      if (split > 0 && Math.abs(total / 2 - firstTotal) <= Math.abs(total / 2 - next)) break;
      firstTotal = next;
      split++;
    }
    const fraction = firstTotal / total;
    if (depth > 0 && w * width >= h * height) {
      place(items.slice(0, split), x, y, w * fraction, h, depth + 1);
      place(items.slice(split), x + w * fraction, y, w * (1 - fraction), h, depth + 1);
    } else {
      place(items.slice(0, split), x, y, w, h * fraction, depth + 1);
      place(items.slice(split), x, y + h * fraction, w, h * (1 - fraction), depth + 1);
    }
  };
  if (ordered.length) place(ordered, 0, 0, 100, 100, 0);
  return rectangles;
};

export const buildCreationActivity = (data, days = 14) => {
  const end = new Date(data.updatedAt);
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days + 1);
  const activity = Array.from({ length: days }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index);
    return { date: date.toISOString().slice(0, 10), compositeResources: 0, claims: 0, managedResources: 0 };
  });
  RESOURCE_COLLECTIONS.forEach(key => {
    (data[key] || []).forEach(resource => {
      const created = Date.parse(resource.creationTimestamp);
      const index = Math.floor((created - start.getTime()) / 86400000);
      if (index >= 0 && index < days) activity[index][key]++;
    });
  });
  return activity;
};

export const buildDashboardSummary = (data) => {
  const health = { ready: 0, notReady: 0, unknown: 0 };
  const namespaces = new Map();
  const usage = new Map();
  const kindHealth = new Map();
  const recent = [];
  RESOURCE_COLLECTIONS.forEach(key => {
    (data[key] || []).forEach(resource => {
      const status = getReadiness(resource);
      health[status]++;
      const namespace = resource.namespace || 'Cluster-scoped';
      if (!namespaces.has(namespace)) namespaces.set(namespace, { label: namespace, ready: 0, notReady: 0, unknown: 0, total: 0 });
      namespaces.get(namespace)[status]++;
      namespaces.get(namespace).total++;

      if (!(key === 'managedResources' && resource.apiVersion?.split('/')[0] === 'pkg.crossplane.io'
        && MANAGED_DEFINITIONS.has(resource.kind))) {
        addKindHealth(kindHealth, resource, status);
      }

      if (key === 'compositeResources') {
        const composition = resource.spec.crossplane?.compositionRef?.name || resource.spec.compositionRef?.name;
        if (composition) usage.set(composition, (usage.get(composition) || 0) + 1);
      }

      const timestamp = Date.parse(resource.creationTimestamp);
      if (Number.isFinite(timestamp)) {
        const index = recent.findIndex(entry => entry.timestamp < timestamp);
        if (index >= 0) recent.splice(index, 0, { resource, timestamp });
        else if (recent.length < 8) recent.push({ resource, timestamp });
        if (recent.length > 8) recent.pop();
      }
    });
  });
  const packages = [...(data.providers || []), ...(data.functions || [])];
  return {
    health,
    namespaces: [...namespaces.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label)),
    packages,
    recent: recent.map(entry => entry.resource),
    kindHealth: finishKindHealth(kindHealth),
    compositions: (data.compositions || []).map(composition => ({
      ...composition, count: usage.get(composition.name) || 0,
    })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  };
};
