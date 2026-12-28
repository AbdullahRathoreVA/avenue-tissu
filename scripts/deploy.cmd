@echo off
rem Publish the shop to Cloudflare Workers (free plan): static site + the small Worker in src\worker.
rem Double-click, or run: D:\projects\linore\scripts\deploy.cmd
rem Only committed code is published: commit (or stash) your changes first.
rem The first time your browser opens Cloudflare: click "Allow". Everything else runs by itself.
cd /d D:\projects\linore
set npm_config_cache=D:\.npm-cache
for /f %%i in ('git status --porcelain --untracked-files=no') do (
  echo There are uncommitted changes. Commit them first: the live site only gets committed code.
  exit /b 1
)
if exist scripts\pull-real.ts call node --no-warnings scripts\pull-real.ts
if errorlevel 1 exit /b 1
rem the real shop: public pages indexable, production robots.txt with the sitemap, no demonstration texts (go-live, 18 Dec 2026)
call node --no-warnings scripts\build.ts --mode=production
if errorlevel 1 exit /b 1
rem Meta's catalogue takes JPEG or PNG only: a JPEG of each colour's roll picture for /meta-catalogue.csv (28 Dec 2026)
python scripts\meta-images.py dist
if errorlevel 1 exit /b 1
call npx.cmd --yes wrangler@4 whoami | findstr /C:"You are logged in" >nul || call npx.cmd --yes wrangler@4 login
call npx.cmd --yes wrangler@4 deploy
if errorlevel 1 exit /b 1
echo.
echo Done. The shop is at https://avenuetissu.com
pause
