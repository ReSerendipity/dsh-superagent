'use strict';
/*
 * Resolves the external CLIs an installation runs (git, gh, pwsh) without Electron, so the self-contained tools\ branch
 * is testable on its own.
 *
 * Order: this installation's own tools\ directory, then the known per-user/per-machine locations, then PATH. A bundled
 * file only counts when it is a real, non-empty executable: a zero-byte placeholder is treated as missing, so a broken
 * bundle falls back instead of shadowing a working machine copy.
 */
const fs = require('fs');
const path = require('path');

/** The executable a candidate directory contributes, or null when it is absent, not a file, or empty. */
function executableAt(dir, name) {
  const file = path.join(dir, name + '.exe');
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size > 0 ? file : null;
  } catch { return null; }
}

/**
 * The first candidate directory that holds `name.exe`; `via` says how it was found. Candidates under `appRoot` are the
 * installation's own tools\; everything else is a known path. Only when none of them works is `whichDir` asked, so a
 * bundle wins over PATH even when PATH happens to carry the same name.
 */
function resolveTool(name, candidates, { appRoot, whichDir }) {
  const root = path.resolve(appRoot);
  const bundled = [];
  const standard = [];
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    (resolved.startsWith(root + path.sep) ? bundled : standard).push(resolved);
  }
  for (const candidate of bundled) if (executableAt(candidate, name)) return { dir: candidate, via: 'bundled tools' };
  for (const candidate of standard) if (executableAt(candidate, name)) return { dir: candidate, via: 'known path' };
  const dir = whichDir(name);
  return dir ? { dir, via: 'where ' + name } : null;
}

module.exports = { executableAt, resolveTool };
