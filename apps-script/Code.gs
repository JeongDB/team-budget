/**
 * 팀 예산관리 — Apps Script (시트에 연결된 스크립트)
 *
 * ⚠ 가상 데이터 전용. 이 웹앱은 '실행: 나, 액세스: 모든 사용자'로 배포되므로
 *   웹앱 주소를 아는 사람은 누구나 읽고 쓸 수 있다. 실제 데이터를 넣지 말 것.
 *
 * 편집기에서만 실행하는 관리 함수 (웹 API 로 노출하지 않음):
 *   - setupSheets() : 없는 시트를 만들고, 비어 있으면 가상 데이터를 채운다 (재실행 안전)
 *   - resetSheets() : 세 시트를 모두 지우고 가상 데이터로 다시 채운다 (변경이력도 삭제)
 */

// ───────────────────────── 상수 ─────────────────────────

const TZ = 'Asia/Seoul';

const SHEET = {
  BUDGET: '예산',
  EXPENSE: '지출',
  HISTORY: '변경이력',
};

const HEADERS = {
  [SHEET.BUDGET]: ['부서', '항목', '연간예산'],
  [SHEET.EXPENSE]: ['ID', '일자', '부서', '항목', '금액', '내용', '작성자', '상태', '수정일시'],
  [SHEET.HISTORY]: ['일시', '작업', '대상ID', '이전값', '새값'],
};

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
    checkPassword_(req.password);           // 모든 요청은 비밀번호부터 확인
    if (req.action === 'login') return json_({ ok: true, data: { loggedIn: true }, warnings: [] });
    const handler = ROUTES[req.action];
    if (!handler) throw userError_('알 수 없는 요청입니다: ' + req.action);
    const result = handler(req);
    return json_({ ok: true, data: result.data, warnings: result.warnings || [] });
  } catch (err) {
    if (err && err.isUser) return json_({ ok: false, error: err.message, code: err.code || '' });
    console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: '서버 오류: ' + (err && err.message ? err.message : err) });
  }
}

// 웹에서 호출할 수 있는 action 목록. 관리 함수(setupSheets 등)는 여기에 넣지 않는다.
const ROUTES = {
  meta: apiMeta_,
  list: apiList_,
  summary: apiSummary_,
  create: apiCreate_,
};

const LIMIT = { MEMO: 200, AUTHOR: 30, AMOUNT_MAX: 1000000000, LOCK_WAIT_MS: 10000 };

// ───────────────────────── 비밀번호 확인 ─────────────────────────
// 비밀번호는 코드에 적지 않는다. Apps Script 편집기 → ⚙ 프로젝트 설정 → 스크립트 속성에
//   속성: APP_PASSWORD / 값: (원하는 비밀번호)  로 저장한다.
// 설정되지 않았으면 모든 API 를 거절한다(열린 채로 동작하지 않게).

const PASSWORD_PROP = 'APP_PASSWORD';
// 틀린 비밀번호가 10분 안에 10번 쌓이면 10분 동안 모든 로그인을 막는다.
// Apps Script 는 요청자 IP 를 알 수 없어 '전체' 기준으로 센다 → 공격자가 일부러 틀려서
// 정상 사용자까지 잠시 막을 수 있다(데모용 한계).
const AUTH = { MAX_FAILS: 10, WINDOW_SEC: 600, FAIL_DELAY_MS: 1000, CACHE_KEY: 'auth_fail_count' };

function checkPassword_(given) {
  const expected = PropertiesService.getScriptProperties().getProperty(PASSWORD_PROP);
  if (!expected) {
    throw userError_('서버에 비밀번호가 설정되지 않았습니다. 관리자가 Apps Script 스크립트 속성에 ' +
      PASSWORD_PROP + ' 를 추가해야 합니다.', 'NO_PASSWORD');
  }
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get(AUTH.CACHE_KEY) || 0);
  if (fails >= AUTH.MAX_FAILS) {
    throw userError_('비밀번호를 여러 번 틀려 잠시 막혔습니다. 10분 뒤 다시 시도하세요.', 'LOCKED');
  }
  if (typeof given !== 'string' || !given || !safeEqual_(given, expected)) {
    cache.put(AUTH.CACHE_KEY, String(fails + 1), AUTH.WINDOW_SEC);
    Utilities.sleep(AUTH.FAIL_DELAY_MS); // 무차별 대입 속도 늦추기
    throw userError_('비밀번호가 올바르지 않습니다.', 'AUTH');
  }
}

/** 두 문자열을 SHA-256 으로 바꿔 끝까지 비교 (비교 시간으로 내용을 추측하기 어렵게) */
function safeEqual_(a, b) {
  const da = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, a, Utilities.Charset.UTF_8);
  const db = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, b, Utilities.Charset.UTF_8);
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= da[i] ^ db[i];
  return diff === 0;
}

/** 편집기 전용: 비밀번호가 설정됐는지만 확인 (값은 출력하지 않음) */
function checkPasswordSetting() {
  const v = PropertiesService.getScriptProperties().getProperty(PASSWORD_PROP);
  if (!v) Logger.log('❌ %s 가 설정되지 않았습니다. 프로젝트 설정 → 스크립트 속성에서 추가하세요.', PASSWORD_PROP);
  else Logger.log('✅ %s 설정됨 (길이 %s자)%s', PASSWORD_PROP, v.length,
    v.length < 12 ? ' — 12자 이상을 권장합니다' : '');
}

/** 편집기 전용: 비밀번호를 여러 번 틀려 막혔을 때 즉시 풀기 */
function clearLoginLock() {
  CacheService.getScriptCache().remove(AUTH.CACHE_KEY);
  Logger.log('로그인 잠금을 풀었습니다.');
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

/** 지출 등록. 검증 → 잠금 → ID 발급 → 행 추가 → 변경이력 → 예산 초과 경고 */
function apiCreate_(req) {
  const input = validateExpenseInput_(req);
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
    appendHistory_('등록', rec.id, null, rec);
    SpreadsheetApp.flush();
    return { data: rec, warnings: budgetWarnings_(rec.dept, rec.item, rec.date) };
  });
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

  out.author = cleanText_(req.author);
  if (!out.author) errors.push('작성자를 입력하세요.');
  else if (out.author.length > LIMIT.AUTHOR) errors.push('작성자는 ' + LIMIT.AUTHOR + '자 이하로 입력하세요.');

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

/** 변경이력 1행 추가. 이전값/새값은 JSON 문자열 (반드시 잠금 안에서 호출) */
function appendHistory_(action, id, before, after) {
  const sh = getSheet_(SHEET.HISTORY);
  const row = [
    nowString_(), action, id,
    before ? JSON.stringify(publicExpense_(before)) : '',
    after ? JSON.stringify(publicExpense_(after)) : '',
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

/** 테스트용 호출. 비밀번호는 스크립트 속성에서 읽어 자동으로 붙인다 (body 에 password 가 있으면 그 값 사용) */
function callApi_(body) {
  const req = Object.assign(
    { password: PropertiesService.getScriptProperties().getProperty(PASSWORD_PROP) || '' }, body);
  const out = doPost({ postData: { contents: JSON.stringify(req), type: 'text/plain' } });
  return JSON.parse(out.getContent());
}

/** 응답이 실패면 서버가 보낸 이유를 담아 멈춘다 (data 가 없어 엉뚱한 TypeError 가 나지 않게) */
function expectOk_(res, label) {
  if (!res.ok) {
    let hint = '';
    if (res.code === 'NO_PASSWORD') hint = ' → 프로젝트 설정 → 스크립트 속성에 APP_PASSWORD 를 추가하세요.';
    else if (res.code === 'LOCKED') hint = ' → clearLoginLock 을 실행하세요.';
    else if (res.code === 'AUTH') hint = ' → 스크립트 속성 이름이 정확히 APP_PASSWORD 인지 확인하세요.';
    throw new Error('[' + label + '] 서버가 거절함: ' + res.error + (res.code ? ' (' + res.code + ')' : '') + hint);
  }
  return res;
}

function test_auth() {
  Logger.log('[맞는 비밀번호 login] %s', JSON.stringify(callApi_({ action: 'login' })));
  Logger.log('[비밀번호 없음] %s', JSON.stringify(callApi_({ action: 'meta', password: '' })));
  Logger.log('[틀린 비밀번호] %s', JSON.stringify(callApi_({ action: 'meta', password: 'wrong-password' })));
  clearLoginLock(); // 테스트로 쌓인 실패 횟수 정리
}

function test_meta() {
  const res = expectOk_(callApi_({ action: 'meta' }), 'meta');
  Logger.log('ok=%s 부서=%s 항목=%s 예산행=%s',
    res.ok, JSON.stringify(res.data.depts), JSON.stringify(res.data.items), res.data.budgets.length);
}

function test_list() {
  const all = expectOk_(callApi_({ action: 'list' }), 'list 전체');
  Logger.log('[전체] ok=%s 건수=%s 첫 행=%s', all.ok, all.data.length, JSON.stringify(all.data[0]));

  const dev = expectOk_(callApi_({ action: 'list', dept: '개발팀', item: '교육비' }), 'list 개발팀·교육비');
  Logger.log('[개발팀·교육비] 건수=%s (기대 3)', dev.data.length);

  const q1 = expectOk_(callApi_({ action: 'list', from: '2026-01-01', to: '2026-03-31' }), 'list 1분기');
  Logger.log('[2026 1분기] 건수=%s (기대 10)', q1.data.length);

  const bad = callApi_({ action: 'list', from: '2026-13-01' });
  Logger.log('[잘못된 날짜] ok=%s error=%s (기대 ok=false)', bad.ok, bad.error);
}

function test_summary() {
  const all = expectOk_(callApi_({ action: 'summary' }), 'summary 전체');
  Logger.log('[전 부서] ok=%s', all.ok);
  all.data.rows.concat([all.data.total]).forEach(function (r) {
    Logger.log('  ' + r.item + ': 예산 ' + r.budget + ' / 집행 ' + r.spent +
      ' / 잔액 ' + r.remaining + ' / 집행률 ' + r.rate + '퍼센트');
  });

  const dev = expectOk_(callApi_({ action: 'summary', dept: '개발팀' }), 'summary 개발팀');
  const edu = dev.data.rows.filter(function (r) { return r.item === '교육비'; })[0];
  Logger.log('[개발팀 교육비] 집행률 ' + edu.rate + '퍼센트 (기대 93.3)');
}

function test_errors() {
  Logger.log('[없는 action] %s', JSON.stringify(callApi_({ action: 'nope' })));
  Logger.log('[action 누락] %s', JSON.stringify(callApi_({})));
  const raw = doPost({ postData: { contents: '{not json' } }); // 비밀번호 확인 전에 거절됨
  Logger.log('[깨진 JSON] %s', raw.getContent());
  Logger.log('[관리 함수 호출 시도] %s', JSON.stringify(callApi_({ action: 'setupSheets' })));
}

/**
 * ⚠ 실제로 지출 3건과 변경이력 3행을 추가한다. 끝난 뒤 깨끗하게 하려면 resetSheets 실행.
 */
function test_create() {
  const base = { action: 'create', date: '2026-12-01', dept: '기획팀', item: '회의비',
                 amount: 50000, memo: '테스트 등록', author: '테스트A' };
  const merge = function (o) { return Object.assign({}, base, o); };
  expectOk_(callApi_({ action: 'login' }), '비밀번호 확인'); // 비밀번호 문제면 여기서 바로 알려 줌

  // 거절되어야 하는 입력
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
    ['작성자 없음', { author: '' }],
    ['여러 오류', { amount: 0, dept: '', memo: '' }],
  ].forEach(function (c) {
    const res = callApi_(merge(c[1]));
    Logger.log('[거절 기대] %s → ok=%s %s', c[0], res.ok, res.error || '');
  });

  // 저장되어야 하는 입력
  const ok = callApi_(base);
  Logger.log('[정상] ok=%s id=%s warnings=%s', ok.ok, ok.data && ok.data.id, JSON.stringify(ok.warnings));

  const formula = callApi_(merge({ memo: '=1+1 수식 주입 시도', amount: '12000' }));
  Logger.log('[수식 내용] ok=%s id=%s 저장된 내용=%s', formula.ok, formula.data && formula.data.id,
    formula.data && formula.data.memo);

  // 개발팀 교육비: 기존 2,800,000 + 300,000 → 예산 3,000,000 초과
  const over = callApi_(merge({ dept: '개발팀', item: '교육비', amount: 300000, memo: '예산 초과 시험' }));
  Logger.log('[예산 초과] ok=%s id=%s warnings=%s', over.ok, over.data && over.data.id, JSON.stringify(over.warnings));

  const hist = getSheet_(SHEET.HISTORY);
  Logger.log('변경이력 행 수: %s (기대: 이전 + 3)', hist.getLastRow() - 1);
}

// ───────────────────────── 관리 함수 (편집기 전용) ─────────────────────────

/** 없는 시트만 만들고, 비어 있는 시트에만 가상 데이터를 넣는다. 여러 번 실행해도 안전. */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const budget = ensureSheet_(ss, SHEET.BUDGET);
  const expense = ensureSheet_(ss, SHEET.EXPENSE);
  const history = ensureSheet_(ss, SHEET.HISTORY);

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
}

/** 세 시트를 모두 비우고 가상 데이터로 다시 채운다. 변경이력도 지워진다. */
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
  } else if (name === SHEET.HISTORY) {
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
