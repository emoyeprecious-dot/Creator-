// Same-origin, cacheable delivery of the Supabase browser SDK.
// The browser no longer has to reach a third-party CDN to initialize authentication.
module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    return res.end('Method not allowed');
  }
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const sources = [
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js',
    'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'
  ];
  let lastError;
  for (const url of sources) {
    try {
      const upstream = await fetch(url, { headers: { Accept: 'application/javascript' } });
      if (!upstream.ok) throw new Error('SDK source returned HTTP ' + upstream.status);
      const script = await upstream.text();
      if (!script || !script.includes('createClient')) throw new Error('SDK source returned an invalid script');
      res.statusCode = 200;
      res.setHeader('Content-Length', Buffer.byteLength(script));
      return res.end(req.method === 'HEAD' ? undefined : script);
    } catch (error) {
      lastError = error;
    }
  }
  console.error('[Supabase SDK proxy] All upstream sources failed:', lastError);
  res.statusCode = 502;
  return res.end('/* Supabase browser SDK temporarily unavailable. */');
};
