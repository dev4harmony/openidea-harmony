#!/usr/bin/env node
// ArkTS 语言服务器冒烟测试。
// 不启动 IDE，只按 LSP 协议完成 initialize → shutdown 握手，验证：
//   1. 可执行文件能从 PATH 启动；
//   2. 服务器能返回补全、诊断、悬停等能力。
// 用法：
//   node tests/lsp-smoke.mjs
//   ETS_LS_BIN=/absolute/path/ets-language-server node tests/lsp-smoke.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describeSearchFailure, resolveSdk } from '../proxy/lib/detect.mjs';

const BIN = process.env.ETS_LS_BIN || 'ets-language-server';
const TIMEOUT_MS = 20_000;

// 按 docs/sdk-detection.md 的优先级解析 SDK，不依赖自定义环境变量。
const sdk = resolveSdk();
if (!sdk.sdkPath) {
  console.error(`✗ ${describeSearchFailure(sdk)}`);
  process.exit(1);
}
const { sdkPath, hmsPath } = sdk;
console.log(`  sdkPath: ${sdkPath}（来源：${sdk.source}）`);

const workspace = mkdtempSync(join(tmpdir(), 'arkts-lsp-smoke-'));
writeFileSync(join(workspace, 'oh-package.json5'), '{ "name": "arkts-smoke" }\n');

const child = spawn(BIN, ['--stdio'], {
  cwd: workspace,
  stdio: ['pipe', 'pipe', 'pipe'],
});

let buffer = '';
let stderr = '';
let finished = false;

function send(payload) {
  const body = JSON.stringify(payload);
  child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
}

function fail(message) {
  if (finished) return;
  finished = true;
  console.error(`✗ ${message}`);
  if (stderr.trim()) console.error(`--- server stderr ---\n${stderr.trim()}`);
  child.kill('SIGTERM');
  rmSync(workspace, { recursive: true, force: true });
  process.exit(1);
}

function ok(message) {
  if (finished) return;
  finished = true;
  console.log(`✓ ${message}`);
  child.kill('SIGTERM');
  rmSync(workspace, { recursive: true, force: true });
  process.exit(0);
}

const timer = setTimeout(() => fail(`等待 initialize 响应超时（${TIMEOUT_MS} ms）`), TIMEOUT_MS);

function handle(message) {
  // 服务器发来的请求：一律回 null，避免它等待客户端。
  if (message.id !== undefined && message.method) {
    send({ jsonrpc: '2.0', id: message.id, result: null });
    return;
  }
  if (message.id === 1) {
    if (message.error) return fail(`initialize 返回错误：${JSON.stringify(message.error)}`);
    const caps = message.result?.capabilities ?? {};
    const features = [
      'completionProvider',
      'hoverProvider',
      'definitionProvider',
      'diagnosticProvider',
      'renameProvider',
      'documentSymbolProvider',
    ].filter((key) => Boolean(caps[key]));
    if (features.length === 0) return fail('initialize 未返回任何代码智能能力');
    console.log(`  serverInfo: ${message.result?.serverInfo?.name ?? 'unknown'} ${message.result?.serverInfo?.version ?? ''}`);
    console.log(`  capabilities: ${features.join(', ')}`);
    send({ jsonrpc: '2.0', id: 2, method: 'shutdown' });
    return;
  }
  if (message.id === 2) {
    clearTimeout(timer);
    send({ jsonrpc: '2.0', method: 'exit' });
    ok(`LSP 握手成功（${BIN}）`);
  }
}

child.stdout.on('data', (chunk) => {
  buffer += chunk.toString('utf8');
  for (;;) {
    const headerEnd = buffer.indexOf('\r\n\r\n');
    if (headerEnd === -1) return;
    const header = buffer.slice(0, headerEnd);
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (!match) {
      buffer = buffer.slice(headerEnd + 4);
      continue;
    }
    const length = Number(match[1]);
    const bodyStart = headerEnd + 4;
    if (Buffer.byteLength(buffer.slice(bodyStart), 'utf8') < length) return;
    const body = Buffer.from(buffer.slice(bodyStart), 'utf8').subarray(0, length).toString('utf8');
    buffer = buffer.slice(bodyStart + length);
    try {
      handle(JSON.parse(body));
    } catch (error) {
      fail(`无法解析服务器消息：${error.message}`);
      return;
    }
  }
});

child.stderr.on('data', (chunk) => {
  stderr += chunk.toString('utf8');
  if (stderr.length > 16_384) stderr = stderr.slice(-16_384);
});

child.on('error', (error) => {
  fail(error.code === 'ENOENT'
    ? `找不到可执行文件 ${BIN}，请先运行 npm run lsp:install`
    : `启动 ${BIN} 失败：${error.message}`);
});

child.on('exit', (code) => {
  if (!finished) fail(`服务器在握手完成前退出（code=${code}）`);
});

send({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    processId: process.pid,
    rootUri: pathToFileURL(workspace).href,
    workspaceFolders: [{ uri: pathToFileURL(workspace).href, name: 'arkts-smoke' }],
    initializationOptions: {
      ets: { sdkPath, hmsPath },
    },
    capabilities: {
      textDocument: {
        completion: { completionItem: { snippetSupport: true } },
        hover: { contentFormat: ['markdown', 'plaintext'] },
        publishDiagnostics: {},
      },
      workspace: { configuration: true },
    },
  },
});
