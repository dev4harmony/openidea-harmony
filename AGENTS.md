# 项目：OpenIDEA Harmony 插件

OpenIDEA 的 HarmonyOS / ArkTS 插件，不引用本目录之外的任何文件。

## 目标

- 当前：ArkTS 语言支持（`.ets` 识别、补全、诊断、导航、文件图标）。
- 后续：在同一插件 id 下逐步覆盖鸿蒙开发能力（运行配置、设备、hvigor、hilog 等）。
- 需要 wasm 组件时再引入 Rust，产物放 `dist/plugin.wasm` 并由 `plugin.toml` 引用。

## 目录

| 路径 | 用途 |
|---|---|
| `plugin.toml` | 插件清单（id `dev4harmony.harmony`） |
| `languages/arkts.toml` | 语言定义与语言服务器接线 |
| `icons/` | 文件图标与插件图标 |
| `proxy/` | 独立 npm 包 `@dev4harmony/arkts-lsp-proxy`：运行期探测 SDK |
| `docs/sdk-detection.md` | SDK 解析优先级与平台探测规则 |
| `scripts/setup.mjs` | 一次性安装运行依赖 |
| `scripts/install-lsp.mjs` | 安装 `@arkts/language-server` |
| `tests/lsp-smoke.mjs` | 协议握手 |
| `tests/lsp-features.mjs` | 诊断 / 跳转 / 悬停 / 符号 |
| `tests/lsp-proxy.mjs` | 经代理的端到端验证 |
| `tests/fixtures/ohos-sample/` | 手工验收样例工程 |
| `.agents/` | 开发角色与技能定义 |

## 关键命令

```bash
npm run setup        # 安装 @arkts/language-server 与 ./proxy
npm run proxy:test   # 探测规则单元测试
npm run test:lsp     # 协议握手
npm run test:features # 语言功能
npm run test:proxy   # 端到端
npm run check        # openidea-plugin check .
openidea-plugin link .
```

## 红线

- 插件 id（`dev4harmony.harmony`）与语言 id（`ets`）一旦确定不再修改。语言 id 必须是 `ets`，否则服务器忽略文档。
- 不占用内置语言的扩展名；`.ts` 属于 TypeScript，`.ets` 未被占用。
- 语言定义只写 IDE 认识的键；未知键会导致整个包被拒绝。
- SDK 路径由 `proxy/` 运行期探测，语言定义不写死任何路径。
- SDK 环境变量只用 `DEVECO_CLI_STUDIO_PATH` / `DEVECO_CLI_CLT_PATH` / `DEVECO_HOME` / `DEVECO_PATH`，不新增自定义变量名。
- 脚本只用 Node（`.mjs`），不使用 `sh` / `bash`。
- 不提交 `node_modules/`、`dist/`、`target/`、`*.oiplugin`、`market/` 与本机日志。
- 文档与交互用简体中文；代码标识符、命令、枚举值用英文。

## AI 协作

- 角色与技能定义在 `.agents/`：`plugin-developer`、`plugin-tester` 与两个技能。
- 开发流程：改清单/语言定义 → `npm run check` → `npm run test:lsp` / `test:features` / `test:proxy` → IDE 内重载验收。
- 编排角色不直接改业务文件，按职责派发。

## 文档流

需求 → 插件清单/语言定义改动 → `npm run check` → 协议与功能测试 → IDE 端到端 → 回归。
