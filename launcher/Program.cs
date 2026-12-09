// BNS 汉化工作台 · 本地版启动器
//
// 只做三件事，不重写任何翻译逻辑：
//   1. 找到 Node.js（优先用 Release 压缩包里自带的 node.exe，其次用系统 PATH 里的 node）
//   2. 用 Node 起 workbench 的预览服务（scripts/preview.mjs -> dist/server/index.js，
//      翻译规范、术语、DeepSeek 调用全部仍在 workbench/server/ai.js 里）
//   3. 服务就绪后用默认浏览器打开 http://127.0.0.1:8765/；关闭本窗口（或 Ctrl+C）即停掉 Node 服务。
//
// 找不到 Node / 找不到工作台文件时：明确报错并给出 Node 下载链接，绝不静默失败、
// 不偷换端口、不以后台方式继续跑。
using System.Diagnostics;

namespace BnsWorkbenchLauncher;

internal static class Program
{
    private const string Url = "http://127.0.0.1:8765/";
    private const string StatusUrl = Url + "api/ai/status";
    private const string NodeDownloadUrl = "https://nodejs.org/en/download";
    private const int ReadyTimeoutMs = 20000;

    private static async Task<int> Main()
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        Console.WriteLine("剑灵韩服汉化工作台 · 本地版");
        Console.WriteLine("----------------------------------------");

        string baseDir = AppContext.BaseDirectory;

        // 1. 定位工作台目录：exe 所在目录下的 workbench/（Release 压缩包结构），
        //    或 exe 上一级的 workbench/（从 launcher/bin 调试运行时）。
        string? workbenchDir = FindWorkbenchDir(baseDir);
        if (workbenchDir is null)
        {
            return Fail(
                "找不到工作台文件。",
                "请确认已解压完整压缩包（exe 应与 workbench 文件夹在同一目录），或重新下载 Releases 里的完整压缩包。");
        }

        string previewScript = Path.Combine(workbenchDir, "scripts", "preview.mjs");
        string serverEntry = Path.Combine(workbenchDir, "dist", "server", "index.js");
        if (!File.Exists(previewScript))
            return Fail("找不到工作台启动脚本。", $"缺失：{previewScript}");

        // 2. 定位 Node。
        string? nodeExe = FindNode(baseDir);
        if (nodeExe is null)
        {
            return Fail(
                "找不到 Node.js，无法启动翻译服务。",
                "本启动器需要 Node.js 20 或更新版本来运行工作台服务。请任选其一：\n" +
                "  1. 下载 Releases 里的完整压缩包，里面已自带 node.exe，解压后直接双击 exe 即可；\n" +
                $"  2. 自行安装 Node.js：{NodeDownloadUrl}（装好后重新双击本 exe）。");
        }

        // 3. 若 dist/server/index.js 缺失（源码检出、未构建），有构建脚本时先自动构建一次。
        if (!File.Exists(serverEntry))
        {
            string buildScript = Path.Combine(workbenchDir, "scripts", "build.mjs");
            if (!File.Exists(buildScript))
                return Fail("工作台尚未构建。", $"缺失：{serverEntry}，且无构建脚本。请重新下载 Releases 里的完整压缩包。");
            Console.WriteLine("首次运行：正在构建工作台（npm run build 的等价操作）…");
            if (!RunOnce(nodeExe, $"\"{buildScript}\"", workbenchDir, TimeSpan.FromSeconds(120)))
                return Fail("构建工作台失败。", "请确认 Node.js 可用后重试，或重新下载 Releases 里的完整压缩包。");
            if (!File.Exists(serverEntry))
                return Fail("构建后仍找不到服务入口。", $"缺失：{serverEntry}");
        }

        // 4. 端口已被本工作台占用时：直接打开浏览器，不再起第二个服务。
        using var probe = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
        if (await IsUp(probe))
        {
            Console.WriteLine("检测到 8765 端口已有工作台在运行，直接打开浏览器。");
            OpenBrowser();
            return 0;
        }

        // 5. 起 Node 预览服务（环境变量 DEEPSEEK_API_KEY 如已设置会被原样透传；
        //    未设置也不影响启动，key 可以在页面里输入）。
        Process? node;
        try
        {
            node = Process.Start(new ProcessStartInfo
            {
                FileName = nodeExe,
                Arguments = $"\"{previewScript}\"",
                WorkingDirectory = workbenchDir,
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = false,
            });
        }
        catch (Exception ex)
        {
            return Fail("启动 Node 服务失败。", ex.Message);
        }
        if (node is null)
            return Fail("启动 Node 服务失败。", "Node 进程未能创建。");

        node.OutputDataReceived += (_, e) => { if (e.Data is not null) Console.WriteLine("[node] " + e.Data); };
        node.ErrorDataReceived += (_, e) => { if (e.Data is not null) Console.WriteLine("[node] " + e.Data); };
        node.BeginOutputReadLine();
        node.BeginErrorReadLine();

        var stopping = false;
        void StopNode()
        {
            if (stopping) return;
            stopping = true;
            try
            {
                if (!node.HasExited) node.Kill(entireProcessTree: true);
            }
            catch { /* 进程已退出时忽略 */ }
        }
        Console.CancelKeyPress += (_, e) => { e.Cancel = true; StopNode(); };
        AppDomain.CurrentDomain.ProcessExit += (_, _) => StopNode();

        // 6. 等服务就绪（最多 20 秒），就绪后打开默认浏览器。
        var sw = Stopwatch.StartNew();
        var ready = false;
        while (sw.ElapsedMilliseconds < ReadyTimeoutMs)
        {
            if (node.HasExited) break;
            if (await IsUp(probe)) { ready = true; break; }
            await Task.Delay(250);
        }
        if (!ready)
        {
            StopNode();
            return Fail(
                "服务未能在 20 秒内就绪。",
                node.HasExited
                    ? "Node 服务已退出，请查看上方 [node] 输出，或确认 8765 端口未被其他程序占用。"
                    : "请确认 8765 端口未被其他程序占用后重试。");
        }

        Console.WriteLine($"服务已启动：{Url}");
        Console.WriteLine("浏览器已打开。关闭本窗口或按 Ctrl+C 即可停止服务。");
        OpenBrowser();

        // 7. 守住 Node 子进程：子进程退出则本程序也退出；本窗口关闭则杀掉子进程。
        try
        {
            await node.WaitForExitAsync();
        }
        finally
        {
            StopNode();
        }
        return node.ExitCode;
    }

    private static string? FindWorkbenchDir(string baseDir)
    {
        foreach (var candidate in new[]
        {
            Path.Combine(baseDir, "workbench"),
            Path.Combine(baseDir, "..", "workbench"),
            baseDir,
        })
        {
            var full = Path.GetFullPath(candidate);
            if (File.Exists(Path.Combine(full, "scripts", "preview.mjs"))) return full;
        }
        return null;
    }

    private static string? FindNode(string baseDir)
    {
        // a. Release 压缩包自带的 node.exe（与 exe 同目录）。
        var bundled = Path.Combine(baseDir, "node.exe");
        if (File.Exists(bundled)) return bundled;
        // b. 系统 PATH 里的 node。
        var path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (var dir in path.Split(Path.PathSeparator))
        {
            if (string.IsNullOrWhiteSpace(dir)) continue;
            var candidate = Path.Combine(dir.Trim(), "node.exe");
            if (File.Exists(candidate)) return candidate;
        }
        return null;
    }

    private static bool RunOnce(string nodeExe, string arguments, string workingDir, TimeSpan timeout)
    {
        try
        {
            using var p = Process.Start(new ProcessStartInfo
            {
                FileName = nodeExe,
                Arguments = arguments,
                WorkingDirectory = workingDir,
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            });
            if (p is null) return false;
            p.OutputDataReceived += (_, e) => { if (e.Data is not null) Console.WriteLine("[build] " + e.Data); };
            p.BeginOutputReadLine();
            p.ErrorDataReceived += (_, e) => { if (e.Data is not null) Console.WriteLine("[build] " + e.Data); };
            p.BeginErrorReadLine();
            return p.WaitForExit((int)timeout.TotalMilliseconds) && p.ExitCode == 0;
        }
        catch
        {
            return false;
        }
    }

    private static async Task<bool> IsUp(HttpClient http)
    {
        try
        {
            using var response = await http.GetAsync(StatusUrl);
            return response.IsSuccessStatusCode;
        }
        catch
        {
            return false;
        }
    }

    private static void OpenBrowser()
    {
        try
        {
            Process.Start(new ProcessStartInfo(Url) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            Console.WriteLine($"无法自动打开浏览器：{ex.Message}");
            Console.WriteLine($"请手动在浏览器打开：{Url}");
        }
    }

    private static int Fail(string title, string detail)
    {
        Console.ForegroundColor = ConsoleColor.Red;
        Console.WriteLine();
        Console.WriteLine("启动失败：" + title);
        Console.ResetColor();
        Console.WriteLine(detail);
        Console.WriteLine();
        Console.WriteLine("按任意键退出…");
        try { Console.ReadKey(intercept: true); } catch { }
        return 1;
    }
}
