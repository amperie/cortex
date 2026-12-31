param([ValidateSet('install','start','stop','status','tray','uninstall','unregister-tray')][string]$Action='status')
$ErrorActionPreference='Stop'
$name='Cortex Windows Agent'
if($Action -eq 'install'){
    $node=(Get-Command node.exe).Source
    & $node --input-type=module -e "import {createZstdDecompress} from 'node:zlib'"
    if($LASTEXITCODE){throw 'Install Node.js 22.15 or newer first.'}
    $config=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'worker.json') | ConvertFrom-Json
    $inbox=if($config.inboxRoot){$config.inboxRoot}else{Join-Path $env:USERPROFILE 'Cortex Inbox'}
    New-Item -ItemType Directory -Force -Path $inbox | Out-Null
    $source=Join-Path $PSScriptRoot 'WindowsAgent.cs'
    $icon=Join-Path $PSScriptRoot 'cortex.ico'
    $hostExe=Join-Path $PSScriptRoot ('CortexAgent-'+(Get-FileHash $source).Hash.Substring(0,12)+'-'+(Get-FileHash $icon).Hash.Substring(0,12)+'.exe')
    if (!(Test-Path -LiteralPath $hostExe)) {
        $compiler=Join-Path ([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()) 'csc.exe'
        if (!(Test-Path $compiler)) {$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'}
        & $compiler /nologo /target:winexe "/win32icon:$icon" "/out:$hostExe" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll $source
        if ($LASTEXITCODE) {throw 'Could not build the Windows agent launcher.'}
    }
    $oldTask=Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if ($oldTask) {
        $oldAction=$oldTask.Actions[0]
        $pidFile=Join-Path $oldAction.WorkingDirectory '.agent-status/worker.pid'
        if (Test-Path -LiteralPath $pidFile) {
            $workerId=0
            if ([int]::TryParse((Get-Content -Raw -LiteralPath $pidFile).Trim(),[ref]$workerId) -and $workerId -gt 0) {
                $worker=Get-CimInstance Win32_Process -Filter "ProcessId=$workerId"
                if ($worker -and $worker.Name -eq 'node.exe' -and $worker.CommandLine -match '"src\\worker\.mjs" "worker\.json"$') {
                    $launcher=Get-CimInstance Win32_Process -Filter "ProcessId=$($worker.ParentProcessId)"
                    if ($launcher -and $launcher.ExecutablePath -eq $oldAction.Execute) {
                        & taskkill.exe /PID $workerId /T /F | Out-Null
                        if (Get-Process -Id $workerId -ErrorAction SilentlyContinue) {throw 'The previous Cortex worker is still running.'}
                    }
                }
            }
        }
        Stop-ScheduledTask -TaskName $name
    }
    $taskAction=New-ScheduledTaskAction -Execute $hostExe -WorkingDirectory $PSScriptRoot -Argument ('"{0}"' -f $node)
    $user=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $trigger=@{}
    if($config.startAtLogin -ne $false){$trigger.Trigger=New-ScheduledTaskTrigger -AtLogOn -User $user}
    $settings=New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $name -Action $taskAction @trigger -Settings $settings -User $user -RunLevel Limited -Force | Out-Null
    Start-ScheduledTask -TaskName $name
}elseif($Action -eq 'tray'){
    $task=Get-ScheduledTask -TaskName $name
    if($task.State -ne 'Running'){throw 'Start the agent before opening its tray icon.'}
    Start-Process -FilePath $task.Actions[0].Execute -ArgumentList @('tray',(Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot '.agent-status/host.pid')).Trim()) -WorkingDirectory $PSScriptRoot
}elseif($Action -eq 'unregister-tray'){
    $task=Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if ($task) {
        if ($task.Actions[0].WorkingDirectory -ne $PSScriptRoot) {throw 'Another agent installation owns the scheduled task.'}
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
    }
    return
}elseif($Action -eq 'start'){Start-ScheduledTask -TaskName $name}
elseif($Action -eq 'stop'){Stop-ScheduledTask -TaskName $name}
elseif($Action -eq 'uninstall'){
    Stop-ScheduledTask -TaskName $name
    Unregister-ScheduledTask -TaskName $name -Confirm:$false
    return
}
$task=Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if($task){$task | Select-Object TaskName,State}else{'Cortex Windows Agent is not installed.'}
