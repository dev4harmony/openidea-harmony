// 一次性安装运行依赖：
//   1. @arkts/language-server（语言服务器本体）
//   2. ./proxy（SDK 探测代理，装到全局 PATH）
// 之后打印探测结果与 IDE 内的下一步操作。
// 用法：npm run setup
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const npm = isWindows ? 'npm.cmd' : 'npm';

function run(args, label) {
  const result = spawnSync(npm, args, { cwd: root, stdio: 'inherit', shell: isWindows });
  if (result.error) {
    console.error(`✗ ${label}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`✗ ${label} 失败（退出码 ${result.status}）`);
    process.exit(result.status ?? 1);
  }
}

const [major] = process.versions.node.split('.').map(Number);
if (major < 18) {
  console.error(`需要 Node.js 18 或更新版本，当前 ${process.versions.node}`);
  process.exit(1);
}

run(['install', '-g', '@arkts/language-server'], '安装 @arkts/language-server');
run(['install', '-g', './proxy'], '安装 arkts-lsp-proxy');

// 用装好的代理自检一次，顺便把探测结果展示给用户。
const probe = spawnSync('arkts-lsp-proxy', ['--print-sdk'], { encoding: 'utf8', shell: isWindows });
if (probe.status === 0) {
  console.log(`\nSDK 探测结果：\n${probe.stdout.trim()}`);
} else {
  console.log('\n未能探测到 HarmonyOS SDK（可在 IDE 的语言服务器设置里手动填写 sdkPath）。');
  if (probe.stdout) console.log(probe.stdout.trim());
}

console.log(`
下一步：
  1. 在 IDE 中安装插件：设置 › 插件 › 从磁盘安装插件… 选择本仓库目录（或 openidea-plugin link .）
  2. 授权权限 process:arkts-lsp-proxy
  3. 打开 .ets 文件验证补全 / 跳转 / 诊断
`);
