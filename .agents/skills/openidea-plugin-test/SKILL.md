---
name: openidea-plugin-test
description: "测试 OpenIDEA 插件：清单校验、语言服务器握手、IDE 端到端验收、回归与缺陷记录。当本插件改动需要验证或需要给出测试结论时使用。"
---

# OpenIDEA 插件测试

## 能力边界

- 能做：静态校验、LSP 协议握手、IDE 内验收步骤设计、回归检查、缺陷记录。
- 不做：修改插件实现；引用项目目录外的文件。

## 三层测试

| 层级 | 目标 | 命令 | 通过标准 |
|---|---|---|---|
| 静态校验 | 清单、语言定义、能力声明合法 | `npm run check` | 末尾输出 `ok`，无 warning |
| 协议握手 | 服务器可启动并返回代码智能能力 | `npm run test:lsp` | 打印 `✓ LSP 握手成功` |
| IDE 端到端 | 插件在真实 IDE 中生效 | 手工步骤（见下） | 每个验收项都有记录 |

## IDE 端到端验收清单

1. `openidea-plugin link .` 后，设置 › 插件 的「为开发而链接」分组出现插件。
2. 权限页只要求 `process:ets-language-server`，允许后状态正常。
3. 打开 `tests/fixtures/ohos-sample/entry/src/main/ets/pages/Index.ets`。
4. 文件语言识别为 ArkTS。
5. 补全、悬停、跳转定义至少各验证一次。
6. SDK 缺失或路径错误时，IDE 给出可理解的提示，而不是静默失败。

## 回归触发条件

- 修改根目录的 `plugin.toml`、`languages/arkts.toml`、插件 id、扩展名、`root-markers`。
- 升级 `@arkts/language-server` 或 OpenIDEA 版本。
- 修改 `docs/sdk-detection.md` 或 `proxy/lib/detect.mjs`。
- 更换 HarmonyOS SDK 或 DevEco Studio 安装位置。

## 缺陷记录格式

| 缺陷 ID | 现象 | 复现步骤 | 期望 | 实际 | 严重等级 |
|---|---|---|---|---|---|

严重等级：`blocker` / `major` / `minor`。

## 常见失败定位

| 现象 | 优先检查 |
|---|---|
| 握手报 `Cannot find ets.sdkPath` | 插件实现是否按 `docs/sdk-detection.md` 注入 SDK 路径 |
| 握手报 SDK 未找到 | 环境变量优先级与平台自动探测位置；`node -e "import('./proxy/lib/detect.mjs').then(m=>console.log(m.resolveSdk()))"` |
| 握手报 `ENOENT` | `ets-language-server` 是否已安装（`npm run lsp:install`）、是否在当前 `PATH` |
| IDE 里插件显示「需要授权」 | 设置 › 插件 中查看并允许 |
| IDE 里语言服务器「缺失」 | 图形界面 PATH 与终端不一致；在语言服务器设置里指向绝对路径 |
| 改了语言定义但 IDE 无变化 | 设置 › 插件 › 从磁盘重新加载；必要时重新 `link` |
| 高亮/大纲不理想 | 确认 `ui-mode` 与 `tree-sitter`；ArkTS 目前借用 TypeScript 语法 |

## 证据要求

- 保留命令、退出码与关键输出；失败时附服务器 stderr 尾部。
- IDE 内验证写明 OpenIDEA 版本、插件版本、SDK 路径来源与样例文件路径。
- 结论分层写：静态 / 握手 / 端到端，各自「通过 / 失败 / 未验证 + 原因」。
- 不引用项目目录外的文件或日志；需要引用时先复制到项目内。

## 参考资料

- https://openidea.sh/zh/plugins/testing
- https://openidea.sh/zh/plugins/quickstart
- https://openidea.sh/zh/languages/adding
