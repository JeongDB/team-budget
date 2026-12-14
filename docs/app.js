// 팀 예산관리 화면 — 순수 JS, 외부 라이브러리 없음.
// 시트에서 온 값은 항상 textContent 로 넣는다 (HTML 로 실행되지 않게).
(function () {
  "use strict";

  const URL_ = (window.APP_CONFIG && window.APP_CONFIG.WEB_APP_URL || "").trim();
  const $ = (id) => document.getElementById(id);
  const won = (n) => Number(n).toLocaleString("ko-KR");

  // ─────────── API ───────────

  /**
   * Apps Script 호출. CORS 사전 요청을 피하려고 POST + text/plain, 커스텀 헤더 없음.
   * 성공하면 { data, warnings } 를 돌려주고, 실패하면 Error 를 던진다.
   */
  async function api(action, payload) {
    if (!URL_) throw new Error("config.js 의 WEB_APP_URL 이 비어 있습니다. Apps Script 웹앱 주소를 넣어 주세요.");
    let res;
    try {
      res = await fetch(URL_, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(Object.assign({ action: action }, payload || {})),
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
    if (!body.ok) throw new Error(body.error || "알 수 없는 오류");
    return { data: body.data, warnings: body.warnings || [] };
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

  // ─────────── 동작 ───────────

  async function refresh() {
    const f = currentFilters();
    if (f.from && f.to && f.from > f.to) { showMessage("시작일이 종료일보다 늦습니다.", "error"); return; }

    $("btn-search").disabled = true;
    showMessage("불러오는 중…", "info");
    try {
      const [list, summary] = await Promise.all([
        api("list", f),
        api("summary", { dept: f.dept }),
      ]);
      renderList(list.data);
      renderSummary(summary.data);
      showMessage("");
    } catch (e) {
      showMessage(e.message, "error");
    } finally {
      $("btn-search").disabled = false;
    }
  }

  async function init() {
    $("filters").addEventListener("submit", (ev) => { ev.preventDefault(); refresh(); });
    $("btn-reset").addEventListener("click", () => { $("filters").reset(); refresh(); });
    ["f-dept", "f-item"].forEach((id) => $(id).addEventListener("change", refresh));

    try {
      const meta = await api("meta");
      fillSelect($("f-dept"), meta.data.depts);
      fillSelect($("f-item"), meta.data.items);
    } catch (e) {
      showMessage(e.message, "error");
      $("summary-body").replaceChildren(emptyRow(5, "데이터를 불러오지 못했습니다."));
      $("list-body").replaceChildren(emptyRow(8, "데이터를 불러오지 못했습니다."));
      return;
    }
    refresh();
  }

  init();
})();
