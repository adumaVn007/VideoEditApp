param([ValidateSet("start","ai","enable","disable","github")][string]$Mode="start")
$ErrorActionPreference="Stop"
Set-Location -LiteralPath $PSScriptRoot
function Run-Checked([string]$Program,[string[]]$ParamsList) {
    & $Program @ParamsList
    if ($LASTEXITCODE -ne 0) {throw "$Program failed with exit code $LASTEXITCODE."}
}
function Add-Tool([string]$Id) {
    if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
        throw "Install Microsoft App Installer or install $Id manually, then retry."
    }
    Run-Checked winget.exe @("install","--id",$Id,"--exact","--source","winget")
    $env:Path=[Environment]::GetEnvironmentVariable("Path","Machine")+";"+[Environment]::GetEnvironmentVariable("Path","User")
}
function Get-Python {
    $candidates=@("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe","$env:ProgramFiles\Python312\python.exe","$env:LOCALAPPDATA\Programs\Python\Python311\python.exe","$env:ProgramFiles\Python311\python.exe")
    foreach ($candidate in $candidates) {if (Test-Path -LiteralPath $candidate) {return $candidate}}
    foreach ($bin in @(Get-Command python.exe -All -ErrorAction SilentlyContinue)) {
        if ($bin.Source -notlike "*\WindowsApps\*") {
            & $bin.Source -c "import sys; sys.exit(0 if sys.version_info[:2] in [(3,11),(3,12)] and sys.maxsize>2**32 else 1)"
            if ($LASTEXITCODE -eq 0) {return $bin.Source}
        }
    }
}
$task="VideoEditApp-6h"
if ($Mode -eq "disable"){
    if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $task -Confirm:$false
    }
    Write-Host "Background updates disabled."
    exit 0
}
if ($Mode -eq "github"){
    if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) {Add-Tool "Git.Git"}
    if (-not (Get-Command gh.exe -ErrorAction SilentlyContinue)) {Add-Tool "GitHub.cli"}
    & gh.exe auth status --hostname github.com
    if ($LASTEXITCODE -ne 0) {Run-Checked gh.exe @("auth","login","--hostname","github.com","--git-protocol","https","--web")}
    $login=& gh.exe api user --jq ".login"
    if ($LASTEXITCODE -ne 0 -or $login -ne "adumaVn007") {throw "Please sign in to GitHub as adumaVn007 first."}
    if (Test-Path -LiteralPath ".git") {throw "A local Git repository already exists. Verify its remote before publishing."}
    Run-Checked git.exe @("init","-b","main")
    $files=@("app.py","social.py","trends.py","media.py","setup.ps1","README.md",".gitignore","requirements-ai.txt","test_app.py","ui/index.html","ui/style.css","ui/app.js","ui/mark.svg","START.cmd","SETUP-AI.cmd","ENABLE-6H.cmd","DISABLE-6H.cmd","CREATE-GITHUB.cmd")
    Run-Checked git.exe (@("add","--")+$files)
    Run-Checked git.exe @("-c","user.name=VideoEditApp","-c","user.email=videoeditapp@localhost","commit","-m","Initial Windows video editor")
    Run-Checked gh.exe @("auth","setup-git","--hostname","github.com")
    Run-Checked gh.exe @("repo","create","adumaVn007/VideoEditApp","--private","--source=.","--remote=origin","--push")
    Run-Checked gh.exe @("repo","view","adumaVn007/VideoEditApp","--json","url,visibility")
    exit 0
}
$py=Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $py)) {
    $base=Get-Python
    if (-not $base){Add-Tool "Python.Python.3.12";$base=Get-Python}
    if (-not $base){throw "Install Python 3.12 x64 from python.org and try again."}
    Run-Checked $base @("-m","venv",".venv")
}
if ($Mode -eq "enable") {
    $act=New-ScheduledTaskAction -Execute (Join-Path $PSScriptRoot ".venv\Scripts\pythonw.exe") -Argument ('"'+(Join-Path $PSScriptRoot 'trends.py')+'"') -WorkingDirectory $PSScriptRoot
    $trigger=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
    $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName $task -Action $act -Trigger $trigger -Settings $settings -Description "Check local due time. Refresh the tracked topic every six hours." -Force | Out-Null
    Write-Host "Background updates enabled for the current signed-in user."
    exit 0
}
& $py -c "import importlib.util as u,shutil,sys;sys.exit(0 if u.find_spec('imageio_ffmpeg') or shutil.which('ffmpeg') else 1)"
if ($LASTEXITCODE -ne 0) {Run-Checked $py @("-m","pip","install","imageio-ffmpeg==0.6.0")}
if ($Mode -eq "ai") {
    Run-Checked $py @("-m","pip","install","-r","requirements-ai.txt")
    Run-Checked $py @("-c","from faster_whisper import WhisperModel; from piper import PiperVoice; print('AI imports OK')")
    if (-not (Get-Command ollama.exe -ErrorAction SilentlyContinue)) {Add-Tool "Ollama.Ollama"}
    $ollama=(Get-Command ollama.exe).Source
    & $ollama list
    if ($LASTEXITCODE -ne 0) {
        Start-Process -FilePath $ollama -ArgumentList "serve" -WindowStyle Hidden
        Start-Sleep -Seconds 5
    }
    Run-Checked $ollama @("pull","qwen3:1.7b")
    Write-Host "Local AI installed. Whisper and Piper models download on first use."
    exit 0
}
Run-Checked $py @("-u","app.py")
