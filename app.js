(() => {
  "use strict";

  // ---------- Day & puzzle selection ----------
  const EPOCH = new Date(2026, 11, 2); // Breachle #1 = 2 Dec 2026 (local time)
  const OFFSET = 3; // puzzle #3 uses the original launch-day set
  const mod = (a, n) => ((a % n) + n) % n;
  const MS_DAY = 86400000;

  function dayNumber(date = new Date()) {
    const a = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const b = Date.UTC(EPOCH.getFullYear(), EPOCH.getMonth(), EPOCH.getDate());
    return Math.max(1, Math.floor((a - b) / MS_DAY) + 1);
  }

  const TODAY = dayNumber();
  const requested = parseInt(new URLSearchParams(location.search).get("day"), 10);
  const DAY = requested >= 1 && requested <= TODAY ? requested : TODAY;
  const ARCHIVE = DAY !== TODAY;
  const dateOf = (n) => new Date(EPOCH.getFullYear(), EPOCH.getMonth(), EPOCH.getDate() + n - 1);
  const fmtDate = (dt) => dt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const linkFor = (n) => (n === TODAY ? "./" : `./?day=${n}`);
  const d = DAY - OFFSET;
  const portPuzzle = PORTS[mod(d * 7 + 3, PORTS.length)];
  const phrase = PHRASES[mod(d * 11 + 5, PHRASES.length)];
  const encoding = ENCODINGS[mod(d, ENCODINGS.length)];
  const caesarShift = mod(d, 11) + 3; // 3..13, never 0
  const spot = SPOT[mod(d * 5 + 1, SPOT.length)];

  // Shuffle answer options per day (seeded, so everyone sees the same order).
  // Line-number options stay in order.
  function seeded(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const optionOrder = spot.options.map((_, i) => i);
  if (!spot.options.every((o) => /^Line \d+$/.test(o))) {
    const rnd = seeded(DAY * 9973);
    for (let i = optionOrder.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [optionOrder[i], optionOrder[j]] = [optionOrder[j], optionOrder[i]];
    }
  }

  // ---------- Encoders ----------
  const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
  const rot = (s, n) =>
    s.replace(/[a-z]/gi, (c) => {
      const base = c <= "Z" ? 65 : 97;
      return String.fromCharCode(((c.charCodeAt(0) - base + n) % 26) + base);
    });
  const bytes = (s) => Array.from(new TextEncoder().encode(s));

  function encode(text, kind) {
    switch (kind) {
      case "base64": return { out: b64(text), hint: "Base64" };
      case "rot13": return { out: rot(text, 13), hint: "ROT13" };
      case "hex": return { out: bytes(text).map((b) => b.toString(16).padStart(2, "0")).join(" "), hint: "Hex (ASCII bytes)" };
      case "reverse-base64": return { out: b64(text.split("").reverse().join("")), hint: "Base64 of the reversed text" };
      case "binary": return { out: bytes(text).map((b) => b.toString(2).padStart(8, "0")).join(" "), hint: "8-bit binary (ASCII)" };
      case "caesar": return { out: rot(text, caesarShift), hint: `Caesar cipher, shift ${caesarShift}` };
      default: return { out: b64(text), hint: "Base64" };
    }
  }
  const cipher = encode(phrase, encoding);
  const normalise = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

  // ---------- Storage (never fatal) ----------
  const KEY = "breachle:v1";
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private mode etc. */ }
  }
  const store = load();
  store.days = store.days || {};
  store.stats = store.stats || { played: 0, perfect: 0, streak: 0, maxStreak: 0, last: 0, dist: [0, 0, 0, 0] };
  // Launch day was renumbered from #1 to #3: move any saved progress across.
  if (!store.renumbered) {
    if (store.days[1] && !store.days[3]) { store.days[3] = store.days[1]; delete store.days[1]; }
    if (store.stats.last === 1) store.stats.last = 3;
    store.renumbered = true;
    save();
  }

  const fresh = () => ({
    current: 0,
    finished: false,
    rounds: [
      { guesses: [], status: null },
      { attempts: [], hint: false, status: null },
      { pick: null, status: null },
    ],
  });
  const today = store.days[DAY] || (store.days[DAY] = fresh());

  // ---------- Helpers ----------
  const $ = (sel) => document.querySelector(sel);
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  const SQUARE = { green: "🟩", amber: "🟨", red: "🟥" };
  const ROUND_META = [
    { icon: "🔌", name: "Port", label: "Name that port" },
    { icon: "🔐", name: "Decode", label: "Decode the payload" },
    { icon: "🎯", name: "Spot", label: spot.title },
  ];
  const MAX_PORT_GUESSES = 6;
  const MAX_DECODE_ATTEMPTS = 3;

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 1800);
  }

  // ---------- Round logic ----------
  function finishRound(i, status) {
    today.rounds[i].status = status;
    save();
    render();
  }

  function next() {
    if (today.current < 2) today.current++;
    else completeDay();
    save();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function completeDay() {
    if (today.finished) return;
    today.finished = true;
    if (ARCHIVE) return; // archive games don't touch stats or streak
    const score = today.rounds.filter((r) => r.status !== "red").length;
    const s = store.stats;
    s.played++;
    s.dist[score]++;
    if (score === 3) s.perfect++;
    s.streak = s.last === DAY - 1 ? s.streak + 1 : 1;
    s.last = DAY;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
  }

  // ---------- Renderers ----------
  function renderPort(r) {
    const done = r.status != null;
    const wrong = r.guesses.filter((g) => g !== portPuzzle.port).length;
    const card = h("section", { class: "card" },
      h("p", { class: "eyebrow" }, "Round 1 · Name that port"),
      h("p", { class: "clue" }, portPuzzle.clue),
      wrong >= 2 || done ? h("p", { class: "meta" }, `Protocol: ${portPuzzle.proto}`) : null,
      h("ul", { class: "guesses" },
        r.guesses.map((g) => {
          const ok = g === portPuzzle.port;
          const dir = ok ? "✓ correct" : g < portPuzzle.port ? "↑ higher" : "↓ lower";
          return h("li", { class: ok ? "ok" : "" }, h("span", { class: "mono" }, String(g)), h("span", {}, dir));
        })
      )
    );

    if (!done) {
      const input = h("input", {
        class: "field mono", type: "number", inputmode: "numeric", min: "1", max: "65535",
        placeholder: "Port number", "aria-label": "Port number", autocomplete: "off",
      });
      const submit = (e) => {
        e.preventDefault();
        const g = parseInt(input.value, 10);
        if (!(g >= 1 && g <= 65535)) return toast("Ports run from 1 to 65535");
        if (r.guesses.includes(g)) return toast("Already tried that one");
        r.guesses.push(g);
        if (g === portPuzzle.port) finishRound(0, r.guesses.length <= 2 ? "green" : "amber");
        else if (r.guesses.length >= MAX_PORT_GUESSES) finishRound(0, "red");
        else { save(); render(); }
      };
      card.append(
        h("form", { class: "row", onsubmit: submit }, input, h("button", { class: "btn", type: "submit" }, "Guess")),
        h("p", { class: "meta" }, `${MAX_PORT_GUESSES - r.guesses.length} guesses left`)
      );
      requestAnimationFrame(() => input.focus({ preventScroll: true }));
    } else {
      const why = r.status === "amber" ? `Took ${r.guesses.length} guesses. 1–2 guesses scores 🟩.` : null;
      card.append(outcome(r.status, `Port ${portPuzzle.port}/${portPuzzle.proto.split("/")[0]}`, why));
    }
    return card;
  }

  function renderDecode(r) {
    const done = r.status != null;
    const card = h("section", { class: "card" },
      h("p", { class: "eyebrow" }, "Round 2 · Decode the payload"),
      h("pre", { class: "payload mono" }, cipher.out),
      h("p", { class: "meta" }, "Encoding: ", r.hint || done ? h("strong", {}, cipher.hint) : "???"),
      h("ul", { class: "guesses" }, r.attempts.map((a) => h("li", {}, h("span", { class: "mono" }, a), h("span", {}, "✗"))))
    );

    if (!done) {
      const input = h("input", {
        class: "field mono", type: "text", placeholder: "Decoded text", "aria-label": "Decoded text",
        autocomplete: "off", autocapitalize: "off", spellcheck: "false",
      });
      const submit = (e) => {
        e.preventDefault();
        const g = normalise(input.value);
        if (!g) return;
        if (g === normalise(phrase)) finishRound(1, r.attempts.length === 0 && !r.hint ? "green" : "amber");
        else {
          r.attempts.push(g);
          if (r.attempts.length >= MAX_DECODE_ATTEMPTS) finishRound(1, "red");
          else { save(); render(); }
        }
      };
      card.append(
        h("form", { class: "row", onsubmit: submit }, input, h("button", { class: "btn", type: "submit" }, "Submit")),
        h("div", { class: "row between" },
          h("p", { class: "meta" }, `${MAX_DECODE_ATTEMPTS - r.attempts.length} attempts left`),
          !r.hint ? h("button", { class: "link", type: "button", onclick: () => { r.hint = true; save(); render(); } }, "Reveal encoding (max 🟨)") : null
        )
      );
      requestAnimationFrame(() => input.focus({ preventScroll: true }));
    } else {
      const why = r.status !== "amber" ? null
        : r.hint ? "You revealed the encoding, so the best possible score is 🟨."
        : `Took ${r.attempts.length + 1} attempts. Only a first-try answer scores 🟩.`;
      card.append(outcome(r.status, `“${phrase}”`, why));
    }
    return card;
  }

  function renderSpot(r) {
    const done = r.status != null;
    const card = h("section", { class: "card" },
      h("p", { class: "eyebrow" }, `Round 3 · ${spot.title}`),
      h("div", { class: `exhibit ${spot.kind}` },
        spot.content.map((line, i) =>
          h("div", { class: "line" },
            spot.kind === "code" ? h("span", { class: "ln" }, String(i + 1)) : null,
            h("span", { class: "mono" }, line || " ")
          )
        )
      ),
      h("p", { class: "question" }, spot.question),
      h("div", { class: "options" },
        optionOrder.map((i) => {
          const opt = spot.options[i];
          let cls = "option";
          if (done && i === spot.answer) cls += " right";
          else if (done && i === r.pick) cls += " wrong";
          return h("button", {
            class: cls, type: "button", disabled: done,
            onclick: () => { r.pick = i; finishRound(2, i === spot.answer ? "green" : "red"); },
          }, opt);
        })
      )
    );
    if (done) card.append(outcome(r.status, null, spot.explain));
    return card;
  }

  function outcome(status, answer, explain) {
    const word = { green: "Clean hit.", amber: "Got there.", red: "Breached." }[status];
    return h("div", { class: `outcome ${status}` },
      h("p", {}, h("strong", {}, `${SQUARE[status]} ${word}`), answer ? ` Answer: ${answer}` : ""),
      explain ? h("p", { class: "explain" }, explain) : null,
      h("button", { class: "btn full", type: "button", onclick: next }, today.current < 2 ? "Next round →" : "See results")
    );
  }

  function shareText() {
    const score = today.rounds.filter((r) => r.status !== "red").length;
    const lines = today.rounds.map((r, i) => `${ROUND_META[i].icon} ${SQUARE[r.status]}`);
    return `Breachle #${DAY} · ${score}/3\n${lines.join("\n")}\n${location.origin}${location.pathname}${ARCHIVE ? `?day=${DAY}` : ""}`;
  }

  async function share() {
    const text = shareText();
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text); toast("Copied to clipboard"); }
    catch { toast("Couldn't copy, sorry"); }
  }

  function countdown(el) {
    const tick = () => {
      const now = new Date();
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const s = Math.max(0, Math.floor((tomorrow - now) / 1000));
      const p = (n) => String(n).padStart(2, "0");
      el.textContent = `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
      if (s === 0) location.reload();
    };
    tick();
    clearInterval(countdown._i);
    countdown._i = setInterval(tick, 1000);
  }

  function statsBlock() {
    const s = store.stats;
    const max = Math.max(1, ...s.dist);
    return h("div", { class: "stats" },
      h("div", { class: "stat-grid" },
        [["Played", s.played], ["Perfect", s.perfect], ["Streak", s.streak], ["Best", s.maxStreak]].map(([k, v]) =>
          h("div", { class: "stat" }, h("span", { class: "num" }, String(v)), h("span", { class: "lbl" }, k))
        )
      ),
      h("p", { class: "eyebrow" }, "Score distribution"),
      h("div", { class: "dist" },
        [3, 2, 1, 0].map((n) =>
          h("div", { class: "bar-row" },
            h("span", { class: "mono" }, `${n}/3`),
            h("div", { class: "bar-track" }, h("div", { class: "bar", style: `width:${Math.max(6, (s.dist[n] / max) * 100)}%` }, String(s.dist[n])))
          )
        )
      )
    );
  }

  function renderResults() {
    const score = today.rounds.filter((r) => r.status !== "red").length;
    const verdict = ["Full compromise. Tomorrow's a new day.", "Partially breached.", "Mostly secure.", "Perimeter held. Flawless."][score];
    const clock = h("span", { class: "mono countdown" });
    if (!ARCHIVE) countdown(clock);
    return h("section", { class: "card results" },
      h("p", { class: "eyebrow" }, `Breachle #${DAY} complete`),
      h("p", { class: "big" }, `${score}/3`),
      h("p", { class: "verdict" }, verdict),
      h("div", { class: "squares" },
        today.rounds.map((r, i) => h("div", { class: "sq" }, h("span", {}, ROUND_META[i].icon), h("span", {}, SQUARE[r.status]), h("span", { class: "lbl" }, ROUND_META[i].name)))
      ),
      h("button", { class: "btn full", type: "button", onclick: share }, "Share result"),
      ARCHIVE
        ? h("p", { class: "meta center" }, "Archive games don't count towards your stats or streak.")
        : h("p", { class: "meta center" }, "Next puzzle in ", clock),
      ARCHIVE
        ? h("div", { class: "row center-row" },
            h("a", { class: "btn ghost", href: "./" }, "Today's puzzle"),
            h("button", { class: "btn ghost", type: "button", onclick: openArchive }, "Archive"))
        : statsBlock(),
      h("button", { class: "link center-block", type: "button", onclick: () => { today.current = 0; reviewMode = true; render(); } }, ARCHIVE ? "Review rounds" : "Review today's rounds")
    );
  }

  let reviewMode = false;

  function renderProgress() {
    return h("ol", { class: "progress", "aria-label": "Progress" },
      ROUND_META.map((m, i) => {
        const r = today.rounds[i];
        let cls = "step";
        if (r.status) cls += ` ${r.status}`;
        if (!today.finished && i === today.current) cls += " active";
        if (reviewMode && i === today.current) cls += " active";
        return h("li", { class: cls }, h("span", {}, m.icon), h("span", { class: "lbl" }, m.name));
      })
    );
  }

  function render() {
    const main = $("#main");
    main.replaceChildren();
    $("#daynum").textContent = `#${DAY}`;
    document.title = ARCHIVE ? `Breachle #${DAY} · archive` : "Breachle · the daily cyber puzzle";
    $("#streak").textContent = `🔥 ${store.stats.streak}`;

    if (today.finished && !reviewMode) {
      main.append(renderResults());
      return;
    }
    if (ARCHIVE) {
      main.append(h("div", { class: "banner" },
        h("span", {}, `Archive · ${fmtDate(dateOf(DAY))}`),
        h("a", { href: "./" }, "Back to today →")));
    }
    main.append(renderProgress());
    const i = today.current;
    const r = today.rounds[i];
    main.append([renderPort, renderDecode, renderSpot][i](r));
    if (reviewMode) {
      const nav = h("div", { class: "row between" },
        h("button", { class: "link", type: "button", disabled: i === 0, onclick: () => { today.current--; render(); } }, "← Prev"),
        h("button", { class: "link", type: "button", onclick: () => { reviewMode = false; today.current = 2; render(); } }, "Back to results"),
        h("button", { class: "link", type: "button", disabled: i === 2, onclick: () => { today.current++; render(); } }, "Next →")
      );
      main.append(nav);
      main.querySelectorAll(".outcome .btn").forEach((b) => b.remove());
    }
  }

  // ---------- Modals ----------
  function openModal(id) { const m = document.getElementById(id); if (m.showModal) m.showModal(); else m.setAttribute("open", ""); }
  $("#helpBtn").addEventListener("click", () => openModal("help"));
  $("#statsBtn").addEventListener("click", () => {
    $("#statsBody").replaceChildren(statsBlock());
    openModal("statsModal");
  });
  document.querySelectorAll("dialog").forEach((dlg) => {
    dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
  });

  // ---------- Archive ----------
  function archiveList() {
    const rows = [];
    for (let n = TODAY; n >= 1; n--) {
      const st = store.days[n];
      let status;
      if (st && st.finished) {
        const score = st.rounds.filter((r) => r.status !== "red").length;
        status = h("span", { class: "arch-score" }, st.rounds.map((r) => SQUARE[r.status]).join(""), h("span", { class: "mono" }, ` ${score}/3`));
      } else if (st && st.rounds.some((r) => r.status || (r.guesses && r.guesses.length) || (r.attempts && r.attempts.length))) {
        status = h("span", { class: "dim" }, "In progress");
      } else {
        status = h("span", { class: "dim" }, "Not played");
      }
      rows.push(h("a", { class: `arch-row${n === DAY ? " current" : ""}`, href: linkFor(n) },
        h("span", { class: "mono arch-num" }, `#${n}`),
        h("span", { class: "arch-date" }, n === TODAY ? "Today" : fmtDate(dateOf(n))),
        status));
    }
    const wrap = h("div", { class: "arch-list" }, rows);
    if (TODAY === 1) wrap.append(h("p", { class: "meta" }, "Past puzzles show up here from tomorrow. Archive games don't affect your streak."));
    else wrap.append(h("p", { class: "meta" }, "Archive games don't affect your stats or streak."));
    return wrap;
  }
  function openArchive() {
    $("#archiveBody").replaceChildren(archiveList());
    openModal("archiveModal");
  }
  $("#archiveBtn").addEventListener("click", openArchive);

  // First visit: show how to play
  if (!store.seenHelp) { store.seenHelp = true; save(); openModal("help"); }

  render();

  // ---------- PWA ----------
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
})();
