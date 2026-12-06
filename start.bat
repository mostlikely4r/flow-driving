@echo off
cd /d "%~dp0"
rem check the vite binary, not the folder: an empty node_modules still "exists"
if not exist node_modules\vite\bin\vite.js call npm install
call npm run dev
