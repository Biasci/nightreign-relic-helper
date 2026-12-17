@echo off
rem Compila relic-limit.dll con Visual Studio (x64).
cd /d "%~dp0"
set VCVARS=C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat
if not exist "%VCVARS%" (
    echo Visual Studio non trovato: %VCVARS%
    exit /b 1
)
call "%VCVARS%" >nul || exit /b 1
cl /nologo /O2 /W4 /LD /MT relic_limit.c /Fe:relic-limit.dll /link /DLL kernel32.lib || exit /b 1
del /q relic_limit.obj relic-limit.lib relic-limit.exp 2>nul
echo Fatto: relic-limit.dll
