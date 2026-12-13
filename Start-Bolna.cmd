@echo off
cd /d "%~dp0"
node bolna-local.mjs
if errorlevel 1 pause
