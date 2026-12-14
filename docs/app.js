// 팀 예산관리 화면 — 순수 JS, 외부 라이브러리 없음.
// 시트에서 온 값은 항상 textContent 로 넣는다 (HTML 로 실행되지 않게).
(function () {
  "use strict";

  const URL_ = (window.APP_CONFIG && window.APP_CONFIG.WEB_APP_URL || "").trim();
  const $ = (id) => document.getElementById(id);
  const won = (n) => Number(n).toLocaleString("ko-KR");

  // 로그인하면 서버가 토큰을 준다. 토큰과 사용자 정보는 이 탭의 sessionStorage 에만 둔다(탭을 닫으면 사라짐).
  // 비밀번호는 로그인 요청에만 쓰고 저장하지 않는다. 확인은 서버(Apps Script)가 요청마다 한다.
  const TOKEN_KEY = "teamBudget.token";
  const USER_KEY = "teamBudget.user";
  let token = sessionStorage.getItem(TOKEN_KEY) || "";
  let user = null;
  try { user = JSON.parse(sessionStorage.getItem(USER_KEY) || "null"); } catch (e) { user = null; }

  // ─────────── API ───────────

  /**
   * Apps Script 호출. CORS 사전 요청을 피하려고 POST + text/plain, 커스텀 헤더 없음.
   * 토큰은 본문에 함께 보낸다. 성공하면 { data, warnings }, 실패하면 Error(code 포함)를 던진다.
   */
  async function api(action, payload) {
    if (!URL_) throw new Error("config.js 의 WEB_APP_URL 이 비어 있습니다. Apps Script 웹앱 주소를 넣어 주세요.");
    let res;
    try {
      res = await fetch(URL_, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(Object.assign({}, payload || {}, { action: action, token: token })),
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
      // 로그인 이외의 요청에서 인증이 풀리면 로그인 창으로 돌아간다
      if (action !== "login" && err.code === "AUTH") {
        forgetSession();
        showLogin(err.message);
      }
      throw err;
    }
    return { data: body.data, warnings: body.warnings || [] };
  }

  // ─────────── 로그인 ───────────

  function forgetSession() {
    token = "";
    user = null;
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  }

  function showLogin(msg) {
    $("app").hidden = true;
    $("user-box").hidden = true;
    $("login").hidden = false;
    $("login-msg").textContent = msg || "";
    $("login-pw").value = "";
    ($("login-id").value ? $("login-pw") : $("login-id")).focus();
  }

  async function submitLogin(ev) {
    ev.preventDefault();
    const id = $("login-id").value.trim();
    const pw = $("login-pw").value;
    if (!id || !pw) { $("login-msg").textContent = "아이디와 비밀번호를 입력하세요."; return; }
    $("btn-login").disabled = true;
    $("login-msg").textContent = "확인하는 중…";
    try {
      const res = await api("login", { id: id, password: pw });
      token = res.data.token;
      user = res.data.user;
      sessionStorage.setItem(TOKEN_KEY, token);
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
      $("login-pw").value = "";
      await enterApp();
    } catch (e) {
      $("login-msg").textContent = e.message;
      $("login-pw").value = "";
      $("login-pw").focus();
    } finally {
      $("btn-login").disabled = false;
    }
  }

  async function logout() {
    try { await api("logout"); } catch (e) { /* 이미 만료됐어도 화면은 로그아웃 */ }
    forgetSession();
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
      includeDeleted: $("f-deleted").checked,
    };
  }

  function smallButton(text, onClick, className) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    if (className) b.className = className;
    b.addEventListener("click", onClick);
    return b;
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
    if (!rows.length) { body.appendChild(emptyRow(10, "조건에 맞는 지출이 없습니다.")); return; }

    rows.forEach((r) => {
      const deleted = r.status !== "정상";
      const tr = document.createElement("tr");
      if (deleted) tr.className = "deleted";
      else if (editing && editing.id === r.id) tr.className = "editing";
      tr.appendChild(td(r.id));
      tr.appendChild(td(r.date));
      tr.appendChild(td(r.dept));
      tr.appendChild(td(r.item));
      tr.appendChild(td(won(r.amount), "num strike"));
      tr.appendChild(td(r.memo, "memo"));
      tr.appendChild(td(r.author));
      tr.appendChild(td(r.status));
      tr.appendChild(td(r.updated));

      const actions = document.createElement("td");
      const box = document.createElement("div");
      box.className = "row-actions";
      if (!deleted) {
        box.appendChild(smallButton("수정", () => startEdit(r)));
        box.appendChild(smallButton("삭제", () => deleteExpense(r), "danger"));
      }
      box.appendChild(smallButton("이력", () => showHistoryFor(r.id)));
      actions.appendChild(box);
      tr.appendChild(actions);
      body.appendChild(tr);
    });
  }

  // ─────────── 변경이력 ───────────

  const FIELD_LABEL = { date: "일자", dept: "부서", item: "항목", amount: "금액", memo: "내용", author: "작성자", status: "상태" };
  const fmtField = (k, v) => (k === "amount" ? won(v) + "원" : String(v));

  /** 이력 1건 → 사람이 읽는 변경 내용 줄 목록 */
  function diffLines(h) {
    if (h.action === "등록" && h.after) {
      const a = h.after;
      return [a.date + " · " + a.dept + " · " + a.item + " · " + won(a.amount) + "원 · " + a.memo];
    }
    if (!h.before || !h.after) return ["(내용 없음)"];
    const lines = [];
    Object.keys(FIELD_LABEL).forEach((k) => {
      if (h.before[k] !== h.after[k]) {
        lines.push(FIELD_LABEL[k] + ": " + fmtField(k, h.before[k]) + " → " + fmtField(k, h.after[k]));
      }
    });
    return lines.length ? lines : ["(바뀐 값 없음)"];
  }

  function renderHistory(rows, id) {
    $("history-caption").textContent = (id ? id + " · " : "최근 ") + rows.length + "건 (최신순)";
    const body = $("history-body");
    body.replaceChildren();
    if (!rows.length) { body.appendChild(emptyRow(5, "변경이력이 없습니다.")); return; }
    rows.forEach((h) => {
      const tr = document.createElement("tr");
      tr.appendChild(td(h.at));
      tr.appendChild(td(h.action, "act-" + h.action));
      tr.appendChild(td(h.targetId));
      tr.appendChild(td(h.actor || "-"));
      const cell = document.createElement("td");
      cell.className = "diff";
      diffLines(h).forEach((line) => {
        const div = document.createElement("div");
        div.textContent = line;
        cell.appendChild(div);
      });
      tr.appendChild(cell);
      body.appendChild(tr);
    });
  }

  async function loadHistory() {
    const id = $("h-id").value.trim().toUpperCase();
    if (id && !/^E\d+$/.test(id)) { showMessage("지출 ID 는 E0001 같은 형식입니다.", "error"); return; }
    try {
      const res = await api("history", { id: id, limit: 50 });
      renderHistory(res.data, id);
    } catch (e) {
      showMessage(e.message, "error");
    }
  }

  function showHistoryFor(id) {
    $("h-id").value = id;
    loadHistory();
    $("history-body").closest("section").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ─────────── 등록 폼 ───────────

  const LIMIT = { MEMO: 200 };
  const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD (브라우저 현지 시간)
  let hintSeq = 0; // 늦게 도착한 예산 안내 응답이 최신 값을 덮어쓰지 않게
  let editing = null; // 수정 중인 지출(원래 값). null 이면 등록 모드

  function readForm() {
    return {
      date: $("e-date").value,
      dept: $("e-dept").value,
      item: $("e-item").value,
      amount: $("e-amount").value.trim(),
      memo: $("e-memo").value.trim(),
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
      // 수정 중이면 원래 금액은 이미 집행액에 들어 있으므로 빼고 계산
      const counted = editing && editing.dept === v.dept && editing.item === v.item &&
        editing.date.slice(0, 4) === s.year ? editing.amount : 0;
      const after = row.spent - counted + add;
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
      const payload = Object.assign({}, v, { amount: Number(v.amount) });
      let res, done;
      if (editing) {
        res = await api("update", Object.assign(payload, { id: editing.id }));
        done = res.data.id + " 수정 완료 (" + res.data.dept + " " + res.data.item + " " + won(res.data.amount) + "원)";
        cancelEdit();
      } else {
        res = await api("create", payload);
        done = res.data.id + " 등록 완료 (" + res.data.dept + " " + res.data.item + " " + won(res.data.amount) + "원)";
        $("e-amount").value = "";
        $("e-memo").value = "";
      }
      if (res.warnings.length) showMessage(done + "\n⚠ " + res.warnings.join("\n⚠ "), "warn");
      else showMessage(done, "success");
      await refresh({ keepMessage: true });
      updateBudgetHint();
    } catch (e) {
      showMessage(e.message, "error");
    } finally {
      $("btn-save").disabled = false;
    }
  }

  /** 목록의 [수정] → 폼에 값을 채우고 수정 모드로 */
  function startEdit(r) {
    editing = r;
    $("e-date").value = r.date;
    $("e-dept").value = r.dept;
    $("e-item").value = r.item;
    $("e-amount").value = r.amount;
    $("e-memo").value = r.memo;
    $("e-author").value = r.author; // 수정해도 작성자는 처음 등록한 사람 그대로
    $("form-title").textContent = "지출 수정 (" + r.id + ")";
    $("btn-save").textContent = "수정 저장";
    $("btn-cancel").hidden = false;
    $("expense-form").classList.add("editing");
    $("expense-form").scrollIntoView({ behavior: "smooth", block: "center" });
    document.querySelectorAll("#list-body tr.editing").forEach((tr) => tr.classList.remove("editing"));
    showMessage(r.id + " 을(를) 수정합니다. 값을 바꾸고 [수정 저장]을 누르세요.", "info");
    updateBudgetHint();
  }

  function cancelEdit() {
    editing = null;
    $("expense-form").reset();
    $("e-date").value = today();
    $("e-author").value = user ? user.name : "";
    $("form-title").textContent = "지출 등록";
    $("btn-save").textContent = "등록";
    $("btn-cancel").hidden = true;
    $("expense-form").classList.remove("editing");
    $("budget-hint").textContent = "";
    document.querySelectorAll("#list-body tr.editing").forEach((tr) => tr.classList.remove("editing"));
  }

  /** 목록의 [삭제] → 확인 후 상태를 '삭제'로 */
  async function deleteExpense(r) {
    const ok = window.confirm(r.id + " (" + r.date + " · " + r.dept + " · " + r.item + " · " + won(r.amount) + "원)\n\n" +
      "이 지출을 삭제할까요? 시트에서 행은 남고 상태만 '삭제'로 바뀝니다.");
    if (!ok) return;
    showMessage("삭제하는 중…", "info");
    try {
      const res = await api("delete", { id: r.id });
      if (editing && editing.id === r.id) cancelEdit();
      showMessage(res.data.id + " 삭제 완료", "success");
      await refresh({ keepMessage: true });
    } catch (e) {
      showMessage(e.message, "error");
    }
  }

  function initForm(meta) {
    fillSelect($("e-dept"), meta.depts);
    fillSelect($("e-item"), meta.items);
    $("e-date").value = today();
    $("expense-form").addEventListener("submit", submitExpense);
    $("btn-cancel").addEventListener("click", () => { cancelEdit(); showMessage(""); });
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
      loadHistory();
      if (!keepMessage) showMessage("");
    } catch (e) {
      showMessage(e.message, "error");
    } finally {
      $("btn-search").disabled = false;
    }
  }

  let ready = false; // 드롭다운·폼 초기화는 한 번만

  /** 로그인 확인 후 본 화면으로. 실패하면 Error 를 던진다 */
  async function enterApp() {
    const me = await api("me");
    user = me.data;
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    const meta = await api("meta");
    if (!ready) {
      fillSelect($("f-dept"), meta.data.depts);
      fillSelect($("f-item"), meta.data.items);
      initForm(meta.data);
      ready = true;
    }
    $("e-author").value = user.name; // 작성자는 서버가 로그인한 사람으로 넣는다(표시용)
    $("user-name").textContent = user.name + " (" + user.id + ")";
    $("login").hidden = true;
    $("app").hidden = false;
    $("user-box").hidden = false;
    showMessage("");
    refresh();
  }

  function init() {
    $("login-form").addEventListener("submit", submitLogin);
    $("btn-logout").addEventListener("click", logout);
    $("filters").addEventListener("submit", (ev) => { ev.preventDefault(); refresh(); });
    $("btn-reset").addEventListener("click", () => { $("filters").reset(); refresh(); });
    ["f-dept", "f-item", "f-deleted"].forEach((id) => $(id).addEventListener("change", () => refresh()));
    $("history-form").addEventListener("submit", (ev) => { ev.preventDefault(); loadHistory(); });
    $("btn-history-all").addEventListener("click", () => { $("h-id").value = ""; loadHistory(); });

    if (!token) { showLogin(); return; }
    // 이 탭에서 이미 로그인했다면(새로고침) 저장된 토큰으로 바로 들어간다
    enterApp().catch((e) => { if (e.code !== "AUTH") { forgetSession(); showLogin(e.message); } });
  }

  init();
})();
