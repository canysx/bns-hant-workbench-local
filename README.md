# 剑灵韩服繁中汉化工作台 · 本地版

双击 exe（Windows）或 .app（macOS）即用的本地汉化工作台：上传上版中文汉化（供体）与韩服官方韩文原版（底板），按 alias 沿用现有中译，新增/变化的条目用 DeepSeek 翻译或人工逐条翻译，最后导出重新签名的新版 `local64.dat`。

## 与原仓库的区别

| | 原仓库 `OWNER/localization-data` | 本仓库（本地版） |
|---|---|---|
| 定位 | 汉化工作台 + 版本备份（`versions/`） | 只做工作台，**不带 `versions/` 里的 .dat 文件**（约 155 MB），仓库轻量 |
| 启动 | 双击启动器只能离线用，无 AI；要用 AI 须手动设环境变量 + `npm run build` + `npm run dev` | Windows 双击 exe、macOS 双击 .app，自动起服务并打开浏览器，**AI 直接可用**。工作台本体相同，**只是启动器不同**（Windows 是 C# exe，macOS 是 .app + .command，见 `launcher/` 与 `launcher-mac/`） |
| DeepSeek 密钥 | 只能走环境变量 `DEEPSEEK_API_KEY` | **页面里直接输入**（见下），不用改环境变量、不用重启 |
| 模型 | 写死 `deepseek-flash`（该名字在 DeepSeek 公开模型里查不到） | 默认 `deepseek-chat`，可选 `deepseek-reasoner`；`deepseek-flash` 已移除 |
| GitHub 版本备份 | 上传到原仓库 `versions/` | 不变：仍上传到原仓库 `OWNER/localization-data` 的 `versions/`（本仓库只是工具，不存版本） |

来源：原仓库 `main` 分支 HEAD `468d02b6…` 的工作台代码；改动见“本地版改动”一节。

## Windows 使用步骤

1. 到本仓库右侧 **Releases** 下载 `BNS-Workbench-Local-Windows.zip`（没有 Release 时，去 **Actions → Build Windows exe** 下载同名构建产物）。
2. **完整解压**到一个文件夹（不要直接在压缩包里打开）。
3. 双击 `BNS-Workbench-Local.exe`。
4. 浏览器自动打开 `http://127.0.0.1:8765/`。黑窗口不要关——**关闭它即停止服务**。
5. 点“设置 DeepSeek 密钥”，粘贴自己的 key、选模型，点“保存并检查”。
6. 选供体与底板两个 `local64.dat` → 开始比对 → 翻译（AI 翻译 / 人工 / 导入 JSON）→ 生成汉化包下载。

压缩包已自带 `node.exe`，**不需要另装 Node.js，也不需要装 .NET 运行时**（exe 是 .NET 8 自包含单文件）。如果启动器报“找不到 Node.js”，说明压缩包不完整，请重新下载完整压缩包，或自行安装 Node.js 20+（https://nodejs.org/en/download）再双击 exe。

## macOS 使用步骤

1. 到本仓库右侧 **Releases** 下载 `BNS-Workbench-Local-macOS.zip`（没有 Release 时，去 **Actions → Build macOS app** 下载同名构建产物）。
2. **完整解压**到一个文件夹（不要直接在压缩包里打开）。
3. 双击 `BNS Workbench Local.app`。终端窗口会打开，浏览器自动打开 `http://127.0.0.1:8765/`。终端窗口不要关——**关闭它即停止服务**（与 Windows 版的黑窗口完全对应）。
4. 点“设置 DeepSeek 密钥”，粘贴自己的 key、选模型，点“保存并检查”。
5. 选供体与底板两个 `local64.dat` → 开始比对 → 翻译（AI 翻译 / 人工 / 导入 JSON）→ 生成汉化包下载。

首次双击 `.app` 会被 Gatekeeper 拦截（“无法验证开发者”），这是未签名应用的正常现象，不是报毒：右键 → 打开，再点“打开”即可，之后双击就不再问。如果 `.app` 打不开，也可以直接双击同目录的 `BNS-Workbench-Local.command`（同一份启动逻辑的 fallback）。

压缩包已自带 `node`（Apple Silicon 版），**Apple Silicon Mac 不需要另装 Node.js**。**Intel Mac 上自带的 node 跑不了**，请自行安装 Node.js 20+（https://nodejs.org/en/download），启动器会自动用系统 PATH 里的 node。如果启动器报“找不到 Node.js”，说明压缩包不完整或未装 Node，请按上面两种办法处理。

## DeepSeek 密钥怎么存放

- **只放页面内存**：粘贴后只存在当前浏览器页面里，刷新或关闭页面就丢了，不会保存到任务、备份、仓库或任何文件。
- 每次翻译时随请求头 `X-DeepSeek-Key` 发给本机服务，服务端用完即弃、不保存；不输 key 时仍可用服务端环境变量里的 key（页面输入的优先）。
- 界面上只显示 key 的末 4 位，绝不回显全串；“清除密钥”一点即清。
- 费用：用的是你自己的 DeepSeek 账号，按量计费；只发送待译韩文片段、条目标识与旧译参考，不上传完整游戏文件。

## 本地版改动（相对原仓库）

- `workbench/server/ai.js`：模型默认 `deepseek-chat`，allowlist 仅 `deepseek-chat` / `deepseek-reasoner`；`handleAI` 优先用请求头 `X-DeepSeek-Key`，没有再用环境变量，格式不对返回 400；`/api/ai/status` 支持带请求头查询。
- `workbench/public/ai-client.js`：key 与模型只放模块内存（`setApiKey` / `clearApiKey`，不导出 key 本身）；`translateBatch` 有 key 时附加请求头，请求体带 `model`。
- `workbench/public/index.html` / `app.js`：新增 `#deepseek-modal` 弹窗（复用 GitHub 授权弹窗的样式与文案口径）与“设置 DeepSeek 密钥”按钮；状态行会显示已设置 key 的末 4 位与当前模型；使用说明里“DeepSeek Flash”与“服务端保管 API 密钥”的说法已按新口径改掉。
- `workbench/tests/ai.mjs`：新增请求头优先、格式错误 400、模型 allowlist、status 带请求头、前端带请求头等用例；`deepseek-flash` 的旧断言已同步改掉。
- 新增 `launcher/`：Windows exe 启动器（C#/.NET 8，见 `launcher/README.md`）与 `.github/workflows/build-windows.yml`（Actions 在 `windows-latest` 上编译 exe、跑 `npm test` + `npm run build`、打包带 `node.exe` 的压缩包、打 tag 后发 Release）。
- 新增 `launcher-mac/`：Mac 启动器（核心逻辑只有 `BNS-Workbench-Local.command` 这一份 POSIX sh 源码；`build-app.sh` 由它生成 `.app` 壳，见 `launcher-mac/README.md`）与 `.github/workflows/build-macos.yml`（Actions 在 `macos-latest` 上跑 `npm test` + `npm run build`、生成 .app、打包带 `node` 的压缩包、打 tag 后发 Release，与 Windows 的 Release 共用同一个 `v*` tag、各自追加自己的 zip）。

## 已知限制

- **离线双击版无 AI 的旧限制，已由本版解决**：本版 exe 起的是 Node 预览服务（`workbench/scripts/preview.mjs`），不是原来那个纯静态的 PowerShell/Python 启动器，所以 AI 接口是通的。根目录的 `START-*.cmd/.sh` 仍保留作参考，但它们还是离线版、没有 AI。
- **模型名问题已按方案处理**：`deepseek-flash` 已移除，默认 `deepseek-chat`。但注意：这次只用 mock 与一个无效 key 做了接口连通性验证（返回 401，证明请求头路径真的走到了 DeepSeek），**尚未用真实有效 key 跑过一次完整翻译**，首次使用请先拿 1–2 条试译，确认能出建议再批量跑。
- **签名不是信任背书**：DAT 的 AES 密钥与 RSA 签名参数都以明文写在仓库里（原仓库就是如此，打通客户端格式所必需），任何人都能重打包出“合法”签名。签名只保证文件按客户端认的格式封好了，不能证明来源；可信的是输入文件的 SHA-256 与改动清单。
- **Mac 版说明**：Mac 版与 Windows 版只是启动器不同，工作台本体、翻译逻辑、密钥存放口径完全相同。Mac 的 `.app` 未签名，首次打开需右键 → 打开（见上）；压缩包自带的 `node` 是 Apple Silicon 版，Intel Mac 需自装 Node.js 20+。Mac 上服务的控制台是终端窗口（关闭即停服务），不是 .app 本身——.app 只是用终端打开启动脚本的薄壳。
- 服务只绑 `127.0.0.1:8765`，不提供局域网访问；不要用 `--host 0.0.0.0` 之类的方式把它暴露出去。
- 任务与文件保存在浏览器 IndexedDB 里，清浏览器数据前请先用“备份任务”下载 ZIP。

## 开发者（源码使用）

需要 Node.js 20+，无外部 npm 依赖：

```sh
cd workbench
npm test        # 回归测试全部通过方可提交
npm run build   # 生成 dist/ 与 dist/server/index.js
npm run dev     # 本地预览服务 http://127.0.0.1:8765/
```

exe 本地构建见 `launcher/README.md`（需要 .NET 8 SDK；没有时直接推 main，让 Actions 构建）。Mac 的 .app 本地生成见 `launcher-mac/README.md`（`sh launcher-mac/build-app.sh`，不需要 Xcode；没有 Mac 时直接推 main，让 Actions 构建）。
