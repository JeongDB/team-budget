# Status — 팀 예산관리

마지막 갱신: 2026-12-14

## 현재 상태
- 단계: **3-1단계 비밀번호 접근 + 4단계 등록 — 코드 작성 완료, 사용자 작업 대기 (⏸)**
- 다음 할 일: 👤 Code.gs 붙여 넣기 → 스크립트 속성 APP_PASSWORD 추가 → checkPasswordSetting·test_auth·test_create 실행 → 새 버전 배포 → 화면 확인 → 결과 확인 후 push, 5단계

## 단계별 진행

| 단계 | 내용 | 상태 | 비고 |
|---|---|---|---|
| 0 | 문서(prd·plan·status·CLAUDE.md) | ✅ 완료 | |
| - | 사전 준비(시트·Apps Script·GitHub 저장소) | ✅ 완료 | |
| 1 | 시트 초기화 | ✅ 완료 | 웹앱 meta 응답으로 예산 12행 확인 |
| 2 | 조회 API | ✅ 완료 | 임시 배포 완료. curl 로 doGet·meta·summary 확인(개발팀 교육비 93.3%) |
| 3 | 조회 화면 | ✅ 완료 | 사용자가 공개 페이지 확인 후 4단계 진행 요청 |
| 3-1 | 비밀번호 접근 | ⏸ 사용자 작업 대기 | 서버 확인 방식(스크립트 속성 APP_PASSWORD), 로그인 창·로그아웃, 연속 실패 잠금. 모의 실행 통과 |
| 4 | 등록 | ⏸ 사용자 작업 대기 | create API(검증·잠금·이력·예산 초과 경고), 등록 폼, test_create. 모의 실행 통과. 웹앱 새 버전 배포 필요 |
| 5 | 수정 | ⬜ 대기 | |
| 6 | 삭제 | ⬜ 대기 | |
| 7 | 변경이력 확인 | ⬜ 대기 | |
| 8 | Apps Script 배포 | ⬜ 대기 | |
| 9 | GitHub Pages 공개 | ✅ 공개됨(조회만) | 사용자 요청으로 조회 기능만 먼저 공개. 저장소 https://github.com/JeongDB/team-budget , 페이지 https://jeongdb.github.io/team-budget/ (main /docs). 4~7단계 후 push 하면 자동 반영 |

상태 표기: ⬜ 대기 · 🔄 진행 중 · ⏸ 사용자 작업 대기 · ✅ 완료 · ❌ 막힘

## 결정 사항
2026-12-14 사용자가 plan 승인("단계별로 실시"). prd.md 8장의 가정을 그대로 채택:
- Q1 예산 초과: 저장 허용 + 경고
- Q2 2026년 단일 연도, 집행률은 연간 기준
- Q3 작성자 자유 입력 (localStorage 로 마지막 값 기억)
- Q4 화면에 간단한 이력 표 제공
- Q5 같은 행 동시 수정은 나중 저장이 덮어씀

- 2026-12-14 비밀번호 접근: 사용자가 '서버에서 확인' 방식 선택. 비밀번호는 스크립트 속성에만 저장, 공용 비밀번호 1개, 10분 내 10회 실패 시 10분 잠금(전체 기준)
- 2026-12-14 내용·작성자는 필수 입력

## 열린 질문
- 없음

## 작업 로그
- 2026-12-14: prd.md, plan.md, status.md, CLAUDE.md 작성
- 2026-12-14: plan 승인. 1단계 apps-script/Code.gs(setupSheets, resetSheets, 가상 데이터), appsscript.json 작성
- 2026-12-14: 사용자 요청으로 2단계 진행(1단계 실행 결과는 아직 받지 못함). doPost 라우팅, meta/list/summary, 오류 처리, test_meta/test_list/test_summary/test_errors 작성. Node 모의 환경에서 전체 테스트 기대값 일치 확인
- 2026-12-14: 3단계 진행(1·2단계 실제 실행 결과는 아직 받지 못함). 필터·집행률 표(90% 이상 노랑, 100% 초과 빨강)·지출 목록 화면 작성. 시트 값은 textContent 로만 출력
- 2026-12-14: 사용자가 config.js 에 웹앱 URL 입력. curl 로 웹앱 동작 확인 → 1·2단계 완료. 로컬 서버 404 는 favicon.ico 요청이었음 → index.html 에 빈 아이콘 추가
- 2026-12-14: 사용자 요청으로 git init, 첫 커밋, 공개 저장소 JeongDB/team-budget 생성·push, GitHub Pages(main /docs) 활성화. 공개 전 비밀값 검색 결과 없음
- 2026-12-14: 4단계 진행. create API(검증 모아서 응답, 수식 주입 방지, LockService, 변경이력, 예산 초과 경고), 등록 폼(잔액·초과 예상 안내, 작성자 기억), test_create 작성. 모의 환경에서 거절 11건·정상 3건·초과 경고 확인. 내용·작성자는 필수로 결정
- 2026-12-14: 사용자 요청으로 3-1단계(비밀번호 접근) 추가. checkPassword_(SHA-256 비교, 실패 지연·잠금), login action, checkPasswordSetting/clearLoginLock/test_auth, 화면 로그인 창·로그아웃. prd 3.3·7장, plan, CLAUDE.md 갱신. 모의 환경에서 맞음/틀림/없음/잠금/미설정 확인. 4단계는 아직 사용자 미실행
