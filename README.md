# OpenIDEA Harmony

OpenIDEA 的 HarmonyOS / ArkTS 插件。

当前提供 ArkTS 语言能力；后续逐步覆盖运行、构建、日志等鸿蒙开发功能。

## 功能

- 识别 `.ets` 文件，提供 `.ets` 文件图标
- 语言服务器：`@arkts/language-server`，提供补全、悬停、跳转定义、诊断、文档符号
- SDK 路径自动探测，不需要手动填写

## 安装

三种装法任选：

| 方式 | 操作 | 更新 |
|---|---|---|
| 从磁盘安装 | 设置 › 插件 › 从磁盘安装插件… 选择插件目录 | 重新安装 |
| 链接（开发） | `openidea-plugin link .` | 改了文件后「从磁盘重新加载」 |
| 包文件 | `openidea-plugin pack .` 后从包文件安装 | 重新安装 |

安装后需要在 设置 › 插件 里授权 `process:arkts-lsp-proxy`（高权限：允许执行本机程序）。

## 运行依赖

插件本身是纯数据包，语言能力依赖两个全局 npm 包：

```bash
npm run setup
```

等价于：

```bash
npm i -g @arkts/language-server   # 语言服务器本体
npm i -g ./proxy                  # SDK 探测代理（语言定义的 command）
```

装完可以用代理自检：

```bash
arkts-lsp-proxy --print-sdk
```

## SDK 路径

`@arkts/language-server` 必须在 `initialize` 时收到 `ets.sdkPath`，否则直接退出。
代理在握手时自动探测并注入，语言定义里不写死任何路径。

探测顺序（详见 [docs/sdk-detection.md](docs/sdk-detection.md)）：

1. `DEVECO_CLI_STUDIO_PATH`
2. `DEVECO_CLI_CLT_PATH`
3. `DEVECO_HOME`
4. `DEVECO_PATH`
5. 按平台自动探测：macOS 优先 `~/Library/OpenHarmony/Sdk`，DevEco 自带 SDK 作为兜底

- 有效 SDK 必须包含 `ets/build-tools/ets-loader/tsconfig.json`。
- 同级存在 `hms` 目录时，会一并作为 `hmsPath` 注入。
- 需要覆盖时，在 **设置 › 语言和框架 › 语言服务器 › ets-language-server › 初始化选项** 填
  `{ "ets": { "sdkPath": "..." } }`；代理只补缺失的键。
- 探测失败时 `initialize` 返回错误，提示里包含已尝试的路径。

## 开发

```bash
npm run setup        # 安装运行依赖
npm run proxy:test   # SDK 探测规则单元测试
npm run test:lsp     # 协议握手
npm run test:features # 诊断 / 跳转 / 悬停
npm run test:proxy   # 经过代理的端到端验证
npm run check        # 校验插件包
```

## 目录

| 路径 | 用途 |
|---|---|
| `plugin.toml` | 插件清单 |
| `languages/arkts.toml` | ArkTS 语言定义与语言服务器接线 |
| `icons/` | `.ets` 文件图标与插件图标 |
| `proxy/` | 独立 npm 包 `@dev4harmony/arkts-lsp-proxy` |
| `docs/sdk-detection.md` | SDK 解析规则 |
| `scripts/` | 安装与自检脚本 |
| `tests/` | 协议测试与样例工程 |
| `.agents/skills/` | 开发技能 |

## 发布

```bash
openidea-plugin keygen dev4harmony.key
openidea-plugin pack . --key dev4harmony.key --publisher dev4harmony
openidea-plugin index market/ --publisher dev4harmony --name dev4harmony --key dev4harmony.key
```

插件 id 是 `dev4harmony.harmony`，发布者前缀必须是 `dev4harmony`。私钥不入库。

## 已知限制

- 代理不能在插件包内，必须单独安装到 PATH：语言定义的 `command` 不支持包内相对路径。
- 远程项目需要在对端机器同样执行 `npm run setup`。
- macOS 上从访达启动的 IDE 可能读不到终端 PATH，可在语言服务器设置里指定绝对路径。
