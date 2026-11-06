'use strict';
/*
 * Port probing for the Superagent desktop shell.
 *
 * The desktop app launches the DSH backend with a generated `--patch` overlay that pins
 * `webserver.port`. Two windows want two backends on the same machine, so a port that a
 * per-instance record (or SUPERAGENT_PORT) pinned can already be taken by the time we start.
 *
 * Behaviour:
 *   - no pin, or an unusable pin  -> 0, i.e. "let the kernel pick" (nothing to probe)
 *   - pinned and free             -> keep the pin
 *   - pinned and busy             -> fall back to **0**, not to a probed free number.
 *
 * Why not hand back a probed free number: probing binds the socket, we then close it so the
 * backend can bind, and in that gap another process can take it. Falling back to 0 removes
 * the gap entirely — the kernel picks a free port at the moment the backend binds, and the
 * backend prints its resolved URL either way.
 *
 * Kept free of Electron so it can be unit-tested with plain `node --test`.
 */

const net = require('node:net');

const HOST = '127.0.0.1';

/** `0` means "no usable pin": non-numeric strings, out-of-range numbers and empties all land here. */
function normalizePort(value) {
  const text = String(value === undefined || value === null ? '' : value).trim();
  if (!/^\d+$/.test(text)) return 0;
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return 0;
  return port;
}

/**
 * Try to bind `port` on the loopback interface once, then release it.
 * Resolves `{ ok, port, code }`; `code` carries the socket error (e.g. `EADDRINUSE`).
 */
function probePort(port, host = HOST) {
  return new Promise((resolve) => {
    const server = net.createServer();
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    server.unref();
    server.once('error', (error) => {
      try { server.close(); } catch { /* already closed */ }
      done({ ok: false, port: 0, code: error.code || 'error' });
    });
    server.listen({ port, host, exclusive: true }, () => {
      const actual = server.address();
      const bound = actual && typeof actual === 'object' ? actual.port : 0;
      server.close(() => done({ ok: true, port: bound, code: null }));
    });
  });
}

/**
 * Decide which port to write into the overlay.
 * @param {string|number} requested The pinned port (instance record / SUPERAGENT_PORT / '0').
 * @returns {Promise<{port:number, requested:number, fellBack:boolean, reason:string|null}>}
 */
async function resolveListenPort(requested) {
  const preferred = normalizePort(requested);
  if (preferred === 0) {
    return { port: 0, requested: 0, fellBack: false, reason: null };
  }
  const probe = await probePort(preferred);
  if (probe.ok) {
    return { port: preferred, requested: preferred, fellBack: false, reason: null };
  }
  return { port: 0, requested: preferred, fellBack: true, reason: probe.code };
}

module.exports = { normalizePort, probePort, resolveListenPort, HOST };
