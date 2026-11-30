import subprocess, json

cmd = 'Get-NetTCPConnection -LocalPort 8899 -ErrorAction SilentlyContinue | Select-Object OwningProcess | ConvertTo-Json'
out = subprocess.check_output(['powershell', '-Command', cmd])
if out.strip():
    data = json.loads(out)
    print("Port 8899 owned by PID:", data)
else:
    print("Port 8899 not listening")

cmd_all = 'Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "python.exe" } | Select-Object ProcessId, CommandLine | ConvertTo-Json'
out_all = subprocess.check_output(['powershell', '-Command', cmd_all])
for p in json.loads(out_all):
    print("PYTHON PID:", p.get("ProcessId"), "CMD:", p.get("CommandLine"))
