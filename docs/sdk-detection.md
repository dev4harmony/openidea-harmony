# SDK 路径解析规则

> 运行期实现：`proxy/`（`arkts-lsp-proxy`）。语言定义的 `command` 指向该代理，代理在 LSP
> `initialize` 时探测 SDK 并注入 `initializationOptions.ets`，插件里不写死路径。
> 测试脚本直接引用 `proxy/lib/detect.mjs`，与运行期规则完全一致。

ArkTS 语言服务器（`@arkts/language-server`）启动时必须拿到 HarmonyOS SDK 路径，
且 `sdkPath` 必须直接包含：

```text
<SDK>/ets/build-tools/ets-loader/tsconfig.json
```

## 1. 环境变量优先级

| 顺序 | 变量 | 含义 |
|---|---|---|
| 1 | `DEVECO_CLI_STUDIO_PATH` | DevEco Studio 安装目录或 SDK 根目录 |
| 2 | `DEVECO_CLI_CLT_PATH` | Command Line Tools 安装目录或 SDK 根目录 |
| 3 | `DEVECO_HOME` | DevEco 安装/工作目录 |
| 4 | `DEVECO_PATH` | 通用 DevEco/SDK 路径 |
| 5 | Auto_Detect | 按当前平台探测常见安装位置 |

每个变量的值按以下候选依次判断，第一个满足标记文件检查的目录生效：

1. 值本身；
2. `<值>/sdk/default/openharmony`；
3. `<值>/sdk/default`；
4. `<值>/sdk`；
5. `<值>/default/openharmony`；
6. `<值>/default`；
7. `<值>/openharmony`；
8. macOS：`<值>/Contents/sdk/default/openharmony`、`<值>/Contents/sdk/default`。

若值指向某个版本目录的父目录（例如 `~/Library/OpenHarmony/Sdk`），则按版本号从高到低
检查每个子目录。

## 2. 平台自动探测

按列出的顺序选择第一个满足标记文件检查的目录。

### macOS

1. `~/Library/OpenHarmony/Sdk/<version>`
2. `~/Library/Huawei/Sdk/<version>`
3. `/Applications/DevEco-Studio.app/Contents/sdk/default/openharmony`
4. `/Applications/DevEco-Studio.app/Contents/sdk/default`

DevEco 自带 SDK 排在后面：它的目录名是 `openharmony`，会让语言服务器进入 kit 重写分支，
导致 `@kit.*` 无法跳转定义。

### Windows

1. `%ProgramFiles%\Huawei\DevEco Studio\sdk\default\openharmony`
2. `%ProgramFiles%\Huawei\DevEco Studio\sdk`
3. `%ProgramFiles(x86)%\Huawei\DevEco Studio\sdk`
4. `%LOCALAPPDATA%\OpenHarmony\Sdk\<version>`
5. `%LOCALAPPDATA%\Huawei\Sdk\<version>`

### Linux

1. `/opt/deveco-studio/sdk/default/openharmony`
2. `/opt/huawei/deveco-studio/sdk/default/openharmony`
3. `~/OpenHarmony/Sdk/<version>`
4. `~/Huawei/Sdk/<version>`

## 3. HMS 路径

`sdkPath` 指向 DevEco 的 `sdk/default/openharmony` 时，HMS 路径取同级的 `sdk/default/hms`；
其他布局下若找不到合法目录，则不传 `hmsPath`（该选项可选，只影响 HMS 套件的类型解析）。

## 4. 实现位置

- 运行期：`proxy/`（由语言定义的 `language-servers.command` 启动）。
- 测试与排查：`tests/` 直接引用 `proxy/lib/detect.mjs`；`arkts-lsp-proxy --print-sdk` 查看结果。

## 5. 覆盖与失败行为

- 用户已提供 `sdkPath`（IDE 语言服务器设置或语言定义）时，代理不覆盖，只补缺失的键。
- 解析不到 SDK：代理用 JSON-RPC error 回复 `initialize`，提示文本包含已尝试的变量名与平台探测位置。
- 解析到目录但缺少 `ets-loader/tsconfig.json`：视为无效，继续尝试下一个候选。
- 远程项目：代理需要在远端机器同样安装并位于 PATH；远端按自己的环境探测。
