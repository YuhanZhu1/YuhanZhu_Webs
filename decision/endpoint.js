'use strict';

// Public deployment coordinates only. Never use query parameters or storage to select a backend.
const DecisionEndpoint = (() => {
  const pages = ['https://yuhanzhu.com', 'https://www.yuhanzhu.com'];
  const backend = 'https://yuhanzhu-webs.onrender.com';
  const loopback = origin => /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(origin);
  function resolve(origin) {
    if (pages.includes(origin)) return backend + '/api/decision';
    if (loopback(origin)) return '/api/decision';
    return null;
  }
  return { pages, backend, loopback, resolve };
})();
if (typeof module !== 'undefined') module.exports = DecisionEndpoint;
