---
name: openidea-plugin-dev
description: "开发 OpenIDEA 插件：插件清单、语言定义、语言服务器接线、链接与重载循环。当需要新增或修改本插件的语言支持、命令或提供者时使用。"
---

# OpenIDEA 插件开发

## 能力边界

- 能做：插件清单、声明式语言贡献、语言服务器（LSP）接线、能力声明、链接到 IDE 调试、后续扩展 Rust 提供者。
- 不做：修改 OpenIDEA 本身；修改项目目录之外的文件。

## 项目布局

```text
<插件根>                   # 插件包根目录
├── plugin.toml
├── languages/<id>.toml
└── dist/plugin.wasm       # 有代码时才有
```

- 插件 id `dev4harmony.harmony`，当前是纯数据语言插件。
- 运行期依赖 `proxy/`（`@dev4harmony/arkts-lsp-proxy`），它不能放进插件包。

## 插件模型

- 纯数据插件（主题、图标、语言、菜单、设置）不需要代码。
- 需要代码时，插件是 `wasm32-wasip2` 组件，清单用 `wasm = "dist/plugin.wasm"` 指向产物。
- 声明式贡献在插件启用后立即可用；代码在命令执行或 `activation` 事件触发时才实例化。

## 清单 `plugin.toml`

```toml
id = "dev4harmony.<name>"              # [a-z0-9][a-z0-9_-]*，可带点分命名空间
name = "显示名称"
version = "0.1.0"
description = "一句话说明"
categories = ["languages"]             # languages/themes/icon-themes/linters/vcs/ai/frameworks/tools/other
engines.openidea = "^1.0"
wasm = "dist/plugin.wasm"              # 有代码才写

[[contributes.languages]]
path = "languages/arkts.toml"
```

- 任何一项贡献非法，整个包会被拒绝。
- 不使用旧字段（`permissions = [...]`、`temperature`、`tools` 等）。

## 语言定义 `languages/<id>.toml`

| 字段 | 说明 |
|---|---|
| `id` / `name` | 必填；id 由字母、数字、`-`、`_`、`.`、`+` 组成 |
| `extensions` | 不带点的扩展名，不区分大小写，支持复合扩展名 |
| `filenames` / `first-line` | 精确文件名或首行正则 |
| `line-comment` / `block-comment` | 注释符号 |
| `indent` | `{ tab-size = 2, insert-spaces = true }` |
| `ui-mode` | CodeMirror 模式名，决定即时高亮 |
| `tree-sitter` | 内置语法名，用于大纲/折叠 |
| `[[language-servers]]` | 语言服务器列表 |
| `[debugger]` / `formatter` | 调试适配器 / 外部格式化工具 |
| `[editing]` | 无 `ui-mode` 时的缩进与配对规则 |

`[[language-servers]]` 常用键：

| 键 | 说明 |
|---|---|
| `name` | 稳定名称，用户设置与 `lsp:<server>` 能力引用它 |
| `command` / `args` | 可执行文件与参数；先从 IDE 工具目录找，再查 `PATH` |
| `env` / `requires-env` | 追加环境变量 / 必需环境变量 |
| `root-markers` | 定位工作区根目录的标记文件 |
| `require-root-marker` | 只服务标记目录下的文件 |
| `initialization-options` | 启动时发送的 `initializationOptions` |
| `settings` | 应答 `workspace/configuration` |
| `install-hint` | 服务器缺失时显示的提示 |
| `fallback` / `replaces` / `features` | 备选、替代、限定功能范围 |

- 语言定义里的每个服务器/调试器命令都会变成一个可选的 `process:<program>` 权限。

## ArkTS 接线要点

- 插件：id `dev4harmony.harmony`；语言 id `ets`（服务器只处理 `ets` / `typescript` 的 languageId）；扩展名 `.ets`；`ui-mode = "TypeScript"`；`tree-sitter = "typescript"`。
- 语言服务器：命令为 `arkts-lsp-proxy`（`proxy/`），它再启动 `ets-language-server`（npm 包 `@arkts/language-server`），参数 `--stdio`。
- **SDK 路径**：服务器必须在 `initialize` 收到 `ets.sdkPath`，且该目录包含
  `ets/build-tools/ets-loader/tsconfig.json`。
  - 由代理在运行期探测并注入，规则见 `docs/sdk-detection.md`；语言定义不写死路径。
  - 需要的覆盖入口：IDE 语言服务器设置的「初始化选项」（代理只补缺失的键）。
  - `arkts-lsp-proxy --print-sdk` 查看探测结果；`npm run test:proxy` 验证注入链路。

## 开发循环

```bash
npm run setup          # 一次性：安装语言服务器与代理
npm run test:lsp       # 协议层验证
npm run test:proxy     # 经代理的端到端验证
npm run check          # 校验插件包（openidea-plugin check .）
openidea-plugin link .
# 修改文件后：设置 › 插件 › 从磁盘重新加载
```

- 纯数据插件不需要 `openidea-plugin build`。
- 工具安装：`cargo install --locked --git https://github.com/l0ng-ai/openidea --tag v<version> ide-host --bin openidea-plugin`。
- 链接信息在 IDE 插件目录的 `links.json`；`openidea-plugin links` / `unlink` 查看与撤销。

## 何时引入 Rust 组件

| 需求 | 做法 |
|---|---|
| 更准确的 ArkTS 高亮/结构/折叠 | 实现 `syntax::SyntaxProvider`，注册 `syntax`，清单加 `wasm` 与 `activation = ["on-language:ets"]` |
| 补全、悬停、导航等编辑器提供者 | `[[contributes.providers]]` + `providers::Providers` 等 trait |
| 命令、事件、视图 | `Plugin::run_command` + `register_plugin!` |

组件构建：`cargo build --release --target wasm32-wasip2`，产物复制到清单的 `wasm` 路径。

## 跨平台要求

- 脚本只用 Node（`.mjs`），不使用 `sh` / `bash`。
- 路径用 `node:path` 拼接，考虑 `win32` 与 `darwin` / `linux` 差异。
- 不引用项目目录外的文件。

## 排错

| 现象 | 处理 |
|---|---|
| `does not match this IDE's plugin API` | 调低 `engines.openidea` 或升级 IDE |
| `is new in plugin API 1.x` | 提高 `engines.openidea` |
| 语言服务器缺失 | 检查 `command` 是否在 `PATH`；图形界面启动的 IDE 可能读不到终端 PATH |
| 服务器启动后立即退出 | 检查 `ets.sdkPath` 是否注入且指向合法 SDK |
| `Error::Denied` | 缺少能力或用户拒绝授权 |
| 链接后插件不出现 | 刷新 设置 › 插件 › 重新扫描；检查 `OPENIDEA_PLUGINS_DIR` |

## 参考资料

- https://openidea.sh/zh/plugins/quickstart
- https://openidea.sh/zh/plugins/manifest
- https://openidea.sh/zh/languages/adding
- https://openidea.sh/zh/plugins/guides/language-features
