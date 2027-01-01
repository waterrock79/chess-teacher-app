# 체스티처 (오프라인 PWA)

체스 티처와 대국하면서, 내가 잘못 둔 수를 **그 자리에서** 멈추고 왜 나쁜지와 어디에 뒀어야 하는지 알려주는 체스 앱입니다.
상대는 사람처럼 두는 Maia-2, 코치와 분석은 akimbo(WebAssembly)이며 모두 기기 안에서 실행되어 인터넷이나 서버가 필요 없습니다.

## 기능
- **사람처럼 두는 상대**: ELO 600 ~ 2600 (8단계 + 슬라이더로 50 단위 조절), 백/흑/랜덤
- **실시간 코치**: 실시간 티칭 가이드 기준(부정확 / 실수 / 블런더 / 끄기)을 설정에서 선택
  - 기준 이상의 수를 두면 게임을 멈추고 이유를 한국어로 설명합니다.
    예) 보호 없는 기물, 이미 공격받던 기물 방치, 보호 해제, 포크 허용, 메이트 허용, 기물/메이트 기회 놓침, 캐슬링 권리 상실, 초반 퀸 출격 등
  - 보드에 **빨간 화살표(내 수) / 초록 화살표(최선수)**, "상대의 대응 보기"로 상대가 어떻게 응징하는지 표시
  - **다시 두기**(되돌리고 다시) 또는 판에서 바로 다른 수 두기(초록 화살표가 아니어도 됨). 멈추지 않으려면 **코칭 끄기**
  - **쉬운 설명 듣기**: 실수한 까닭을 칸 이름 없이 쉬운 말로 읽어 주며 보드에 한 장면씩 표시 (미리 녹음한 AI 음성, 문장을 고치면 `python scripts/make-voice.py`로 다시 녹음)
- **힌트**(1회: 움직일 기물 / 2회: 정답 화살표), **무르기**, 보드 뒤집기, 기권
- 앱을 처음 쓰는 기기에서는 내 차례에 5초 동안 두지 않으면 힌트 버튼이 반짝이며 사용법을 안내 (최대 3회)
- **게임 리뷰**: 정확도, 평가 그래프, 수별 등급(이론수·최선·훌륭함·좋음·부정확·실수·블런더), 최선수 화살표, "다음 실수로" 이동
- **대국 기록**: 자동 저장, 다시 리뷰, PGN 복사/저장, 진행 중 대국 이어하기
- **오프닝 이름** 표시 (ECO 3,600여 개)
- 평가 막대, 기물 소리 5종(원목·대리석·펠트·팝·실로폰)과 소리 끔, 잡기·체크 효과 5종(임팩트·검투·오케스트라·오락실·기본), 코칭 호루라기, 체크메이트 연출, 보드 테마 4종, 분석 정확도(빠름/보통/정확)

## PC에서 실행·설치 (Windows)
1. Node.js가 설치되어 있어야 합니다.
2. `체스코치-실행.bat` 더블클릭 → 브라우저가 열립니다.
3. 크롬/엣지 주소창 오른쪽의 **앱 설치** 아이콘(또는 왼쪽 메뉴의 "앱 설치")을 누르면 바탕화면/시작 메뉴에 앱이 생깁니다.
4. 한 번 설치한 뒤에는 서버(배치 파일)를 켜지 않아도 오프라인으로 실행됩니다.

명령어로 실행하려면:
```
npm install
npm run build
npm run start      # http://localhost:4173
```

## 휴대폰에 설치
PWA를 **오프라인으로 동작하게** 설치하려면 브라우저가 HTTPS(또는 localhost) 주소를 요구합니다.
같은 와이파이의 PC 주소(`http://192.168.x.x:4173`)로 접속하면 화면은 열리지만 오프라인 설치가 되지 않으므로 아래 중 하나를 사용하세요.

- **안드로이드 (USB 연결, 추천)**: PC에서 서버를 켠 상태로 휴대폰을 USB 디버깅 모드로 연결하고
  `adb reverse tcp:4173 tcp:4173` 실행 → 휴대폰 크롬에서 `http://localhost:4173` 접속 → 메뉴 ⋮ → **앱 설치**.
- **안드로이드 (와이파이)**: 휴대폰 크롬에서 `chrome://flags/#unsafely-treat-insecure-origin-as-secure` 에
  `http://PC의IP:4173` 을 입력·활성화 후 재시작 → 접속 → **앱 설치**.
- **아이폰 / 간편한 방법**: `dist` 폴더를 HTTPS 정적 호스팅(GitHub Pages, Netlify 등)에 한 번 올리고
  사파리로 접속 → 공유 → **홈 화면에 추가**. 설치 후에는 오프라인으로 동작합니다.

## 안드로이드 앱 빌드 (Capacitor)
JDK 21과 Android SDK 36이 필요합니다.
```
npm install
npm run build:android          # dist-android 빌드 후 android/ 로 복사
cd android
./gradlew bundleRelease        # app/build/outputs/bundle/release/app-release.aab
```
서명하려면 `android/key.properties`에 `storeFile`, `storePassword`, `keyAlias`, `keyPassword`를 적습니다. 이 파일과 키는 저장소에 올리지 않습니다. 없으면 서명되지 않은 파일이 만들어집니다.

## 구조
| 파일 | 역할 |
|---|---|
| `src/main.js` | 화면, 대국 진행, 리뷰, 기록 |
| `src/coach.js` | 수 등급 판정(승률 하락 기준)과 한국어 설명 규칙 |
| `src/bots.js` | ELO별 상대 이름과 설명, 예비용 엔진 상대 (예전 대국 이어 두기, 상대를 불러오지 못했을 때) |
| `src/human.js`, `src/human-moves.js`, `public/human/` | 사람처럼 두는 Maia-2 신경망과 실행기 (라이선스: `public/human/LICENSE.txt`) |
| `scripts/make-book.mjs` | 초반 수순표 `public/human/book.json` 만들기 (Lichess 공개 대국, CC0) |
| `src/board.js`, `src/board.css` | 체스판 (자체 제작) |
| `src/engine.js`, `public/coach/` | 코치 엔진 akimbo 1.0.0과 웹 워커 래퍼 |
| `engine-src/` | 코치 엔진 소스와 빌드 방법 (`build.sh`, Rust 필요) |
| `src/review-ui.js`, `src/review.css`, `src/pieces3d.js` | 게임 리뷰 화면, 입체 기물 |
| `scripts/prepare.mjs` | 엔진 파일 복사, 오프닝 DB 생성 |
| `scripts/make-icons.py` | `assets/icon-source.webp`로 앱 아이콘 생성 (Pillow 필요) |
| `scripts/test-coach.mjs` | 코치 설명 검증용 시나리오 (`node scripts/test-coach.mjs`) |

판정 기준(내 입장 승률 하락폭): 좋음 < 5% ≤ 부정확 < 10% ≤ 실수 < 20% ≤ 블런더

## 라이선스
이 앱은 AGPL-3.0으로 배포합니다 (`LICENSE`). 포함된 것: Maia-2(CSSLab, MIT), maia2-onnx(MIT), Lichess 대국 자료(CC0), ONNX Runtime Web(MIT), akimbo(Jamie Whiting, MIT), chess.js(BSD). 체스판과 기물 그림은 직접 만들었습니다. 전문은 앱의 설정 → 앱 정보에서도 볼 수 있습니다 (`public/licenses/`).
