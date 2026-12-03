# Two game copies on one PC: a host and a client that joins it. Windows PowerShell 5.1 or later.
# Load it fresh in every call (an agent's shell may not keep functions between calls), for example:
#   powershell -NoProfile -ExecutionPolicy Bypass -Command ". '<test folder>\TestBoard\two-players.ps1'; Start-TwoPlayers -Project '<project folder>\<project>.uproject' -LogDir '<test folder>\TestBoard\logs' -PidFile '<test folder>\TestBoard\pids.txt' -Keep"
# -ExecutionPolicy Bypass applies to that one PowerShell process only; never change the machine's policy.
# It closes only game copies it started itself (their command line has -game), never the editor.

function Stop-GameCopies {
  param([Parameter(Mandatory)][string]$PidFile)
  if (-not (Test-Path $PidFile)) { return }
  foreach ($line in Get-Content $PidFile) {
    if ($line -notmatch '^game-\w+ (\d+)$') { continue }
    $id = [int]$Matches[1]
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction SilentlyContinue
    if ($p -and $p.CommandLine -match ' -game\b') {
      Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
      for ($i = 0; $i -lt 30 -and (Get-Process -Id $id -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
      Write-Host "Closed $line"
    }
  }
  $rest = @(Get-Content $PidFile | Where-Object { $_ -notmatch '^game-' })
  Set-Content -Path $PidFile -Value $rest
}

function Start-TwoPlayers {
  param(
    [Parameter(Mandatory)][string]$Project,   # full path to the .uproject
    [Parameter(Mandatory)][string]$LogDir,    # folder for the logs; each run gets new file names
    [string]$PidFile = (Join-Path $LogDir 'pids.txt'),
    [string]$Engine = '',                     # engine folder, only if the search below fails
    [string]$Map = '/Game/FirstPerson/Lvl_FirstPerson',
    [int]$TimeoutSec = 120,                   # per wait: host listening, then client joined
    [switch]$Keep                             # leave both copies open after a PASS
  )
  # 1. Find the engine: the Launcher's install list, then its default folder.
  if (-not $Engine) {
    $assoc = (Get-Content -Raw $Project | ConvertFrom-Json).EngineAssociation
    $dat = 'C:\ProgramData\Epic\UnrealEngineLauncher\LauncherInstalled.dat'
    if (Test-Path $dat) {
      $hit = (Get-Content -Raw $dat | ConvertFrom-Json).InstallationList |
        Where-Object { $_.AppName -eq "UE_$assoc" } | Select-Object -First 1
      if ($hit) { $Engine = $hit.InstallLocation }
    }
    if (-not $Engine) { $Engine = "C:\Program Files\Epic Games\UE_$assoc" }
  }
  $exe = Join-Path $Engine 'Engine\Binaries\Win64\UnrealEditor.exe'
  if (-not (Test-Path $exe)) { throw "UnrealEditor.exe not found under '$Engine'. Ask the person where the engine is installed, then add -Engine '<engine folder>'." }

  # 2. Close copies left from an earlier run, and use new log names so old lines can't count.
  Stop-GameCopies -PidFile $PidFile
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $hostLog = Join-Path $LogDir "host-$stamp.log"
  $clientLog = Join-Path $LogDir "client-$stamp.log"
  $readLog = {
    param($path)
    if (-not (Test-Path $path)) { return '' }
    try {
      $fs = [IO.File]::Open($path, 'Open', 'Read', 'ReadWrite')
      $sr = New-Object IO.StreamReader($fs); $text = $sr.ReadToEnd(); $sr.Close(); return $text
    } catch { return '' }
  }

  $result = 'FAIL'; $why = ''; $proof = ''; $hp = $null; $cp = $null
  try {
    # 3. Host first; wait until it is listening.
    $hp = Start-Process $exe -PassThru -ArgumentList "`"$Project`" ${Map}?listen -game -windowed -ResX=800 -ResY=450 -WinX=0 -WinY=40 -ABSLOG=`"$hostLog`""
    Add-Content -Path $PidFile -Value "game-host $($hp.Id)"
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((& $readLog $hostLog) -notmatch 'IpNetDriver listening on port') {
      if ($hp.HasExited) { throw 'The host copy closed before it was listening.' }
      if ((Get-Date) -gt $deadline) { throw "The host was not listening after $TimeoutSec s. Look for a Windows Firewall prompt: the person answers it." }
      Start-Sleep -Seconds 2
    }
    # 4. Then the client; wait for both proof lines.
    $cp = Start-Process $exe -PassThru -ArgumentList "`"$Project`" 127.0.0.1 -game -windowed -ResX=800 -ResY=450 -WinX=820 -WinY=40 -ABSLOG=`"$clientLog`""
    Add-Content -Path $PidFile -Value "game-client $($cp.Id)"
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ($true) {
      $joined = [regex]::Match((& $readLog $hostLog), 'Join succeeded: [^\r\n]+')
      $welcomed = (& $readLog $clientLog) -match 'Welcomed by server'
      if ($joined.Success -and $welcomed) {
        $result = 'PASS'; $proof = 'host: Join succeeded: <name> | client: Welcomed by server'; break
      }
      if ($hp.HasExited -or $cp.HasExited) { throw 'A game copy closed before both proof lines appeared.' }
      if ((Get-Date) -gt $deadline) { throw "No join after $TimeoutSec s (host line found: $($joined.Success), client line found: $welcomed)." }
      Start-Sleep -Seconds 2
    }
  } catch {
    $why = $_.Exception.Message
  } finally {
    if ($result -ne 'PASS' -or -not $Keep) { Stop-GameCopies -PidFile $PidFile }
  }
  Write-Host "$result $proof $why"
  [pscustomobject]@{ Result = $result; Proof = $proof; Why = $why; HostLog = $hostLog; ClientLog = $clientLog; Kept = ($result -eq 'PASS' -and $Keep) }
}
