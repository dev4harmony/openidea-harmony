// 跨平台安装 ArkTS 语言服务器（npm 包 @arkts/language-server）。
// 用法：npm run lsp:install
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const isWindows = process.platform === 'win32';
const npm = isWindows ? 'npm.cmd' : 'npm';

function runNpm(args, options = {}) {
  return spawnSync(npm, args, { shell: isWindows, ...options });
}

const install = runNpm(['install', '-g', '@arkts/language-server'], { stdio: 'inherit' });
if (install.error) {
  console.error(`无法执行 npm：${install.error.message}`);
  process.exit(1);
}
if (install.status !== 0) {
  process.exit(install.status ?? 1);
}

const prefixResult = runNpm(['prefix', '-g'], { encoding: 'utf8' });
if (prefixResult.status !== 0) {
  console.error('无法读取 npm 全局目录。');
  process.exit(prefixResult.status ?? 1);
}

const prefix = prefixResult.stdout.trim();
const binary = isWindows
  ? join(prefix, 'ets-language-server.cmd')
  : join(prefix, 'bin', 'ets-language-server');

const version = spawnSync(binary, ['--version'], { encoding: 'utf8', shell: isWindows });
if (version.status !== 0) {
  console.error(`安装完成，但无法执行：${binary}`);
  if (version.stderr) console.error(version.stderr.trim());
  process.exit(version.status ?? 1);
}

console.log(`ets-language-server: ${binary}`);
console.log(`version: ${version.stdout.trim()}`);
console.log('');
console.log('如果 IDE 不是从终端启动，可能读不到终端里的 PATH。');
console.log('此时请在 IDE 的「语言和框架 › 语言服务器」里把可执行文件指向上面的路径。');
