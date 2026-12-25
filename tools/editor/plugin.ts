import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { normalizePath, type Plugin } from 'vite';
import { readLevels, writeLevels } from '../../src/levels/levelFile.ts';

const MAX_BYTES = 5_000_000;

/** Lets the level editor read and write a level file. Works in `npm run dev` only. */
export function levelEditor(file: string): Plugin {
  return {
    name: 'pindrop:level-editor',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(`${server.config.base}__levels`, (request, response) => {
        handle(file, request, response).catch((error: unknown) => {
          reply(response, 500, error instanceof Error ? error.message : String(error));
        });
      });
    },
    // Saving would otherwise reload the editor and lose its undo history.
    hotUpdate({ file: changed }) {
      return changed === normalizePath(file) ? [] : undefined;
    },
  };
}

async function handle(file: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const onDisk = await readFile(file, 'utf8');
  if (request.method === 'GET') return reply(response, 200, onDisk, version(onDisk));
  if (request.method !== 'PUT') return reply(response, 405, 'Only GET and PUT work here');
  // A web page elsewhere cannot send this type here, so it cannot overwrite the levels.
  if (request.headers['content-type'] !== 'application/json') return reply(response, 415, 'Send JSON');
  if (request.headers['if-match'] !== version(onDisk)) {
    return reply(response, 409, 'The level file has changed since the editor opened it. Reload the page to get the new one.');
  }

  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    if (body.length > MAX_BYTES) return reply(response, 413, 'Too large');
  }
  let text: string;
  try {
    text = writeLevels(readLevels(body));
  } catch (error) {
    return reply(response, 400, (error as Error).message);
  }
  await writeFile(file, text);
  reply(response, 200, text, version(text));
}

function reply(response: ServerResponse, status: number, body: string, etag?: string): void {
  response.statusCode = status;
  response.setHeader('Content-Type', 'text/plain; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  if (etag) response.setHeader('ETag', etag);
  response.end(body);
}

function version(text: string): string {
  return `"${createHash('sha256').update(text).digest('hex').slice(0, 16)}"`;
}
