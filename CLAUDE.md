# CLAUDE.md — 팀 예산관리 작업 규칙

구글 시트(DB) + Apps Script 웹앱(API) + GitHub Pages(화면)로 만드는 팀 예산관리 페이지.
자세한 요구사항은 `prd.md`, 단계는 `plan.md`, 진행 상황은 `status.md`.

## 반드시 지킬 규칙

1. **작업을 시작하면 `prd.md` → `plan.md` → `status.md` 를 먼저 읽는다.** 현재 단계와 결정 사항을 확인한 뒤 움직인다.
2. **구현 전에 plan 을 사용자에게 확인받는다.** plan 을 바꿔야 하면 먼저 `plan.md` 수정안을 보여 주고 승인받는다. 한 번에 한 단계씩만 진행한다.
3. **단계가 끝나면 `status.md` 를 갱신한다.** (단계 상태, 결정 사항, 작업 로그에 날짜와 한 줄 요약). 사용자 작업(👤)을 기다리는 중이면 상태를 ⏸ 로 둔다.
4. **가상 데이터만 쓴다.** 실제 부서 예산·금액·인명·연락처를 코드, 시트, 예시, 테스트에 넣지 않는다. 작성자명은 `테스트A` 처럼 누가 봐도 가짜인 값을 쓴다.
5. **비밀값을 파일에 쓰지 않는다.** API 키, 토큰, 비밀번호, 개인 계정 정보, 스프레드시트 ID 를 저장소에 넣지 않는다.
   - Apps Script 는 시트에 연결된 스크립트로 만들어 시트 ID 가 필요 없게 한다.
   - `docs/config.js` 의 웹앱 주소는 비밀값이 아니다(공개 페이지에서 어차피 보임).
   - 로그인 계정은 `사용자` 시트에 해시로만 저장한다. 비밀번호 원문·페퍼(`PASSWORD_PEPPER` 스크립트 속성)·토큰을 코드·화면·문서·테스트·커밋에 쓰지 않고, 사용자에게 계정 비밀번호를 묻지도 않는다. 테스트는 임시 계정을 만들었다가 지운다.
   - 인증 확인은 반드시 서버(`requireSession_`)에서 한다. 화면에서만 확인하는 코드는 만들지 않는다.
6. **모르면 묻는다.** 요구사항이 모호하거나 `prd.md` 열린 질문에 답이 없으면 추측해서 구현하지 말고 사용자에게 묻는다.

## 기술 규칙

- 화면 → Apps Script 요청은 **`POST` + `Content-Type: text/plain;charset=utf-8`**, 본문은 JSON 문자열. 커스텀 헤더 금지(CORS 사전 요청 방지). 로그인 토큰은 헤더가 아니라 본문 `token` 으로 보낸다.
- 응답은 항상 `{ ok, data, warnings }` 또는 `{ ok:false, error }` 형식의 JSON.
- 쓰기(`create/update/delete`)는 `LockService.getScriptLock()` 안에서 데이터 변경과 변경이력 기록을 함께 한다.
- 삭제는 행을 지우지 않고 상태를 `삭제` 로 바꾼다.
- 검증은 서버(`Code.gs`)가 최종 판단한다. 화면 검증은 편의용.
- `setupSheets` / `resetSheets` 등 관리 함수는 `doPost` 로 노출하지 않는다.
- 화면 출력은 `textContent` 로(innerHTML 에 시트 값을 넣지 않기). 외부 라이브러리 없이 순수 JS.
- 시간대는 Asia/Seoul.

## 파일 구조

```
apps-script/Code.gs          # Apps Script (편집기에 붙여 넣어 사용)
apps-script/appsscript.json  # 매니페스트
docs/index.html              # GitHub Pages 화면
docs/app.js
docs/config.js               # WEB_APP_URL
prd.md / plan.md / status.md / CLAUDE.md
```

## 사용자와의 역할 분담

Claude 는 Apps Script 편집기·배포 화면·GitHub 설정에 직접 접근하지 않는다.
붙여 넣기, ▶ 실행, 권한 승인, 배포 버튼, 웹앱 URL 복사, Pages 설정은 사용자가 한다.
각 단계 끝에 사용자가 할 일을 번호 목록으로 정확히 안내하고, 결과(실행 로그, 오류 메시지)를 받아 다음으로 넘어간다.

## 보안 한계 (사용자에게 숨기지 않는다)

- 웹앱 주소는 공개되어 있고, 계정 하나만 알면 모든 데이터를 읽고 쓸 수 있다(권한 구분 없음) → 가상 데이터만.
- 화면에 넣는 비밀번호는 보안이 아니다(그래서 서버에서 확인한다).
- 자세한 내용은 `prd.md` 7장.
