#!/bin/sh
# 生成 Mac 启动器 .app 壳。
#
# 用法：sh launcher-mac/build-app.sh [输出目录]
#   默认输出到 <仓库根>/build-macos，生成：
#     build-macos/BNS Workbench Local.app/
#       Contents/Info.plist
#       Contents/MacOS/BNS Workbench Local      （薄壳：用终端打开核心启动脚本）
#       Contents/Resources/BNS-Workbench-Local.command （核心启动逻辑，唯一一份源码的副本）
#
# 为什么 .app 里还要再包一份 .command，而不是直接把逻辑写进 MacOS 可执行文件？
#   1. 逻辑只有一份源码（launcher-mac/BNS-Workbench-Local.command），.app 与
#      独立 .command 永远一致，不会漂移；改逻辑只改那一个文件。
#   2. .app 的 MacOS 可执行文件如果直接跑 node，macOS 不会给它开终端窗口，
#      用户看不到输出、也找不到“关闭窗口即停服务”的地方。薄壳的做法是让
#      终端打开核心脚本，终端窗口就是服务的控制台——与 Windows 版的黑窗口
#      对应：关闭窗口即停止服务。
#   3. 不需要 Xcode、不需要签名工具链：纯目录结构 + Info.plist，任何 Mac
#      与 CI 的 macos-latest 上都能生成。
#
# 注意：.app 未签名，首次打开会被 Gatekeeper 拦截（“无法验证开发者”），
# 需右键 → 打开（见 launcher-mac/README.md）。这是未签名应用的正常现象，
# 不是报毒；与 Windows 未签名 exe 被 SmartScreen 拦截是同一回事。
# POSIX sh 编写。
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/launcher-mac/BNS-Workbench-Local.command"
OUT="${1:-$ROOT/build-macos}"
APP="$OUT/BNS Workbench Local.app"

if [ ! -f "$SRC" ]; then
    echo "找不到核心启动脚本：$SRC" >&2
    exit 1
fi

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

cp "$SRC" "$APP/Contents/Resources/BNS-Workbench-Local.command"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>BNS Workbench Local</string>
  <key>CFBundleDisplayName</key>
  <string>BNS Workbench Local</string>
  <key>CFBundleIdentifier</key>
  <string>com.canysx.bns-workbench-local</string>
  <key>CFBundleVersion</key>
  <string>1.0</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleExecutable</key>
  <string>BNS Workbench Local</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>LSMinimumSystemVersion</key>
  <string>11.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
PLIST

# 薄壳：只负责用终端打开核心脚本。注意不设 LSUIElement——我们就是要让
# 终端窗口露出来，它就是服务的控制台（关闭即停服务）。
cat > "$APP/Contents/MacOS/BNS Workbench Local" <<'WRAPPER'
#!/bin/sh
# BNS Workbench Local.app 的入口薄壳：用终端打开核心启动脚本。
# 核心逻辑在 Contents/Resources/BNS-Workbench-Local.command，只有一份源码。
APP_DIR="$(cd "$(dirname "$0")/../.." && pwd -P)"
COMMAND="$APP_DIR/Contents/Resources/BNS-Workbench-Local.command"
if [ ! -f "$COMMAND" ]; then
    osascript -e 'display alert "找不到启动脚本" message "BNS Workbench Local.app 缺少 Contents/Resources/BNS-Workbench-Local.command，请重新下载完整压缩包。"' 2>/dev/null || echo "找不到启动脚本：$COMMAND" >&2
    exit 1
fi
# 已经在终端里被直接运行时（开发调试），直接执行；正常双击 .app 时
# 用终端打开核心脚本，终端窗口就是服务的控制台。
if [ "${TERM_PROGRAM:-}" = "Apple_Terminal" ]; then
    exec "$COMMAND"
else
    open -a Terminal "$COMMAND"
fi
WRAPPER

chmod +x "$APP/Contents/MacOS/BNS Workbench Local"
chmod +x "$APP/Contents/Resources/BNS-Workbench-Local.command"

echo "已生成：$APP"
