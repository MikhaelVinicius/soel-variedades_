const http = require('node:http');
const net = require('node:net');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function health(base, instance) {
  return new Promise(resolve => {
    const req = http.get(`${base}/api/health`, { timeout: 1000 }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        body += chunk;
        if (body.length > 8192) { resolve(false); res.destroy(); }
      });
      res.on('error', () => resolve(false));
      res.on('aborted', () => resolve(false));
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          resolve(res.statusCode === 200 && data.app === 'soel' &&
            data.ok === true && data.instance === instance);
        } catch { resolve(false); }
      });
    });
    req.on('timeout', () => { resolve(false); req.destroy(); });
    req.on('error', () => resolve(false));
  });
}
module.exports = { freePort, health };
