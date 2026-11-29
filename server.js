const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const ENV = process.env;
const PORT = Number(ENV.PORT || 8088);

const ROS_HOST = ENV.ROS_HOST || '10.10.10.2';
const ROS_PORT = Number(ENV.ROS_PORT || 80);
const ROS_HTTPS = ENV.ROS_HTTPS === 'true';
const ROS_USER = ENV.ROS_USER || 'monitor';
const ROS_PASS = ENV.ROS_PASS || '';

const MIHOMO_HOST = ENV.MIHOMO_HOST || '10.10.10.3';
const MIHOMO_PORT = Number(ENV.MIHOMO_PORT || 9090);
const MIHOMO_SECRET = ENV.MIHOMO_SECRET || '';

const ADG_HOST = ENV.ADG_HOST || '10.10.10.10';
const ADG_PORT = Number(ENV.ADG_PORT || 80);
const ADG_USER = ENV.ADG_USER || '';
const ADG_PASS = ENV.ADG_PASS || '';

const PUBLIC_DIR = path.join(__dirname, 'public');

function proxyRequest(req, res, targetHost, targetPort, useHttps, targetPath, extraHeaders = {}) {
  const lib = useHttps ? https : http;
  const headers = { ...req.headers, host: `${targetHost}:${targetPort}`, ...extraHeaders };
  delete headers['accept-encoding'];

  const proxyReq = lib.request(
    {
      hostname: targetHost,
      port: targetPort,
      path: targetPath,
      method: req.method,
      headers,
      rejectUnauthorized: false
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, {
        'Content-Type': proxyRes.headers['content-type'] || 'application/json',
        'Access-Control-Allow-Origin': '*'
      });
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Upstream unreachable', detail: err.message }));
  });

  req.pipe(proxyReq);
}

http.createServer((req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  const pathname = urlObj.pathname;

  if (pathname === '/api/config') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      autoLive: Boolean(ROS_PASS),
      ifUnicom: ENV.IF_UNICOM || 'Unicom-PPPOE',
      ifTelecom: ENV.IF_TELECOM || 'Telecom-PPPOE',
      ifVlans: ENV.IF_VLANS || 'vlan100,vlan200,iot,wireguard',
      interval: Number(ENV.POLL_INTERVAL || 1000)
    }));
  }

  if (pathname.startsWith('/ros-api/')) {
    const auth = Buffer.from(`${ROS_USER}:${ROS_PASS}`).toString('base64');
    return proxyRequest(req, res, ROS_HOST, ROS_PORT, ROS_HTTPS, req.url.replace('/ros-api', ''), {
      Authorization: `Basic ${auth}`
    });
  }

  if (pathname.startsWith('/mihomo-api/')) {
    const extra = MIHOMO_SECRET ? { Authorization: `Bearer ${MIHOMO_SECRET}` } : {};
    return proxyRequest(req, res, MIHOMO_HOST, MIHOMO_PORT, false, req.url.replace('/mihomo-api', ''), extra);
  }

  if (pathname.startsWith('/adg-api/')) {
    const extra = ADG_PASS
      ? { Authorization: `Basic ${Buffer.from(`${ADG_USER}:${ADG_PASS}`).toString('base64')}` }
      : {};
    return proxyRequest(req, res, ADG_HOST, ADG_PORT, false, req.url.replace('/adg-api', ''), extra);
  }

  const safePath = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(content);
  });
}).listen(PORT, '0.0.0.0', () => {
  console.log(`[NetFlow] Listening on :${PORT} -> RouterOS ${ROS_HOST}:${ROS_PORT}`);
});
