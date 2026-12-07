@echo off
rem Lets friends outside your home network join: run this while the game server (PLAY.bat) is running.
rem Needs Cloudflare's free cloudflared tool, installed once with:  winget install Cloudflare.cloudflared
cd /d "%~dp0"
where cloudflared >nul 2>nul || (echo cloudflared is not installed. Install it once with:  winget install Cloudflare.cloudflared  then run this again. & pause & exit /b 1)
echo Starting a tunnel. Look below for an address ending in trycloudflare.com. Open it in your browser,
echo enter your game and copy the invite link from the Menu: friends anywhere can use it. Close this window to stop.
cloudflared tunnel --url http://localhost:8080
pause
