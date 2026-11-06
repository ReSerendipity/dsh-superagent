'use strict';
/*
 * Regression tests for windows-app/port-probe.js.
 * Run: node --test windows-app/port-probe.test.js
 *
 * These pin the contract the desktop shell relies on when a second instance starts while
 * another backend already holds the pinned port: fall back to an OS-assigned port instead of
 * handing the backend a number we merely probed (that number can be stolen in the gap).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');

const { normalizePort, probePort, resolveListenPort } = require('./port-probe.js');

/** Occupy a port on loopback and hand its number back; caller must close the server. */
function occupyPort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen({ port: 0, host: '127.0.0.1' }, () => resolve({ server, port: server.address().port }));
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

test('normalizePort：只有 1..65535 的整数才算「钉住的端口」，其余一律归 0', () => {
  assert.equal(normalizePort(0), 0);
  assert.equal(normalizePort('0'), 0);
  assert.equal(normalizePort('3082'), 3082);
  assert.equal(normalizePort(' 3082 '), 3082);
  assert.equal(normalizePort(3082), 3082);
  // 下列都表示「没有可用钉值」→ 交给内核分配
  assert.equal(normalizePort(''), 0);
  assert.equal(normalizePort(undefined), 0);
  assert.equal(normalizePort(null), 0);
  assert.equal(normalizePort('abc'), 0);
  assert.equal(normalizePort('3082.5'), 0);
  assert.equal(normalizePort('-1'), 0);
  assert.equal(normalizePort(65536), 0);
  assert.equal(normalizePort('9999999999999'), 0);
});

test('probePort：空闲端口可绑且会立刻释放（不留监听器）', async () => {
  const { server, port } = await occupyPort();
  await closeServer(server); // 知道一个刚被释放的号

  const first = await probePort(port);
  assert.equal(first.ok, true);
  assert.equal(first.port, port);

  // 探针如果忘了 close，这里会 EADDRINUSE
  const second = await probePort(port);
  assert.equal(second.ok, true, '探针必须释放端口，否则后端拿不到它');
  await closeServer(await new Promise((resolve) => {
    const probeOwn = net.createServer();
    probeOwn.listen({ port, host: '127.0.0.1' }, () => resolve(probeOwn));
  }));
});

test('probePort：被占用时报 EADDRINUSE，而不是抛异常', async () => {
  const { server, port } = await occupyPort();
  try {
    const probe = await probePort(port);
    assert.equal(probe.ok, false);
    assert.equal(probe.code, 'EADDRINUSE');
  } finally {
    await closeServer(server);
  }
});

test('resolveListenPort：端口空闲时保留钉值', async () => {
  const { server, port } = await occupyPort();
  await closeServer(server);

  const result = await resolveListenPort(String(port));
  assert.equal(result.port, port);
  assert.equal(result.requested, port);
  assert.equal(result.fellBack, false);
  assert.equal(result.reason, null);
});

test('resolveListenPort：端口被占时回落 0（系统分配），并带上原因', async () => {
  const { server, port } = await occupyPort();
  try {
    const result = await resolveListenPort(port);
    assert.equal(result.fellBack, true);
    assert.equal(result.requested, port);
    assert.equal(result.port, 0, '端口冲突时不能回一个「刚探过」的号，那会留出被抢的窗口');
    assert.equal(result.reason, 'EADDRINUSE');
  } finally {
    await closeServer(server);
  }

  // 回落的 0 必须真能绑上（这就是后端随后要做的事）
  const bind = await probePort(0);
  assert.equal(bind.ok, true);
  assert.ok(bind.port > 0, '系统分配要给出真实端口，否则后端日志里没有可读的 URL');
});

test('resolveListenPort：无钉值 / 非法钉值不探测，直接 0', async () => {
  for (const value of ['0', '', undefined, 'abc', 65536, '-5']) {
    const result = await resolveListenPort(value);
    assert.equal(result.port, 0, `value=${String(value)} 应交给系统分配`);
    assert.equal(result.fellBack, false, '没钉值谈不上回落');
  }
});
