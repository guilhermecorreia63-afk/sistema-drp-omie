import subprocess, json

cmd = 'Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match "DRP_JT_Agent_Dedicated" } | Select-Object ProcessId, CommandLine | ConvertTo-Json'
out = subprocess.check_output(['powershell', '-Command', cmd])
if out.strip():
    data = json.loads(out)
    if isinstance(data, dict): data = [data]
    print(f"Total Chrome do perfil dedicado encontrados: {len(data)}")
    for p in data:
        pid = p.get('ProcessId')
        print("Finalizando Chrome PID:", pid)
        subprocess.run(['taskkill', '/F', '/PID', str(pid)])
else:
    print("Nenhum Chrome com DRP_JT_Agent_Dedicated ativo.")
