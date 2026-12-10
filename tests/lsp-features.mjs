// 协议级功能验证：在真实 .ets 文档上检查诊断、跳转定义、悬停、文档符号。
// 用法：node tests/lsp-features.mjs [languageId]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describeSearchFailure, resolveSdk } from '../proxy/lib/detect.mjs';

const BIN = process.env.ETS_LS_BIN || 'ets-language-server';
const LANGUAGE_ID = process.argv[2] || 'ets';
const TIMEOUT_MS = 40_000;

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'ohos-sample');
const filePath = join(projectRoot, 'entry', 'src', 'main', 'ets', 'pages', 'Index.ets');
const fileUri = pathToFileURL(filePath).href;
const text = readFileSync(filePath, 'utf8');
const lines = text.split('\n');
const line = lines.findIndex((item) => item.includes('Text(this.message)'));
const character = lines[line].indexOf('message') + 2;
const position = { line, character };

const sdk = resolveSdk();
if (!sdk.sdkPath) {
  console.error(`✗ ${describeSearchFailure(sdk)}`);
  process.exit(1);
}
console.log(`languageId=${LANGUAGE_ID} sdkPath=${sdk.sdkPath}`);

const child = spawn(BIN, ['--stdio'], { cwd: projectRoot, stdio: ['pipe', 'pipe', 'pipe'] });

let buffer = '';
let stderr = '';
const pending = new Map();
const diagnostics = [];
let nextId = 1;

function send(payload) {
  const body = JSON.stringify(payload);
  child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
}

function request(method, params) {
  const id = nextId;
  nextId += 1;
  send({ jsonrpc: '2.0', id, method, params });
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject, method }));
}

function notify(method, params) {
  send({ jsonrpc: '2.0', method, params });
}

function handle(message) {
  if (message.id !== undefined && message.method) {
    const result = message.method === 'workspace/configuration' ? (message.params?.items ?? []).map(() => null) : null;
    send({ jsonrpc: '2.0', id: message.id, result });
    return;
  }
  if (message.id !== undefined) {
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(`${entry.method}: ${JSON.stringify(message.error)}`));
    else entry.resolve(message.result);
    return;
  }
  if (message.method === 'textDocument/publishDiagnostics') {
    diagnostics.push(message.params);
  }
}

child.stdout.on('data', (chunk) => {
  buffer += chunk.toString('utf8');
  for (;;) {
    const headerEnd = buffer.indexOf('\r\n\r\n');
    if (headerEnd === -1) return;
    const match = /Content-Length:\s*(\d+)/i.exec(buffer.slice(0, headerEnd));
    const bodyStart = headerEnd + 4;
    if (!match) {
      buffer = buffer.slice(bodyStart);
      continue;
    }
    const length = Number(match[1]);
    if (Buffer.byteLength(buffer.slice(bodyStart), 'utf8') < length) return;
    const body = Buffer.from(buffer.slice(bodyStart), 'utf8').subarray(0, length).toString('utf8');
    buffer = buffer.slice(bodyStart + length);
    handle(JSON.parse(body));
  }
});

child.stderr.on('data', (chunk) => {
  stderr = (stderr + chunk.toString('utf8')).slice(-8192);
});

const timer = setTimeout(() => {
  console.error('✗ 超时');
  if (stderr.trim()) console.error(stderr.trim());
  child.kill('SIGTERM');
  process.exit(1);
}, TIMEOUT_MS);

try {
  await request('initialize', {
    processId: process.pid,
    rootUri: pathToFileURL(projectRoot).href,
    workspaceFolders: [{ uri: pathToFileURL(projectRoot).href, name: 'ohos-sample' }],
    initializationOptions: { ets: { sdkPath: sdk.sdkPath, hmsPath: sdk.hmsPath } },
    capabilities: {
      textDocument: {
        completion: { completionItem: { snippetSupport: true } },
        hover: { contentFormat: ['markdown', 'plaintext'] },
        definition: { linkSupport: true },
        documentSymbol: { hierarchicalDocumentSymbolSupport: true },
        publishDiagnostics: { relatedInformation: true },
      },
      workspace: { configuration: true, workspaceFolders: true },
    },
  });
  notify('initialized', {});
  notify('textDocument/didOpen', {
    textDocument: { uri: fileUri, languageId: LANGUAGE_ID, version: 1, text },
  });

  await new Promise((resolve) => setTimeout(resolve, 6000));

  const document = { textDocument: { uri: fileUri } };
  const definition = await request('textDocument/definition', { ...document, position });
  const hover = await request('textDocument/hover', { ...document, position });
  const symbols = await request('textDocument/documentSymbol', document);

  console.log(`diagnostics: ${diagnostics.length} 次推送`);
  for (const item of diagnostics) {
    for (const diagnostic of item.diagnostics) {
      console.log(`  [${diagnostic.severity}] ${diagnostic.range.start.line}:${diagnostic.range.start.character} ${diagnostic.message}`);
    }
  }
  const targets = Array.isArray(definition) ? definition : definition ? [definition] : [];
  console.log(`definition: ${targets.length} 个目标`);
  for (const target of targets) console.log(`  ${target.uri ?? target.targetUri}:${(target.range ?? target.targetRange).start.line}`);
  console.log(`hover: ${hover?.contents ? JSON.stringify(hover.contents).slice(0, 200) : '无'}`);
  console.log(`documentSymbol: ${Array.isArray(symbols) ? symbols.length : 0} 个`);

  await request('shutdown', null);
  notify('exit', {});
} catch (error) {
  console.error(`✗ ${error.message}`);
  if (stderr.trim()) console.error(stderr.trim());
  clearTimeout(timer);
  child.kill('SIGTERM');
  process.exit(1);
}

clearTimeout(timer);
child.kill('SIGTERM');
