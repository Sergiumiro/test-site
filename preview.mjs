import {createServer} from 'node:http';
import './build.mjs';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

const database = new DatabaseSync(process.env.RSVP_DB || fileURLToPath(new URL('./replies.sqlite', import.meta.url)));
database.exec('CREATE TABLE IF NOT EXISTS replies (id INTEGER PRIMARY KEY, name TEXT NOT NULL, attendance TEXT NOT NULL, received_at TEXT DEFAULT CURRENT_TIMESTAMP)');
const insert = database.prepare('INSERT INTO replies (name, attendance) VALUES (?, ?)');
const runtime = {...process.env, localReplies: (name, attendance) => insert.run(name, attendance)};

const {default: worker} = await import('./dist/server/index.js');
const port = Number(process.env.PORT || 4173);
const base = 'http://127.0.0.1:' + port;
createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method;
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const request = new Request(new URL(incoming.url, base), {
      method, headers: incoming.headers, ...(hasBody ? {body: incoming, duplex: 'half'} : {}),
    });
    const response = await worker.fetch(request, runtime);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500);
    outgoing.end('Preview error');
  }
}).listen(port, '127.0.0.1', () => console.log(base));
