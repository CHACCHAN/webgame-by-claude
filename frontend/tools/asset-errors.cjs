// The harnesses abort API calls. A failed asset instead needs reporting:
// a stand-in can render a whole race after a 404 or an SPA fallback.
module.exports = function assetErrors(page, fail) {
  const asset = (url, status) => {
    const { protocol, pathname } = new URL(url);
    if (protocol.startsWith('http') && /^\/(?:models|textures|assets|city)\//.test(pathname)) {
      fail(`${status} ${pathname}`);
    }
  };
  page.on('response', (r) => {
    if (r.status() >= 400) asset(r.url(), r.status());
    else if (/^text\/html/i.test(r.headers()['content-type'] || '')) asset(r.url(), 'HTML returned for asset');
  });
  page.on('requestfailed', (r) => {
    const reason = r.failure()?.errorText;
    if (reason !== 'net::ERR_ABORTED') asset(r.url(), reason || 'failed');
  });
};
