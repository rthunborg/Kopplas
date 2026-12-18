import config from './playwright.config';

// Keep the pinned production build, preload, seed, teardown and all timeouts.
const server = config.webServer;
const build = 'node node_modules/next/dist/bin/next build && ';
if (!server || Array.isArray(server) || !server.command.startsWith(build) ||
    !Array.isArray(config.globalSetup) || config.globalSetup.length !== 2) {
  throw Error('Unexpected base configuration');
}
const marker = 'node tests/e2e/phase.cjs';
server.command = marker + ' build && ' + build + marker + ' server-start && ' +
  server.command.slice(build.length);
config.globalSetup.splice(1, 0, './tests/e2e/before-fixture.cjs');
export default config;
