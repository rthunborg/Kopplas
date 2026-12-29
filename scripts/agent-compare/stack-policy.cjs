/* eslint-disable @typescript-eslint/no-require-imports -- trusted offline/CI CommonJS. */
'use strict';
const net = require('node:net');
const path = require('node:path');
const CLI_HASH = '5986d84e4c7e251126f7579c686b302b3527bc4b2ac1517963930eb0780d3867';
const SIDECAR_HASH = 'c507c71c331ee9b4dd87b6ec6cc8a6e4f312a642ff0f9e44931129053c534eef';
const ROUTES = Object.freeze({
  db: Object.freeze({
    port: 54322, targetPort: 5432, name: '/supabase_db_kopplas', image: 'public.ecr.aws/supabase/postgres:17.6.1.159'
  }), api: Object.freeze({
    port: 54321, targetPort: 8000, name: '/supabase_kong_kopplas', image: 'public.ecr.aws/supabase/kong:2.8.1'
  })
});
const STAGES = new Set(['CONTEXT', 'ENGINE', 'EMPTY_SCOPE', 'NETWORK', 'RELAY', 'CLI_START', 'NETWORK_PREFLIGHT', 'LOCAL_LEDGER', 'RELAY_STOP', 'STACK_STOP', 'CLEANUP']);
const CATEGORIES = new Set(['STARTED', 'PASSED', 'FAILED', 'DEADLINE', 'IDENTITY_REFUSED', 'METADATA_UNAVAILABLE', 'UNEXPECTED_PUBLISHING', 'RELAY_NOT_CLOSED', 'STACK_NOT_CLOSED']);
const need = x => {
  if (!x)
    throw Error('FIXED_STACK_IDENTITY_REFUSED');
};
const hex = x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
function signal(stage, category) {
  need(STAGES.has(stage) && CATEGORIES.has(category));
  return JSON.stringify({ kind: 'AGENT_COMPARE_STACK', stage, category });
}
function ip(x) {
  need(typeof x === 'string' && net.isIP(x) === 4);
  return x.split('.').reduce((n, v) => (n * 256 + Number(v)) >>> 0, 0);
}
function subnet(value) {
  need(typeof value === 'string');
  const m = value.match(/^([0-9.]+)\/(\d{1,2})$/);
  need(m);
  const base = ip(m[1]), bits = Number(m[2]);
  need(bits >= 16 && bits <= 30);
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  need((base & mask) >>> 0 === base);
  need((base >>> 24) === 10 || (base >>> 20) === 0xac1 || (base >>> 16) === 0xc0a8);
  return { base, mask, last: (base | (~mask >>> 0)) >>> 0 };
}
function network(value, owner) {
  need(value && value.Id === owner.network && hex(value.Id) && value.Name === owner.name && value.Driver === 'bridge' && value.Scope === 'local' && value.Internal === true && value.EnableIPv6 === false);
  need(value.Labels?.['kopplas.agent-compare.owner'] === owner.run && value.Labels?.['kopplas.agent-compare.token'] === owner.token);
  need(value.Options?.['com.docker.network.bridge.host_binding_ipv4'] === '127.0.0.1' && value.IPAM?.Driver === 'default' && value.IPAM.Config?.length === 1);
  const cfg = value.IPAM.Config[0], range = subnet(cfg.Subnet);
  need(typeof cfg.Gateway === 'string');
  const gateway = ip(cfg.Gateway);
  need(gateway > range.base && gateway < range.last);
  return { ...range, gateway };
}
function publishing(ports) {
  if (ports === null)
    return true;
  need(ports && typeof ports === 'object' && !Array.isArray(ports));
  for (const rows of Object.values(ports)) {
    if (rows === null)
      continue;
    need(Array.isArray(rows));
    for (const row of rows)
      if (!(row && ['127.0.0.1', '::1'].includes(row.HostIp) && typeof row.HostPort === 'string' && /^\d+$/.test(row.HostPort)))
        throw Error('FIXED_UNEXPECTED_PUBLISHING');
  }
  return true;
}
function target(value, image, netValue, owner, role) {
  const route = ROUTES[role];
  need(route && value && value.Name === route.name && hex(value.Id) && value.Running === true);
  need(value.Privileged === false && value.PidMode !== 'host' && value.IpcMode !== 'host');
  need(value.Labels?.['com.supabase.cli.project'] === 'kopplas' && value.Labels?.['com.supabase.cli.workdir'] === owner.cwd && value.ConfigImage === route.image);
  need(image && /^sha256:[0-9a-f]{64}$/.test(image.Id) && value.Image === image.Id && Array.isArray(image.RepoDigests) && image.RepoDigests.some(x => typeof x === 'string' && x.startsWith(route.image.split(':')[0] + '@sha256:') && /^.+@sha256:[0-9a-f]{64}$/.test(x)));
  need(value.Networks && Object.keys(value.Networks).length === 1 && Object.hasOwn(value.Networks, owner.name));
  const endpoint = value.Networks[owner.name];
  need(endpoint.NetworkID === owner.network && hex(endpoint.EndpointID));
  const range = network(netValue, owner), address = ip(endpoint.IPAddress);
  need(((address & range.mask) >>> 0) === range.base && address > range.base && address < range.last && address !== range.gateway);
  need(netValue.Containers && netValue.Containers[value.Id]?.Name === route.name.slice(1));
  need(netValue.Containers[value.Id].IPv4Address?.split('/')[0] === endpoint.IPAddress);
  publishing(value.Ports);
  need(Array.isArray(value.Mounts) && value.Mounts.every(x => typeof x.Source === 'string' && !/docker\.sock(?:$|\/)/.test(x.Source) && typeof x.Destination === 'string' && !/docker\.sock(?:$|\/)/.test(x.Destination)));
  return {
    role, id: value.Id, image: image.Id, endpoint: endpoint.EndpointID, address: endpoint.IPAddress, port: route.targetPort
  };
}
function sameTarget(a, b) {
  return a && b && ['role', 'id', 'image', 'endpoint', 'address', 'port'].every(k => a[k] === b[k]);
}
function loopback(address, port, role) {
  return address === '127.0.0.1' && port === ROUTES[role]?.port;
}
function tools(value, temp) {
  need(value && typeof temp === 'string' && path.posix.isAbsolute(temp) && typeof value.cli === 'string' && typeof value.sidecar === 'string');
  need(path.posix.isAbsolute(value.cli) && path.posix.normalize(value.cli) === value.cli && path.posix.basename(value.cli) === 'supabase');
  const relative = path.posix.relative(temp, value.cli);
  need(relative !== '' && !relative.startsWith('../') && !path.posix.isAbsolute(relative));
  need(value.sidecar === path.posix.join(path.posix.dirname(value.cli), 'supabase-go') && value.cliHash === CLI_HASH && value.sidecarHash === SIDECAR_HASH);
  return value;
}
function members(value, expected) {
  const actual = Object.keys(value.Containers || {});
  need(expected instanceof Set && actual.length === expected.size && actual.every(id => hex(id) && expected.has(id)));
  return true;
}
function closed(value, owner) {
  need(value && value.kind === 'OWNED_RELAY_CLOSED' && value.token === owner.token && value.source === owner.source && value.servers === 0 && value.sockets === 0 && value.category === 'PASSED');
  return true;
}
module.exports = {
  ROUTES, STAGES, CATEGORIES, CLI_HASH, SIDECAR_HASH, signal, network, target, publishing, sameTarget, loopback, tools, members, closed
};
