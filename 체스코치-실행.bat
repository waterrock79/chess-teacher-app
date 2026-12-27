@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules (
  echo 처음 실행: 필요한 파일을 설치합니다...
  call npm install
)
if not exist dist (
  call npm run build
)
echo.
echo 체스티처를 http://localhost:4173 에서 실행합니다.
echo 브라우저 주소창의 "앱 설치" 아이콘을 누르면 PC 앱으로 설치됩니다.
echo 이 창을 닫으면 서버가 꺼집니다. (설치한 앱은 서버 없이도 동작)
start "" http://localhost:4173
call npm run start
