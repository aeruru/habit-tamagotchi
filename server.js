import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/src/style.css', ['src/style.css', 'text/css']],
  ['/src/app.js', ['src/app.js', 'text/javascript']],
  ['/src/habit-edit-reporting/check-ins.js', ['src/habit-edit-reporting/check-ins.js', 'text/javascript']],
  ['/src/habit-edit-reporting/editor.js', ['src/habit-edit-reporting/editor.js', 'text/javascript']],
  ['/src/habit-edit-reporting/format.js', ['src/habit-edit-reporting/format.js', 'text/javascript']],
  ['/src/habit-edit-reporting/history.js', ['src/habit-edit-reporting/history.js', 'text/javascript']],
  ['/src/habit-edit-reporting/history-charts.js', ['src/habit-edit-reporting/history-charts.js', 'text/javascript']],
  ['/src/habit-edit-reporting/settings.js', ['src/habit-edit-reporting/settings.js', 'text/javascript']],
  ['/src/habit-engine/index.js', ['src/habit-engine/index.js', 'text/javascript']],
  ['/src/integrations/google.js', ['src/integrations/google.js', 'text/javascript']],
  ['/src/pet-display/web/panel.js', ['src/pet-display/web/panel.js', 'text/javascript']],
  ['/src/pet-display/web/scene.js', ['src/pet-display/web/scene.js', 'text/javascript']],
]);
const port = Number(process.env.PORT ?? 43183);
createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  const asset = /^\/src\/pet-display\/web\/assets\/(?:app-icon\.png|(?:weather|pet|treats|housing)\/[a-z0-9-]+\.png)$/.test(path);
  const file = files.get(path) ?? (asset ? [path.slice(1), 'image/png'] : undefined);
  if (!file) return response.writeHead(404).end();
  try {
    response.setHeader('Content-Type', file[1].startsWith('text/') ? file[1] + '; charset=utf-8' : file[1]);
    response.end(await readFile(new URL(file[0], import.meta.url)));
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port));
