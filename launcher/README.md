# 启动器（launcher/）

Windows exe 启动器，源码为 C#（.NET 8 控制台程序），只有一个 `Program.cs`。

## 它做什么、不做什么

- 做：找 Node → 起 `workbench/scripts/preview.mjs`（Node 预览服务）→ 等 `http://127.0.0.1:8765/api/ai/status` 就绪 → 用默认浏览器打开 `http://127.0.0.1:8765/` → 关闭窗口 / Ctrl+C 时杀掉 Node 子进程。
- 不做：不重写翻译逻辑。DAT 解包、比对、翻译规范、DeepSeek 调用全部仍在 `workbench/server/ai.js`（经 `npm run build` 打进 `workbench/dist/server/index.js`）里；启动器只负责“把服务跑起来并打开浏览器”。

## 为什么选 C#/.NET 自包含，而不是 Electron / Go / Python

- **用户要的是“exe 打开浏览器”**，不是内嵌一个 Chromium。Electron 会把浏览器嵌进去、体积上百 MB，违背需求。
- **Go 要重写 `/api/ai` 与翻译规范**（提示词、术语、校验）才能去掉 Node 依赖，会造成两套规范互相漂移；C# 启动器直接复用现有 Node 服务，规范只有一份。
- **Python / PowerShell 不是 exe**，仓库里已有的 `START-Windows.cmd` 已是这个形态，且只能起静态页、没有 AI 接口。
- .NET 8 自包含单文件发布后，用户 Windows 上**不需要另装 .NET 运行时**；Node 则由 Release 压缩包自带 `node.exe`（见下），用户也不需要另装 Node。

## Node 从哪来

优先级：

1. exe 同目录的 `node.exe`（Release 压缩包自带，GitHub Actions 从 `setup-node` 装好的 Node 复制而来）；
2. 系统 PATH 里的 `node`。

两者都没有时，启动器**明确报错退出**（红字提示 + Node 下载链接 https://nodejs.org/en/download），不会静默失败、不会偷换端口。

## 本地构建（需要 .NET 8 SDK，本机 Linux 无 dotnet 时跳过，交由 Actions 构建）

```sh
dotnet publish launcher/BnsWorkbenchLauncher.csproj -c Release -r win-x64 --self-contained true
```

产物在 `launcher/bin/Release/net8.0/win-x64/publish/BNS-Workbench-Local.exe`。

## 行为细节

- 端口固定 8765（与原工作台一致），只绑 `127.0.0.1`，不提供局域网访问。
- 若 8765 已有工作台在运行，直接打开浏览器，不再起第二个服务。
- 若 `workbench/dist/server/index.js` 缺失且有构建脚本，会先自动跑一次 `node scripts/build.mjs`；仍缺失则报错。
- 环境变量 `DEEPSEEK_API_KEY` 如已设置会被透传给 Node 服务；未设置也不影响启动，key 可以在页面里输入（优先于环境变量）。
