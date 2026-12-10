// 端到端验证：经过 arkts-lsp-proxy 启动语言服务器，且 initialize 不带任何 SDK 路径。
// 成功标准：握手成功（不返回 sdkPath 错误），并能取到文档符号。
// 用法：node tests/lsp-proxy.mjs
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { encode, FrameReader } from '../proxy/lib/frames.mjs';
import { resolveSdk } from '../proxy/lib/detect.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(root, 'fixtures', 'ohos-sample');
const proxy = join(root, '..', 'proxy', 'bin', 'arkts-lsp-proxy.mjs');
const filePath = join(projectRoot, 'entry', 'src', 'main', 'ets', 'pages', 'Index.ets');
const fileUri = pathToFileURL(filePath).href;

const detected = resolveSdk();
console.log(`外层探测：${detected.sdkPath ?? '未找到'}（${detected.source ?? '-'}）`);

const child = spawn(process.execPath, [proxy, '--stdio'], { cwd: projectRoot, stdio: ['pipe', 'pipe', 'pipe'] });
let stderr = '';
let nextId = 1;
const pending = new Map();
let failed = false;
let finished = false;

function send(message) {
  child.stdin.write(encode(message));
}

function request(method, params) {
  const id = nextId;
  nextId += 1;
  send({ jsonrpc: '2.0', id, method, params });
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject, method }));
}

function fail(message) {
  failed = true;
  console.error(`✗ ${message}`);
  if (stderr.trim()) console.error(stderr.trim().slice(-1200));
  child.kill('SIGTERM');
  process.exit(1);
}

const reader = new FrameReader((body) => {
  const message = JSON.parse(body);
  if (message.id !== undefined && message.method) {
    send({ jsonrpc: '2.0', id: message.id, result: null });
    return;
  }
  if (message.id === undefined) return;
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message}`));
  else entry.resolve(message.result);
});

child.stdout.on('data', (chunk) => reader.push(chunk));
child.stderr.on('data', (chunk) => {
  stderr = (stderr + chunk.toString('utf8')).slice(-8192);
});
child.on('exit', (code) => {
  if (!failed && !finished) fail(`代理提前退出 code=${code}`);
});

const timer = setTimeout(() => fail('超时'), 40_000);

try {
  // 关键：不带 initializationOptions，交给代理探测。
  await request('initialize', {
    processId: process.pid,
    rootUri: pathToFileURL(projectRoot).href,
    workspaceFolders: [{ uri: pathToFileURL(projectRoot).href, name: 'ohos-sample' }],
    capabilities: { workspace: { configuration: true, workspaceFolders: true } },
  });
  send({ jsonrpc: '2.0', method: 'initialized', params: {} });
  send({
    jsonrpc: '2.0',
    method: 'textDocument/didOpen',
    params: {
      textDocument: { uri: fileUri, languageId: 'ets', version: 1, text: readFileSync(filePath, 'utf8') },
    },
  });

  await new Promise((resolve) => setTimeout(resolve, 6000));
  const symbols = await request('textDocument/documentSymbol', { textDocument: { uri: fileUri } });
  const count = Array.isArray(symbols) ? symbols.length : 0;
  if (count === 0) fail('documentSymbol 为空，代理注入可能没生效');
  console.log(`✓ 代理注入成功，documentSymbol ${count} 个`);
  finished = true;
  await request('shutdown', null);
  send({ jsonrpc: '2.0', method: 'exit', params: {} });
} catch (error) {
  fail(error.message);
}

clearTimeout(timer);
child.kill('SIGTERM');
