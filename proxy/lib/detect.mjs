// HarmonyOS SDK 路径解析。代理与开发脚本共用这一份实现。
//
// 优先级：DEVECO_CLI_STUDIO_PATH > DEVECO_CLI_CLT_PATH > DEVECO_HOME > DEVECO_PATH > Auto_Detect
// 不引入自定义变量名（例如 ETS_SDK_PATH）。
//
// SDK 根目录的判定标准：存在 ets/build-tools/ets-loader/tsconfig.json。
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, normalize } from 'node:path';

export const ENV_PRIORITY = [
  'DEVECO_CLI_STUDIO_PATH',
  'DEVECO_CLI_CLT_PATH',
  'DEVECO_HOME',
  'DEVECO_PATH',
];

const SDK_MARKER = ['ets', 'build-tools', 'ets-loader', 'tsconfig.json'];

/** 目录是否是可用的 SDK 根目录。 */
export function isSdkRoot(path) {
  return Boolean(path) && existsSync(join(path, ...SDK_MARKER));
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function expandHome(value) {
  if (!value) return value;
  if (value === '~') return homedir();
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2));
  return value;
}

/** 一个环境变量可能指向 DevEco 安装根、sdk 目录或具体版本目录，逐一展开。 */
function layoutsOf(value, platform) {
  const base = normalize(expandHome(value));
  const layouts = [
    base,
    join(base, 'sdk', 'default', 'openharmony'),
    join(base, 'sdk', 'default'),
    join(base, 'sdk'),
    join(base, 'default', 'openharmony'),
    join(base, 'default'),
    join(base, 'openharmony'),
  ];
  if (platform === 'darwin') {
    // 环境变量指向 DevEco-Studio.app 时，sdk 在 Contents 下。
    layouts.push(
      join(base, 'Contents', 'sdk', 'default', 'openharmony'),
      join(base, 'Contents', 'sdk', 'default'),
    );
  }
  return [...new Set(layouts)];
}

function compareVersions(a, b) {
  const left = String(a).split(/[^\d]+/).filter(Boolean).map(Number);
  const right = String(b).split(/[^\d]+/).filter(Boolean).map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return String(a).localeCompare(String(b));
}

/** 在 `<base>/<version>` 这类版本化目录中找到最新的可用 SDK。 */
function versionedSdkUnder(base) {
  let entries;
  try {
    entries = readdirSync(base, { withFileTypes: true });
  } catch {
    return undefined;
  }
  const versions = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => compareVersions(b, a));
  for (const version of versions) {
    const candidate = join(base, version);
    if (isSdkRoot(candidate)) return candidate;
  }
  return undefined;
}

function sdkUnder(base, platform) {
  if (isSdkRoot(base)) return base;
  for (const layout of layoutsOf(base, platform)) {
    if (isSdkRoot(layout)) return layout;
  }
  return versionedSdkUnder(base);
}

/** 各平台的默认安装位置。 */
export function autoDetectBases(env = process.env, platform = process.platform) {
  const bases = [];
  if (platform === 'darwin') {
    // 优先 SDK Manager 安装目录。DevEco 自带 SDK 的目录名是 openharmony，
    // 会让语言服务器进入 kit 重写分支，导致 @kit.* 无法跳转。
    bases.push(join(homedir(), 'Library', 'OpenHarmony', 'Sdk'));
    bases.push(join(homedir(), 'Library', 'Huawei', 'Sdk'));
    bases.push('/Applications/DevEco-Studio.app/Contents/sdk');
    bases.push('/Applications/DevEco-Studio.app/Contents/sdk/default');
  } else if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
    bases.push(join(localAppData, 'OpenHarmony', 'Sdk'));
    bases.push(join(localAppData, 'Huawei', 'Sdk'));
    for (const key of ['ProgramFiles', 'ProgramFiles(x86)']) {
      if (env[key]) bases.push(join(env[key], 'Huawei', 'DevEco Studio', 'sdk'));
    }
  } else {
    bases.push(join(homedir(), 'OpenHarmony', 'Sdk'));
    bases.push(join(homedir(), 'Huawei', 'Sdk'));
    bases.push('/opt/deveco-studio/sdk');
    bases.push('/opt/huawei/deveco-studio/sdk');
  }
  return [...new Set(bases)];
}

/** HMS SDK 通常与 openharmony 同级。 */
export function findHmsPath(sdkPath) {
  if (!sdkPath) return undefined;
  const candidates = [
    normalize(join(sdkPath, '..', '..', 'hms')),
    normalize(join(sdkPath, '..', 'hms')),
    normalize(join(sdkPath, 'hms')),
  ];
  return candidates.find(isDirectory);
}

/**
 * 解析 SDK 路径。
 * @param {{ env?: Record<string, string | undefined>, platform?: string }} [options]
 * @returns {{ sdkPath?: string, hmsPath?: string, source?: string, searched: string[] }}
 */
export function resolveSdk({ env = process.env, platform = process.platform } = {}) {
  const searched = [];

  for (const name of ENV_PRIORITY) {
    const raw = env[name];
    if (!raw) continue;
    searched.push(`${name}=${raw}`);
    for (const candidate of layoutsOf(raw, platform)) {
      if (isSdkRoot(candidate)) {
        return { sdkPath: normalize(candidate), hmsPath: findHmsPath(candidate), source: name, searched };
      }
    }
    const versioned = versionedSdkUnder(normalize(expandHome(raw)));
    if (versioned) {
      return { sdkPath: versioned, hmsPath: findHmsPath(versioned), source: name, searched };
    }
  }

  for (const base of autoDetectBases(env, platform)) {
    searched.push(`Auto_Detect: ${base}`);
    const found = sdkUnder(base, platform);
    if (found) {
      return { sdkPath: normalize(found), hmsPath: findHmsPath(found), source: 'Auto_Detect', searched };
    }
  }

  return { sdkPath: undefined, hmsPath: undefined, source: undefined, searched };
}

/** 找不到时给用户的说明，包含全部已尝试路径。 */
export function describeSearchFailure(result) {
  return [
    '未找到可用的 HarmonyOS SDK。',
    'SDK 根目录必须包含 ets/build-tools/ets-loader/tsconfig.json。',
    `环境变量优先级：${ENV_PRIORITY.join(' > ')} > Auto_Detect`,
    '已尝试：',
    ...result.searched.map((item) => `  - ${item}`),
  ].join('\n');
}
