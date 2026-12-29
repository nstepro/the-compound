/**
 * In-process serialization for parser runs, admin edits, and photo writes.
 * Single-dyno deployment makes this sufficient; no external transaction layer.
 */
let tail = Promise.resolve();

function withStorageLock(fn) {
  const result = tail.then(fn, fn);
  tail = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

module.exports = { withStorageLock };
