<#
Print agent of the shop's workshop: prints each new paper of the shop by itself, with no print dialog.

A web page is never allowed to print silently, so the workshop computer runs this small script. Every 10 seconds it
asks the shop's server for the next paper (cutting ticket, address label, box sticker, bill), prints it at actual size
on the right printer with SumatraPDF, and reports back; a paper that fails goes back in the queue (6 tries at most,
then it shows as failed on the print station page). It needs only Windows PowerShell 5.1 (part of Windows) and
SumatraPDF (free, https://www.sumatrapdfreader.org), installed by the owner.

First run: it shows a 6-digit code; the owner types it in the back office (Delivery and prices > Silent printing >
Code shown by the agent). The key it then receives is stored for this Windows user only (DPAPI), never in clear text.
Then pick the label printer (10 x 15) and the office printer (A4) for this computer in the same place.

  print-agent.ps1                      run (pairs first if needed)
  print-agent.ps1 -DryRun              save the PDFs without printing (to try it)
  print-agent.ps1 -Once                print what is waiting, then stop (for a test)
  print-agent.ps1 -Key <key>           use a key made in the back office (Create a key instead), no code to type
  print-agent.ps1 -Unpair              forget the key on this computer

Start at logon (once, in a normal PowerShell window, by the owner):
  schtasks /Create /TN "Atelier print agent" /SC ONLOGON /RL LIMITED /TR "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File D:\Atelier\print-agent.ps1"
#>
param(
  [string]$Server = 'https://linore-demo.abdullahrathore-va.workers.dev',
  [string]$Folder = 'D:\Atelier\print',
  [string]$Sumatra = '',
  [int]$Every = 10,
  [int]$KeepDays = 14,
  [string]$Key = '',
  [switch]$DryRun,
  [switch]$Once,
  [switch]$Unpair
)
$ErrorActionPreference = 'Stop'
$Version = '1.0.0'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Server = $Server.TrimEnd('/')
New-Item -ItemType Directory -Force -Path (Join-Path $Folder 'jobs') | Out-Null
$KeyFile = Join-Path $Folder 'agent-key.txt'
$LogFile = Join-Path $Folder 'agent.log'

function Write-Log([string]$Text) {
  $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Text
  Write-Host $line
  try {
    if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 1MB) { Move-Item -Force $LogFile "$LogFile.old" }
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
  } catch { }
}

# ---------- the key, kept for this Windows user only ----------
function Save-Key([string]$Token) { ConvertTo-SecureString $Token -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -Path $KeyFile -Encoding ASCII }
function Read-Key {
  if (-not (Test-Path $KeyFile)) { return $null }
  try {
    $s = (Get-Content $KeyFile -Raw).Trim() | ConvertTo-SecureString
    return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
  } catch { return $null }
}
if ($Unpair) { Remove-Item -Force -ErrorAction SilentlyContinue $KeyFile; Write-Log 'Key removed from this computer.'; return }
if ($Key) {
  if ($Key.Trim().Length -lt 30) { Write-Log 'This is not a print agent key (it is about 43 characters long).'; exit 2 }
  Save-Key $Key.Trim(); Write-Log 'Key saved for this Windows user.'
}

# ---------- calling the server ----------
function Invoke-Shop([string]$Method, [string]$Path, $Body = $null, [string]$Token = '') {
  $headers = @{}
  if ($Token) { $headers['Authorization'] = "Bearer $Token" }
  $params = @{ Uri = "$Server$Path"; Method = $Method; Headers = $headers; UseBasicParsing = $true; TimeoutSec = 60 }
  if ($null -ne $Body) { $params['Body'] = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Compress -Depth 5)); $params['ContentType'] = 'application/json' }
  try {
    $r = Invoke-WebRequest @params
    $json = $null
    if ($r.Content) { $text = if ($r.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($r.Content) } else { [string]$r.Content }; if ($text.Trim()) { $json = $text | ConvertFrom-Json } }
    return @{ Status = [int]$r.StatusCode; Json = $json }
  } catch [System.Net.WebException] {
    $resp = $_.Exception.Response
    if ($null -eq $resp) { return @{ Status = 0; Json = $null; Error = $_.Exception.Message } }
    return @{ Status = [int]$resp.StatusCode; Json = $null }
  }
}

# ---------- pairing: a code for the owner, then the key ----------
function Start-Pairing {
  $p = Invoke-Shop 'POST' '/api/print/pair' @{}
  if ($p.Status -ne 200) { throw "The server refused to pair (HTTP $($p.Status)). Check the address: $Server" }
  Write-Host ''
  Write-Host '  ================================================================'
  Write-Host ("  Code for the back office:   {0}" -f $p.Json.code)
  Write-Host '  Delivery and prices > Silent printing > Code shown by the agent'
  Write-Host ("  Valid {0} minutes." -f $p.Json.minutes)
  Write-Host '  ================================================================'
  Write-Host ''
  $until = (Get-Date).AddMinutes([int]$p.Json.minutes)
  while ((Get-Date) -lt $until) {
    Start-Sleep -Seconds 3
    $w = Invoke-Shop 'GET' ("/api/print/pair/{0}?s={1}" -f $p.Json.id, [Uri]::EscapeDataString($p.Json.poll))
    if ($w.Status -eq 200 -and $w.Json.token) { Save-Key $w.Json.token; Write-Log 'Paired: this computer now prints the shop''s papers.'; return $w.Json.token }
    if ($w.Status -eq 410 -or $w.Status -eq 404) { break }
  }
  throw 'The code expired before it was typed in the back office. Start the agent again for a new code.'
}

# ---------- printers and SumatraPDF ----------
function Get-PrinterNames {
  try { return @(Get-Printer | Select-Object -ExpandProperty Name) } catch { }
  try { return @(Get-CimInstance Win32_Printer | Select-Object -ExpandProperty Name) } catch { return @() }
}
function Find-Sumatra {
  if ($Sumatra -and (Test-Path $Sumatra)) { return $Sumatra }
  foreach ($p in @("$env:ProgramFiles\SumatraPDF\SumatraPDF.exe", "${env:ProgramFiles(x86)}\SumatraPDF\SumatraPDF.exe", "$env:LOCALAPPDATA\SumatraPDF\SumatraPDF.exe")) { if ($p -and (Test-Path $p)) { return $p } }
  return $null
}
function Send-ToPrinter([string]$Exe, [string]$File, [string]$Printer, [string]$Role) {
  # actual size, never "fit to page": barcodes and sticker positions must not move; A4 for the office printer
  $settings = if ($Role -eq 'office') { 'noscale,paper=A4' } else { 'noscale' }
  $target = if ($Printer) { @('-print-to', $Printer) } else { @('-print-to-default') }
  $p = Start-Process -FilePath $Exe -ArgumentList (@('-silent') + $target + @('-print-settings', $settings, "`"$File`"")) -PassThru -WindowStyle Hidden -Wait
  if ($p.ExitCode -ne 0) { throw "SumatraPDF stopped with code $($p.ExitCode)" }
}

# ---------- the old PDFs hold addresses: they go after a few days ----------
function Remove-OldPapers {
  Get-ChildItem -Path (Join-Path $Folder 'jobs') -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } | Remove-Item -Force -ErrorAction SilentlyContinue
  Get-ChildItem -Path (Join-Path $Folder 'jobs') -Directory -ErrorAction SilentlyContinue | Where-Object { -not (Get-ChildItem $_.FullName) } | Remove-Item -Force -ErrorAction SilentlyContinue
}

# ---------- main loop ----------
$exe = Find-Sumatra
if (-not $exe -and -not $DryRun) { Write-Log 'SumatraPDF was not found. Install it (https://www.sumatrapdfreader.org), or give its path with -Sumatra, or try with -DryRun.'; exit 2 }
$token = Read-Key
if (-not $token) { $token = Start-Pairing }
$hello = Invoke-Shop 'POST' '/api/print/hello' @{ printers = @(Get-PrinterNames); host = $env:COMPUTERNAME; version = $Version } $token
if ($hello.Status -eq 401) { Remove-Item -Force -ErrorAction SilentlyContinue $KeyFile; $token = Start-Pairing; $hello = Invoke-Shop 'POST' '/api/print/hello' @{ printers = @(Get-PrinterNames); host = $env:COMPUTERNAME; version = $Version } $token }
if ($hello.Status -eq 200) { Write-Log ("Connected to {0} as '{1}'. Labels: {2}. Office: {3}.{4}" -f $Server, $hello.Json.name, ($(if ($hello.Json.labelPrinter) { $hello.Json.labelPrinter } else { 'default printer' })), ($(if ($hello.Json.officePrinter) { $hello.Json.officePrinter } else { 'default printer' })), ($(if ($DryRun) { ' Dry run: nothing is printed.' } else { '' }))) }
Remove-OldPapers
$lastClean = Get-Date
while ($true) {
  try {
    $n = Invoke-Shop 'GET' '/api/print/next' $null $token
    if ($n.Status -eq 401) { Write-Log 'The key was removed in the back office: pairing again.'; Remove-Item -Force -ErrorAction SilentlyContinue $KeyFile; $token = Start-Pairing; continue }
    if ($n.Status -eq 200 -and $n.Json.id) {
      $job = $n.Json
      # job ids are parcel:kind (letters, digits, - and :); anything else is not ours
      if ($job.id -notmatch '^[\w:.-]{5,90}$') { Write-Log 'Unexpected answer from the server: skipped.'; Start-Sleep -Seconds $Every; continue }
      $day = Join-Path (Join-Path $Folder 'jobs') (Get-Date -Format 'yyyy-MM-dd')
      New-Item -ItemType Directory -Force -Path $day | Out-Null
      $safe = ($job.file -replace '[^\w.-]', '_')
      $file = Join-Path $day ('{0}-{1}' -f (Get-Date -Format 'HHmmss'), $safe)
      try {
        [IO.File]::WriteAllBytes($file, [Convert]::FromBase64String($job.pdf))
        if (-not $DryRun) { Send-ToPrinter $exe $file $job.printer $job.role }
        $r = Invoke-Shop 'POST' "/api/print/jobs/$($job.id)" @{ ok = $true; lease = $job.lease } $token
        Write-Log ("{0} {1}: {2}{3}" -f $(if ($DryRun) { 'Saved' } else { 'Printed' }), $job.kind, $job.file, $(if ($r.Status -ne 200) { " (server answered $($r.Status))" } else { '' }))
      } catch {
        $msg = ($_.Exception.Message -replace '\s+', ' ')
        if ($msg.Length -gt 250) { $msg = $msg.Substring(0, 250) }
        Invoke-Shop 'POST' "/api/print/jobs/$($job.id)" @{ ok = $false; retry = $true; error = $msg; lease = $job.lease } $token | Out-Null
        Write-Log ("Failed {0}: {1}: {2}" -f $job.kind, $job.file, $msg)
      }
      continue  # straight to the next paper
    }
    if ($n.Status -eq 0) { Write-Log "No connection to the server: $($n.Error)"; if (-not $Once) { Start-Sleep -Seconds 30 } }
    if ($Once) { break }  # nothing more to print
    if (((Get-Date) - $lastClean).TotalHours -ge 12) { Remove-OldPapers; $lastClean = Get-Date }
    Start-Sleep -Seconds $Every
  } catch {
    # whatever happens, the agent keeps running: it tries again a little later
    Write-Log ("Error: {0}" -f ($_.Exception.Message -replace '\s+', ' '))
    if ($Once) { exit 1 }
    Start-Sleep -Seconds 30
  }
}
