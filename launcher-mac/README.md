# Mac 启动器（launcher-mac/）

与 Windows 版 `launcher/`（C# exe）对应的 Mac 启动器。工作台本体相同，**只是启动器不同**：双击后自动在本机起 Node 预览服务并用默认浏览器打开 `http://127.0.0.1:8765/`。

## 文件

| 文件 | 说明 |
|---|---|
| `BNS-Workbench-Local.command` | **核心启动逻辑，唯一一份源码**。POSIX sh，可双击、可直接在终端运行 |
| `build-app.sh` | 生成 `.app` 壳的脚本：`sh launcher-mac/build-app.sh [输出目录]`，默认输出到仓库根的 `build-macos/` |
| `README.md` | 本文件 |

`.app` 壳本身不进仓库——它由 `build-app.sh` 生成（纯目录结构 + `Info.plist`，不需要 Xcode）。生成结果：

```
BNS Workbench Local.app/
  Contents/Info.plist
  Contents/MacOS/BNS Workbench Local        （薄壳：用终端打开核心脚本）
  Contents/Resources/BNS-Workbench-Local.command （核心脚本的副本）
```

## 它做什么、不做什么

- 做：找 Node → 起 `workbench/scripts/preview.mjs`（Node 预览服务）→ 等 `http://127.0.0.1:8765/api/ai/status` 就绪 → 用默认浏览器打开 `http://127.0.0.1:8765/` → 关闭终端窗口 / Ctrl+C 时停掉 Node 子进程。
- 不做：不重写翻译逻辑。DAT 解包、比对、翻译规范、DeepSeek 调用全部仍在 `workbench/server/ai.js`（经 `npm run build` 打进 `workbench/dist/server/index.js`）里；启动器只负责“把服务跑起来并打开浏览器”。

## 为什么是 .command + .app，而不是 Electron / Swift / AppleScript

- **用户要的是“双击打开浏览器”**，不是内嵌一个 Chromium。Electron 会把浏览器嵌进去、体积上百 MB，违背轻量要求。
- **Swift / AppleScript 要重写一套启动逻辑**，与 Windows 版、与 `.command` 各一份源码，三处容易漂移。现在逻辑只有 `.command` 这一份：`.app` 只是薄壳，独立 `.command` 是同一份文件的 fallback。
- **为什么 .app 里不直接跑 node**：macOS 双击 .app 时不会给它开终端窗口，用户看不到输出、也找不到“关闭即停服务”的地方。所以 .app 薄壳的做法是让终端打开核心脚本——**终端窗口就是服务的控制台**，与 Windows 版的黑窗口完全对应：关闭窗口即停止服务。

## Node 从哪来

优先级（与 Windows 版一致）：

1. 压缩包自带的 `node`（与启动器同目录，macOS 上叫 `node`，不是 `node.exe`；GitHub Actions 从 `setup-node` 装好的 Node 复制而来）；
2. 压缩包里 `node/bin/node` 的布局（备用）；
3. 系统 PATH 里的 `node`。

三者都没有、或版本低于 20 时，启动器**明确报错退出**（终端里红字提示 + Node 下载链接 https://nodejs.org/en/download），不会静默失败、不会偷换端口。

注意：Actions 在 `macos-latest`（Apple Silicon）上构建，自带的 `node` 是 arm64 版。**Intel Mac 上自带的 node 跑不了**，请用上面第 3 条：自己装 Node.js 20+（https://nodejs.org/en/download），装好后双击启动器即可，启动器会自动用 PATH 里的 node。

## 行为细节

- 端口固定 8765（与原工作台一致），只绑 `127.0.0.1`，不提供局域网访问。
- 若 8765 已有工作台在运行，直接打开浏览器，不再起第二个服务。
- 若 `workbench/dist/server/index.js` 缺失且有构建脚本，会先自动跑一次 `node scripts/build.mjs`；仍缺失则报错。
- 环境变量 `DEEPSEEK_API_KEY` 如已设置会被透传给 Node 服务；未设置也不影响启动，key 可以在页面里输入（优先于环境变量）。
- 与 Windows 版的区别：Windows 版是黑窗口（console exe），Mac 版是终端窗口；关闭方式相同（关窗口 / Ctrl+C 即停服务）。Mac 版没有“按任意键退出”的等待——失败时脚本会在终端里停住等你按 Enter，成功启动后终端窗口保持打开、守住 Node 进程。

## 首次打开被拦截怎么办

`.app` 与 `.command` 都未签名，首次双击会被 Gatekeeper 拦截（“无法验证开发者”），这是未签名应用的正常现象，不是报毒；与 Windows 未签名 exe 被 SmartScreen 拦截是同一回事。做法：

- `.app`：在 Finder 里**右键 → 打开**，再点“打开”即可；之后双击就不再问。
- `.command`：同样右键 → 打开；或在终端里 `chmod +x` 后直接运行。

如果公司电脑有额外的应用控制策略拦截，自行按官方渠道重下仍被拦时，先确认策略本身（与 7paws 那次被 Windows 应用控制策略拦下是同一类问题）。

## 本地生成 .app（需要一台 Mac，或 CI 的 macos-latest）

```sh
sh launcher-mac/build-app.sh            # 输出到 build-macos/BNS Workbench Local.app
sh launcher-mac/build-app.sh /tmp/test  # 指定输出目录
```

生成后核对：`Contents/Info.plist` 可用 `plutil --lint` 校验，`Contents/MacOS/BNS Workbench Local` 与 `Contents/Resources/BNS-Workbench-Local.command` 均有可执行权限。
