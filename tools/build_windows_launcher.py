from pathlib import Path
root = Path(__file__).resolve().parents[1]
source = (root / 'tools/windows-server.ps1').read_text()
lines = []
for line in source.splitlines():
    line = line.strip()
    if line:
        lines.append(line if line.endswith(('{', ';')) else line + ';')
inline = ' '.join(lines)
assert '"' not in inline and '%' not in inline and len(inline) < 7500
launcher = ('@echo off\r\nsetlocal\r\nset "BNS_WORKBENCH_ROOT=%~dp0workbench\\dist"\r\n'
    'where powershell.exe >nul 2>nul\r\nif errorlevel 1 (\r\n echo Windows PowerShell is required.\r\n pause\r\n exit /b 1\r\n)\r\n'
    'powershell.exe -NoLogo -NoProfile -Command "' + inline + '"\r\n'
    'if errorlevel 1 pause\r\nendlocal\r\n')
(root / 'START-Windows.cmd').write_bytes(launcher.encode('ascii'))
