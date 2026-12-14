// 팀 예산관리 화면 — 순수 JS, 외부 라이브러리 없음.
// 시트에서 온 값은 항상 textContent 로 넣는다 (HTML 로 실행되지 않게).
(function () {
  "use strict";

  const URL_ = (window.APP_CONFIG && window.APP_CONFIG.WEB_APP_URL || "").trim();
  const $ = (id) => document.getElementById(id);
  const won = (n) => Number(n).toLocaleString("ko-KR");

  // 비밀번호는 코드에 없다. 사용자가 입력한 값을 이 탭에서만 기억한다(sessionStorage: 탭을 닫으면 사라짐).
  // 확인은 서버(Apps Script)가 요청마다 한다.
  const PW_KEY = "teamBudget.pw";
  let password = sessionStorage.getItem(PW_KEY) || "";

  // ─────────── API ───────────

  /**
   * Apps Script 호출. CORS 사전 요청을 피하려고 POST + text/plain, 커스텀 헤더 없음.
   * 비밀번호는 본문에 함께 보낸다. 성공하면 { data, warnings }, 실패하면 Error(code 포함)를 던진다.
   */
  async function api(action, payload) {
    if (!URL_) throw new Error("config.js 의 WEB_APP_URL 이 비어 있습니다. Apps Script 웹앱 주소를 넣어 주세요.");
    let res;
    try {
      res = await fetch(URL_, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(Object.assign({}, payload || {}, { action: action, password: password })),
      });
    } catch (e) {
      throw new Error("서버에 연결하지 못했습니다. 웹앱 주소와 배포 설정(액세스: 모든 사용자)을 확인하세요.");
    }
    let body;
    try {
      body = await res.json();
    } catch (e) {
      throw new Error("서버 응답을 읽지 못했습니다 (HTTP " + res.status + "). 웹앱 주소가 /exec 로 끝나는지 확인하세요.");
    }
    if (!body.ok) {
      const err = new Error(body.error || "알 수 없는 오류");
      err.code = body.code || "";
      if (err.code === "AUTH" || err.code === "LOCKED" || err.code === "NO_PASSWORD") {
        forgetPassword();
        showLogin(err.message);
      }
      throw err;
    }
    return { data: body.data, warnings: body.warnings || [] };
  }

  // ─────────── 로그인 ───────────

  function forgetPassword() {
    password = "";
    sessionStorage.removeItem(PW_KEY);
  }

  function showLogin(msg) {
    $("app").hidden = true;
    $("btn-logout").hidden = true;
    $("login").hidden = false;
    $("login-msg").textContent = msg || "";
    $("login-pw").value = "";
    $("login-pw").focus();
  }

  async function submitLogin(ev) {
    ev.preventDefault();
    const pw = $("login-pw").value;
    if (!pw) { $("login-msg").textContent = "비밀번호를 입력하세요."; return; }
    $("btn-login").disabled = true;
    $("login-msg").textContent = "확인하는 중…";
    password = pw;
    try {
      await api("login");
      sessionStorage.setItem(PW_KEY, pw);
      await enterApp();
    } catch (e) {
      // 비밀번호 오류는 api() 가 이미 로그인 화면에 표시함
      if (!e.code) { forgetPassword(); showLogin(e.message); }
    } finally {
      $("btn-login").disabled = false;
    }
  }

  function logout() {
    forgetPassword();
    showLogin("로그아웃했습니다.");
  }

  // ─────────── 화면 도우미 ───────────

  function showMessage(text, kind) {
    const el = $("message");
    el.textContent = text || "";
    el.className = text ? (kind || "info") : "";
  }

  function td(text, className) {
    const cell = document.createElement("td");
    cell.textContent = text;
    if (className) cell.className = className;
    return cell;
  }

  function emptyRow(colspan, text) {
    const tr = document.createElement("tr");
    const cell = td(text, "empty");
    cell.colSpan = colspan;
    tr.appendChild(cell);
    return tr;
  }

  function fillSelect(select, values) {
    values.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      select.appendChild(opt);
    });
  }

  function currentFilters() {
    return {
      dept: $("f-dept").value,
      item: $("f-item").value,
      from: $("f-from").value,
      to: $("f-to").value,
    };
  }

  // ─────────── 그리기 ───────────

  function renderSummary(s) {
    $("summary-caption").textContent =
      (s.dept || "전체 부서") + " · " + s.year + "년 연간 기준 (기간 필터는 적용되지 않음)";
    const body = $("summary-body");
    body.replaceChildren();
    if (!s.rows.length) { body.appendChild(emptyRow(5, "예산 데이터가 없습니다.")); return; }

    s.rows.concat([s.total]).forEach((r, i, all) => {
      const tr = document.createElement("tr");
      if (i === all.length - 1) tr.className = "total";
      else if (r.rate !== null && r.rate > 100) tr.className = "over";
      else if (r.rate !== null && r.rate >= 90) tr.className = "warn";

      tr.appendChild(td(r.item));
      tr.appendChild(td(won(r.budget), "num"));
      tr.appendChild(td(won(r.spent), "num"));
      tr.appendChild(td(won(r.remaining), "num"));

      const rateCell = td(r.rate === null ? "-" : r.rate.toFixed(1) + "%", "num rate");
      if (r.rate !== null) {
        const bar = document.createElement("span");
        bar.className = "bar";
        const fill = document.createElement("span");
        fill.style.width = Math.min(r.rate, 100) + "%";
        bar.appendChild(fill);
        rateCell.appendChild(bar);
      }
      tr.appendChild(rateCell);
      body.appendChild(tr);
    });
  }

  function renderList(rows) {
    const total = rows.reduce((sum, r) => sum + r.amount, 0);
    $("list-caption").textContent = rows.length + "건 · 합계 " + won(total) + "원";
    const body = $("list-body");
    body.replaceChildren();
    if (!rows.length) { body.appendChild(emptyRow(8, "조건에 맞는 지출이 없습니다.")); return; }

    rows.forEach((r) => {
      const tr = document.createElement("tr");
      tr.appendChild(td(r.id));
      tr.appendChild(td(r.date));
      tr.appendChild(td(r.dept));
      tr.appendChild(td(r.item));
      tr.appendChild(td(won(r.amount), "num"));
      tr.appendChild(td(r.memo, "memo"));
      tr.appendChild(td(r.author));
      tr.appendChild(td(r.updated));
      body.appendChild(tr);
    });
  }

  // ─────────── 등록 폼 ───────────

  const AUTHOR_KEY = "teamBudget.author";
  const LIMIT = { MEMO: 200, AUTHOR: 30 };
  const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD (브라우저 현지 시간)
  let hintSeq = 0; // 늦게 도착한 예산 안내 응답이 최신 값을 덮어쓰지 않게

  function readForm() {
    return {
      date: $("e-date").value,
      dept: $("e-dept").value,
      item: $("e-item").value,
      amount: $("e-amount").value.trim(),
      memo: $("e-memo").value.trim(),
      author: $("e-author").value.trim(),
    };
  }

  /** 화면 쪽 기본 검증 (최종 판단은 서버). 문제 목록을 돌려준다 */
  function validateForm(v) {
    const errors = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) errors.push("일자를 입력하세요.");
    if (!v.dept) errors.push("부서를 선택하세요.");
    if (!v.item) errors.push("항목을 선택하세요.");
    if (!/^\d+$/.test(v.amount) || Number(v.amount) < 1) errors.push("금액은 1원 이상의 정수로 입력하세요.");
    if (!v.memo) errors.push("내용을 입력하세요.");
    else if (v.memo.length > LIMIT.MEMO) errors.push("내용은 " + LIMIT.MEMO + "자 이하로 입력하세요.");
    if (!v.author) errors.push("작성자를 입력하세요.");
    else if (v.author.length > LIMIT.AUTHOR) errors.push("작성자는 " + LIMIT.AUTHOR + "자 이하로 입력하세요.");
    return errors;
  }

  /** 부서·항목·금액이 정해지면 잔액을 보여 주고, 저장 시 예산 초과가 예상되면 미리 알려 준다 */
  async function updateBudgetHint() {
    const v = readForm();
    const hint = $("budget-hint");
    const seq = ++hintSeq;
    if (!v.dept || !v.item) { hint.textContent = ""; hint.style.color = ""; return; }
    try {
      const s = (await api("summary", { dept: v.dept })).data;
      if (seq !== hintSeq) return;
      const row = s.rows.find((r) => r.item === v.item);
      if (!row) { hint.textContent = "이 부서·항목에는 예산이 없습니다."; return; }
      const add = /^\d+$/.test(v.amount) ? Number(v.amount) : 0;
      const after = row.spent + add;
      let text = s.year + "년 예산 " + won(row.budget) + "원 · 집행 " + won(row.spent) + "원 · 잔액 " + won(row.remaining) + "원";
      if (add && v.date.slice(0, 4) === s.year && after > row.budget) {
        text += " → ⚠ 저장하면 " + won(after - row.budget) + "원 초과";
        hint.style.color = "var(--over)";
      } else {
        hint.style.color = "";
      }
      hint.textContent = text;
    } catch (e) {
      if (seq === hintSeq) hint.textContent = "";
    }
  }

  async function submitExpense(ev) {
    ev.preventDefault();
    const v = readForm();
    const errors = validateForm(v);
    if (errors.length) { showMessage(errors.join("\n"), "error"); return; }

    $("btn-save").disabled = true;
    showMessage("저장하는 중…", "info");
    try {
      const res = await api("create", Object.assign({}, v, { amount: Number(v.amount) }));
      localStorage.setItem(AUTHOR_KEY, v.author);
      const done = res.data.id + " 등록 완료 (" + res.data.dept + " " + res.data.item + " " + won(res.data.amount) + "원)";
      if (res.warnings.length) showMessage(done + "\n⚠ " + res.warnings.join("\n⚠ "), "warn");
      else showMessage(done, "success");

      $("e-amount").value = "";
      $("e-memo").value = "";
      await refresh({ keepMessage: true });
      updateBudgetHint();
    } catch (e) {
      showMessage(e.message, "error");
    } finally {
      $("btn-save").disabled = false;
    }
  }

  function initForm(meta) {
    fillSelect($("e-dept"), meta.depts);
    fillSelect($("e-item"), meta.items);
    $("e-date").value = today();
    $("e-author").value = localStorage.getItem(AUTHOR_KEY) || "";
    $("expense-form").addEventListener("submit", submitExpense);
    ["e-dept", "e-item", "e-date"].forEach((id) => $(id).addEventListener("change", updateBudgetHint));
    let timer;
    $("e-amount").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(updateBudgetHint, 400); });
  }

  // ─────────── 동작 ───────────

  async function refresh(opts) {
    const keepMessage = opts && opts.keepMessage;
    const f = currentFilters();
    if (f.from && f.to && f.from > f.to) { showMessage("시작일이 종료일보다 늦습니다.", "error"); return; }

    $("btn-search").disabled = true;
    if (!keepMessage) showMessage("불러오는 중…", "info");
    try {
      const [list, summary] = await Promise.all([
        api("list", f),
        api("summary", { dept: f.dept }),
      ]);
      renderList(list.data);
      renderSummary(summary.data);
      if (!keepMessage) showMessage("");
    } catch (e) {
      showMessage(e.message, "error");
    } finally {
      $("btn-search").disabled = false;
    }
  }

  let ready = false; // 드롭다운·폼 초기화는 한 번만

  /** 비밀번호 확인 후 본 화면으로. 실패하면 Error 를 던진다 */
  async function enterApp() {
    const meta = await api("meta");
    if (!ready) {
      fillSelect($("f-dept"), meta.data.depts);
      fillSelect($("f-item"), meta.data.items);
      initForm(meta.data);
      ready = true;
    }
    $("login").hidden = true;
    $("app").hidden = false;
    $("btn-logout").hidden = false;
    showMessage("");
    refresh();
  }

  function init() {
    $("login-form").addEventListener("submit", submitLogin);
    $("btn-logout").addEventListener("click", logout);
    $("filters").addEventListener("submit", (ev) => { ev.preventDefault(); refresh(); });
    $("btn-reset").addEventListener("click", () => { $("filters").reset(); refresh(); });
    ["f-dept", "f-item"].forEach((id) => $(id).addEventListener("change", () => refresh()));

    if (!password) { showLogin(); return; }
    // 이 탭에서 이미 로그인했다면(새로고침) 저장된 비밀번호로 바로 들어간다
    enterApp().catch((e) => { if (!e.code) { forgetPassword(); showLogin(e.message); } });
  }

  init();
})();
