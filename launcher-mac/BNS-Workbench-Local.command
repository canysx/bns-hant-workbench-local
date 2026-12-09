#!/bin/sh
# BNS 汉化工作台 · 本地版 Mac 启动器
#
# 双击后只做四件事，不重写任何翻译逻辑：
#   1. 找到 Node.js（优先用 Release 压缩包里自带的 node，其次用系统 PATH 里的 node）
#   2. 用 Node 起 workbench 的预览服务（scripts/preview.mjs -> dist/server/index.js，
#      翻译规范、术语、DeepSeek 调用全部仍在 workbench/server/ai.js 里）
#   3. 服务就绪后用默认浏览器打开 http://127.0.0.1:8765/
#   4. 关闭本终端窗口（或按 Ctrl+C）即停掉 Node 服务。
#
# 找不到 Node / 找不到工作台文件时：明确报错并给出 Node 下载链接，绝不静默失败、
# 不偷换端口、不以后台方式继续跑。
#
# 本文件是唯一一份启动逻辑源码。Mac 的 .app 壳（由 launcher-mac/build-app.sh 生成）
# 只是用终端打开本文件；Release 压缩包里同时附带本文件作 fallback，两者行为一致。
# POSIX sh 编写，可在 macOS /bin/sh 与 Linux bash 下运行。
URL="http://127.0.0.1:8765/"
STATUS_URL="${URL}api/ai/status"
NODE_DOWNLOAD_URL="https://nodejs.org/en/download"
READY_TIMEOUT_SECONDS=20

fail() {
    # $1 标题，$2 说明。红字输出，交互终端下停住等用户按键再退出。
    printf '\033[31m\n启动失败：%s\033[0m\n' "$1"
    printf '%s\n' "$2"
    printf '\n按 Enter 退出…\n'
    if [ -t 0 ]; then
        read -r _unused || true
    fi
    exit 1
}

# ---- 1. 定位压缩包根目录 ----
# 从脚本所在目录向上逐级找，直到找到 workbench/scripts/preview.mjs。
# 覆盖三种布局：
#   Release 压缩包根目录的 .command：脚本目录本身就是根目录；
#   仓库检出：脚本在 launcher-mac/ 下，根目录是上一级；
#   .app 内 Resources 下的副本：根目录是 .app 的上一级。
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd -P)"

find_root() {
    dir="$SCRIPT_DIR"
    i=0
    while [ "$i" -lt 5 ]; do
        if [ -f "$dir/workbench/scripts/preview.mjs" ]; then
            printf '%s' "$dir"
            return 0
        fi
        parent="$(dirname "$dir")"
        if [ "$parent" = "$dir" ]; then
            break
        fi
        dir="$parent"
        i=$((i + 1))
    done
    return 1
}

ROOT="$(find_root)" || ROOT=""
if [ -z "$ROOT" ]; then
    fail "找不到工作台文件。" "在 $SCRIPT_DIR 向上 5 级内都没找到 workbench/scripts/preview.mjs。请确认已解压完整压缩包（启动器应与 workbench 文件夹在同一目录），或重新下载 Releases 里的完整压缩包。"
fi

WORKBENCH_DIR="$ROOT/workbench"
PREVIEW_SCRIPT="$WORKBENCH_DIR/scripts/preview.mjs"
SERVER_ENTRY="$WORKBENCH_DIR/dist/server/index.js"

# ---- 2. 定位 Node ----
find_node() {
    # a. Release 压缩包自带的 node（与启动器同目录，macOS 上叫 node，不是 node.exe）。
    if [ -x "$ROOT/node" ]; then
        printf '%s' "$ROOT/node"
        return 0
    fi
    # b. 压缩包里 node/bin/node 的布局（备用）。
    if [ -x "$ROOT/node/bin/node" ]; then
        printf '%s' "$ROOT/node/bin/node"
        return 0
    fi
    # c. 系统 PATH 里的 node。
    if command -v node >/dev/null 2>&1; then
        command -v node
        return 0
    fi
    return 1
}

NODE="$(find_node)" || NODE=""
if [ -z "$NODE" ]; then
    fail "找不到 Node.js，无法启动翻译服务。" "本启动器需要 Node.js 20 或更新版本来运行工作台服务。请任选其一：
  1. 下载 Releases 里的完整压缩包，里面已自带 node，解压后直接双击启动器即可；
  2. 自行安装 Node.js：$NODE_DOWNLOAD_URL（装好后重新双击启动器）。"
fi

NODE_MAJOR="$("$NODE" --version 2>/dev/null | sed 's/^v\([0-9]*\)\..*/\1/')"
# shellcheck disable=SC2015
if [ -n "$NODE_MAJOR" ]; then
    if [ "$NODE_MAJOR" -lt 20 ] 2>/dev/null; then
        fail "Node.js 版本过低（v$NODE_MAJOR）。" "本工作台需要 Node.js 20 或更新版本。请到 $NODE_DOWNLOAD_URL 升级后重试。"
    fi
fi

# ---- 3. 若 dist/server/index.js 缺失（源码检出、未构建），先自动构建一次 ----
if [ ! -f "$SERVER_ENTRY" ]; then
    BUILD_SCRIPT="$WORKBENCH_DIR/scripts/build.mjs"
    if [ ! -f "$BUILD_SCRIPT" ]; then
        fail "工作台尚未构建。" "缺失：$SERVER_ENTRY，且无构建脚本。请重新下载 Releases 里的完整压缩包。"
    fi
    printf '首次运行：正在构建工作台（npm run build 的等价操作）…\n'
    if ! (cd "$WORKBENCH_DIR" && "$NODE" "$BUILD_SCRIPT"); then
        fail "构建工作台失败。" "请确认 Node.js 可用后重试，或重新下载 Releases 里的完整压缩包。"
    fi
    if [ ! -f "$SERVER_ENTRY" ]; then
        fail "构建后仍找不到服务入口。" "缺失：$SERVER_ENTRY"
    fi
fi

# ---- 4. 端口已被本工作台占用时：直接打开浏览器，不再起第二个服务 ----
is_up() {
    if command -v curl >/dev/null 2>&1; then
        curl -fsS --max-time 2 "$STATUS_URL" >/dev/null 2>&1
    else
        return 1
    fi
}

open_browser() {
    if [ -n "${BNS_NO_BROWSER:-}" ]; then
        printf '（已跳过自动打开浏览器：%s）\n' "$URL"
        return 0
    fi
    if command -v open >/dev/null 2>&1; then
        open "$URL" || printf '无法自动打开浏览器，请手动打开：%s\n' "$URL"
    elif command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$URL" || printf '无法自动打开浏览器，请手动打开：%s\n' "$URL"
    else
        printf '请手动在浏览器打开：%s\n' "$URL"
    fi
}

if is_up; then
    printf '检测到 8765 端口已有工作台在运行，直接打开浏览器。\n'
    open_browser
    exit 0
fi

# ---- 5. 起 Node 预览服务 ----
printf '剑灵韩服汉化工作台 · 本地版\n'
printf -- '----------------------------------------\n'
printf '正在启动服务…\n'

# 环境变量 DEEPSEEK_API_KEY 如已设置会被原样透传；未设置也不影响启动，
# key 可以在页面里输入（优先于环境变量）。
# 用 exec 让子 shell 直接变成 node 进程本身，这样 $! 就是 node 的 PID，
# trap 里 kill 的才是 node，而不是一个空壳 shell。
(cd "$WORKBENCH_DIR" && exec "$NODE" "$PREVIEW_SCRIPT") &
NODE_PID=$!

cleanup() {
    if [ -n "${NODE_PID:-}" ] && kill -0 "$NODE_PID" 2>/dev/null; then
        kill "$NODE_PID" 2>/dev/null || true
        wait "$NODE_PID" 2>/dev/null || true
    fi
}
trap cleanup EXIT INT TERM HUP

# ---- 6. 等服务就绪（最多 20 秒），就绪后打开默认浏览器 ----
ELAPSED=0
READY=0
while [ "$ELAPSED" -lt $((READY_TIMEOUT_SECONDS * 4)) ]; do
    if ! kill -0 "$NODE_PID" 2>/dev/null; then
        break
    fi
    if is_up; then
        READY=1
        break
    fi
    sleep 0.25
    ELAPSED=$((ELAPSED + 1))
done

if [ "$READY" -ne 1 ]; then
    if ! kill -0 "$NODE_PID" 2>/dev/null; then
        fail "服务未能启动。" "Node 服务已退出。请确认 8765 端口未被其他程序占用后重试，或重新下载 Releases 里的完整压缩包。"
    fi
    fail "服务未能在 20 秒内就绪。" "请确认 8765 端口未被其他程序占用后重试。"
fi

printf '服务已启动：%s\n' "$URL"
printf '浏览器已打开。关闭本窗口或按 Ctrl+C 即可停止服务。\n'
open_browser

# ---- 7. 守住 Node 子进程：子进程退出则本脚本也退出；本窗口关闭则杀掉子进程 ----
wait "$NODE_PID" 2>/dev/null
NODE_EXIT=$?
trap - EXIT INT TERM HUP
exit "$NODE_EXIT"
