/**
 * Run work for one key at a time, in the order it arrived.
 *
 * Two people opening the same quotation and tapping Pay together would each
 * find "no link yet" and each make one. The site is one server process, so a
 * queue in memory is enough. It hangs on globalThis because the bundler may
 * give two routes their own copy of this file.
 */
const queues = (globalThis.__yaadigoQueues ??= new Map());

export async function oneAtATime(key, work) {
  const before = queues.get(key) ?? Promise.resolve();
  const mine = before.catch(() => {}).then(work);
  queues.set(key, mine);
  try {
    return await mine;
  } finally {
    if (queues.get(key) === mine) queues.delete(key);
  }
}
