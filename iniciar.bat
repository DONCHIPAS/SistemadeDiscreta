@echo off
cd /d "%~dp0"
echo Iniciando servidor en http://localhost:8080 ...
start http://localhost:8080
npx --yes serve -l 8080 .
