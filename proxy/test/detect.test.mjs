// 单元测试：SDK 探测规则。用临时目录构造 SDK 结构，不依赖本机安装。
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findHmsPath, isSdkRoot, resolveSdk } from '../lib/detect.mjs';

/** 造一个可用的 SDK 目录。 */
function makeSdk(root) {
  const dir = join(root, 'ets', 'build-tools', 'ets-loader');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'tsconfig.json'), '{}');
  return root;
}

function withTemp(fn) {
  const root = mkdtempSync(join(tmpdir(), 'arkts-sdk-'));
  try {
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('isSdkRoot 只认带 ets-loader/tsconfig.json 的目录', () =>
  withTemp((root) => {
    const sdk = makeSdk(join(root, 'sdk'));
    assert.equal(isSdkRoot(sdk), true);
    assert.equal(isSdkRoot(join(root, 'missing')), false);
  }));

test('环境变量优先级：DEVECO_CLI_STUDIO_PATH 最先', () =>
  withTemp((root) => {
    const names = ['DEVECO_CLI_STUDIO_PATH', 'DEVECO_CLI_CLT_PATH', 'DEVECO_HOME', 'DEVECO_PATH'];
    const env = {};
    for (const [i, name] of names.entries()) env[name] = makeSdk(join(root, `sdk${i}`));

    const result = resolveSdk({ env, platform: 'linux' });
    assert.equal(result.source, 'DEVECO_CLI_STUDIO_PATH');
    assert.equal(result.sdkPath, env.DEVECO_CLI_STUDIO_PATH);
  }));

test('环境变量可以指向 DevEco 安装根，按平台展开 Contents/sdk', () =>
  withTemp((root) => {
    const sdk = makeSdk(join(root, 'DevEco-Studio.app', 'Contents', 'sdk', 'default', 'openharmony'));
    const result = resolveSdk({ env: { DEVECO_HOME: join(root, 'DevEco-Studio.app') }, platform: 'darwin' });
    assert.equal(result.sdkPath, sdk);
    assert.equal(result.source, 'DEVECO_HOME');
  }));

test('sdk/default/openharmony 这种布局可以直接识别', () =>
  withTemp((root) => {
    const sdk = makeSdk(join(root, 'sdk', 'default', 'openharmony'));
    const result = resolveSdk({ env: { DEVECO_PATH: root }, platform: 'win32' });
    assert.equal(result.sdkPath, sdk);
  }));

test('版本化目录取最新版本', () =>
  withTemp((root) => {
    makeSdk(join(root, 'Sdk', '12'));
    const newest = makeSdk(join(root, 'Sdk', '26'));
    const result = resolveSdk({ env: { DEVECO_HOME: join(root, 'Sdk') }, platform: 'linux' });
    assert.equal(result.sdkPath, newest);
  }));

test('同级 hms 目录会被识别为 hmsPath', () =>
  withTemp((root) => {
    const sdk = makeSdk(join(root, 'sdk', 'default', 'openharmony'));
    mkdirSync(join(root, 'sdk', 'default', 'hms'), { recursive: true });
    const result = resolveSdk({ env: { DEVECO_CLI_STUDIO_PATH: join(root, 'sdk') }, platform: 'linux' });
    assert.equal(result.hmsPath, join(root, 'sdk', 'default', 'hms'));
    assert.equal(findHmsPath(sdk), join(root, 'sdk', 'default', 'hms'));
  }));

test('没有可用 SDK 时返回空并记录已尝试路径', () =>
  withTemp((root) => {
    const result = resolveSdk({ env: { DEVECO_HOME: join(root, 'nothing') }, platform: 'linux' });
    assert.equal(result.sdkPath, undefined);
    assert.ok(result.searched.length > 0);
  }));
