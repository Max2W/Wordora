(() => {
  "use strict";

  const TZ = "America/New_York";
  const DATA_URL = "data/words.json";
  const STAR_KEY = "dw:starred";

  const $ = (id) => document.getElementById(id);
  const els = {
    prev: $("prev"), next: $("next"), eyebrow: $("eyebrow"), dayLabel: $("dayLabel"),
    cards: $("cards"), dayFoot: $("dayFoot"), dayView: $("dayView"), allView: $("allView"),
    search: $("search"), starFilter: $("starFilter"), count: $("count"), list: $("list"),
    tpl: $("cardTpl"),
  };

  let days = [];
  let index = 0;
  let starred = new Set(JSON.parse(localStorage.getItem(STAR_KEY) || "[]"));

  // ---- dates ----
  function todayISO() {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t).value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  }
  function prettyDate(iso, opts = { weekday: "long", month: "short", day: "numeric" }) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
  }

  // ---- text helpers ----
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function highlight(sentence, word) {
    const safe = esc(sentence);
    const stem = word.length > 5 ? word.slice(0, word.length - 2) : word;
    const re = new RegExp(`\\b(${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\w*)`, "gi");
    return safe.replace(re, "<b>$1</b>");
  }

  // ---- pronunciation ----
  // 1st choice: a recording saved on this site (audio/<word>.mp3, listed in
  // audio/index.json). A GitHub Action downloads these from the free
  // dictionary at dictionaryapi.dev whenever new words are added.
  // 2nd choice: the dictionary's own copy of the recording, looked up ahead.
  // 3rd choice: the phone's built-in voice.
  // iPhone only allows sound that starts inside the tap itself, so pronounce()
  // never waits for anything before it calls play() or speak().
  const APP_VERSION = "v5";
  const AUDIO_KEY = "dw:audio";
  let localAudio = {};
  let audioUrls = {};
  try { audioUrls = JSON.parse(localStorage.getItem(AUDIO_KEY) || "{}"); } catch (e) { audioUrls = {}; }
  const player = new Audio();
  player.preload = "auto";
  player.setAttribute("playsinline", "");
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* older iOS */ }

  async function loadLocalAudio() {
    try {
      const res = await fetch("audio/index.json", { cache: "no-cache" });
      if (res.ok) localAudio = await res.json();
    } catch (e) { /* offline */ }
  }

  async function lookupAudio(word) {
    const key = word.toLowerCase();
    if (localAudio[key] || key in audioUrls) return;
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`);
      if (!res.ok) { if (res.status === 404) save(key, ""); return; }
      const data = await res.json();
      const all = [];
      (Array.isArray(data) ? data : []).forEach((e) => (e.phonetics || []).forEach((p) => { if (p.audio) all.push(p.audio); }));
      const url = all.find((u) => /-us\.mp3$/.test(u)) || all.find((u) => /-uk\.mp3$/.test(u)) || all[0] || "";
      save(key, /^https:\/\/[\w.-]+\//.test(url) ? url : "");
    } catch (e) { /* offline: try again later */ }
    function save(k, v) {
      audioUrls[k] = v;
      try { localStorage.setItem(AUDIO_KEY, JSON.stringify(audioUrls)); } catch (e) { /* full */ }
    }
  }

  function prefetchAudio(words) { words.forEach((w) => { lookupAudio(w.word); }); }

  // a short note at the bottom of the screen, so a silent tap says why
  let noteTimer = 0;
  function note(text) {
    const el = $("note");
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { el.hidden = true; }, 4000);
  }

  function speakWithVoice(text) {
    if (!("speechSynthesis" in window)) { note("This phone has no built-in voice for this word."); return false; }
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.9;
    u.volume = 1;
    synth.speak(u);
    if (synth.paused) synth.resume();
    note("No recording for this word, so the phone's voice says it. Turn off silent mode to hear it.");
    return true;
  }

  function pronounce(word, btn) {
    const key = word.toLowerCase();
    const url = localAudio[key] || audioUrls[key];
    btn.classList.add("playing");
    const done = () => btn.classList.remove("playing");
    if (!url) {
      if (!speakWithVoice(word)) done(); else setTimeout(done, 1200);
      lookupAudio(word);
      return;
    }
    player.onended = done;
    player.onerror = () => { done(); note("Couldn't load the recording. Check your internet connection."); };
    player.src = url;
    player.currentTime = 0;
    const p = player.play();
    if (p && p.catch) p.catch((err) => {
      done();
      note(`The phone blocked the sound (${err && err.name ? err.name : "error"}). Check the volume and try again.`);
    });
  }

  // ---- stars ----
  function toggleStar(word, btn) {
    if (starred.has(word)) starred.delete(word); else starred.add(word);
    localStorage.setItem(STAR_KEY, JSON.stringify([...starred]));
    setStar(btn, starred.has(word));
    if (!els.allView.hidden) renderAll();
  }
  function setStar(btn, on) {
    btn.setAttribute("aria-pressed", String(on));
    btn.innerHTML = on ? "&#9733;" : "&#9734;";
    btn.setAttribute("aria-label", on ? "Unstar this word" : "Star this word");
  }

  // ---- one word, as a card ----
  function buildCard(w, n) {
    const node = els.tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".num").textContent = n ? `${n}` : "";
    node.querySelector(".word").textContent = w.word;
    node.querySelector(".pos").textContent = w.pos || "";
    node.querySelector(".pron").textContent = w.pron ? `/${w.pron}/` : "";
    node.querySelector(".meaning").textContent = w.meaning || "";
    const ex = node.querySelector(".examples");
    (w.examples || []).forEach((s) => {
      const li = document.createElement("li");
      li.innerHTML = highlight(s, w.word);
      ex.appendChild(li);
    });
    const star = node.querySelector(".star");
    setStar(star, starred.has(w.word));
    star.addEventListener("click", () => toggleStar(w.word, star));
    const sp = node.querySelector(".speak");
    sp.addEventListener("click", () => pronounce(w.word, sp));
    return node;
  }

  // ---- day view ----
  function renderDay() {
    els.cards.textContent = "";
    if (!days.length) {
      els.eyebrow.textContent = "Daily words";
      els.dayLabel.textContent = "No words yet";
      els.dayFoot.textContent = `New words arrive each weekday at 8:31 AM · ${APP_VERSION}`;
      els.prev.disabled = els.next.disabled = true;
      return;
    }
    const day = days[index];
    const today = todayISO();
    els.eyebrow.textContent = day.date === today ? "Today's words" : (index === days.length - 1 ? "Latest words" : `Day ${index + 1}`);
    els.dayLabel.textContent = prettyDate(day.date);
    day.words.forEach((w, i) => els.cards.appendChild(buildCard(w, i + 1)));
    prefetchAudio(day.words);
    els.prev.disabled = index === 0;
    els.next.disabled = index === days.length - 1;
    const total = days.reduce((a, d) => a + d.words.length, 0);
    els.dayFoot.textContent = `Day ${index + 1} of ${days.length} · ${total} words so far · new words each weekday at 8:31 AM · ${APP_VERSION}`;
  }
  function go(delta) {
    const n = index + delta;
    if (n < 0 || n >= days.length) return;
    index = n;
    renderDay();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  els.prev.addEventListener("click", () => go(-1));
  els.next.addEventListener("click", () => go(1));

  // swipe between days
  let sx = 0, sy = 0;
  els.dayView.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  els.dayView.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }, { passive: true });

  // ---- all words ----
  function renderAll() {
    const q = els.search.value.trim().toLowerCase();
    const onlyStar = els.starFilter.getAttribute("aria-pressed") === "true";
    const rows = [];
    for (let i = days.length - 1; i >= 0; i--) {
      days[i].words.forEach((w) => rows.push({ w, date: days[i].date }));
    }
    const hits = rows.filter(({ w }) =>
      (!onlyStar || starred.has(w.word)) &&
      (!q || w.word.toLowerCase().includes(q) || (w.meaning || "").toLowerCase().includes(q)));
    els.count.textContent = `${hits.length} ${hits.length === 1 ? "word" : "words"}`;
    els.list.textContent = "";
    if (!hits.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = onlyStar && !q ? "Tap the star on a word to keep it here." : "No matching words.";
      els.list.appendChild(li);
      return;
    }
    hits.forEach(({ w, date }) => {
      const li = document.createElement("li");
      const det = document.createElement("details");
      det.innerHTML = `<summary><span class="w">${esc(w.word)}</span><span class="m">${esc(w.meaning || "")}</span><span class="d">${esc(prettyDate(date, { month: "short", day: "numeric" }))}</span></summary>`;
      const more = document.createElement("div");
      more.className = "more";
      const card = buildCard(w, 0);
      // reuse the card body, without the big header
      more.append(card.querySelector(".card-head"), card.querySelector(".meta"), card.querySelector(".examples"));
      more.querySelector(".word").style.fontSize = "20px";
      det.appendChild(more);
      li.appendChild(det);
      els.list.appendChild(li);
    });
  }
  els.search.addEventListener("input", renderAll);
  els.starFilter.addEventListener("click", () => {
    const on = els.starFilter.getAttribute("aria-pressed") !== "true";
    els.starFilter.setAttribute("aria-pressed", String(on));
    renderAll();
  });

  // ---- tabs ----
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    const showDay = tab.dataset.view === "dayView";
    els.dayView.hidden = !showDay;
    els.allView.hidden = showDay;
    document.querySelector(".top").hidden = !showDay;
    if (!showDay) renderAll();
    window.scrollTo(0, 0);
  }));

  // ---- data ----
  async function load(keepPlace) {
    try {
      const res = await fetch(DATA_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      const fresh = (data.days || []).filter((d) => d && d.date && Array.isArray(d.words))
        .sort((a, b) => a.date.localeCompare(b.date));
      const grew = fresh.length !== days.length;
      days = fresh;
      if (!keepPlace || grew) {
        const today = todayISO();
        let i = days.length - 1;
        while (i > 0 && days[i].date > today) i--;
        index = Math.max(0, i);
      }
      renderDay();
      if (!els.allView.hidden) renderAll();
    } catch (err) {
      if (!days.length) {
        els.dayLabel.textContent = "Can't load words";
        els.dayFoot.textContent = "Open the app once while online, and it will work offline after that.";
      }
    }
  }
  loadLocalAudio();
  load(false);
  // pick up new words when the app comes back to the front in the morning
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") load(true); });

  if ("serviceWorker" in navigator) {
    // when an update to the app is installed, reload once so it shows at once
    if (navigator.serviceWorker.controller) {
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloaded) return;
        reloaded = true;
        location.reload();
      });
    }
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {}));
  }
})();
