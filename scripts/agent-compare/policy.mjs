import {backend} from './attest.mjs';

export function policy({origin, path}) {
  let confirmed = false, visited = false, submitted = false, attempted = false, authenticated = false, invalid = false;
  const reject = () => { invalid = true; return false; };
  const receiver = backend + '/auth/v1/token?grant_type=password';
  return {
    arm() {
      if (submitted || invalid) throw Error('refused');
      submitted = true;
    },
    confirmTenant() { return confirmed = authenticated && !invalid; },
    success: () => confirmed && visited && !invalid,
    async allow(method, href, send, navigation = false) {
      if (invalid) return false;
      let url;
      try { url = new URL(href); } catch { return reject(); }
      if (url.protocol !== 'https:' || url.username || url.password || url.hash) return reject();
      const auth = href === receiver;
      const post = auth && method === 'POST';
      if (post) {
        if (!submitted || attempted || invalid) return reject();
        attempted = true;
      } else if (!(auth && method === 'OPTIONS')) {
        if (method !== 'GET' || url.origin !== origin || url.username || url.password) return reject();
        if (url.pathname === path) {
          if (!confirmed || visited || !navigation || href !== origin + path) return false;
          visited = true;
        }
        // Ignore unrelated Next link prefetches without opening them.
        if (!(url.pathname === '/login' || url.pathname.startsWith('/_next/static/') ||
              url.pathname === '/favicon.ico' ||
              (authenticated && ['/', '/dashboard', path].includes(url.pathname)))) return false;
      }
      const response = await send();
      const code = response.status();
      if (post) {
        if (code !== 200) return reject();
        authenticated = true;
      }
      if (code >= 300 && code < 400) {
        const to = response.headers().location;
        if (!(authenticated && method === 'GET' && url.pathname === '/' &&
              (to === '/dashboard' || to === origin + '/dashboard'))) return reject();
      }
      return true;
    }
  };
}
