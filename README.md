# 미드나잇 릴레이 · Midnight Relay

해무시를 무대로 한 한국어 탑다운 드라이빙 게임입니다. 3D 장면을 Three.js로 그리며, 차량과 건물은 코드로 모델링했습니다. 음악과 엔진음은 Web Audio로 합성합니다. 게임 파일은 APK 안에 들어 있습니다. 인터넷, 로그인, 광고, 서버가 필요 없습니다.

## 시작하기

아래 [소스 빌드](#소스-빌드) 절차로 APK를 만든 뒤 Android 8.0 이상에서 설치하고 가로로 실행하세요. 최신 Android 시스템 WebView와 OpenGL ES 3.0 이상을 권장합니다. WebGL 2를 열 수 없을 때는 같은 도시와 자동차를 미리 그린 Canvas 2D 화면으로 전환합니다. 이때 타이틀 자동차는 기본색으로 고정되고 차고는 위에서 본 모습으로 표시됩니다.

- **운행 시작**을 누르고 무전 내용을 읽은 뒤 **출발**을 누르세요. 조작을 시작하면 시간이 흐릅니다.
- 첫 운행에서는 스틱을 위로 밀어 테이프를 받고 다음 교차로에서 오른쪽으로 도세요. 노란 원을 지나면 다음 표식이 나타납니다. 미니맵의 점선은 그다음 구간입니다.
- **자유 주행**에서 미니맵을 누르면 목적지를 정할 수 있습니다. **심야 콜**에는 승객 탑승, 정밀 배송, 비밀 운송 의뢰가 들어옵니다. 진행 중인 의뢰를 누르면 상세 정보와 취소 버튼이 나옵니다.
- **미션**에서는 10개 미션을 다시 플레이하거나 **무한 릴레이**에 도전할 수 있습니다. 무한 릴레이는 게이트를 지날 때마다 시간이 늘고 네 번마다 추격대가 출동합니다.
- 차고에서 주행 차량과 색을 고르고 엔진, 차체, 니트로를 강화할 수 있습니다. 강화는 모든 차에 적용됩니다. 도심에는 차량 수리와 니트로 충전이 가능한 정비소 5곳과 수집용 테이프 12개가 있습니다.

### 조작

| 기능 | 터치 | 키보드 |
|---|---|---|
| 주행 | 왼쪽 스틱을 가고 싶은 방향으로 밀기 | WASD 또는 방향키로 가속·제동·조향 |
| 직진 가속 | 노란 페달 | W 또는 ↑ |
| 제동·후진 | 왼쪽의 가로 페달, 계속 누르면 후진 | S 또는 ↓ |
| 드리프트 | 미끄러지는 차 아이콘을 누르며 회전 | Space |
| 니트로 또는 달리기 | 번개 버튼 | Shift |
| 승하차 | 정차하거나 주차된 차량 옆에서 문 버튼 | E |
| 지도 | 왼쪽 위 미니맵 | M |
| 자유 주행 의뢰 | 오른쪽 위 심야 콜 | R |
| 일시 정지 | 오른쪽 위 정지 버튼 또는 Android 뒤로 | Esc 또는 P |

기본 스틱은 방향 지정과 가속을 함께 처리합니다. 설정에서 좌우 조향과 페달을 분리할 수 있습니다. 회전할 때 드리프트하면 니트로가 빨리 찹니다. 도보 목표는 하늘색이며, 차량에서 내린 다음 가까이 가면 됩니다. 주차된 차 근처에서 탑승 버튼이 노란색으로 바뀝니다.

추격 중에는 빠른 속도를 유지하거나 추격대와 거리를 벌려 노란 탈출 게이지를 채우세요. 추격대 바로 옆에서 오래 멈추면 잡힙니다. 민트색 십자는 정비소, 분홍색 표식은 테이프입니다.

차량, 강화, 수집품, 보유 금액, 완료 미션 기록과 설정은 앱 내부에 자동 저장됩니다. 진행 중인 운행은 앱을 완전히 종료하면 처음부터 다시 시작합니다. 앱 삭제 시 저장 데이터도 삭제됩니다.

## 소스 빌드

Node.js 22 이상과 npm을 사용합니다. 저장소 루트에서 다음 명령을 실행하면 웹 게임이 `dist/`에 생성됩니다. PC와 Android 빌드 모두 이 단계를 먼저 진행하세요.

```sh
npm ci
npm test
npm run build
```

`npm test`는 60Hz 시뮬레이션에서 캠페인, 충돌, 추격, 저장 기록, 배달, 무한 릴레이 등을 검증합니다. 교통 상황은 출발 시각에 따라 달라지므로 완주 테스트는 미션마다 지정한 시각에 출발합니다.

### PC에서 실행

Python 3으로 로컬 서버를 연 다음 브라우저에서 [게임 실행](http://127.0.0.1:3000)을 누르세요.

```sh
python3 -m http.server 3000 --bind 127.0.0.1 --directory dist
```

### Android APK

JDK 17 이상, Android SDK Platform 35, Build Tools 35.0.0이 필요합니다. Bash를 사용하는 Linux 환경에서 JDK와 SDK 설치 경로를 지정하세요.

```sh
export JAVA_HOME=/path/to/jdk
export ANDROID_HOME=/path/to/android-sdk
bash android/build.sh dist MidnightRelay.apk
```

빌드 스크립트가 aapt2, javac, d8, zipalign, apksigner 순으로 패키징하고 서명을 검증합니다. 앱 ID는 `studio.relay.midnight`, minSdk는 26, targetSdk는 35입니다. 별도 테스트 키를 프로젝트 상위의 `.midnight-relay-test`에 생성합니다. `MIDNIGHT_SIGNING_DIR`로 저장 위치를 바꿀 수 있습니다. 키는 안전하게 보관하세요. 배포된 APK에 쓴 개인 키는 소스에 없습니다. 새 키로 빌드하면 기존 APK 위에 업데이트할 수 없으며 별도 앱 ID를 쓰거나 기존 앱을 제거해야 합니다.

### 파일 구성

- `src/main.js`, `src/menus.js`, `src/input.js`, `src/map.js`가 화면, 조작, 지도를 담당합니다.
- `src/sim.js`, `src/traffic.js`, `src/jobs.js`, `src/dispatch.js`에 주행 물리, 교통, 미션, 심야 콜 규칙이 있습니다.
- `src/city.js`, `src/cityArt.js`, `src/view.js`, `src/models.js`로 Three.js 도시와 차량을 만듭니다. 음악과 효과음은 `src/audio.js`에서 합성합니다.
- `src/lite.js`와 `baked/`는 WebGL 2 미지원 환경의 대체 렌더러와 미리 그린 배경·차량입니다. 도시나 모델을 변경한 뒤 필요할 때만 Playwright, Chromium, 한글 글꼴을 준비하고 `node bake/city.mjs`, `node bake/cars.mjs`, `npm run build` 순으로 실행하세요.
- `android/`에 WebView 앱, 아이콘, 빌드 스크립트가 있습니다.
- 빌드할 때 Three.js, Pretendard, Russo One, Barlow Condensed의 라이선스를 `dist/licenses.txt`에 저장합니다.

### 선택 사항 · 브라우저 통합 테스트

`test/web.cjs`는 Android 앱과 같은 로컬 HTTPS 주소로 게임을 불러온 뒤 도색 저장, 두 손가락 조작, 체크포인트, 일시 정지, 지도, 심야 콜을 검증합니다. 실제 네트워크 요청은 허용하지 않습니다.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node test/web.cjs
node test/web.cjs --lite
```

이미 설치된 Chromium을 쓰려면 `CHROMIUM_PATH`에 실행 파일 경로를 지정하세요. APK를 압축 해제한 경우 `GAME_DIST`를 그 안의 `assets` 디렉터리로 지정해 패키지에 들어 있는 버전을 직접 테스트할 수 있습니다.

### 단일 HTML 내보내기

`npm run build` 후 `node standalone.mjs`를 실행하면 같은 폴더에 `MidnightRelay.html`이 생성됩니다. 이 파일에는 코드, 이미지, 글꼴, 라이선스가 모두 들어 있습니다. PC에서 최신 Chrome 또는 Edge로 열면 로컬 서버 없이 플레이할 수 있습니다. 브라우저의 로컬 파일 저장 정책에 따라 진행 기록이 지워질 수 있으며, Android 앱과 저장 기록은 공유되지 않습니다.
