param([ValidateSet('install','start','stop','status','uninstall')][string]$Action='status')
$ErrorActionPreference='Stop'
$name='Cortex Windows Agent'
if($Action -eq 'install'){
    $node=(Get-Command node.exe).Source
    & $node --input-type=module -e "import {createZstdDecompress} from 'node:zlib'"
    if($LASTEXITCODE){throw 'Install Node.js 22.15 or newer first.'}
    $config=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'worker.json') | ConvertFrom-Json
    $inbox=if($config.inboxRoot){$config.inboxRoot}else{Join-Path $env:USERPROFILE 'Cortex Inbox'}
    New-Item -ItemType Directory -Force -Path $inbox | Out-Null
    $taskAction=New-ScheduledTaskAction -Execute $node -WorkingDirectory $PSScriptRoot -Argument ('"{0}" "{1}"' -f (Join-Path $PSScriptRoot 'src\worker.mjs'),(Join-Path $PSScriptRoot 'worker.json'))
    $user=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $trigger=@{}
    if($config.startAtLogin -ne $false){$trigger.Trigger=New-ScheduledTaskTrigger -AtLogOn -User $user}
    $settings=New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $name -Action $taskAction @trigger -Settings $settings -User $user -RunLevel Limited -Force | Out-Null
    Start-ScheduledTask -TaskName $name
}elseif($Action -eq 'start'){Start-ScheduledTask -TaskName $name}
elseif($Action -eq 'stop'){Stop-ScheduledTask -TaskName $name}
elseif($Action -eq 'uninstall'){
    Stop-ScheduledTask -TaskName $name
    Unregister-ScheduledTask -TaskName $name -Confirm:$false
    return
}
$task=Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if($task){$task | Select-Object TaskName,State}else{'Cortex Windows Agent is not installed.'}
