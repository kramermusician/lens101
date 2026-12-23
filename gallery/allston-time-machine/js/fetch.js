// Importing this makes every fetch of a data or text file patient: a lost connection or a busy server is tried
// again after 0.5, 1.5 and 4 seconds. A missing file (404) is not.
const plain = globalThis.fetch.bind(globalThis), WAIT = [500, 1500, 4000];
globalThis.fetch = async (what, opt) => {
  const url = String(what?.url || what); if (!/(^|\/)(data|about)\//.test(url)) return plain(what, opt);
  for (let n = 0; ; n++) {
    try { const r = await plain(what, opt); if (r.ok || (r.status < 500 && r.status !== 429) || n >= WAIT.length) return r; }
    catch (e) { if (n >= WAIT.length) throw e; }
    await new Promise((ok) => setTimeout(ok, WAIT[n]));
  }
};
