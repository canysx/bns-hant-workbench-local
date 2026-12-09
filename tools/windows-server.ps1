$ErrorActionPreference = 'Stop'
$workbenchPort = 8765
$workbenchRoot = [IO.Path]::GetFullPath($env:BNS_WORKBENCH_ROOT)
$workbenchPrefix = $workbenchRoot.TrimEnd([char[]]'/\') + [IO.Path]::DirectorySeparatorChar
$workbenchUrl = 'http://127.0.0.1:' + $workbenchPort + '/'
$workbenchMarker = 'bns-hant-local-workbench-v1'
if (-not [IO.File]::Exists([IO.Path]::Combine($workbenchRoot, 'index.html'))) { throw 'Missing workbench files. Extract the complete ZIP first.' }
$workbenchListener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $workbenchPort)
try { $workbenchListener.Start() } catch {
    try {
        $existingWorkbench = Invoke-WebRequest -UseBasicParsing -Uri ($workbenchUrl + '__bns_workbench_status') -TimeoutSec 2
        if ($existingWorkbench.Content.Trim() -eq $workbenchMarker) { Start-Process $workbenchUrl; exit 0 }
    } catch { }
    throw 'Port 8765 is already in use. Close the other program and try again.'
}
Write-Host ('Workbench running: ' + $workbenchUrl) -ForegroundColor Green
Write-Host 'Keep this window open. Close it or press Ctrl+C to stop.'
try {
    Start-Process $workbenchUrl
    while ($true) {
        $workbenchClient = $workbenchListener.AcceptTcpClient()
        try {
            $workbenchClient.ReceiveTimeout = 10000
            $workbenchClient.SendTimeout = 10000
            $workbenchStream = $workbenchClient.GetStream()
            $workbenchReader = [IO.StreamReader]::new($workbenchStream, [Text.Encoding]::ASCII, $false, 1024, $true)
            $workbenchLine = $workbenchReader.ReadLine()
            if (-not $workbenchLine) { continue }
            $workbenchParts = $workbenchLine.Split(' ')
            if ($workbenchParts.Count -lt 2) { continue }
            $workbenchMethod = $workbenchParts[0]
            $workbenchHeaderLines = 0
            while ($true) {
                $workbenchHeader = $workbenchReader.ReadLine()
                if ([string]::IsNullOrEmpty($workbenchHeader)) { break }
                $workbenchHeaderLines++
                if ($workbenchHeaderLines -gt 100) { throw 'Too many headers' }
            }
            $workbenchStatus = '200 OK'
            $workbenchMime = 'text/plain; charset=utf-8'
            [byte[]]$workbenchBody = @()
            if ($workbenchMethod -ne 'GET' -and $workbenchMethod -ne 'HEAD') {
                $workbenchStatus = '405 Method Not Allowed'
            } else {
                $workbenchUri = [Uri]($workbenchUrl.TrimEnd('/') + $workbenchParts[1])
                $workbenchPath = [Uri]::UnescapeDataString($workbenchUri.AbsolutePath)
                if ($workbenchPath -eq '/__bns_workbench_status') {
                    $workbenchBody = [Text.Encoding]::UTF8.GetBytes($workbenchMarker)
                } else {
                    if ($workbenchPath -eq '/') { $workbenchPath = '/index.html' }
                    $workbenchRelative = $workbenchPath.TrimStart([char[]]'/\')
                    $workbenchFile = [IO.Path]::GetFullPath([IO.Path]::Combine($workbenchRoot, $workbenchRelative))
                    if (-not $workbenchFile.StartsWith($workbenchPrefix, [StringComparison]::OrdinalIgnoreCase)) {
                        $workbenchStatus = '403 Forbidden'
                    } elseif (-not [IO.File]::Exists($workbenchFile)) {
                        $workbenchStatus = '404 Not Found'
                    } else {
                        $workbenchBody = [IO.File]::ReadAllBytes($workbenchFile)
                        $workbenchMime = switch ([IO.Path]::GetExtension($workbenchFile).ToLowerInvariant()) {
                            '.html' { 'text/html; charset=utf-8' }
                            '.js' { 'text/javascript; charset=utf-8' }
                            '.css' { 'text/css; charset=utf-8' }
                            '.json' { 'application/json; charset=utf-8' }
                            '.txt' { 'text/plain; charset=utf-8' }
                            default { 'application/octet-stream' }
                        }
                    }
                }
            }
            $workbenchCrlf = [string][char]13 + [char]10
            $workbenchResponse = 'HTTP/1.1 ' + $workbenchStatus + $workbenchCrlf + 'Content-Type: ' + $workbenchMime + $workbenchCrlf + 'Content-Length: ' + $workbenchBody.Length + $workbenchCrlf + 'Cache-Control: no-store' + $workbenchCrlf + 'X-Content-Type-Options: nosniff' + $workbenchCrlf + 'Connection: close' + $workbenchCrlf + $workbenchCrlf
            $workbenchResponseBytes = [Text.Encoding]::ASCII.GetBytes($workbenchResponse)
            $workbenchStream.Write($workbenchResponseBytes, 0, $workbenchResponseBytes.Length)
            if ($workbenchMethod -ne 'HEAD' -and $workbenchBody.Length -gt 0) { $workbenchStream.Write($workbenchBody, 0, $workbenchBody.Length) }
            $workbenchStream.Flush()
        } catch {
            Write-Host 'A browser request ended early; refresh the page if needed.'
        } finally {
            $workbenchClient.Close()
        }
    }
} finally {
    $workbenchListener.Stop()
}
