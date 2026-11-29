// Public browser configuration only. Never expose Supabase service-role credentials.
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const url = process.env.SUPABASE_URL || '';
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || '';
  if (!url || !publishableKey) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ error: 'Dense backend configuration is missing.' }));
  }
  res.statusCode = 200;
  return res.end(JSON.stringify({ url, publishableKey }));
};