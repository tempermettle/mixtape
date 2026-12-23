// Draws the picture for every shared link, 1200 x 630, into og/.
//   node scripts/pictures.mjs [slug ...]     all of them, or only the ones named
// It needs Google Chrome. Set CHROME if yours is somewhere unusual.
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..'), port = 5300 + (process.pid % 400), debug = port + 500;
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { tracks } = JSON.parse(await readFile(join(root, 'tracks.json')));
const wanted = process.argv.slice(2), all = ['tape', ...tracks.map((t) => t.slug)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = await mkdtemp(join(tmpdir(), 'pictures-'));
const server = spawn(process.execPath, [join(root, 'scripts/serve.mjs'), port], { stdio: 'ignore' });
const browser = spawn(chrome, ['--headless=new', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', '--force-device-scale-factor=2', `--remote-debugging-port=${debug}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
try {
  let page;
  for (let i = 0; i < 100 && !page; i++) {
    await sleep(100);
    page = await fetch(`http://127.0.0.1:${debug}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json(), () => null);
  }
  const socket = new WebSocket(page.webSocketDebuggerUrl), waiting = {};
  await new Promise((r) => { socket.onopen = r; });
  socket.onmessage = (m) => { const d = JSON.parse(m.data); waiting[d.id]?.(d.result); };
  let id = 0;
  const send = (method, params) => new Promise((r) => { waiting[++id] = r; socket.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;

  await mkdir(join(root, 'og'), { recursive: true });
  for (const slug of all.filter((s) => !wanted.length || wanted.includes(s))) {
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/scripts/picture.html?song=${slug}` });
    for (let i = 0; !(await run(`window.ready && location.search === '?song=${slug}'`)); i++) {
      if (i > 200) throw new Error(`No picture for ${slug}`);
      await sleep(50);
    }
    const data = await run('picture()');
    await writeFile(join(root, 'og', `${slug}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
    console.log(`og/${slug}.jpg`);
  }
} finally {
  browser.kill(); server.kill();
  await sleep(300);
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
