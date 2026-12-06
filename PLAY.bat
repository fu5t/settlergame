@echo off
rem Double-click this file to start the game.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from https://nodejs.org then run this again. & pause & exit /b 1)
if not exist node_modules (echo First run: installing, this takes a minute... & call npm install || (pause & exit /b 1))
start "" /min cmd /c "timeout /t 10 >nul & start http://localhost:8080"
call npm run play
pause
