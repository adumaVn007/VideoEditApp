@echo off
setlocal
pushd "%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File ".\setup.ps1" -Mode start
if errorlevel 1 pause
popd
