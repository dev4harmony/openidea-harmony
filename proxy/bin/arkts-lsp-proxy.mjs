#!/usr/bin/env node
// ArkTS 语言服务器代理。
//
// 作用：在 LSP 握手时补上 @arkts/language-server 必需的 initializationOptions.ets.sdkPath，
// 该路径由环境变量或平台默认位置自动探测，插件里不再写死。
//
// 用法（由语言定义调用）：arkts-lsp-proxy --stdio
// 自检：arkts-lsp-proxy --print-sdk   # 打印探测结果，便于排查
//
// 说明：
// - 参数原样转交给真正的服务器（默认 ets-language-server），所以 --stdio 也会传下去。
// - 用户/IDE 已经给出 sdkPath 时不覆盖，只补缺失的键。
// - 找不到 SDK 时用 JSON-RPC error 回复 initialize，IDE 会显示原因并停止重试。
import { spawn } from 'node:child_process';
import { describeSearchFailure, resolveSdk } from '../lib/detect.mjs';
import { encode, FrameReader } from '../lib/frames.mjs';

const args = process.argv.slice(2);

if (args.includes('--print-sdk')) {
  const sdk = resolveSdk();
  process.stdout.write(`${JSON.stringify(sdk, null, 2)}\n`);
  process.exit(sdk.sdkPath ? 0 : 1);
}

const serverBin = process.env.ARKTS_LSP_SERVER || 'ets-language-server';
const sdk = resolveSdk();
if (sdk.sdkPath) {
  process.stderr.write(`[arkts-lsp-proxy] sdkPath=${sdk.sdkPath} (${sdk.source})`);
  if (sdk.hmsPath) process.stderr.write(` hmsPath=${sdk.hmsPath}`);
  process.stderr.write('\n');
} else {
  process.stderr.write(`[arkts-lsp-proxy] ${describeSearchFailure(sdk)}\n`);
}

const child = spawn(serverBin, args, { stdio: ['pipe', 'pipe', 'pipe'], env: process.env });

// 服务器 → 客户端：原样透传（含诊断、进度等）。
child.stdout.pipe(process.stdout);
// 服务器日志走 stderr，IDE 会展示在语言服务器日志里。
child.stderr.pipe(process.stderr);

child.on('error', (error) => {
  process.stderr.write(
    `[arkts-lsp-proxy] 无法启动 ${serverBin}: ${error.message}\n` +
      '请确认已安装 @arkts/language-server（npm i -g @arkts/language-server），且其可执行文件在 PATH 上；\n' +
      '也可以用 ARKTS_LSP_SERVER 指定绝对路径。\n',
  );
  process.exit(1);
});

child.on('exit', (code) => {
  // 让 stdout 上残留的字节先写出去。
  setTimeout(() => process.exit(code ?? 0), 50);
});

/** 把初始化选项补齐后转发。 */
function rewriteInitialize(message) {
  const params = message.params ?? {};
  const options = params.initializationOptions ?? {};
  const ets = { ...(options.ets ?? {}) };
  if (!ets.sdkPath) ets.sdkPath = sdk.sdkPath;
  if (!ets.hmsPath && sdk.hmsPath) ets.hmsPath = sdk.hmsPath;
  return { ...message, params: { ...params, initializationOptions: { ...options, ets } } };
}

const reader = new FrameReader((body, raw) => {
  let message;
  try {
    message = JSON.parse(body);
  } catch {
    // 不是合法 JSON 就不碰，避免破坏客户端协议。
    child.stdin.write(raw);
    return;
  }

  if (message.method === 'initialize' && message.id !== undefined) {
    if (!message.params?.initializationOptions?.ets?.sdkPath && !sdk.sdkPath) {
      // 探测失败且客户端没给路径：直接回错误，避免服务器启动后立刻退出。
      // 等 stdout 写完再退出，否则管道里的错误信息可能被截断。
      process.stdout.write(
        encode({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: -32603, message: describeSearchFailure(sdk) },
        }),
        () => {
          child.kill();
          process.exit(1);
        },
      );
      return;
    }
    child.stdin.write(encode(rewriteInitialize(message)));
    return;
  }

  child.stdin.write(raw);
});

process.stdin.on('data', (chunk) => reader.push(chunk));
process.stdin.on('end', () => child.stdin.end());
process.stdin.on('close', () => child.stdin.end());
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
