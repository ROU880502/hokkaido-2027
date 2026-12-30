(() => {
  const DATA = window.HOKKAIDO_DATA;
  if (!DATA) return;

  const STORAGE_KEY = "hokkaido_2027_state_v1";

  const defaultState = {
    checkedItems: {},
    eatenCuisine: {},
    wishedBrands: {},
    customBrands: {},
    memo: "",
    snowEnabled: true,
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      const parsed = JSON.parse(raw);
      return {
        checkedItems: parsed.checkedItems || {},
        eatenCuisine: parsed.eatenCuisine || {},
        wishedBrands: parsed.wishedBrands || {},
        customBrands: parsed.customBrands || {},
        memo: typeof parsed.memo === "string" ? parsed.memo : "",
        snowEnabled: parsed.snowEnabled !== false,
      };
    } catch {
      return structuredClone(defaultState);
    }
  }

  const state = loadState();
  const ui = {
    activeTab: "itinerary",
    selectedDay: 1, // 1..8 or "all"
    itSearch: "",
    itCategory: "all",
    openDrawers: {},
    cuisineSearch: "",
    cuisineCategory: "all",
    spotSearch: "",
  };

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  function escapeHTML(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function mapUrl(query) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove("is-show");
    }, 2400);
  }

  async function copyText(text, successMsg) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      showToast(successMsg);
    } catch {
      showToast("複製失敗，請手動選取文字");
    }
  }

  // Countdown badge
  function renderCountdown() {
    const el = document.getElementById("countdownBadge");
    if (!el) return;
    const now = new Date();
    const start = new Date(DATA.meta.startDateISO);
    const end = new Date(DATA.meta.endDateISO);
    const msPerDay = 86400000;

    if (now < start) {
      const daysLeft = Math.ceil((start - now) / msPerDay);
      el.textContent = `❄️ 距離出發還有 ${daysLeft} 天`;
    } else if (now <= end) {
      const dayNum = Math.min(8, Math.floor((now - start) / msPerDay) + 1);
      el.textContent = `⛄ 旅途進行中・Day ${dayNum} / 8`;
    } else {
      el.textContent = "📸 北海道冬日之旅回憶錄";
    }
  }

  // Snowfall animation
  function setupSnow() {
    const canvas = document.getElementById("snowCanvas");
    const btn = document.getElementById("snowToggleBtn");
    if (!canvas || !btn) return;

    const ctx = canvas.getContext("2d");
    let flakes = [];
    let rafId = null;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const count = Math.min(48, Math.max(20, Math.floor(window.innerWidth / 32)));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 2.4 + 1.1,
        vy: Math.random() * 0.65 + 0.35,
        vx: (Math.random() - 0.5) * 0.38,
        alpha: Math.random() * 0.45 + 0.25,
      }));
    }

    function tick() {
      if (!state.snowEnabled) {
        rafId = null;
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const f of flakes) {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
        ctx.fill();
        f.y += f.vy;
        f.x += f.vx;
        if (f.y > canvas.height + 6) {
          f.y = -6;
          f.x = Math.random() * canvas.width;
        }
        if (f.x > canvas.width + 6) f.x = -6;
        if (f.x < -6) f.x = canvas.width + 6;
      }
      rafId = requestAnimationFrame(tick);
    }

    function syncUI() {
      canvas.classList.toggle("is-hidden", !state.snowEnabled);
      btn.textContent = state.snowEnabled ? "❄️ 飄雪開" : "❄️ 飄雪關";
      if (state.snowEnabled && !rafId) {
        tick();
      }
    }

    resize();
    window.addEventListener("resize", resize);
    btn.addEventListener("click", () => {
      state.snowEnabled = !state.snowEnabled;
      saveState();
      syncUI();
    });
    syncUI();
  }

  // Tabs
  function switchTab(tabId) {
    ui.activeTab = tabId;
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tabId);
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.id === `panel-${tabId}`);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Helpers for mall brands
  function getBrandList(mallKey) {
    const mall = DATA.shopping[mallKey];
    if (!mall) return [];
    const base = mall.brands.map((name) => ({ name, custom: false }));
    const extras = (state.customBrands[mallKey] || []).map((name) => ({ name, custom: true }));
    return [...base, ...extras];
  }

  function brandKey(mallKey, name) {
    return `${mallKey}::${name}`;
  }

  function getMallProgress(mallKey) {
    const all = getBrandList(mallKey);
    const done = all.filter((b) => Boolean(state.wishedBrands[brandKey(mallKey, b.name)])).length;
    return { done, total: all.length };
  }

  // Render Day Pills
  function renderDayPills() {
    const wrap = document.getElementById("dayPills");
    if (!wrap) return;
    const pills = DATA.days.map(
      (d) => `
      <button type="button" class="day-pill ${ui.selectedDay === d.day ? "is-active" : ""}" data-day="${d.day}">
        <span class="day-pill-num">Day ${d.day}</span>
        <span class="day-pill-date">${escapeHTML(d.date)}(${escapeHTML(d.weekday)})</span>
      </button>`
    );
    pills.push(`
      <button type="button" class="day-pill day-pill-all ${ui.selectedDay === "all" ? "is-active" : ""}" data-day="all">
        <span class="day-pill-num">總覽</span>
        <span class="day-pill-date">全部 8 天</span>
      </button>`);
    wrap.innerHTML = pills.join("");
  }

  function itemMatchesFilter(item, query, cat) {
    if (cat === "alert" && !item.reserved && !item.timeWarning) return false;
    if (cat === "food" && item.category !== "food") return false;
    if (cat === "spot" && item.category !== "spot" && item.category !== "tour") return false;
    if (cat === "shopping" && item.category !== "shopping") return false;

    if (!query) return true;
    const q = query.toLowerCase();
    const mallBrands = item.mallKey ? getBrandList(item.mallKey).map((b) => b.name).join(" ") : "";
    const hay = [
      item.slot,
      item.title,
      item.note,
      item.openHours,
      item.timeNote,
      item.suggestedTime,
      item.stayDuration,
      item.commute ? item.commute.text : "",
      item.walkNote,
      item.address,
      item.category === "hotel" ? "飯店 住宿 hotel check-in" : "",
      mallBrands,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  }

  function renderBrandChips(mallKey) {
    const brands = getBrandList(mallKey);
    return brands
      .map((b) => {
        const key = brandKey(mallKey, b.name);
        const wished = Boolean(state.wishedBrands[key]);
        return `
        <button type="button" class="brand-chip ${wished ? "is-wished" : ""} ${b.custom ? "is-custom" : ""}"
                data-action="toggle-brand" data-mall="${escapeHTML(mallKey)}" data-brand="${escapeHTML(b.name)}">
          <span>${wished ? "✓ " : ""}${escapeHTML(b.name)}</span>
          ${b.custom ? `<span class="brand-del" data-action="delete-brand" data-mall="${escapeHTML(mallKey)}" data-brand="${escapeHTML(b.name)}" title="刪除此項目">✕</span>` : ""}
        </button>`;
      })
      .join("");
  }

  function renderItinerary() {
    const container = document.getElementById("itineraryContainer");
    const progText = document.getElementById("progressText");
    const progCount = document.getElementById("progressCount");
    const progFill = document.getElementById("progressFill");
    if (!container) return;

    const targetDays =
      ui.selectedDay === "all"
        ? DATA.days
        : DATA.days.filter((d) => d.day === ui.selectedDay);

    // Progress for selected scope
    const scopeItems = targetDays.flatMap((d) => d.items);
    const checkedCount = scopeItems.filter((i) => Boolean(state.checkedItems[i.id])).length;
    const pct = scopeItems.length ? Math.round((checkedCount / scopeItems.length) * 100) : 0;
    if (progText) {
      progText.textContent = ui.selectedDay === "all" ? "全部 8 天完成進度" : `Day ${ui.selectedDay} 完成進度`;
    }
    if (progCount) progCount.textContent = `${checkedCount} / ${scopeItems.length}（${pct}%）`;
    if (progFill) progFill.style.width = `${pct}%`;

    const q = ui.itSearch.trim();
    const html = [];

    for (const day of targetDays) {
      const visibleItems = day.items.filter((item) => itemMatchesFilter(item, q, ui.itCategory));
      if (visibleItems.length === 0 && (q || ui.itCategory !== "all")) continue;

      const cardsHtml = visibleItems
        .map((item) => {
          const done = Boolean(state.checkedItems[item.id]);
          const classes = [
            "it-card",
            `cat-${item.category}`,
            item.reserved ? "is-reserved" : "",
            item.timeWarning && !item.reserved ? "is-time-warning" : "",
            done ? "is-done" : "",
          ]
            .filter(Boolean)
            .join(" ");

          const drawerOpen = Boolean(ui.openDrawers[item.id]);
          const mallProg = item.mallKey ? getMallProgress(item.mallKey) : null;
          const commuteHtml = item.commute
            ? `<div class="commute-bridge">
                <span class="commute-pill is-${escapeHTML(item.commute.mode)}">${escapeHTML(item.commute.text)}</span>
              </div>`
            : "";

          return `${commuteHtml}
          <article class="${classes}">
            ${item.reserved ? `<div class="reserved-banner">⭐ ${escapeHTML(item.reservedLabel || "重要訂位")}</div>` : ""}
            <div class="it-row">
              <button type="button" class="check-btn ${done ? "is-checked" : ""}"
                      data-action="toggle-check" data-id="${escapeHTML(item.id)}" aria-label="標記完成">
                ${done ? "✓" : ""}
              </button>
              <div class="it-content">
                <div class="it-meta">
                  <span class="slot-pill">${escapeHTML(item.slot)}</span>
                  ${item.suggestedTime ? `<span class="meta-pill schedule">🕒 ${escapeHTML(item.suggestedTime)}</span>` : ""}
                  ${item.stayDuration ? `<span class="meta-pill stay">⏱️ ${escapeHTML(item.stayDuration)}</span>` : ""}
                  ${item.openHours ? `<span class="meta-pill hours">🏪 營業 ${escapeHTML(item.openHours)}</span>` : ""}
                  ${item.timeNote && !item.suggestedTime?.includes(item.timeNote) ? `<span class="meta-pill time">⏰ ${escapeHTML(item.timeNote)}</span>` : ""}
                  ${item.walkNote ? `<span class="meta-pill walk">🚶 ${escapeHTML(item.walkNote)}</span>` : ""}
                </div>
                <h3 class="it-title">${escapeHTML(item.title)}</h3>
                ${item.note ? `<p class="it-note">${escapeHTML(item.note)}</p>` : ""}
                ${item.address ? `<div class="it-address">📍 ${escapeHTML(item.address)}</div>` : ""}
                <div class="it-actions">
                  ${item.mapQuery ? `<a class="action-btn" href="${mapUrl(item.mapQuery)}" target="_blank" rel="noopener">📍 地圖</a>` : ""}
                  ${item.address ? `<button type="button" class="action-btn copy-btn" data-action="copy-text" data-copy="${escapeHTML(item.address)}">📋 複製地址</button>` : ""}
                  ${
                    item.mallKey
                      ? `<button type="button" class="action-btn shop-toggle" data-action="toggle-drawer" data-id="${escapeHTML(item.id)}">
                          🛍️ ${drawerOpen ? "收合品牌" : "查看必逛品牌"}（${mallProg.done}/${mallProg.total}）
                        </button>`
                      : ""
                  }
                </div>
                ${
                  item.mallKey && drawerOpen
                    ? `<div class="mall-drawer">
                        <div class="mall-drawer-head">
                          <span>點擊標記想逛 / 已買（與購物攻略同步）</span>
                          <span>${mallProg.done} / ${mallProg.total}</span>
                        </div>
                        <div class="brand-grid">${renderBrandChips(item.mallKey)}</div>
                      </div>`
                    : ""
                }
              </div>
            </div>
          </article>`;
        })
        .join("");

      const backupsHtml =
        day.backups && day.backups.length && !q && ui.itCategory === "all"
          ? `<div class="backup-box">
              <div class="backup-label">💡 本日備案</div>
              ${day.backups
                .map(
                  (b) => `
                  <div class="backup-item">
                    <span><strong>${escapeHTML(b.title)}</strong> — ${escapeHTML(b.note)}</span>
                    <a class="action-btn" href="${mapUrl(b.mapQuery)}" target="_blank" rel="noopener">📍 地圖</a>
                  </div>`
                )
                .join("")}
            </div>`
          : "";

      html.push(`
      <section class="day-section" id="day-${day.day}">
        <div class="day-header ${day.isTourDay ? "is-tour" : ""}">
          <div class="day-header-top">
            <span class="day-tag">Day ${day.day}・${escapeHTML(day.date)}（${escapeHTML(day.weekday)}）</span>
            ${day.isTourDay ? `<span class="tour-tag">🚌 一日遊區段</span>` : ""}
          </div>
          <h2 class="day-title">${escapeHTML(day.title)}</h2>
          <p class="day-area">${escapeHTML(day.area)}</p>
          <p class="day-summary">${escapeHTML(day.summary)}</p>
        </div>
        <div class="timeline">${cardsHtml}</div>
        ${backupsHtml}
      </section>`);
    }

    container.innerHTML =
      html.join("") ||
      `<div class="empty-state">找不到符合條件的行程項目，試試清除搜尋或切換「全部」分類。</div>`;
  }

  // Render Cuisine
  function renderCuisine() {
    const chipsWrap = document.getElementById("cuisineChips");
    const grid = document.getElementById("cuisineGrid");
    if (!chipsWrap || !grid) return;

    chipsWrap.innerHTML = DATA.cuisineCategories
      .map(
        (c) =>
          `<button type="button" class="filter-chip ${ui.cuisineCategory === c.id ? "is-active" : ""}" data-cuisine-cat="${escapeHTML(c.id)}">${escapeHTML(c.label)}</button>`
      )
      .join("");

    const q = ui.cuisineSearch.trim().toLowerCase();
    const list = DATA.cuisine.filter((item) => {
      if (ui.cuisineCategory !== "all" && item.group !== ui.cuisineCategory) return false;
      if (!q) return true;
      return `${item.name} ${item.groupLabel} ${item.note}`.toLowerCase().includes(q);
    });

    grid.innerHTML =
      list
        .map((item) => {
          const eaten = Boolean(state.eatenCuisine[item.id]);
          const dayBadges = item.scheduledDays.length
            ? item.scheduledDays.map((d) => `<span class="badge day">Day ${d}</span>`).join("")
            : item.isBackup
            ? `<span class="badge backup">備案</span>`
            : `<span class="badge pocket">口袋名單</span>`;
          return `
          <article class="info-card ${eaten ? "is-eaten" : ""} ${item.reserved ? "is-reserved" : ""}">
            <div class="info-card-top">
              <div>
                <h3 class="info-card-title">${escapeHTML(item.name)}</h3>
                <p class="info-card-sub">${escapeHTML(item.groupLabel)}</p>
              </div>
              <button type="button" class="action-btn ${eaten ? "shop-toggle" : ""}"
                      data-action="toggle-eaten" data-id="${escapeHTML(item.id)}">
                ${eaten ? "✓ 已吃過" : "標記已吃"}
              </button>
            </div>
            <div class="badge-row">
              ${item.reserved ? `<span class="badge reserved">⭐ 已訂位</span>` : ""}
              ${dayBadges}
            </div>
            <p class="info-card-note">${escapeHTML(item.note)}</p>
            <div class="it-actions">
              <a class="action-btn" href="${mapUrl(item.mapQuery)}" target="_blank" rel="noopener">📍 地圖</a>
            </div>
          </article>`;
        })
        .join("") || `<div class="empty-state">找不到符合的美食店家。</div>`;
  }

  // Render Shopping
  function renderShopping() {
    const grid = document.getElementById("shoppingGrid");
    if (!grid) return;

    grid.innerHTML = Object.values(DATA.shopping)
      .map((mall) => {
        const prog = getMallProgress(mall.key);
        const dayText = mall.days.length
          ? mall.days.map((d) => `<span class="badge day">Day ${d}</span>`).join("")
          : `<span class="badge shop">${escapeHTML(mall.tag || "順逛備選")}</span>`;

        return `
        <article class="mall-card">
          <div class="info-card-top">
            <div>
              <h3 class="info-card-title">${escapeHTML(mall.name)}</h3>
              <p class="info-card-sub">${escapeHTML(mall.subtitle)}</p>
            </div>
            <span class="mall-count">已標記 ${prog.done} / ${prog.total}</span>
          </div>
          <div class="badge-row">${dayText}</div>
          <p class="info-card-note">${escapeHTML(mall.note)}</p>
          <div class="brand-grid">${renderBrandChips(mall.key)}</div>
          <div class="it-actions">
            <a class="action-btn" href="${mapUrl(mall.mapQuery)}" target="_blank" rel="noopener">📍 地圖導航</a>
          </div>
          <form class="add-item-form" data-mall="${escapeHTML(mall.key)}">
            <input type="text" class="add-item-input" placeholder="新增想買品牌或物品…" maxlength="40" />
            <button type="submit" class="add-item-btn">新增</button>
          </form>
        </article>`;
      })
      .join("");
  }

  // Render Overview (Hotel + Highlights + Spots + Memo)
  function renderOverview() {
    const hotelWrap = document.getElementById("hotelOverviewCard");
    const alertsWrap = document.getElementById("alertsGrid");
    const spotsWrap = document.getElementById("spotsGrid");
    const memoEl = document.getElementById("tripMemo");

    if (hotelWrap && DATA.meta.hotel) {
      const h = DATA.meta.hotel;
      hotelWrap.innerHTML = `
      <div class="hotel-card">
        <div class="section-heading" style="margin: 0 0 6px;">
          <h2>🏨 住宿飯店資訊</h2>
          <span class="badge backup">1/9–1/16 共 7 晚</span>
        </div>
        <h3 class="hotel-card-name">${escapeHTML(h.name)}</h3>
        <p class="hotel-card-jp">${escapeHTML(h.jpName)}</p>
        <div class="it-address">📍 ${escapeHTML(h.address)}<br /><span style="font-weight: 500; color: var(--ink-muted);">${escapeHTML(h.enAddress)}</span></div>
        <div class="hotel-station-chips">
          ${(h.stations || []).map((st) => `<span class="hotel-station-chip">${escapeHTML(st)}</span>`).join("")}
        </div>
        <div class="it-actions">
          <a class="action-btn" href="${mapUrl(h.mapQuery)}" target="_blank" rel="noopener">📍 地圖導航</a>
          <button type="button" class="action-btn copy-btn" data-action="copy-text" data-copy="${escapeHTML(h.address)}">📋 複製日文地址</button>
          <button type="button" class="action-btn" data-action="copy-text" data-copy="${escapeHTML(h.name)}">📋 複製飯店名</button>
        </div>
      </div>`;
    }

    if (alertsWrap) {
      alertsWrap.innerHTML = DATA.highlights
        .map(
          (hl) => `
          <div class="alert-item ${hl.type === "time" ? "is-time" : ""}">
            <div class="alert-item-head">
              <span class="alert-date">${escapeHTML(hl.dateLabel)}</span>
              <span class="badge ${hl.type === "reserved" ? "reserved" : "backup"}">${escapeHTML(hl.badge)}</span>
            </div>
            <h3 class="alert-title">${escapeHTML(hl.title)}</h3>
            <p class="alert-detail">${escapeHTML(hl.detail)}</p>
            ${hl.address ? `<div class="it-address">📍 ${escapeHTML(hl.address)}</div>` : ""}
            <div class="it-actions">
              <button type="button" class="action-btn" data-action="jump-day" data-day="${hl.day}">📅 前往 Day ${hl.day}</button>
              <a class="action-btn" href="${mapUrl(hl.mapQuery)}" target="_blank" rel="noopener">📍 地圖</a>
              ${hl.address ? `<button type="button" class="action-btn copy-btn" data-action="copy-text" data-copy="${escapeHTML(hl.address)}">📋 複製地址</button>` : ""}
            </div>
          </div>`
        )
        .join("");
    }

    if (spotsWrap) {
      const q = ui.spotSearch.trim().toLowerCase();
      const list = DATA.spots.filter((s) =>
        !q ? true : `${s.name} ${s.area} ${s.tag} ${s.note}`.toLowerCase().includes(q)
      );
      spotsWrap.innerHTML =
        list
          .map(
            (s) => `
            <article class="info-card">
              <div class="info-card-top">
                <div>
                  <h3 class="info-card-title">${escapeHTML(s.name)}</h3>
                  <p class="info-card-sub">${escapeHTML(s.area)}</p>
                </div>
                <span class="badge ${s.scheduledDay ? "day" : "backup"}">${escapeHTML(s.tag)}</span>
              </div>
              <p class="info-card-note">${escapeHTML(s.note)}</p>
              <div class="it-actions">
                <a class="action-btn" href="${mapUrl(s.mapQuery)}" target="_blank" rel="noopener">📍 地圖</a>
                ${s.scheduledDay ? `<button type="button" class="action-btn" data-action="jump-day" data-day="${s.scheduledDay}">📅 看 Day ${s.scheduledDay}</button>` : ""}
              </div>
            </article>`
          )
          .join("") || `<div class="empty-state">找不到符合的景點筆記。</div>`;
    }

    if (memoEl && document.activeElement !== memoEl) {
      memoEl.value = state.memo;
    }
  }

  // Event Binding
  function bindEvents() {
    // Top tabs
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Share button
    const shareBtn = document.getElementById("shareBtn");
    if (shareBtn) {
      shareBtn.addEventListener("click", async () => {
        const shareUrl = window.location.href;
        const shareData = {
          title: DATA.meta.title,
          text: `${DATA.meta.title}（${DATA.meta.dateRange}）互動行程表分享給你！`,
          url: shareUrl,
        };
        if (navigator.share) {
          try {
            await navigator.share(shareData);
            return;
          } catch (err) {
            if (err && err.name === "AbortError") return;
          }
        }
        copyText(shareUrl, "已複製連結！可直接貼給旅伴分享");
      });
    }

    // Day pills
    document.getElementById("dayPills")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-day]");
      if (!btn) return;
      const val = btn.dataset.day;
      ui.selectedDay = val === "all" ? "all" : Number(val);
      renderDayPills();
      renderItinerary();
    });

    // Itinerary search
    const itSearch = document.getElementById("itSearch");
    const itClear = document.getElementById("itSearchClear");
    itSearch?.addEventListener("input", () => {
      ui.itSearch = itSearch.value;
      itClear?.classList.toggle("is-visible", Boolean(ui.itSearch));
      renderItinerary();
    });
    itClear?.addEventListener("click", () => {
      ui.itSearch = "";
      if (itSearch) itSearch.value = "";
      itClear.classList.remove("is-visible");
      renderItinerary();
    });

    // Itinerary category chips
    document.getElementById("itFilterChips")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cat]");
      if (!btn) return;
      ui.itCategory = btn.dataset.cat;
      document.querySelectorAll("#itFilterChips .filter-chip").forEach((c) => {
        c.classList.toggle("is-active", c.dataset.cat === ui.itCategory);
      });
      renderItinerary();
    });

    // Cuisine search & chips
    const cSearch = document.getElementById("cuisineSearch");
    const cClear = document.getElementById("cuisineSearchClear");
    cSearch?.addEventListener("input", () => {
      ui.cuisineSearch = cSearch.value;
      cClear?.classList.toggle("is-visible", Boolean(ui.cuisineSearch));
      renderCuisine();
    });
    cClear?.addEventListener("click", () => {
      ui.cuisineSearch = "";
      if (cSearch) cSearch.value = "";
      cClear.classList.remove("is-visible");
      renderCuisine();
    });
    document.getElementById("cuisineChips")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cuisine-cat]");
      if (!btn) return;
      ui.cuisineCategory = btn.dataset.cuisineCat;
      renderCuisine();
    });

    // Spot search
    const sSearch = document.getElementById("spotSearch");
    sSearch?.addEventListener("input", () => {
      ui.spotSearch = sSearch.value;
      renderOverview();
    });

    // Memo auto-save
    const memoEl = document.getElementById("tripMemo");
    memoEl?.addEventListener("input", () => {
      state.memo = memoEl.value;
      saveState();
      const status = document.getElementById("memoStatus");
      if (status) status.textContent = "已自動儲存於本機";
    });

    // Reset progress
    document.getElementById("resetStateBtn")?.addEventListener("click", () => {
      if (!confirm("確定要清除本機所有的打勾紀錄、想買品牌與備忘錄嗎？")) return;
      state.checkedItems = {};
      state.eatenCuisine = {};
      state.wishedBrands = {};
      state.customBrands = {};
      state.memo = "";
      saveState();
      renderAll();
      showToast("已重設所有本機紀錄");
    });

    // Global delegated actions
    document.body.addEventListener("click", (e) => {
      // Delete custom brand first (inside toggle-brand button)
      const delEl = e.target.closest("[data-action='delete-brand']");
      if (delEl) {
        e.stopPropagation();
        const mallKey = delEl.dataset.mall;
        const brand = delEl.dataset.brand;
        state.customBrands[mallKey] = (state.customBrands[mallKey] || []).filter((x) => x !== brand);
        delete state.wishedBrands[brandKey(mallKey, brand)];
        saveState();
        renderShopping();
        renderItinerary();
        showToast(`已刪除「${brand}」`);
        return;
      }

      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === "toggle-check") {
        const id = btn.dataset.id;
        state.checkedItems[id] = !state.checkedItems[id];
        saveState();
        renderItinerary();
      } else if (action === "toggle-drawer") {
        const id = btn.dataset.id;
        ui.openDrawers[id] = !ui.openDrawers[id];
        renderItinerary();
      } else if (action === "toggle-brand") {
        const mallKey = btn.dataset.mall;
        const brand = btn.dataset.brand;
        const key = brandKey(mallKey, brand);
        state.wishedBrands[key] = !state.wishedBrands[key];
        saveState();
        renderShopping();
        renderItinerary();
      } else if (action === "toggle-eaten") {
        const id = btn.dataset.id;
        state.eatenCuisine[id] = !state.eatenCuisine[id];
        saveState();
        renderCuisine();
      } else if (action === "copy-text") {
        copyText(btn.dataset.copy || "", "已複製地址！");
      } else if (action === "jump-day") {
        const day = Number(btn.dataset.day);
        if (!Number.isNaN(day)) {
          ui.selectedDay = day;
          renderDayPills();
          renderItinerary();
          switchTab("itinerary");
        }
      }
    });

    // Add custom shopping item form submit
    document.body.addEventListener("submit", (e) => {
      const form = e.target.closest(".add-item-form");
      if (!form) return;
      e.preventDefault();
      const mallKey = form.dataset.mall;
      const input = form.querySelector(".add-item-input");
      const val = (input?.value || "").trim();
      if (!val) return;
      const existing = getBrandList(mallKey).map((b) => b.name.toLowerCase());
      if (existing.includes(val.toLowerCase())) {
        showToast("這個項目已經在清單裡囉");
        return;
      }
      if (!state.customBrands[mallKey]) state.customBrands[mallKey] = [];
      state.customBrands[mallKey].push(val);
      state.wishedBrands[brandKey(mallKey, val)] = true;
      saveState();
      input.value = "";
      renderShopping();
      renderItinerary();
      showToast(`已新增「${val}」到購物清單`);
    });
  }

  function renderAll() {
    renderDayPills();
    renderItinerary();
    renderCuisine();
    renderShopping();
    renderOverview();
  }

  // Initialize
  renderCountdown();
  setupSnow();
  bindEvents();
  renderAll();
})();
