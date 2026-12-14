/**
 * 팀 예산관리 — Apps Script (시트에 연결된 스크립트)
 *
 * ⚠ 가상 데이터 전용. 이 웹앱은 '실행: 나, 액세스: 모든 사용자'로 배포되므로 주소는 공개다.
 *   '사용자' 시트의 계정으로 로그인해야 API 를 쓸 수 있지만, 실제 데이터는 넣지 말 것.
 *
 * 편집기에서만 실행하는 관리 함수 (웹 API 로 노출하지 않음):
 *   - setupSheets() : 없는 시트를 만들고, 비어 있으면 가상 데이터를 채운다 (재실행 안전)
 *   - resetSheets() : 예산·지출·변경이력을 지우고 가상 데이터로 다시 채운다 (사용자 시트는 그대로)
 *
 * 계정 관리: 스프레드시트 위쪽 메뉴 [계정 관리] (onOpen 이 만든다)
 *   - 사용자 추가 / 비밀번호 재설정 / 계정 중지·재사용 / 로그인 잠금 풀기
 *   - 비밀번호 원문은 저장하지 않는다. HMAC-SHA256(페퍼, 솔트+비밀번호)를 반복한 값만 시트에 둔다.
 *   - 페퍼는 스크립트 속성 PASSWORD_PEPPER (첫 계정을 만들 때 자동 생성). 지우면 모든 비밀번호가 무효가 된다.
 */

// ───────────────────────── 상수 ─────────────────────────

const TZ = 'Asia/Seoul';

const SHEET = {
  BUDGET: '예산',
  EXPENSE: '지출',
  HISTORY: '변경이력',
  USERS: '사용자',
};

const HEADERS = {
  [SHEET.BUDGET]: ['부서', '항목', '연간예산'],
  [SHEET.EXPENSE]: ['ID', '일자', '부서', '항목', '금액', '내용', '작성자', '상태', '수정일시'],
  [SHEET.HISTORY]: ['일시', '작업', '대상ID', '이전값', '새값', '작업자'],
  [SHEET.USERS]: ['아이디', '이름', '비밀번호해시', '솔트', '상태', '생성일시', '마지막로그인'],
};

// 사용자 시트 열 번호 (1부터)
const USER_COL = { ID: 1, NAME: 2, HASH: 3, SALT: 4, STATUS: 5, CREATED: 6, LAST_LOGIN: 7 };
const USER_STATUS = { ACTIVE: '사용', DISABLED: '중지' };

// 지출 시트 열 번호 (1부터)
const COL = {
  ID: 1, DATE: 2, DEPT: 3, ITEM: 4, AMOUNT: 5, MEMO: 6, AUTHOR: 7, STATUS: 8, UPDATED: 9,
};

const STATUS = { ACTIVE: '정상', DELETED: '삭제' };

// 연간예산이 가리키는 연도 (prd Q2: 2026년 단일 연도, 집행률은 연간 기준)
const BUDGET_YEAR = '2026';

// ───────────────────────── 가상 데이터 ─────────────────────────

const DEMO_BUDGETS = [
  ['기획팀', '교육비', 2000000],
  ['기획팀', '출장비', 3000000],
  ['기획팀', '회의비', 1500000],
  ['기획팀', '소모품비', 1000000],
  ['개발팀', '교육비', 3000000], // 지출 합계 2,800,000 → 집행률 93% (예산 초과 경고 시험용)
  ['개발팀', '출장비', 2000000],
  ['개발팀', '회의비', 1000000],
  ['개발팀', '소모품비', 2500000],
  ['영업팀', '교육비', 1500000],
  ['영업팀', '출장비', 5000000],
  ['영업팀', '회의비', 2500000],
  ['영업팀', '소모품비', 800000],
];

// [일자, 부서, 항목, 금액, 내용, 작성자] — 작성자는 모두 가짜 이름
const DEMO_EXPENSES = [
  ['2026-01-12', '기획팀', '교육비', 350000, '외부 기획 세미나 참가비', '테스트A'],
  ['2026-01-20', '개발팀', '소모품비', 180000, '키보드·마우스 교체', '테스트B'],
  ['2026-01-28', '영업팀', '출장비', 420000, '지방 거래처 방문 교통비', '테스트C'],
  ['2026-02-05', '개발팀', '교육비', 1200000, '클라우드 자격증 교육', '테스트B'],
  ['2026-02-14', '영업팀', '회의비', 150000, '고객 미팅 다과', '테스트C'],
  ['2026-02-23', '기획팀', '회의비', 90000, '분기 기획회의 다과', '테스트A'],
  ['2026-03-04', '기획팀', '출장비', 380000, '협력사 워크숍 출장', '테스트D'],
  ['2026-03-11', '개발팀', '회의비', 120000, '스프린트 회고 간식', '테스트E'],
  ['2026-03-19', '영업팀', '소모품비', 75000, '명함 인쇄', '테스트C'],
  ['2026-03-27', '개발팀', '출장비', 450000, '기술 컨퍼런스 교통비', '테스트E'],
  ['2026-04-08', '영업팀', '출장비', 610000, '해외 전시회 사전 답사', '테스트F'],
  ['2026-04-15', '기획팀', '소모품비', 130000, '문구류 구입', '테스트D'],
  ['2026-04-22', '개발팀', '교육비', 900000, '온라인 강의 단체 수강', '테스트B'],
  ['2026-05-06', '영업팀', '교육비', 300000, '영업 스킬 교육', '테스트F'],
  ['2026-05-13', '기획팀', '교육비', 450000, '데이터 분석 교육', '테스트A'],
  ['2026-05-21', '개발팀', '소모품비', 640000, '모니터 2대 구입', '테스트E'],
  ['2026-06-03', '영업팀', '회의비', 280000, '파트너사 간담회', '테스트C'],
  ['2026-06-17', '기획팀', '출장비', 520000, '지역 설명회 출장', '테스트D'],
  ['2026-06-25', '개발팀', '회의비', 95000, '아키텍처 리뷰 다과', '테스트B'],
  ['2026-07-08', '영업팀', '출장비', 730000, '거래처 순회 방문', '테스트F'],
  ['2026-07-16', '기획팀', '회의비', 160000, '하반기 전략회의', '테스트A'],
  ['2026-07-29', '개발팀', '출장비', 380000, '고객사 현장 지원', '테스트E'],
  ['2026-08-12', '영업팀', '소모품비', 110000, '홍보물 제작', '테스트C'],
  ['2026-08-26', '개발팀', '교육비', 700000, '보안 교육 외부 강사', '테스트B'],
  ['2026-09-09', '기획팀', '소모품비', 85000, '프린터 토너', '테스트D'],
  ['2026-09-23', '영업팀', '교육비', 250000, '협상 기법 워크숍', '테스트F'],
  ['2026-10-07', '개발팀', '소모품비', 220000, '개발용 USB 허브·케이블', '테스트E'],
  ['2026-10-21', '기획팀', '교육비', 300000, '문서 작성 교육', '테스트A'],
  ['2026-11-04', '영업팀', '회의비', 190000, '연말 고객 감사 미팅', '테스트C'],
  ['2026-11-18', '기획팀', '출장비', 410000, '연간 성과 공유회 출장', '테스트D'],
];

// ───────────────────────── 웹 진입점 ─────────────────────────

/** 상태 확인용. 브라우저로 /exec 를 열면 {"ok":true,...} 가 보인다. 데이터는 돌려주지 않는다. */
function doGet() {
  return json_({ ok: true, service: 'team-budget', time: nowString_() });
}

/**
 * 모든 API 요청. 화면은 POST + Content-Type: text/plain 으로 JSON 문자열을 보낸다.
 * 본문 예: {"action":"list","dept":"개발팀","from":"2026-01-01","to":"2026-06-30"}
 * 응답:   {"ok":true,"data":...,"warnings":[]}  또는  {"ok":false,"error":"..."}
 */
function doPost(e) {
  try {
    const req = parseRequest_(e);
    let result;
    if (req.action === 'login') {
      result = apiLogin_(req);                     // 로그인만 토큰 없이 받는다
    } else {
      const session = requireSession_(req.token);  // 나머지는 모두 로그인 토큰부터 확인
      const handler = ROUTES[req.action];
      if (!handler) throw userError_('알 수 없는 요청입니다: ' + req.action);
      result = handler(req, session);
    }
    return json_({ ok: true, data: result.data, warnings: result.warnings || [] });
  } catch (err) {
    if (err && err.isUser) return json_({ ok: false, error: err.message, code: err.code || '' });
    console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: '서버 오류: ' + (err && err.message ? err.message : err) });
  }
}

// 웹에서 호출할 수 있는 action 목록. 관리 함수(setupSheets 등)는 여기에 넣지 않는다.
const ROUTES = {
  me: apiMe_,
  logout: apiLogout_,
  meta: apiMeta_,
  list: apiList_,
  summary: apiSummary_,
  create: apiCreate_,
  update: apiUpdate_,
  delete: apiDelete_,
  history: apiHistory_,
};

const LIMIT = { MEMO: 200, AUTHOR: 30, AMOUNT_MAX: 1000000000, LOCK_WAIT_MS: 10000 };

// ───────────────────────── 계정·세션 ─────────────────────────

const PEPPER_PROP = 'PASSWORD_PEPPER';
const AUTH = {
  SESSION_SEC: 21600,     // 로그인 유지 6시간 (CacheService 최대값)
  MAX_FAILS: 5,           // 아이디별 연속 실패 허용 횟수
  LOCK_SEC: 900,          // 초과 시 그 아이디만 15분 잠금
  FAIL_DELAY_MS: 1000,    // 실패마다 1초 지연 (무차별 대입 속도 늦추기)
  HASH_ROUNDS: 1000,      // HMAC 반복 횟수
  SESSION_PREFIX: 'sess_',
  FAIL_PREFIX: 'fail_',
  ID_RE: /^[a-z0-9][a-z0-9_.-]{2,29}$/,
  PW_MIN: 8,
  PW_MAX: 100,
};

/** 로그인: 아이디·비밀번호 확인 → 토큰 발급 */
function apiLogin_(req) {
  const id = optText_(req.id).toLowerCase();
  const pw = typeof req.password === 'string' ? req.password : '';
  if (!id || !pw) throw userError_('아이디와 비밀번호를 입력하세요.', 'AUTH');

  const cache = CacheService.getScriptCache();
  const failKey = AUTH.FAIL_PREFIX + shortHash_(id);
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= AUTH.MAX_FAILS) {
    throw userError_('로그인을 여러 번 실패해 이 아이디는 15분 동안 막혔습니다. 관리자에게 잠금 해제를 요청하세요.', 'LOCKED');
  }

  const user = findUser_(id);
  // 없는 아이디도 같은 시간이 걸리도록 해시 계산은 항상 한다
  const okPw = hasPepper_() && verifyPassword_(pw, user ? user.salt : 'no-such-user', user ? user.hash : '');
  if (!user || !okPw) {
    cache.put(failKey, String(fails + 1), AUTH.LOCK_SEC);
    Utilities.sleep(AUTH.FAIL_DELAY_MS);
    throw userError_('아이디 또는 비밀번호가 올바르지 않습니다.', 'AUTH');
  }
  if (user.status !== USER_STATUS.ACTIVE) {
    throw userError_('사용이 중지된 계정입니다. 관리자에게 문의하세요.', 'AUTH');
  }

  cache.remove(failKey);
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); // 64자리 무작위
  cache.put(AUTH.SESSION_PREFIX + token, JSON.stringify({ id: user.id, hv: user.hash.slice(-16) }), AUTH.SESSION_SEC);
  getSheet_(SHEET.USERS).getRange(user._row, USER_COL.LAST_LOGIN).setValue(nowString_());
  return { data: { token: token, user: { id: user.id, name: user.name }, expiresInSec: AUTH.SESSION_SEC } };
}

/**
 * 토큰 확인. 통과하면 { id, name, token }.
 * 계정이 중지됐거나 비밀번호가 재설정됐으면 기존 토큰은 바로 무효가 된다.
 */
function requireSession_(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    throw userError_('로그인이 필요합니다.', 'AUTH');
  }
  const cache = CacheService.getScriptCache();
  const raw = cache.get(AUTH.SESSION_PREFIX + token);
  if (!raw) throw userError_('로그인이 만료되었습니다. 다시 로그인하세요.', 'AUTH');
  const s = JSON.parse(raw);
  const user = findUser_(s.id);
  if (!user || user.status !== USER_STATUS.ACTIVE || user.hash.slice(-16) !== s.hv) {
    cache.remove(AUTH.SESSION_PREFIX + token);
    throw userError_('계정 정보가 바뀌어 다시 로그인해야 합니다.', 'AUTH');
  }
  return { id: user.id, name: user.name, token: token };
}

function apiMe_(req, session) {
  return { data: { id: session.id, name: session.name } };
}

function apiLogout_(req, session) {
  CacheService.getScriptCache().remove(AUTH.SESSION_PREFIX + session.token);
  return { data: { loggedOut: true } };
}

/** 작업자 표기: "이름 (아이디)" */
function actorLabel_(session) {
  return session.name + ' (' + session.id + ')';
}

// ── 비밀번호 해시 ──

function hasPepper_() {
  return !!PropertiesService.getScriptProperties().getProperty(PEPPER_PROP);
}

/** 페퍼(서버 비밀값). create=true 면 없을 때 새로 만든다 */
function getPepper_(create) {
  const props = PropertiesService.getScriptProperties();
  let p = props.getProperty(PEPPER_PROP);
  if (!p && create) {
    p = randomHex_() + randomHex_();
    props.setProperty(PEPPER_PROP, p);
  }
  if (!p) throw userError_('아직 계정이 없습니다. 관리자가 스프레드시트 메뉴 [계정 관리 → 사용자 추가] 로 계정을 만들어야 합니다.', 'AUTH');
  return p;
}

/** 저장 형식: v1$반복횟수$base64(HMAC 결과) */
function hashPassword_(pw, salt, rounds) {
  rounds = rounds || AUTH.HASH_ROUNDS;
  const key = Utilities.newBlob(getPepper_(false)).getBytes();
  let h = Utilities.computeHmacSha256Signature(Utilities.newBlob(salt + '\u0000' + pw).getBytes(), key);
  for (let i = 1; i < rounds; i++) h = Utilities.computeHmacSha256Signature(h, key);
  return 'v1$' + rounds + '$' + Utilities.base64Encode(h);
}

function verifyPassword_(pw, salt, stored) {
  const m = /^v1\$(\d+)\$/.exec(stored || '');
  const actual = hashPassword_(pw, salt, m ? Number(m[1]) : AUTH.HASH_ROUNDS);
  return !!m && safeEqual_(actual, stored);
}

/** 두 문자열을 SHA-256 으로 바꿔 끝까지 비교 (비교 시간으로 내용을 추측하기 어렵게) */
function safeEqual_(a, b) {
  const da = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, a, Utilities.Charset.UTF_8);
  const db = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, b, Utilities.Charset.UTF_8);
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= da[i] ^ db[i];
  return diff === 0;
}

function randomHex_() {
  return toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random(), Utilities.Charset.UTF_8));
}

function shortHash_(s) {
  return toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)).slice(0, 32);
}

function toHex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// ── 사용자 시트 ──

/** 사용자 시트 → [{_row, id, name, hash, salt, status}] */
function readUsers_() {
  const sh = getSheet_(SHEET.USERS);
  if (sh.getLastRow() <= 1) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS[SHEET.USERS].length).getValues()
    .map(function (r, i) {
      return {
        _row: i + 2,
        id: String(r[USER_COL.ID - 1]).trim().toLowerCase(),
        name: String(r[USER_COL.NAME - 1]).trim(),
        hash: String(r[USER_COL.HASH - 1]).trim(),
        salt: String(r[USER_COL.SALT - 1]).trim(),
        status: String(r[USER_COL.STATUS - 1]).trim(),
      };
    })
    .filter(function (u) { return u.id; });
}

function findUser_(id) {
  const users = readUsers_();
  for (let i = 0; i < users.length; i++) if (users[i].id === id) return users[i];
  return null;
}

function validateNewPassword_(pw) {
  if (typeof pw !== 'string' || pw.length < AUTH.PW_MIN) throw userError_('비밀번호는 ' + AUTH.PW_MIN + '자 이상이어야 합니다.');
  if (pw.length > AUTH.PW_MAX) throw userError_('비밀번호는 ' + AUTH.PW_MAX + '자 이하여야 합니다.');
}

/** 계정 추가 (메뉴·테스트에서 호출) */
function addUser_(id, name, pw) {
  id = optText_(id).toLowerCase();
  name = cleanText_(name);
  if (!AUTH.ID_RE.test(id)) throw userError_('아이디는 영문 소문자·숫자로 시작하고 소문자·숫자·_ . - 만 쓸 수 있습니다 (3~30자).');
  if (!name || name.length > LIMIT.AUTHOR) throw userError_('이름은 1~' + LIMIT.AUTHOR + '자로 입력하세요.');
  validateNewPassword_(pw);
  return withLock_(function () {
    if (findUser_(id)) throw userError_('이미 있는 아이디입니다: ' + id);
    getPepper_(true);
    const salt = randomHex_();
    const sh = getSheet_(SHEET.USERS);
    sh.getRange(sh.getLastRow() + 1, 1, 1, HEADERS[SHEET.USERS].length).setValues([[
      id, sheetSafe_(name), hashPassword_(pw, salt), salt, USER_STATUS.ACTIVE, nowString_(), '',
    ]]);
    SpreadsheetApp.flush();
    return { id: id, name: name };
  });
}

/** 비밀번호 재설정. 그 계정의 기존 로그인은 모두 무효가 된다 */
function resetUserPassword_(id, pw) {
  id = optText_(id).toLowerCase();
  validateNewPassword_(pw);
  return withLock_(function () {
    const u = findUser_(id);
    if (!u) throw userError_('없는 아이디입니다: ' + id);
    const salt = randomHex_();
    getSheet_(SHEET.USERS).getRange(u._row, USER_COL.HASH, 1, 2).setValues([[hashPassword_(pw, salt), salt]]);
    SpreadsheetApp.flush();
  });
}

/** 사용 ↔ 중지 전환. 바뀐 상태를 돌려준다 */
function toggleUserStatus_(id) {
  id = optText_(id).toLowerCase();
  return withLock_(function () {
    const u = findUser_(id);
    if (!u) throw userError_('없는 아이디입니다: ' + id);
    const next = u.status === USER_STATUS.ACTIVE ? USER_STATUS.DISABLED : USER_STATUS.ACTIVE;
    getSheet_(SHEET.USERS).getRange(u._row, USER_COL.STATUS).setValue(next);
    SpreadsheetApp.flush();
    return next;
  });
}

/** 계정 삭제 (테스트 정리용. 메뉴에는 없음 — 기록을 남기려면 중지를 쓴다) */
function deleteUser_(id) {
  return withLock_(function () {
    const u = findUser_(optText_(id).toLowerCase());
    if (u) getSheet_(SHEET.USERS).deleteRow(u._row);
  });
}

function clearLoginLock_(id) {
  CacheService.getScriptCache().remove(AUTH.FAIL_PREFIX + shortHash_(optText_(id).toLowerCase()));
}

// ── 스프레드시트 메뉴 (계정 관리) ──

function onOpen() {
  SpreadsheetApp.getUi().createMenu('계정 관리')
    .addItem('사용자 추가', 'menuAddUser')
    .addItem('비밀번호 재설정', 'menuResetPassword')
    .addItem('계정 중지/재사용', 'menuToggleUser')
    .addSeparator()
    .addItem('로그인 잠금 풀기', 'menuClearLoginLock')
    .addToUi();
}

/** 입력 창. 취소하면 null */
function promptText_(ui, title, message) {
  const r = ui.prompt(title, message, ui.ButtonSet.OK_CANCEL);
  return r.getSelectedButton() === ui.Button.OK ? r.getResponseText() : null;
}

function menuAddUser() {
  const ui = SpreadsheetApp.getUi();
  const id = promptText_(ui, '사용자 추가 (1/3)', '아이디 — 영문 소문자·숫자·_ . - (3~30자)');
  if (id === null) return;
  const name = promptText_(ui, '사용자 추가 (2/3)', '이름 — 화면과 작성자 칸에 표시됩니다 (가상 이름 권장)');
  if (name === null) return;
  const pw = promptText_(ui, '사용자 추가 (3/3)', '비밀번호 — ' + AUTH.PW_MIN + '자 이상\n⚠ 입력하는 글자가 화면에 보입니다. 주변을 확인하세요.');
  if (pw === null) return;
  try {
    const u = addUser_(id, name, pw);
    ui.alert('추가했습니다: ' + u.id + ' (' + u.name + ')');
  } catch (e) {
    ui.alert('추가하지 못했습니다: ' + e.message);
  }
}

function menuResetPassword() {
  const ui = SpreadsheetApp.getUi();
  const id = promptText_(ui, '비밀번호 재설정 (1/2)', '아이디');
  if (id === null) return;
  const pw = promptText_(ui, '비밀번호 재설정 (2/2)', '새 비밀번호 — ' + AUTH.PW_MIN + '자 이상\n⚠ 입력하는 글자가 화면에 보입니다.');
  if (pw === null) return;
  try {
    resetUserPassword_(id, pw);
    clearLoginLock_(id);
    ui.alert('재설정했습니다. 이 계정으로 로그인돼 있던 화면은 다시 로그인해야 합니다.');
  } catch (e) {
    ui.alert('재설정하지 못했습니다: ' + e.message);
  }
}

function menuToggleUser() {
  const ui = SpreadsheetApp.getUi();
  const id = promptText_(ui, '계정 중지/재사용', '아이디 (사용 중이면 중지, 중지면 다시 사용)');
  if (id === null) return;
  try {
    ui.alert(optText_(id).toLowerCase() + ' → ' + toggleUserStatus_(id));
  } catch (e) {
    ui.alert('바꾸지 못했습니다: ' + e.message);
  }
}

function menuClearLoginLock() {
  const ui = SpreadsheetApp.getUi();
  const id = promptText_(ui, '로그인 잠금 풀기', '잠긴 아이디');
  if (id === null) return;
  clearLoginLock_(id);
  ui.alert('잠금을 풀었습니다: ' + optText_(id).toLowerCase());
}

// ───────────────────────── 조회 API ─────────────────────────

/** 부서·항목 목록과 예산 행 전체 */
function apiMeta_() {
  const budgets = readBudgets_();
  return {
    data: {
      year: BUDGET_YEAR,
      depts: unique_(budgets.map(function (b) { return b.dept; })),
      items: unique_(budgets.map(function (b) { return b.item; })),
      budgets: budgets,
    },
  };
}

/** 지출 목록. 필터: dept, item, from, to(YYYY-MM-DD), includeDeleted(기본 false). 일자 내림차순 */
function apiList_(req) {
  const dept = optText_(req.dept);
  const item = optText_(req.item);
  const from = optDate_(req.from, '시작일');
  const to = optDate_(req.to, '종료일');
  if (from && to && from > to) throw userError_('시작일이 종료일보다 늦습니다.');
  const includeDeleted = req.includeDeleted === true;

  const rows = readExpenses_().filter(function (r) {
    if (!includeDeleted && r.status !== STATUS.ACTIVE) return false;
    if (dept && r.dept !== dept) return false;
    if (item && r.item !== item) return false;
    if (from && r.date < from) return false;
    if (to && r.date > to) return false;
    return true;
  });

  rows.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.id < b.id ? 1 : -1;
  });
  return { data: rows.map(publicExpense_) };
}

/**
 * 항목별 예산 대비 집행률. dept 가 있으면 그 부서만, 없으면 전 부서 합계.
 * 집행액 = BUDGET_YEAR 연도의 '정상' 지출 합계 (기간 필터와 무관한 연간 기준).
 */
function apiSummary_(req) {
  const dept = optText_(req.dept);
  const budgets = readBudgets_().filter(function (b) { return !dept || b.dept === dept; });
  if (dept && budgets.length === 0) throw userError_('등록되지 않은 부서입니다: ' + dept);

  const byItem = {};
  const order = [];
  budgets.forEach(function (b) {
    if (!byItem[b.item]) { byItem[b.item] = { item: b.item, budget: 0, spent: 0 }; order.push(b.item); }
    byItem[b.item].budget += b.budget;
  });

  readExpenses_().forEach(function (r) {
    if (r.status !== STATUS.ACTIVE) return;
    if (r.date.slice(0, 4) !== BUDGET_YEAR) return;
    if (dept && r.dept !== dept) return;
    if (byItem[r.item]) byItem[r.item].spent += r.amount;
  });

  const rows = order.map(function (k) { return withRate_(byItem[k]); });
  const total = withRate_(rows.reduce(function (acc, r) {
    acc.budget += r.budget; acc.spent += r.spent; return acc;
  }, { item: '합계', budget: 0, spent: 0 }));

  return { data: { year: BUDGET_YEAR, dept: dept || '', rows: rows, total: total } };
}

// ───────────────────────── 쓰기 API ─────────────────────────

/** 지출 등록. 검증 → 잠금 → ID 발급 → 행 추가 → 변경이력 → 예산 초과 경고. 작성자는 로그인한 사람 */
function apiCreate_(req, session) {
  const input = validateExpenseInput_(req);
  input.author = session.name; // 화면에서 보낸 작성자 값은 쓰지 않는다
  return withLock_(function () {
    const sh = getSheet_(SHEET.EXPENSE);
    const rec = {
      id: nextId_(sh),
      date: input.date,
      dept: input.dept,
      item: input.item,
      amount: input.amount,
      memo: input.memo,
      author: input.author,
      status: STATUS.ACTIVE,
      updated: nowString_(),
    };
    sh.getRange(sh.getLastRow() + 1, 1, 1, HEADERS[SHEET.EXPENSE].length).setValues([toSheetRow_(rec)]);
    appendHistory_('등록', rec.id, null, rec, actorLabel_(session));
    SpreadsheetApp.flush();
    return { data: rec, warnings: budgetWarnings_(rec.dept, rec.item, rec.date) };
  });
}

/**
 * 지출 수정. 검증 → 잠금 → 대상 다시 읽기 → 행 갱신 → 변경이력(이전값/새값) → 예산 초과 경고.
 * 작성자는 처음 등록한 사람 그대로 두고, 누가 고쳤는지는 변경이력의 작업자에 남는다.
 * 같은 행을 동시에 고치면 나중 저장이 덮어쓴다 (prd Q5).
 */
function apiUpdate_(req, session) {
  const id = requireExpenseId_(req.id);
  const input = validateExpenseInput_(req);
  return withLock_(function () {
    const before = findExpense_(id);
    if (!before) throw userError_('없는 지출입니다: ' + id);
    if (before.status !== STATUS.ACTIVE) throw userError_('삭제된 지출은 수정할 수 없습니다: ' + id);

    const after = Object.assign({}, before, {
      date: input.date, dept: input.dept, item: input.item, amount: input.amount, memo: input.memo,
    });
    if (['date', 'dept', 'item', 'amount', 'memo'].every(function (k) { return before[k] === after[k]; })) {
      throw userError_('바뀐 내용이 없습니다.');
    }
    after.updated = nowString_();
    getSheet_(SHEET.EXPENSE).getRange(before._row, 1, 1, HEADERS[SHEET.EXPENSE].length).setValues([toSheetRow_(after)]);
    appendHistory_('수정', id, before, after, actorLabel_(session));
    SpreadsheetApp.flush();
    return { data: publicExpense_(after), warnings: budgetWarnings_(after.dept, after.item, after.date) };
  });
}

/** 지출 삭제. 행은 지우지 않고 상태만 '삭제'로 바꾼다 */
function apiDelete_(req, session) {
  const id = requireExpenseId_(req.id);
  return withLock_(function () {
    const before = findExpense_(id);
    if (!before) throw userError_('없는 지출입니다: ' + id);
    if (before.status !== STATUS.ACTIVE) throw userError_('이미 삭제된 지출입니다: ' + id);

    const after = Object.assign({}, before, { status: STATUS.DELETED, updated: nowString_() });
    const sh = getSheet_(SHEET.EXPENSE);
    sh.getRange(before._row, COL.STATUS, 1, 2).setValues([[after.status, after.updated]]);
    appendHistory_('삭제', id, before, after, actorLabel_(session));
    SpreadsheetApp.flush();
    return { data: publicExpense_(after) };
  });
}

/** 변경이력 조회. id 가 있으면 그 지출만. 최신순, limit 기본 50 (최대 200) */
function apiHistory_(req) {
  const id = optText_(req.id).toUpperCase();
  if (id && !/^E\d+$/.test(id)) throw userError_('지출 ID 형식이 올바르지 않습니다 (예: E0001): ' + id);
  let limit = Number(req.limit) || 50;
  limit = Math.max(1, Math.min(200, Math.floor(limit)));

  const sh = getSheet_(SHEET.HISTORY);
  if (sh.getLastRow() <= 1) return { data: [] };
  const width = HEADERS[SHEET.HISTORY].length;
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues()
    .map(function (r, i) {
      return {
        seq: i + 1,
        at: toDateTimeString_(r[0]),
        action: String(r[1]),
        targetId: String(r[2]).trim(),
        before: parseJson_(r[3]),
        after: parseJson_(r[4]),
        actor: String(r[5] || ''),
      };
    })
    .filter(function (h) { return h.targetId && (!id || h.targetId === id); });

  rows.reverse(); // 시트는 시간순으로 쌓이므로 뒤집으면 최신순
  return { data: rows.slice(0, limit) };
}

function requireExpenseId_(v) {
  const id = optText_(v).toUpperCase();
  if (!/^E\d+$/.test(id)) throw userError_('지출 ID 가 올바르지 않습니다: ' + (id || '(없음)'));
  return id;
}

function findExpense_(id) {
  const rows = readExpenses_();
  for (let i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
  return null;
}

function parseJson_(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch (_) { return { raw: s }; }
}

// ───────────────────────── 검증 ─────────────────────────

/**
 * 지출 입력값 검증. 통과하면 정리된 값을 돌려주고, 아니면 userError 를 던진다.
 * 문제가 여러 개면 한 번에 모아서 알려 준다.
 */
function validateExpenseInput_(req) {
  const errors = [];
  const out = {};

  out.date = optText_(req.date);
  if (!out.date) errors.push('일자를 입력하세요.');
  else if (!isValidDate_(out.date)) errors.push('일자 형식이 올바르지 않습니다 (YYYY-MM-DD).');

  out.amount = parseAmount_(req.amount);
  if (out.amount === null) errors.push('금액은 1원 이상의 정수로 입력하세요.');
  else if (out.amount > LIMIT.AMOUNT_MAX) errors.push('금액이 너무 큽니다 (최대 ' + won_(LIMIT.AMOUNT_MAX) + '원).');

  out.dept = optText_(req.dept);
  out.item = optText_(req.item);
  const budgets = readBudgets_();
  if (!out.dept) errors.push('부서를 선택하세요.');
  else if (!budgets.some(function (b) { return b.dept === out.dept; })) errors.push('등록되지 않은 부서입니다: ' + out.dept);
  if (!out.item) errors.push('항목을 선택하세요.');
  else if (!budgets.some(function (b) { return b.item === out.item; })) errors.push('등록되지 않은 항목입니다: ' + out.item);
  if (out.dept && out.item && !findBudget_(budgets, out.dept, out.item) &&
      budgets.some(function (b) { return b.dept === out.dept; }) &&
      budgets.some(function (b) { return b.item === out.item; })) {
    errors.push('예산이 없는 부서·항목 조합입니다: ' + out.dept + ' / ' + out.item);
  }

  out.memo = cleanText_(req.memo);
  if (!out.memo) errors.push('내용을 입력하세요.');
  else if (out.memo.length > LIMIT.MEMO) errors.push('내용은 ' + LIMIT.MEMO + '자 이하로 입력하세요.');

  if (errors.length) throw userError_(errors.join(' / '));
  return out;
}

/** 숫자 또는 숫자 문자열 → 양의 정수. 아니면 null (0, 음수, 소수, 쉼표·문자 포함은 거절) */
function parseAmount_(v) {
  let n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\d+$/.test(v.trim())) n = Number(v.trim());
  else return null;
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** 앞뒤 공백·제어문자 제거 */
function cleanText_(v) {
  return optText_(v).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
}

/** 시트에 쓸 때 수식으로 해석되지 않도록 = + - @ 로 시작하는 문자열 앞에 ' 를 붙인다 */
function sheetSafe_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function findBudget_(budgets, dept, item) {
  for (let i = 0; i < budgets.length; i++) {
    if (budgets[i].dept === dept && budgets[i].item === item) return budgets[i];
  }
  return null;
}

/** 저장 후 해당 부서·항목의 연간 집행액이 예산을 넘으면 경고 문구를 돌려준다 */
function budgetWarnings_(dept, item, date) {
  if (date.slice(0, 4) !== BUDGET_YEAR) {
    return [date.slice(0, 4) + '년 지출은 ' + BUDGET_YEAR + '년 예산 집행률 계산에 포함되지 않습니다.'];
  }
  const b = findBudget_(readBudgets_(), dept, item);
  if (!b) return [];
  const spent = readExpenses_().reduce(function (sum, r) {
    return (r.status === STATUS.ACTIVE && r.dept === dept && r.item === item &&
            r.date.slice(0, 4) === BUDGET_YEAR) ? sum + r.amount : sum;
  }, 0);
  if (spent <= b.budget) return [];
  const rate = b.budget > 0 ? Math.round((spent / b.budget) * 1000) / 10 : null;
  return [dept + ' ' + item + ' 예산 초과: 집행 ' + won_(spent) + '원 / 예산 ' + won_(b.budget) + '원' +
          (rate === null ? '' : ' (' + rate + '%)') + ', 초과액 ' + won_(spent - b.budget) + '원'];
}

// ───────────────────────── 쓰기 도우미 ─────────────────────────

/** 스크립트 전체 잠금 안에서 fn 실행. 동시 저장 시 ID 중복·행 덮어쓰기를 막는다 */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LIMIT.LOCK_WAIT_MS)) {
    throw userError_('다른 저장이 진행 중입니다. 잠시 후 다시 시도하세요.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** 지출 시트의 가장 큰 ID 번호 + 1 (반드시 잠금 안에서 호출) */
function nextId_(sh) {
  let max = 0;
  if (sh.getLastRow() > 1) {
    sh.getRange(2, COL.ID, sh.getLastRow() - 1, 1).getValues().forEach(function (r) {
      const m = /^E(\d+)$/.exec(String(r[0]).trim());
      if (m) max = Math.max(max, Number(m[1]));
    });
  }
  return formatId_(max + 1);
}

function toSheetRow_(rec) {
  return [rec.id, rec.date, sheetSafe_(rec.dept), sheetSafe_(rec.item), rec.amount,
          sheetSafe_(rec.memo), sheetSafe_(rec.author), rec.status, rec.updated];
}

/** 변경이력 1행 추가. 이전값/새값은 JSON 문자열, 작업자는 "이름 (아이디)" (반드시 잠금 안에서 호출) */
function appendHistory_(action, id, before, after, actor) {
  const sh = getSheet_(SHEET.HISTORY);
  const row = [
    nowString_(), action, id,
    before ? JSON.stringify(publicExpense_(before)) : '',
    after ? JSON.stringify(publicExpense_(after)) : '',
    sheetSafe_(actor || ''),
  ];
  sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setValues([row]);
}

function won_(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// ───────────────────────── 시트 읽기 ─────────────────────────

/** 예산 시트 → [{dept, item, budget}] */
function readBudgets_() {
  const sh = getSheet_(SHEET.BUDGET);
  if (sh.getLastRow() <= 1) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues()
    .filter(function (r) { return String(r[0]).trim() && String(r[1]).trim(); })
    .map(function (r) {
      return { dept: String(r[0]).trim(), item: String(r[1]).trim(), budget: Number(r[2]) || 0 };
    });
}

/** 지출 시트 → [{_row, id, date, dept, item, amount, memo, author, status, updated}] (_row: 시트 행 번호) */
function readExpenses_() {
  const sh = getSheet_(SHEET.EXPENSE);
  if (sh.getLastRow() <= 1) return [];
  const width = HEADERS[SHEET.EXPENSE].length;
  return sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues()
    .map(function (r, i) {
      return {
        _row: i + 2,
        id: String(r[COL.ID - 1]).trim(),
        date: toDateString_(r[COL.DATE - 1]),
        dept: String(r[COL.DEPT - 1]).trim(),
        item: String(r[COL.ITEM - 1]).trim(),
        amount: Number(r[COL.AMOUNT - 1]) || 0,
        memo: String(r[COL.MEMO - 1]),
        author: String(r[COL.AUTHOR - 1]),
        status: String(r[COL.STATUS - 1]).trim(),
        updated: toDateTimeString_(r[COL.UPDATED - 1]),
      };
    })
    .filter(function (r) { return r.id; });
}

function getSheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw userError_('시트가 없습니다: ' + name + ' (편집기에서 setupSheets 를 실행하세요)');
  return sh;
}

// ───────────────────────── 요청·응답 도우미 ─────────────────────────

function parseRequest_(e) {
  if (!e || !e.postData || !e.postData.contents) throw userError_('요청 본문이 비어 있습니다.');
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (_) {
    throw userError_('요청 본문이 올바른 JSON 이 아닙니다.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw userError_('요청 형식이 올바르지 않습니다.');
  if (typeof body.action !== 'string' || !body.action) throw userError_('action 이 없습니다.');
  return body;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** 사용자에게 그대로 보여 줄 오류 (입력 잘못 등) */
function userError_(message, code) {
  const err = new Error(message);
  err.isUser = true;
  err.code = code || '';
  return err;
}

/** 시트 내부 정보(_row)를 뺀 응답용 객체 */
function publicExpense_(r) {
  return {
    id: r.id, date: r.date, dept: r.dept, item: r.item, amount: r.amount,
    memo: r.memo, author: r.author, status: r.status, updated: r.updated,
  };
}

function withRate_(o) {
  return {
    item: o.item,
    budget: o.budget,
    spent: o.spent,
    remaining: o.budget - o.spent,
    rate: o.budget > 0 ? Math.round((o.spent / o.budget) * 1000) / 10 : null, // 소수 첫째 자리 %
  };
}

function optText_(v) {
  if (v === undefined || v === null) return '';
  return String(v).trim();
}

/** 비어 있으면 '', 있으면 유효한 YYYY-MM-DD 인지 검사 */
function optDate_(v, label) {
  const s = optText_(v);
  if (!s) return '';
  if (!isValidDate_(s)) throw userError_(label + ' 형식이 올바르지 않습니다 (YYYY-MM-DD): ' + s);
  return s;
}

function isValidDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const p = s.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
}

/** 시트 값이 날짜 객체로 바뀌어 있어도 YYYY-MM-DD 문자열로 맞춘다 */
function toDateString_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return String(v).trim();
}

function toDateTimeString_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss');
  return String(v).trim();
}

function unique_(arr) {
  const seen = {};
  return arr.filter(function (x) { if (seen[x]) return false; seen[x] = true; return true; });
}

// ───────────────────────── 편집기 테스트 함수 ─────────────────────────
// 웹 요청과 똑같이 doPost 를 거쳐 실행한다. 결과는 아래 '실행 로그'에서 확인.
// 각 테스트는 임시 계정(zztest…)을 만들어 로그인하고, 끝나면 그 계정을 지운다.

function callApi_(body, token) {
  const req = Object.assign({ token: token || '' }, body);
  const out = doPost({ postData: { contents: JSON.stringify(req), type: 'text/plain' } });
  return JSON.parse(out.getContent());
}

/** 응답이 실패면 서버가 보낸 이유를 담아 멈춘다 (data 가 없어 엉뚱한 TypeError 가 나지 않게) */
function expectOk_(res, label) {
  if (!res.ok) {
    let hint = '';
    if (/시트가 없습니다/.test(res.error)) hint = ' → setupSheets 를 먼저 실행하세요.';
    throw new Error('[' + label + '] 서버가 거절함: ' + res.error + (res.code ? ' (' + res.code + ')' : '') + hint);
  }
  return res;
}

/** 임시 계정으로 로그인해 fn(token, cred) 실행 후 계정 삭제 */
function withTestUser_(fn) {
  const cred = { id: 'zztest' + Math.floor(Math.random() * 1e6), name: '테스트봇', pw: Utilities.getUuid() };
  addUser_(cred.id, cred.name, cred.pw);
  try {
    const login = expectOk_(callApi_({ action: 'login', id: cred.id, password: cred.pw }), '테스트 계정 로그인');
    return fn(login.data.token, cred);
  } finally {
    deleteUser_(cred.id);
    clearLoginLock_(cred.id);
  }
}

function test_login() {
  withTestUser_(function (token, cred) {
    Logger.log('[me] %s', JSON.stringify(callApi_({ action: 'me' }, token)));
    Logger.log('[토큰 없이 meta] %s', JSON.stringify(callApi_({ action: 'meta' })));
    Logger.log('[가짜 토큰] %s', JSON.stringify(callApi_({ action: 'meta' }, 'a'.repeat(64))));
    Logger.log('[틀린 비밀번호] %s', JSON.stringify(callApi_({ action: 'login', id: cred.id, password: 'wrong-password' })));
    Logger.log('[없는 아이디] %s', JSON.stringify(callApi_({ action: 'login', id: 'nobody-here', password: 'wrong-password' })));
    clearLoginLock_('nobody-here');

    Logger.log('[로그아웃] %s', JSON.stringify(callApi_({ action: 'logout' }, token)));
    Logger.log('[로그아웃 후 meta] %s (기대 AUTH)', JSON.stringify(callApi_({ action: 'meta' }, token)));

    const t2 = expectOk_(callApi_({ action: 'login', id: cred.id, password: cred.pw }), '재로그인').data.token;
    toggleUserStatus_(cred.id);
    Logger.log('[계정 중지 후 meta] %s (기대 AUTH)', JSON.stringify(callApi_({ action: 'meta' }, t2)));
    toggleUserStatus_(cred.id);

    for (let i = 0; i < AUTH.MAX_FAILS; i++) callApi_({ action: 'login', id: cred.id, password: 'bad' });
    Logger.log('[%s회 실패 후 맞는 비밀번호] %s (기대 LOCKED)', AUTH.MAX_FAILS,
      JSON.stringify(callApi_({ action: 'login', id: cred.id, password: cred.pw })));
    clearLoginLock_(cred.id);

    const t0 = Date.now();
    hashPassword_('timing-check', 'salt');
    Logger.log('비밀번호 해시 1회 계산 시간: %sms (반복 %s회)', Date.now() - t0, AUTH.HASH_ROUNDS);
  });
}

function test_meta() {
  withTestUser_(function (token) {
    const res = expectOk_(callApi_({ action: 'meta' }, token), 'meta');
    Logger.log('ok=%s 부서=%s 항목=%s 예산행=%s',
      res.ok, JSON.stringify(res.data.depts), JSON.stringify(res.data.items), res.data.budgets.length);
  });
}

function test_list() {
  withTestUser_(function (token) {
    const all = expectOk_(callApi_({ action: 'list' }, token), 'list 전체');
    Logger.log('[전체] ok=%s 건수=%s 첫 행=%s', all.ok, all.data.length, JSON.stringify(all.data[0]));

    const dev = expectOk_(callApi_({ action: 'list', dept: '개발팀', item: '교육비' }, token), 'list 개발팀·교육비');
    Logger.log('[개발팀·교육비] 건수=%s (초기 데이터 기준 3)', dev.data.length);

    const q1 = expectOk_(callApi_({ action: 'list', from: '2026-01-01', to: '2026-03-31' }, token), 'list 1분기');
    Logger.log('[2026 1분기] 건수=%s (기대 10)', q1.data.length);

    const bad = callApi_({ action: 'list', from: '2026-13-01' }, token);
    Logger.log('[잘못된 날짜] ok=%s error=%s (기대 ok=false)', bad.ok, bad.error);
  });
}

function test_summary() {
  withTestUser_(function (token) {
    const all = expectOk_(callApi_({ action: 'summary' }, token), 'summary 전체');
    all.data.rows.concat([all.data.total]).forEach(function (r) {
      Logger.log('  ' + r.item + ': 예산 ' + r.budget + ' / 집행 ' + r.spent +
        ' / 잔액 ' + r.remaining + ' / 집행률 ' + r.rate + '퍼센트');
    });
    const dev = expectOk_(callApi_({ action: 'summary', dept: '개발팀' }, token), 'summary 개발팀');
    const edu = dev.data.rows.filter(function (r) { return r.item === '교육비'; })[0];
    Logger.log('[개발팀 교육비] 집행률 ' + edu.rate + '퍼센트 (초기 데이터 기준 93.3)');
  });
}

function test_errors() {
  withTestUser_(function (token) {
    Logger.log('[없는 action] %s', JSON.stringify(callApi_({ action: 'nope' }, token)));
    Logger.log('[action 누락] %s', JSON.stringify(callApi_({}, token)));
    Logger.log('[깨진 JSON] %s', doPost({ postData: { contents: '{not json' } }).getContent());
    Logger.log('[관리 함수 호출 시도] %s', JSON.stringify(callApi_({ action: 'setupSheets' }, token)));
    Logger.log('[계정 추가 호출 시도] %s', JSON.stringify(callApi_({ action: 'addUser_' }, token)));
  });
}

/**
 * ⚠ 실제로 지출 3건과 변경이력 3행을 추가한다. 끝난 뒤 깨끗하게 하려면 resetSheets 실행.
 */
function test_create() {
  withTestUser_(function (token, cred) {
    const base = { action: 'create', date: '2026-12-01', dept: '기획팀', item: '회의비',
                   amount: 50000, memo: '테스트 등록', author: '보낸 작성자는 무시되어야 함' };
    const merge = function (o) { return Object.assign({}, base, o); };

    [
      ['금액 0', { amount: 0 }],
      ['금액 음수', { amount: -1000 }],
      ['금액 소수', { amount: 1.5 }],
      ['금액 문자', { amount: 'abc' }],
      ['금액 쉼표', { amount: '1,000' }],
      ['없는 부서', { dept: '인사팀' }],
      ['없는 항목', { item: '식비' }],
      ['잘못된 일자', { date: '2026-02-30' }],
      ['내용 없음', { memo: '   ' }],
      ['여러 오류', { amount: 0, dept: '', memo: '' }],
    ].forEach(function (c) {
      const res = callApi_(merge(c[1]), token);
      Logger.log('[거절 기대] %s → ok=%s %s', c[0], res.ok, res.error || '');
    });

    const ok = callApi_(base, token);
    Logger.log('[정상] ok=%s id=%s 작성자=%s (기대 %s) warnings=%s', ok.ok, ok.data && ok.data.id,
      ok.data && ok.data.author, cred.name, JSON.stringify(ok.warnings));

    const formula = callApi_(merge({ memo: '=1+1 수식 주입 시도', amount: '12000' }), token);
    Logger.log('[수식 내용] ok=%s id=%s 저장된 내용=%s', formula.ok, formula.data && formula.data.id,
      formula.data && formula.data.memo);

    const over = callApi_(merge({ dept: '개발팀', item: '교육비', amount: 300000, memo: '예산 초과 시험' }), token);
    Logger.log('[예산 초과] ok=%s id=%s warnings=%s', over.ok, over.data && over.data.id, JSON.stringify(over.warnings));

    const hist = getSheet_(SHEET.HISTORY);
    const last = hist.getRange(hist.getLastRow(), 1, 1, HEADERS[SHEET.HISTORY].length).getValues()[0];
    Logger.log('변경이력 마지막 행: 작업=%s 대상=%s 작업자=%s', last[1], last[2], last[5]);
  });
}

/** 테스트용 지출 1건 등록 후 ID 반환 */
function createTestExpense_(token, memo) {
  return expectOk_(callApi_({ action: 'create', date: '2026-12-02', dept: '영업팀', item: '회의비',
    amount: 10000, memo: memo }, token), '테스트 지출 등록').data.id;
}

/** ⚠ 실제로 지출 1건을 추가하고 수정한다 (변경이력 2행). 정리하려면 resetSheets */
function test_update() {
  withTestUser_(function (token) {
    const id = createTestExpense_(token, '수정 테스트용');
    const base = { action: 'update', id: id, date: '2026-12-02', dept: '영업팀', item: '회의비', amount: 10000, memo: '수정 테스트용' };
    const merge = function (o) { return Object.assign({}, base, o); };

    Logger.log('[바뀐 것 없음] %s', JSON.stringify(callApi_(base, token)));
    Logger.log('[금액 0] %s', JSON.stringify(callApi_(merge({ amount: 0 }), token)));
    Logger.log('[없는 ID] %s', JSON.stringify(callApi_(merge({ id: 'E9999' }), token)));
    Logger.log('[ID 형식 오류] %s', JSON.stringify(callApi_(merge({ id: '1; DROP' }), token)));

    const ok = expectOk_(callApi_(merge({ amount: 25000, memo: '금액·내용 수정됨' }), token), '정상 수정');
    Logger.log('[정상 수정] 금액=%s 내용=%s 작성자=%s 수정일시=%s', ok.data.amount, ok.data.memo, ok.data.author, ok.data.updated);

    const h = expectOk_(callApi_({ action: 'history', id: id }, token), '이력');
    Logger.log('[이력] %s건 (기대 2: 수정, 등록) → %s', h.data.length,
      h.data.map(function (x) { return x.action + '(' + (x.before ? x.before.amount : '-') + '→' + x.after.amount + ')'; }).join(', '));
  });
}

/** ⚠ 실제로 지출 1건을 추가하고 삭제 상태로 바꾼다 (변경이력 2행). 정리하려면 resetSheets */
function test_delete() {
  withTestUser_(function (token) {
    const id = createTestExpense_(token, '삭제 테스트용');
    const del = expectOk_(callApi_({ action: 'delete', id: id }, token), '삭제');
    Logger.log('[삭제] 상태=%s', del.data.status);
    Logger.log('[다시 삭제] %s (기대 거절)', JSON.stringify(callApi_({ action: 'delete', id: id }, token)));
    Logger.log('[삭제 후 수정] %s (기대 거절)', JSON.stringify(callApi_({ action: 'update', id: id, date: '2026-12-02',
      dept: '영업팀', item: '회의비', amount: 1, memo: 'x' }, token)));

    const shown = expectOk_(callApi_({ action: 'list' }, token), 'list').data.some(function (r) { return r.id === id; });
    const all = expectOk_(callApi_({ action: 'list', includeDeleted: true }, token), 'list 삭제 포함').data
      .filter(function (r) { return r.id === id; })[0];
    Logger.log('[기본 목록에 보임] %s (기대 false) / [삭제 포함 목록] 상태=%s', shown, all && all.status);
    Logger.log('[시트 행 유지] %s (기대 true)', !!findExpense_(id));
  });
}

function test_history() {
  withTestUser_(function (token) {
    const h = expectOk_(callApi_({ action: 'history', limit: 5 }, token), '최근 이력');
    h.data.forEach(function (x) { Logger.log('  %s %s %s by %s', x.at, x.action, x.targetId, x.actor); });
    Logger.log('[ID 형식 오류] %s', JSON.stringify(callApi_({ action: 'history', id: 'abc' }, token)));
  });
}

// ───────────────────────── 관리 함수 (편집기 전용) ─────────────────────────

/** 없는 시트만 만들고, 비어 있는 시트에만 가상 데이터를 넣는다. 여러 번 실행해도 안전. */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const budget = ensureSheet_(ss, SHEET.BUDGET);
  const expense = ensureSheet_(ss, SHEET.EXPENSE);
  const history = ensureSheet_(ss, SHEET.HISTORY);
  const users = ensureSheet_(ss, SHEET.USERS);

  const filled = [];
  if (budget.getLastRow() <= 1) {
    writeDemoBudgets_(budget);
    filled.push(SHEET.BUDGET);
  }
  if (expense.getLastRow() <= 1) {
    writeDemoExpenses_(expense);
    filled.push(SHEET.EXPENSE);
  }

  removeEmptyDefaultSheet_(ss);
  SpreadsheetApp.flush();
  logCounts_(budget, expense, history,
    filled.length ? '가상 데이터를 넣은 시트: ' + filled.join(', ') : '이미 데이터가 있어 그대로 둠');
  Logger.log('사용자 %s명%s', users.getLastRow() - 1,
    users.getLastRow() <= 1 ? ' — 스프레드시트를 새로고침한 뒤 메뉴 [계정 관리 → 사용자 추가] 로 계정을 만드세요.' : '');
}

/** 예산·지출·변경이력을 비우고 가상 데이터로 다시 채운다. 사용자 시트(계정)는 건드리지 않는다. */
function resetSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = [SHEET.BUDGET, SHEET.EXPENSE, SHEET.HISTORY].map(function (name) {
    const sh = ensureSheet_(ss, name);
    if (sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, sh.getMaxColumns()).clearContent();
    }
    return sh;
  });
  writeDemoBudgets_(sheets[0]);
  writeDemoExpenses_(sheets[1]);
  removeEmptyDefaultSheet_(ss);
  SpreadsheetApp.flush();
  logCounts_(sheets[0], sheets[1], sheets[2], '초기화 완료');
}

// ───────────────────────── 내부 도우미 ─────────────────────────

/** 시트가 없으면 만들고, 머리글·서식을 맞춘다. */
function ensureSheet_(ss, name) {
  const headers = HEADERS[name];
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);

  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sh.setFrozenRows(1);

  // 문자열로 다뤄야 하는 열은 '일반 텍스트' 서식 (날짜·ID 가 자동 변환되지 않도록)
  if (name === SHEET.EXPENSE) {
    [COL.ID, COL.DATE, COL.DEPT, COL.ITEM, COL.MEMO, COL.AUTHOR, COL.STATUS, COL.UPDATED]
      .forEach(function (c) { sh.getRange(2, c, sh.getMaxRows() - 1, 1).setNumberFormat('@'); });
    sh.getRange(2, COL.AMOUNT, sh.getMaxRows() - 1, 1).setNumberFormat('#,##0');
  } else if (name === SHEET.BUDGET) {
    sh.getRange(2, 1, sh.getMaxRows() - 1, 2).setNumberFormat('@');
    sh.getRange(2, 3, sh.getMaxRows() - 1, 1).setNumberFormat('#,##0');
  } else if (name === SHEET.HISTORY || name === SHEET.USERS) {
    sh.getRange(2, 1, sh.getMaxRows() - 1, headers.length).setNumberFormat('@');
  }
  return sh;
}

function writeDemoBudgets_(sh) {
  sh.getRange(2, 1, DEMO_BUDGETS.length, 3).setValues(DEMO_BUDGETS);
}

function writeDemoExpenses_(sh) {
  const now = nowString_();
  const rows = DEMO_EXPENSES.map(function (r, i) {
    // [ID, 일자, 부서, 항목, 금액, 내용, 작성자, 상태, 수정일시]
    return [formatId_(i + 1), r[0], r[1], r[2], r[3], r[4], r[5], STATUS.ACTIVE, now];
  });
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

/** 새 스프레드시트에 기본으로 있는 빈 시트(시트1/Sheet1)를 비어 있을 때만 지운다. */
function removeEmptyDefaultSheet_(ss) {
  ['시트1', 'Sheet1'].forEach(function (name) {
    const sh = ss.getSheetByName(name);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}

function formatId_(n) {
  return 'E' + ('0000' + n).slice(-4);
}

function nowString_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
}

function logCounts_(budget, expense, history, note) {
  Logger.log('%s | 예산 %s행, 지출 %s행, 변경이력 %s행',
    note, budget.getLastRow() - 1, expense.getLastRow() - 1, history.getLastRow() - 1);
}
