import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';

export async function build(root = new URL('./', import.meta.url)) {
  const dist = new URL('dist/', root);
  const files = ['index.html', 'style.css', 'config.js', 'site.js', 'ArcanaSerif-Regular.ttf'];
  const types = {
    html: 'text/html; charset=utf-8',
    css: 'text/css; charset=utf-8',
    js: 'text/javascript; charset=utf-8',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    ttf: 'font/ttf',
  };
  for (const filename of await readdir(new URL('images/', dist))) {
    if (/^[\p{L}\p{N}_.-]+\.(?:png|jpe?g|webp|svg)$/iu.test(filename)) files.push('images/' + filename);
  }
  const assets = {};
  for (const file of files) {
    const data = await readFile(new URL(file, dist));
    assets['/' + file.split('/').map(encodeURIComponent).join('/')] = [types[file.split('.').pop().toLowerCase()], data.toString('base64')];
  }
  const code = await readFile(new URL('worker.mjs', root), 'utf8');
  const worker = 'const assets = ' + JSON.stringify(assets) + ';\n' + code;
  await mkdir(new URL('server/', dist), {recursive: true});
  await mkdir(new URL('.openai/', dist), {recursive: true});
  await writeFile(new URL('server/index.js', dist), worker);
  await writeFile(new URL('.openai/hosting.json', dist), await readFile(new URL('.openai/hosting.json', root)));
  return worker;
}
await build();
