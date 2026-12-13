const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { freePort, health } = require('./backend-health.cjs');

test('valida a identidade do backend e rejeita outro processo', async t => {
  const server = http.createServer((req, res) => {
    res.end(JSON.stringify({ app: 'soel', ok: true, instance: 'test-instance' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal(await health(base, 'test-instance'), true);
  assert.equal(await health(base, 'other-instance'), false);
});
test('rejeita resposta HTTP de erro e JSON invalido', async t => {
  const server = http.createServer((req, res) => {
    res.statusCode = 503;
    res.end('not json');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  assert.equal(await health(`http://127.0.0.1:${server.address().port}`, 'test'), false);
});
test('porta local livre e falha de conexao tratada', async () => {
  const port = await freePort();
  assert.ok(port > 0 && port <= 65535);
  assert.equal(await health(`http://127.0.0.1:${port}`, 'test'), false);
});
