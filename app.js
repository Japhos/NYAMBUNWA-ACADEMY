/* =====================================================================
   NYAMBUNWA ACADEMY - School Management System
   Shared helpers: Firebase setup, page header/footer, dialogs, toasts,
   pickers and small utilities. Every page loads this file once.
   ===================================================================== */
(function (global) {
  "use strict";

  /* ---------- Firebase (one config for the whole system) ---------- */
  const firebaseConfig = {
    apiKey: "AIzaSyBZWRqW1a0qLyx76QZapberiE4Mio97OqI",
    authDomain: "school-management-system-24753.firebaseapp.com",
    projectId: "school-management-system-24753",
    storageBucket: "school-management-system-24753.firebasestorage.app",
    messagingSenderId: "98011038194",
    appId: "1:98011038194:web:b54b1b91e543127347ab6b",
    measurementId: "G-7M9W1CBJD9"
  };
  if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
  const rawDb = firebase.database();

  /* ---------- Temporary archive view: uploaded files shown in the modules, never written back ---------- */
  const View = (function () {
    const KEY = "archiveView", HOURS = 8;
    function info() {
      try {
        const v = JSON.parse(localStorage.getItem(KEY));
        return v && v.expires > Date.now() && v.owner === "master" && localStorage.getItem("loggedInUser") === "master" ? v : null;
      } catch (e) { return null; }
    }
    function idb(mode, fn) {
      return new Promise(function (res, rej) {
        const o = indexedDB.open("schoolArchive", 1);
        o.onupgradeneeded = function () { o.result.createObjectStore("s"); };
        o.onerror = function () { rej(o.error); };
        o.onsuccess = function () {
          const t = o.result.transaction("s", mode), r = fn(t.objectStore("s"));
          t.oncomplete = function () { o.result.close(); res(r.result); };
          t.onerror = function () { rej(t.error); };
        };
      });
    }
    let cache;
    const load = function () { return cache || (cache = idb("readonly", function (s) { return s.get("view"); })); };
    function close() {
      localStorage.removeItem(KEY); cache = null;
      return idb("readwrite", function (s) { return s.delete("view"); }).catch(function () {});
    }
    async function open(files, mode) {
      const nodes = {}, ids = files.map(function (f) { return f.id; });
      files.forEach(function (f) {
        Object.keys(f.data).forEach(function (n) { nodes[n] = Object.assign(nodes[n] || {}, f.data[n]); });
      });
      await idb("readwrite", function (s) { return s.put({ nodes: nodes, ids: ids }, "view"); });
      cache = null;
      localStorage.setItem(KEY, JSON.stringify({ owner: localStorage.getItem("loggedInUser"), mode: mode, files: files.length,
        label: files.map(function (f) { return f.label; }).join("; "), expires: Date.now() + HOURS * 3600000 }));
    }
    function snap(key, val) {
      const kids = val && typeof val === "object" ? Object.keys(val).sort() : [];
      return {
        key: key, val: function () { return val; }, exists: function () { return val != null; }, numChildren: function () { return kids.length; },
        forEach: function (cb) { return kids.some(function (k) { return cb(snap(k, val[k])) === true; }); }
      };
    }
    function query(path, real, q) {
      const node = path.split("/")[0], handlers = [];
      async function merged(liveSnap) {
        const v = info(), store = await load();
        if (!v || !store) return liveSnap || real.once("value");
        const out = Object.assign({}, liveSnap && liveSnap.val());
        const extra = store.nodes[node] || {};
        Object.keys(extra).forEach(function (k) {
          if (!out[k] && (q.equal === undefined || extra[k][q.child] === q.equal)) out[k] = extra[k];
        });
        // a "brought forward" line stands in for archived movements: hide it while those are on screen
        Object.keys(out).forEach(function (k) { if (out[k] && store.ids.indexOf(out[k].bfArchive) > -1) delete out[k]; });
        return snap(node, out);
      }
      const only = function () { return info().mode === "only" && /^(results|payments|feeStructures|expenses|transportPayments|transportRiders|transportCosts|inventoryMovements|activityLogs)$/.test(node); };
      const chain = function (method, extra) {
        return function (a) { return query(path, real[method](a), Object.assign({}, q, extra ? extra(a) : null)); };
      };
      return {
        orderByKey: chain("orderByKey"), limitToLast: chain("limitToLast"), endAt: chain("endAt"),
        orderByChild: chain("orderByChild", function (c) { return { child: c }; }),
        equalTo: chain("equalTo", function (x) { return { equal: x }; }),
        once: async function () { return merged(only() ? null : await real.once("value")); },
        on: function (ev, cb, err) {
          const give = function (s) { merged(s).then(cb, err); };
          if (only()) setTimeout(give, 0, snap(node, null)); else { handlers.push(give); real.on(ev, give, err); }
        },
        off: function () { handlers.forEach(function (h) { real.off("value", h); }); }
      };
    }
    function refuse() {
      toast("Read-only while an archive is open. Close the archive view to make changes.", "error");
      return Promise.reject(new Error("archive view is read-only"));
    }
    function ref(path) {
      const real = path === undefined ? rawDb.ref() : rawDb.ref(path);
      if (!info() || /^users(\/|$)/.test(path || "")) return real;
      if (path === "activityLogs") return Object.assign(query(path, real, {}), { push: function (x) { return real.push(x); } });
      return Object.assign(query(path || "", real, {}), {
        push: function (x) { return x === undefined ? real.push() : refuse(); },
        set: refuse, update: refuse, remove: refuse, transaction: refuse
      });
    }
    return { info: info, open: open, close: close, db: { ref: ref } };
  })();
  const db = View.db;

  /* ---------- Settings you may want to change ---------- */
  const SCHOOL_NAME = "NYAMBUNWA ACADEMY";
  const MAX_SCORE = 100;
  const GRADES = [
    { min: 90, grade: "EE1", points: 8, description: "Exceeding Expectations", remark: "Excellent" },
    { min: 75, grade: "EE2", points: 7, description: "Exceeding Expectations", remark: "Very good" },
    { min: 58, grade: "ME1", points: 6, description: "Meeting Expectations", remark: "Good / Fair" },
    { min: 41, grade: "ME2", points: 5, description: "Meeting Expectations", remark: "Fair" },
    { min: 31, grade: "AE1", points: 4, description: "Approaching Expectations", remark: "Needs improvement" },
    { min: 21, grade: "AE2", points: 3, description: "Approaching Expectations", remark: "Below average" },
    { min: 11, grade: "BE1", points: 2, description: "Below Expectations", remark: "Well below average" },
    { min: 0, grade: "BE2", points: 1, description: "Below Expectations", remark: "Minimal" }
  ];
  /* ---------- Search-driven lists and pagination for every table ----------
     Rows are only hidden on screen, so totals, saving, exports and printing still cover every record. */
  function startLists() {
    const state = new WeakMap(), SIZES = [10, 25, 50, 100];
    // the search box belonging to this list only, if the page already has one
    function scopeOf(wrap) {
      for (let el = wrap.parentElement; el && el !== document.body && el.tagName !== "MAIN"; el = el.parentElement) {
        if (el.querySelectorAll(".table-wrap").length > 1) break;
        if (el.querySelector('input[type="search"]:not(.pg-q)')) return el;
      }
      return null;
    }
    function make(wrap) {
      const s = { page: 1, size: 10, all: false, scope: scopeOf(wrap), top: document.createElement("div"), foot: document.createElement("div") };
      s.top.className = s.foot.className = "pg-bar";
      s.top.innerHTML = s.scope ? "" : '<input type="search" class="pg-q" placeholder="Search this list" aria-label="Search this list">';
      s.foot.innerHTML = '<span class="pg-info"></span><button type="button" class="btn sm ghost pg-all">Show all records</button>' +
        '<select aria-label="Rows per page">' + SIZES.map(n => "<option value=\"" + n + "\">" + n + " per page</option>").join("") + "</select>" +
        '<button type="button" class="btn sm ghost pg-prev">Previous</button><button type="button" class="btn sm ghost pg-next">Next</button>';
      wrap.before(s.top); wrap.after(s.foot);
      const redraw = () => draw(wrap);
      const restart = () => { s.page = 1; setTimeout(redraw); };
      (s.scope || s.top).addEventListener("input", e => { if (!e.target.closest(".table-wrap")) restart(); });
      (s.scope || s.top).addEventListener("change", e => {
        if (e.target.closest(".table-wrap, .pg-bar")) return;
        if (e.target.tagName === "SELECT") s.all = true;   // choosing a filter is also asking for records
        restart();
      });
      s.foot.querySelector("select").onchange = e => { s.size = Number(e.target.value); restart(); };
      s.foot.querySelector(".pg-all").onclick = () => { s.all = true; restart(); };
      s.foot.querySelector(".pg-prev").onclick = () => { s.page--; redraw(); };
      s.foot.querySelector(".pg-next").onclick = () => { s.page++; redraw(); };
      state.set(wrap, s);
      return s;
    }
    function draw(wrap) {
      const table = wrap.querySelector("table");
      if (!table || !table.tBodies[0] || table.matches(".matrix, .doc-table") || table.querySelector(".score-input")) return;  // mark sheets show the whole class
      const s = state.get(wrap) || make(wrap);
      const all = Array.from(table.tBodies[0].rows), rows = all.filter(r => !(r.cells.length === 1 && r.cells[0].colSpan > 1));
      const own = s.top.querySelector(".pg-q"), q = own ? own.value.trim().toLowerCase() : "";
      const box = s.scope && s.scope.querySelector('input[type="search"]:not(.pg-q)');
      // registers wait for a search or filter; mark-entry sheets and summaries show straight away
      const waiting = !!box && !s.all && !box.value.trim() && !table.querySelector("input, select") && rows.length > 0;
      const found = rows.filter(r => !q || r.textContent.toLowerCase().indexOf(q) > -1);
      const pages = Math.max(1, Math.ceil(found.length / s.size));
      s.page = Math.min(Math.max(1, s.page), pages);
      const from = (s.page - 1) * s.size, shown = waiting ? [] : found.slice(from, from + s.size);
      rows.forEach(r => r.classList.toggle("pg-hide", shown.indexOf(r) < 0));
      if (own) own.hidden = rows.length <= 10 && !q;
      s.foot.hidden = !waiting && !q && rows.length <= 10;
      s.foot.querySelector(".pg-info").textContent = waiting ? "Search or filter to see records (" + rows.length + " available)." :
        found.length ? (from + 1) + "–" + (from + shown.length) + " of " + found.length : "No matching records.";
      s.foot.querySelector(".pg-all").hidden = !waiting;
      s.foot.querySelectorAll("select, .pg-prev, .pg-next").forEach(el => el.hidden = waiting);
      s.foot.querySelector(".pg-prev").disabled = s.page <= 1;
      s.foot.querySelector(".pg-next").disabled = s.page >= pages;
    }
    let queued = false;
    const watch = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } });
    function run() {
      queued = false;
      document.querySelectorAll(".table-wrap").forEach(draw);
      watch.takeRecords();   // our own changes must not trigger another pass
    }
    watch.observe(document.body, { childList: true, subtree: true });
    run();
  }
  if (document.body) startLists();

  const MODULES = [
    { id: "students", label: "Students", href: "students.html", icon: "students", perm: "students.view",
      desc: "Admit students, correct their details and view class registers." },
    { id: "staff", label: "Teachers", href: "staff.html", icon: "staff", perm: "staff.view",
      desc: "Keep teaching staff records with their classes and subjects." },
    { id: "classes", label: "Classes & Subjects", short: "Classes", href: "classes.html", icon: "classes", perm: "classes.view",
      desc: "Set up classes and the subjects each one studies." },
    { id: "exams", label: "Exams & Results", short: "Exams", href: "exams.html", icon: "exams", perm: "exams.view",
      desc: "Enter marks for a whole class, review results and print report cards." },
    { id: "inventory", label: "Stores & Inventory", short: "Stores", href: "inventory.html", icon: "box", perm: "inventory.view",
      desc: "Track stationery, books, food and equipment: receive, issue and know when to reorder." },
    { id: "transport", label: "Transport", href: "transport.html", icon: "truck", perm: "transport.view",
      desc: "Routes, vehicles, who rides, and the transport fee from home to school and back." },
    { id: "finance", label: "Finance", href: "finance.html", icon: "finance", perm: "finance.access",
      desc: "Set fees, record payments, print receipts and track balances and expenses." },
    { id: "users", label: "User Accounts", short: "Users", href: "users.html", icon: "admin", perm: "users.manage_users",
      desc: "Create logins and control who can use which part of the system." },
    { id: "logs", label: "Activity Log", short: "Activity", href: "logs.html", icon: "log", perm: "logs.view",
      desc: "See who did what, and when, across the whole system." },
    { id: "archive", label: "Archive Centre", short: "Archive", href: "archive.html", icon: "box", perm: "archive.manage",
      desc: "Move old records into files, and open those files again whenever they are needed." }
  ];

  /* ---------- Icons ---------- */
  const ICONS = {
    students: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    staff: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    classes: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    exams: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    admin: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    print: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    key: '<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    finance: '<rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
    receipt: '<path d="M4 2v20l3-2 3 2 3-2 3 2 3-2 1 1V2l-1 1-3-2-3 2-3-2-3 2z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    log: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    box: '<line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    truck: '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'
  };
  function icon(name, size) {
    size = size || 18;
    return '<svg class="icon" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || "") + "</svg>";
  }
  function hydrateIcons(root) {
    (root || document).querySelectorAll("i[data-icon]").forEach(function (el) {
      if (!el.firstChild) el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 18);
    });
  }

  /* ---------- Small utilities ---------- */
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  function cmp(a, b) { return collator.compare(String(a == null ? "" : a), String(b == null ? "" : b)); }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
  function toList(snap) {
    const out = [];
    snap.forEach(function (c) { out.push(Object.assign({ key: c.key }, c.val())); });
    return out;
  }
  function fillSelect(sel, items, placeholder) {
    const prev = sel.value;
    let html = placeholder != null ? '<option value="">' + esc(placeholder) + "</option>" : "";
    html += items.map(function (i) {
      const v = typeof i === "object" ? i.value : i;
      const l = typeof i === "object" ? i.label : i;
      return '<option value="' + esc(v) + '">' + esc(l) + "</option>";
    }).join("");
    sel.innerHTML = html;
    if (prev && Array.prototype.some.call(sel.options, function (o) { return o.value === prev; })) sel.value = prev;
  }
  function gradeOf(score) {
    const n = Number(score);
    if (score === "" || score == null || !isFinite(n)) return null;
    for (let i = 0; i < GRADES.length; i++) if (n >= GRADES[i].min) return GRADES[i];
    return GRADES[GRADES.length - 1];
  }
  function gradeBadge(score) {
    const g = gradeOf(score);
    return g ? '<span class="badge grade-' + g.grade + '">' + g.grade + "</span>" : '<span class="muted">-</span>';
  }
  // Kenyan school year: Term 1 Jan-Apr, Term 2 May-Aug, Term 3 Sep-Dec
  function currentTerm() {
    const m = new Date().getMonth();
    return m <= 3 ? 1 : m <= 7 ? 2 : 3;
  }
  function downloadCSV(filename, rows) {
    const csv = rows.map(function (r) {
      return r.map(function (c) {
        const s = String(c == null ? "" : c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",");
    }).join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }


  /* ---------- Money, dates and fee logic (shared by Finance, Students, Classes, Exams, Home) ---------- */
  function money(n) {
    n = Number(n) || 0;
    return "KES " + n.toLocaleString("en-US", { minimumFractionDigits: Math.abs(n % 1) > 0 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function moneyShort(n) {
    n = Number(n) || 0;
    if (Math.abs(n) >= 1e6) return "KES " + (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
    return money(n);
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function todayISO() { const d = new Date(); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function formatDate(iso) {
    if (!iso) return "";
    const d = new Date(iso + "T00:00:00");
    return isNaN(d) ? iso : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  function chunkWords(x) {
    let s = "";
    if (x >= 100) { s += ONES[Math.floor(x / 100)] + " hundred"; x %= 100; if (x) s += " and "; }
    if (x >= 20) { s += TENS[Math.floor(x / 10)]; if (x % 10) s += "-" + ONES[x % 10]; }
    else if (x) s += ONES[x];
    return s;
  }
  function amountInWords(n) {
    n = Math.round((Number(n) || 0) * 100) / 100;
    const whole = Math.floor(n), cents = Math.round((n - whole) * 100);
    if (!whole && !cents) return "Zero shillings only";
    const mil = Math.floor(whole / 1e6), th = Math.floor((whole % 1e6) / 1e3), rest = whole % 1e3;
    const parts = [];
    if (mil) parts.push(chunkWords(mil) + " million");
    if (th) parts.push(chunkWords(th) + " thousand");
    if (rest) parts.push((rest < 100 && (mil || th) ? "and " : "") + chunkWords(rest));
    let s = parts.join(" ");
    if (whole) s += " shilling" + (whole === 1 ? "" : "s");
    if (cents) s += (whole ? " and " : "") + chunkWords(cents) + " cent" + (cents === 1 ? "" : "s");
    s += " only";
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  const TERM_RANGE = { 1: ["01-01", "04-30"], 2: ["05-01", "08-31"], 3: ["09-01", "12-31"] };
  const WAIVER = "Waiver / Bursary";
  const Fees = {
    METHODS: ["Cash", "M-Pesa", "Bank deposit", "Cheque", WAIVER],
    WAIVER: WAIVER,
    termRange: function (term, year) {
      const r = TERM_RANGE[Number(term)] || TERM_RANGE[1];
      return { start: year + "-" + r[0], end: year + "-" + r[1] };
    },
    items: function (st) {
      const it = st && st.items;
      return Array.isArray(it) ? it : it ? Object.keys(it).map(function (k) { return it[k]; }) : [];
    },
    total: function (st) {
      return Fees.items(st).reduce(function (a, i) { return a + (Number(i.amount) || 0); }, 0);
    },
    structureFor: function (structures, cls, term, year) {
      return structures.find(function (s) {
        return s.class === cls && Number(s.term) === Number(term) && Number(s.year) === Number(year);
      });
    },
    // Fee position of one student for one term. A student is only billed for terms
    // that end on or after their admission date (older students without a date are always billed).
    calc: function (student, term, year, structures, payments) {
      const st = Fees.structureFor(structures, student.class, term, year);
      const admittedOk = !student.admitted || student.admitted <= Fees.termRange(term, year).end;
      const hasStructure = !!st && admittedOk;
      const billed = hasStructure ? Fees.total(st) : 0;
      let cash = 0, waived = 0;
      payments.forEach(function (p) {
        if (p.studentID === student.key && Number(p.term) === Number(term) && Number(p.year) === Number(year)) {
          if (p.method === WAIVER) waived += Number(p.amount) || 0; else cash += Number(p.amount) || 0;
        }
      });
      const paid = cash + waived, balance = billed - paid;
      let status;
      if (!billed && !paid) status = "none";
      else if (!billed) status = "credit";
      else if (balance <= 0) status = "paid";
      else if (paid > 0) status = "partial";
      else status = "owing";
      return { billed: billed, cash: cash, waived: waived, paid: paid, balance: balance, status: status, hasStructure: hasStructure };
    },
    statusBadge: function (c) {
      switch (c.status) {
        case "paid": return '<span class="badge">Paid</span>';
        case "partial": return '<span class="badge gold">Partial</span>';
        case "owing": return '<span class="badge red">Owing</span>';
        case "credit": return '<span class="badge teal">Credit</span>';
        default: return '<span class="badge gray">No fee set</span>';
      }
    }
  };

  /* ---------- School transport: who rides, what they owe ---------- */
  const Transport = {
    TRIPS: { both: "Both ways", morning: "Morning only", evening: "Evening only" },
    TRIP_LONG: { both: "Home to school and back", morning: "Home to school only", evening: "School to home only" },
    // Was this enrolment running at any point in the term? (a term is billed in full)
    involved: function (r, term, year) {
      const t = Fees.termRange(term, year);
      if (r.startDate && r.startDate > t.end) return false;
      if (r.endDate && r.endDate < t.start) return false;
      return true;
    },
    activeOn: function (r, iso) { return (!r.startDate || r.startDate <= iso) && (!r.endDate || r.endDate >= iso); },
    // A student's transport position for one term. Payments are pooled per student, so
    // changing route part-way through a term can never count a payment twice.
    calcStudent: function (studentID, riders, term, year, payments) {
      const mine = riders.filter(function (r) { return r.studentID === studentID && Transport.involved(r, term, year); });
      const billed = mine.reduce(function (a, r) { return a + (Number(r.fare) || 0); }, 0);
      let cash = 0, waived = 0;
      payments.forEach(function (p) {
        if (p.studentID === studentID && Number(p.term) === Number(term) && Number(p.year) === Number(year)) {
          if (p.method === Fees.WAIVER) waived += Number(p.amount) || 0; else cash += Number(p.amount) || 0;
        }
      });
      const paid = cash + waived, balance = billed - paid;
      let status;
      if (!mine.length && !paid) status = "none";
      else if (!mine.length) status = "credit";
      else if (balance <= 0) status = "paid";
      else if (paid > 0) status = "partial";
      else status = "owing";
      return { billed: billed, cash: cash, waived: waived, paid: paid, balance: balance, status: status, enrolled: mine.length > 0, enrolments: mine };
    }
  };

  /* ---------- PDF printouts of any list ----------
     App.pdfTable({ module, title, heading, subtitle, columns:[{header, align, width}], rows, foot, filename })
     builds the same navy-and-gold A4 document everywhere. The PDF libraries are only fetched
     the first time someone asks for a PDF. If they cannot load, a print preview opens instead. */
  const PDF_LIBS = ["https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js"];
  const pdfState = { timeout: 15000, loading: null };
  function pdfReady() {
    return !!(global.jspdf && global.jspdf.jsPDF && global.jspdf.jsPDF.API && typeof global.jspdf.jsPDF.API.autoTable === "function");
  }
  function loadScriptOnce(src) {
    return new Promise(function (resolve, reject) {
      const sc = document.createElement("script");
      const t = setTimeout(function () { reject(new Error("timeout")); }, pdfState.timeout);
      sc.src = src;
      sc.onload = function () { clearTimeout(t); resolve(); };
      sc.onerror = function () { clearTimeout(t); reject(new Error("load")); };
      document.head.appendChild(sc);
    });
  }
  function ensurePdf() {
    if (pdfReady()) return Promise.resolve();
    if (!pdfState.loading) {
      pdfState.loading = (global.jspdf && global.jspdf.jsPDF ? Promise.resolve() : loadScriptOnce(PDF_LIBS[0]))
        .then(function () { return loadScriptOnce(PDF_LIBS[1]); })
        .then(function () { if (!pdfReady()) throw new Error("not ready"); })
        .catch(function (e) { pdfState.loading = null; throw e; });
    }
    return pdfState.loading;
  }
  // The standard PDF fonts cannot draw every character; keep to what they can
  function pdfSafe(v) {
    return String(v == null ? "" : v)
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-")
      .replace(/\u2026/g, "...").replace(/\u00A0/g, " ")
      .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A1-\u00FF]/g, "?");
  }
  function pdfFileName(base) { return String(base || "report").replace(/[^A-Za-z0-9._-]+/g, "-") + "-" + todayISO() + ".pdf"; }

  // On-screen version of the same table (used when the PDF libraries are unavailable)
  function pdfPreview(o) {
    const head = o.columns.map(function (c) { return '<th class="' + (c.align === "right" ? "num" : "") + '">' + esc(c.header) + "</th>"; }).join("");
    const body = o.rows.map(function (r) {
      return "<tr>" + r.map(function (v, i) { return '<td class="' + (o.columns[i].align === "right" ? "num" : "") + '">' + esc(v) + "</td>"; }).join("") + "</tr>";
    }).join("");
    const foot = o.foot ? "<tfoot><tr>" + o.foot.map(function (v, i) { return '<td class="' + (o.columns[i].align === "right" ? "num" : "") + '">' + esc(v) + "</td>"; }).join("") + "</tr></tfoot>" : "";
    modal({
      title: o.title, wide: true, okText: "Print", cancelText: "Close",
      body: '<article class="doc landscape print-area"><header class="doc-head"><div class="doc-crest">N</div><div><h2>' + esc(SCHOOL_NAME) + "</h2><p>" + esc(o.title) + "</p></div>" +
        '<div class="doc-tag"><span>Printed</span><b>' + esc(formatDate(todayISO())) + "</b></div></header><div class=\"doc-gold\"></div>" +
        '<div class="doc-body">' + (o.subtitle ? '<p class="doc-note" style="margin:0 0 12px">' + esc(o.subtitle) + "</p>" : "") +
        '<div class="table-wrap"><table class="doc-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody>" + foot + "</table></div></div>" +
        '<footer class="doc-foot"><span>' + esc(SCHOOL_NAME) + "</span><span>" + plural(o.rows.length, "row") + "</span></footer></article>",
      onOk: function () { window.print(); return false; }
    });
  }

  async function pdfTable(o) {
    if (!o || !o.rows || !o.rows.length) { toast("There is nothing to print.", "info"); return false; }
    try { await ensurePdf(); }
    catch (e) {
      toast("The PDF tool could not load (check your internet connection). A print preview is shown instead: choose Save as PDF there.", "info");
      pdfPreview(o);
      return false;
    }
    const jsPDF = global.jspdf.jsPDF, s = session();
    const landscape = (o.orientation || (o.columns.length > 7 ? "landscape" : "portrait")) === "landscape";
    const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "mm", format: "a4" });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();

    // Header band
    doc.setFillColor(10, 39, 89); doc.rect(0, 0, W, 24, "F");
    doc.setFillColor(227, 169, 18); doc.rect(0, 24, W, 1.6, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(255, 255, 255); doc.text(pdfSafe(SCHOOL_NAME), 14, 11);
    doc.setFontSize(9); doc.setTextColor(255, 212, 94); doc.text(pdfSafe(o.title).toUpperCase(), 14, 18);
    doc.setFontSize(11); doc.setTextColor(255, 255, 255); doc.text(pdfSafe(o.tag || formatDate(todayISO())), W - 14, 11, { align: "right" });
    if (o.tag2) { doc.setFontSize(9); doc.text(pdfSafe(o.tag2), W - 14, 18, { align: "right" }); }

    // Heading and filters
    let y = 34;
    doc.setTextColor(10, 39, 89); doc.setFontSize(13); doc.text(pdfSafe(o.heading || o.title), 14, y);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(14, 29, 58);
    if (o.subtitle) {
      const lines = doc.splitTextToSize(pdfSafe(o.subtitle), W - 28);
      doc.text(lines, 14, y + 6);
      y += lines.length * 4.6;
    }

    const colStyles = {};
    o.columns.forEach(function (c, i) {
      colStyles[i] = { halign: c.align || "left" };
      if (c.width) colStyles[i].cellWidth = c.width;
      if (c.bold) colStyles[i].fontStyle = "bold";
    });
    doc.autoTable({
      head: [o.columns.map(function (c) { return pdfSafe(c.header); })],
      body: o.rows.map(function (r) { return r.map(pdfSafe); }),
      foot: o.foot ? [o.foot.map(pdfSafe)] : undefined, showFoot: "lastPage",
      startY: y + 9, theme: "grid",
      styles: { fontSize: o.columns.length > 8 ? 7.5 : 8.5, cellPadding: { top: 1.8, bottom: 1.8, left: 1.8, right: 1.8 }, lineColor: [207, 220, 242], lineWidth: 0.2, textColor: [14, 29, 58], valign: "middle", overflow: "linebreak", minCellHeight: o.rowHeight || 0 },
      headStyles: { fillColor: [26, 88, 201], textColor: [255, 255, 255], halign: "center" },
      footStyles: { fillColor: [224, 235, 252], textColor: [10, 39, 89], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [241, 246, 254] },
      columnStyles: colStyles, margin: { left: 14, right: 14, bottom: 16 },
      // totals line up under the columns they add up
      didParseCell: function (d) {
        if (d.section === "foot") { const c = o.columns[d.column.index]; if (c && c.align) d.cell.styles.halign = c.align; }
      }
    });

    // Footer on every page
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 110, 150);
      doc.text(pdfSafe(SCHOOL_NAME + "  |  " + o.title + "  |  " + plural(o.rows.length, "row")), 14, H - 8);
      doc.text(pdfSafe("Page " + i + " of " + pages + "   Printed " + formatDate(todayISO()) + (s.name ? " by " + s.name : "")), W - 14, H - 8, { align: "right" });
    }
    doc.save(pdfFileName(o.filename || o.title));
    toast("PDF downloaded. Open it to print.", "success");
    log(o.module || "Reports", "Printed PDF", o.title + ", " + plural(o.rows.length, "row"));
    return true;
  }

  /* ---------- CSV import (Master Admin only) ----------
     App.csvImport(config) opens one wizard for every module:
     choose a file, match its columns, see exactly what will happen to every row, then import.
     Nothing is written until the final button is pressed, and rows with problems are skipped. */
  function parseCSVText(text) {
    text = String(text).replace(/^\uFEFF/, "");
    let first = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') q = !q;
      if (!q && (ch === "\n" || ch === "\r")) break;
      first += ch;
    }
    const counts = { ",": 0, ";": 0, "\t": 0 };
    let inq = false;
    for (let i = 0; i < first.length; i++) {
      const ch = first[i];
      if (ch === '"') inq = !inq; else if (!inq && counts[ch] !== undefined) counts[ch]++;
    }
    const delim = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    const rows = []; let row = [], cell = "", inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false; } else cell += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === delim) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; rows.push(row); row = []; }
      else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); });
  }
  // 2015-03-04, 04/03/2015, 4/3/2015, 04-03-2015 and 04.03.2015 (day first, as in Kenya) -> 2015-03-04
  function parseDate(s) {
    s = String(s || "").trim();
    let y, m, d, mt;
    if ((mt = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
    else if ((mt = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(s))) { d = +mt[1]; m = +mt[2]; y = +mt[3]; }
    else return "";
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return "";
    return y + "-" + pad2(m) + "-" + pad2(d);
  }
  function splitList(s) { return String(s || "").split(/[;|,]/).map(V.clean).filter(Boolean); }
  const normKey = function (s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); };
  function chunkList(a, n) { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; }

  function csvImport(cfg) {
    if (!requireCan("import.csv")) return;
    const MAX_ROWS = 2000, MAX_BYTES = 2 * 1024 * 1024;
    const st = { step: 1, headers: [], rows: [], fileName: "", map: {}, mode: "skip", ctx: null, recs: [], busy: false };
    const m = modal({
      title: "Import " + cfg.plural + " from CSV", wide: true, okText: "Continue", cancelText: "Cancel",
      body: '<div id="impBody"></div>',
      onOk: async function () {
        if (st.step === 2) { return toPreview(); }
        if (st.step === 3) { return runImport(); }
        return undefined;                       // step 4: Done closes the window
      }
    });
    const body = m.el.querySelector("#impBody"), okBtn = m.el.querySelector("[data-ok]"), cancelBtn = m.el.querySelector(".modal-foot [data-close]");

    function template() {
      downloadCSV(cfg.fileBase + "-import-template.csv", cfg.template);
    }

    /* ----- step 1: choose a file ----- */
    function stepFile(msg) {
      st.step = 1; okBtn.disabled = true; okBtn.textContent = "Continue"; cancelBtn.hidden = false;
      const need = cfg.fields.filter(function (f) { return f.required; }).map(function (f) { return f.label; });
      body.innerHTML = '<div class="stack">' +
        '<div class="notice"><strong>Before you start.</strong> Your file needs a first row with column names. Required: <strong>' + esc(need.join(", ")) + "</strong>." +
        (cfg.help ? " " + esc(cfg.help) : "") + "</div>" +
        (msg ? '<div class="auth-error">' + esc(msg) + "</div>" : "") +
        '<div class="field"><label for="impFile">Choose a CSV file</label><input type="file" id="impFile" accept=".csv,text/csv,text/plain"></div>' +
        '<div><button type="button" class="btn sm ghost" data-template>' + icon("download", 15) + " Download a blank template</button></div></div>";
      body.querySelector("[data-template]").addEventListener("click", template);
      body.querySelector("#impFile").addEventListener("change", onFile);
    }
    function onFile(e) {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      if (f.size > MAX_BYTES) return stepFile("That file is larger than 2 MB. Split it into smaller files.");
      const rd = new FileReader();
      rd.onload = function () {
        if (String(rd.result).indexOf("\uFFFD") > -1) return stepFile("This file is not saved as UTF-8, so some letters would be garbled. In Excel choose Save As, then CSV UTF-8, and try again.");
        const rows = parseCSVText(rd.result);
        if (rows.length < 2) return stepFile("The file needs a header row and at least one row of data.");
        if (rows.length - 1 > MAX_ROWS) return stepFile("The file has " + (rows.length - 1).toLocaleString("en-US") + " rows. Import at most " + MAX_ROWS.toLocaleString("en-US") + " at a time.");
        st.fileName = f.name; st.headers = rows[0].map(V.clean); st.rows = rows.slice(1);
        autoMap(); stepMap();
      };
      rd.onerror = function () { stepFile("The file could not be read."); };
      rd.readAsText(f);
    }

    /* ----- step 2: match columns ----- */
    function autoMap() {
      st.map = {};
      cfg.fields.forEach(function (f) {
        const names = [f.label, f.key].concat(f.aliases || []).map(normKey);
        st.map[f.key] = st.headers.findIndex(function (h) { return names.indexOf(normKey(h)) > -1; });
      });
    }
    function stepMap(msg) {
      st.step = 2; okBtn.disabled = false; okBtn.textContent = "Check the data"; cancelBtn.hidden = false;
      const opts = '<option value="-1">Not in my file</option>' + st.headers.map(function (h, i) { return '<option value="' + i + '">' + esc(h || "(column " + (i + 1) + ")") + "</option>"; }).join("");
      body.innerHTML = '<div class="stack"><p class="muted"><strong>' + esc(st.fileName) + "</strong>: " + plural(st.rows.length, "row") + " and " + plural(st.headers.length, "column") + " found. Match each item to a column in your file.</p>" +
        (msg ? '<div class="auth-error">' + esc(msg) + "</div>" : "") +
        '<div class="form-grid">' + cfg.fields.map(function (f) {
          return '<div class="field"><label>' + esc(f.label) + (f.required ? " (required)" : "") + '</label><select data-map="' + esc(f.key) + '">' + opts + "</select></div>";
        }).join("") + "</div>" +
        (cfg.updatable ? '<div class="field" style="max-width:380px"><label>If the record already exists</label><select id="impMode"><option value="skip">Skip it and keep what is there</option><option value="update">Update it with the values from my file</option></select>' +
          (cfg.updateNote ? '<p class="hint" style="margin-top:6px">' + esc(cfg.updateNote) + "</p>" : "") + "</div>" : "") +
        '<div><button type="button" class="btn sm ghost" data-back>Choose a different file</button></div></div>';
      cfg.fields.forEach(function (f) { body.querySelector('[data-map="' + f.key + '"]').value = String(st.map[f.key]); });
      if (cfg.updatable) body.querySelector("#impMode").value = st.mode;
      body.querySelector("[data-back]").addEventListener("click", function () { stepFile(); });
    }
    function readMapping() {
      cfg.fields.forEach(function (f) { st.map[f.key] = Number(body.querySelector('[data-map="' + f.key + '"]').value); });
      if (cfg.updatable) st.mode = body.querySelector("#impMode").value;
    }

    /* ----- step 3: check every row, show the plan ----- */
    async function toPreview() {
      readMapping();
      const missing = cfg.fields.filter(function (f) { return f.required && st.map[f.key] < 0; }).map(function (f) { return f.label; });
      if (missing.length) { toast("Match the required items first: " + missing.join(", ") + ".", "error"); return false; }
      const used = {};
      for (const f of cfg.fields) { const c = st.map[f.key]; if (c >= 0) { if (used[c]) { toast('The column "' + st.headers[c] + '" is matched twice.', "error"); return false; } used[c] = true; } }
      try { st.ctx = await cfg.prepare(); } catch (e) { console.error(e); toast("Could not load the current data. Check your connection.", "error"); return false; }
      st.ctx.mode = st.mode;
      evaluate();
      stepPreview();
      return false;
    }
    function evaluate() {
      const seen = {}, seenU = {};
      if (cfg.begin) cfg.begin(st.ctx);
      st.recs = st.rows.map(function (r, i) {
        const raw = {};
        cfg.fields.forEach(function (f) { const idx = st.map[f.key]; raw[f.key] = idx >= 0 ? V.clean(r[idx] == null ? "" : r[idx]) : ""; });
        return { rowNo: i + 2, raw: raw, orig: r, rec: {}, errors: [], existing: null, action: "error", note: "" };
      });
      st.recs.forEach(function (x) {
        // A row wider than the header usually means a value with a comma and no quotes: everything has shifted
        if (x.orig.slice(st.headers.length).some(function (c) { return String(c).trim() !== ""; })) {
          x.errors.push("This row has more columns than the header row. Is a comma inside a value missing its quotes?");
          return;
        }
        cfg.fields.forEach(function (f) {
          const v = x.raw[f.key];
          if (v === "") {
            if (f.required) x.errors.push(f.label + " is empty.");
            else if (f.defaultValue !== undefined) x.rec[f.key] = typeof f.defaultValue === "function" ? f.defaultValue() : f.defaultValue;
            return;
          }
          if (v.length > 300) { x.errors.push(f.label + " is too long."); return; }
          if (/^[=@]/.test(v)) { x.errors.push(f.label + " cannot start with = or @."); return; }
          const res = f.parse ? f.parse(v, st.ctx, x.raw) : { value: v };
          if (res.error) x.errors.push(res.error); else x.rec[f.key] = res.value;
        });
        if (!x.errors.length && cfg.check) { const e = cfg.check(x.rec, st.ctx, x.raw); if (e) x.errors.push(e); }
        if (!x.errors.length) {
          const k = cfg.keyOf(x.rec, st.ctx);
          if (seen[k]) x.errors.push("Same as row " + seen[k] + " in this file."); else seen[k] = x.rowNo;
        }
        if (!x.errors.length && cfg.uniqueKeys) {
          cfg.uniqueKeys(x.rec, st.ctx).forEach(function (u) {
            if (x.errors.length) return;
            if (seenU[u.k]) x.errors.push(u.msg + " (also in row " + seenU[u.k] + ")."); else seenU[u.k] = x.rowNo;
          });
        }
        if (!x.errors.length) {
          x.existing = cfg.findExisting(x.rec, st.ctx) || null;
          x.action = x.existing ? (st.mode === "update" ? "update" : "skip") : "create";
          // rows that will really be added count towards later rows (running totals, stock levels)
          if (x.action === "create" && cfg.accept) cfg.accept(x.rec, st.ctx, x);
        }
      });
    }
    function counts() {
      const c = { create: 0, update: 0, skip: 0, error: 0 };
      st.recs.forEach(function (x) { c[x.action]++; });
      return c;
    }
    function stepPreview() {
      st.step = 3; const c = counts(), go = c.create + c.update;
      cancelBtn.hidden = false; okBtn.disabled = false;
      okBtn.textContent = go ? "Import " + plural(go, cfg.noun) : "Nothing to import";
      const order = { error: 0, update: 1, create: 2, skip: 3 };
      const list = st.recs.slice().sort(function (a, b) { return order[a.action] - order[b.action] || a.rowNo - b.rowNo; });
      const shown = list.slice(0, 100);
      const badge = { create: '<span class="badge green">New</span>', update: '<span class="badge teal">Update</span>', skip: '<span class="badge gray">Already there, skipped</span>', error: '<span class="badge red">Problem</span>' };
      body.innerHTML = '<div class="stack">' +
        '<div class="tiles" style="margin:0"><div class="tile good"><span>Will be added</span><b>' + c.create + "</b></div>" +
        (cfg.updatable ? '<div class="tile"><span>Will be updated</span><b>' + c.update + "</b></div>" : "") +
        '<div class="tile"><span>Already there</span><b>' + c.skip + "</b></div>" +
        '<div class="tile ' + (c.error ? "warn" : "") + '"><span>Have problems</span><b>' + c.error + "</b></div></div>" +
        (cfg.summarize && c.create ? '<p class="confirm-text" style="margin:0"><strong>To be added:</strong> ' + esc(cfg.summarize(st.recs.filter(function (x) { return x.action === "create"; }).map(function (x) { return x.rec; }), st.ctx)) + "</p>" : "") +
        '<p class="hint">Rows with problems are left out. Nothing is saved until you press the import button.' +
        (c.error ? ' <button type="button" class="btn sm ghost" data-errors>' + icon("download", 14) + " Download the problem rows</button>" : "") + "</p>" +
        '<div class="table-wrap" style="max-height:340px;overflow:auto"><table><thead><tr><th>Row</th><th>What will happen</th><th>Record</th><th>Note</th></tr></thead><tbody>' +
        shown.map(function (x) {
          return "<tr><td>" + x.rowNo + "</td><td>" + badge[x.action] + "</td><td>" + esc(x.action === "error" ? Object.keys(x.raw).map(function (k) { return x.raw[k]; }).filter(Boolean).slice(0, 3).join(", ") : cfg.describe(x.rec)) + "</td><td>" +
            (x.errors.length ? '<span class="money-due">' + esc(x.errors.join(" ")) + "</span>" : "") + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        (list.length > shown.length ? '<p class="hint">Showing the first ' + shown.length + " of " + list.length + " rows (problems first).</p>" : "") +
        '<div><button type="button" class="btn sm ghost" data-back>Change the column matching</button></div></div>';
      body.querySelector("[data-back]").addEventListener("click", function () { stepMap(); });
      const eb = body.querySelector("[data-errors]");
      if (eb) eb.addEventListener("click", function () {
        downloadCSV(cfg.fileBase + "-import-problems.csv", [["Row", "Problem"].concat(st.headers)].concat(st.recs.filter(function (x) { return x.action === "error"; }).map(function (x) { return [x.rowNo, x.errors.join(" ")].concat(x.orig); })));
      });
    }

    /* ----- step 4: import ----- */
    async function runImport() {
      if (!requireCan("import.csv")) return false;
      const c0 = counts(), go0 = c0.create + c0.update;
      if (!go0) { toast("There is nothing to import.", "info"); return false; }
      if (cfg.sensitive) {
        const what = cfg.summarize ? esc(cfg.summarize(st.recs.filter(function (x) { return x.action === "create"; }).map(function (x) { return x.rec; }), st.ctx)) : plural(go0, cfg.noun);
        const ok = await confirmDialog("Import <strong>" + what + "</strong>? This changes " + esc(cfg.sensitive) + ". It cannot be undone automatically, and it will be recorded in the activity log.", { title: "Confirm the import", okText: "Yes, import" });
        if (!ok) return false;
      }
      okBtn.disabled = true;
      // The data may have changed while the plan was on screen (another person, or a second import): check again before writing
      try { st.ctx = await cfg.prepare(); st.ctx.mode = st.mode; evaluate(); }
      catch (e) { console.error(e); toast("Could not re-check the data. Check your connection.", "error"); return false; }
      const c1 = counts();
      if (c1.create !== c0.create || c1.update !== c0.update || c1.skip !== c0.skip || c1.error !== c0.error) {
        toast("The data changed while you were reviewing. Please check the new plan.", "error");
        stepPreview();
        return false;
      }
      const create = st.recs.filter(function (x) { return x.action === "create"; }), update = st.recs.filter(function (x) { return x.action === "update"; });
      cancelBtn.hidden = true;
      const total = create.length + update.length; let done = 0;
      try {
        for (const part of chunkList(create, 200)) { await cfg.save({ create: part, update: [] }, st.ctx); done += part.length; body.innerHTML = '<p class="confirm-text">Importing... ' + done + " of " + total + "</p>"; }
        for (const part of chunkList(update, 200)) { await cfg.save({ create: [], update: part }, st.ctx); done += part.length; body.innerHTML = '<p class="confirm-text">Importing... ' + done + " of " + total + "</p>"; }
      } catch (e) {
        console.error(e);
        log(cfg.module, "CSV import stopped", cfg.plural + ": stopped after " + done + " of " + total + " (file " + st.fileName.slice(0, 60) + ")");
        body.innerHTML = '<div class="auth-error">The import stopped after ' + done + " of " + total + " rows because of a connection or permission problem. Rows already saved are kept. Run the import again with the same file: rows that are already there are skipped.</div>";
        okBtn.disabled = false; okBtn.textContent = "Close"; st.step = 4;
        return false;
      }
      const c = counts();
      log(cfg.module, "Imported CSV", cfg.plural + ": " + create.length + " added, " + update.length + " updated, " + c.skip + " skipped, " + c.error + " with problems (file " + st.fileName.slice(0, 60) + ")");
      toast(plural(create.length, cfg.noun) + " added" + (update.length ? ", " + update.length + " updated" : "") + ".", "success");
      st.step = 4; okBtn.disabled = false; okBtn.textContent = "Done";
      body.innerHTML = '<div class="stack"><div class="tiles" style="margin:0"><div class="tile good"><span>Added</span><b>' + create.length + "</b></div>" +
        (cfg.updatable ? '<div class="tile"><span>Updated</span><b>' + update.length + "</b></div>" : "") +
        '<div class="tile"><span>Skipped</span><b>' + c.skip + '</b></div><div class="tile ' + (c.error ? "warn" : "") + '"><span>Left out (problems)</span><b>' + c.error + "</b></div></div>" +
        '<p class="confirm-text">The import is finished. ' + (c.error ? "The rows with problems were not imported: fix them in your file and import that file again. " : "") +
        'Keep the report below as a record of exactly what was done.</p>' +
        '<div><button type="button" class="btn sm ghost" data-report>' + icon("download", 15) + " Download the import report</button></div></div>";
      body.querySelector("[data-report]").addEventListener("click", function () {
        const word = { create: "Added", update: "Updated", skip: "Skipped (already there)", error: "Left out" };
        downloadCSV(cfg.fileBase + "-import-report.csv", [["Row", "Result", "Record", "Note"]].concat(st.recs.map(function (x) {
          return [x.rowNo, word[x.action], x.action === "error" ? Object.keys(x.raw).map(function (k) { return x.raw[k]; }).filter(Boolean).slice(0, 3).join(", ") : cfg.describe(x.rec), x.action === "error" ? x.errors.join(" ") : x.note || ""];
        })));
      });
      return false;
    }

    stepFile();
  }

  /* ---------- Fee-payment imports (Finance and Transport share these rules) ---------- */
  function paymentImportConfig(o) {
    const k = function (x) { return String(x == null ? "" : x).toLowerCase(); };
    const nk = function (x) { return k(x).replace(/[^a-z0-9]/g, ""); };
    const METHOD_NAMES = { cash: "Cash", mpesa: "M-Pesa", bank: "Bank deposit", bankdeposit: "Bank deposit", banktransfer: "Bank deposit", cheque: "Cheque", check: "Cheque", waiver: Fees.WAIVER, bursary: Fees.WAIVER, waiverbursary: Fees.WAIVER };
    const REF_NEEDED = { "M-Pesa": "M-Pesa code", "Bank deposit": "bank slip or reference", "Cheque": "cheque number" };
    const num = function (r) { return Number(String(r.receiptNo || "").replace(/\D/g, "")) || 0; };
    const keyOfPay = function (st, r) { return st.key + "|" + r.term + "|" + r.year; };

    function resolveStudent(raw, ctx) {
      if (raw.adm) { const s0 = ctx.byAdm[k(raw.adm)]; return s0 ? { student: s0 } : { error: 'No student has the admission number "' + raw.adm + '".' }; }
      if (raw.student && raw.class) {
        const hits = ctx.students.filter(function (s0) { return k(s0.name) === k(raw.student) && k(s0.class) === k(raw.class); });
        if (hits.length === 1) return { student: hits[0] };
        return { error: hits.length ? 'More than one student is called "' + raw.student + '" in ' + raw.class + ". Add the admission number." : 'No student called "' + raw.student + '" in ' + raw.class + "." };
      }
      return { error: "Give the admission number, or the student's name and class." };
    }
    const sameDetails = function (p, r) {
      return p.studentID === r._st.key && p.date === r.date && Number(p.amount) === r.amount && p.method === r.method &&
        k(p.reference) === k(r.reference) && Number(p.term) === r.term && Number(p.year) === r.year;
    };
    const existingOf = function (r, ctx) {
      if (r.receiptNo && ctx.byReceipt[r.receiptNo]) return ctx.byReceipt[r.receiptNo];
      if (!r.receiptNo) return ctx.payments.find(function (p) { return sameDetails(p, r); }) || null;
      return null;
    };

    return {
      module: o.module, plural: o.plural, noun: o.noun, fileBase: o.fileBase, updatable: false, sensitive: o.sensitive,
      help: "One row per payment. Students are found by admission number (or by name and class). Dates are day/month/year. Leave Receipt empty to get new receipt numbers. A payment that is already on the system is skipped, so importing the same file twice is safe.",
      fields: [
        { key: "receiptNo", label: "Receipt", aliases: ["receiptno", "receiptnumber"], parse: function (v) {
          const m = new RegExp("^" + o.prefix + "-?(\\d{1,8})$", "i").exec(v.replace(/\s/g, ""));
          return m ? { value: o.prefix + "-" + String(Number(m[1])).padStart(5, "0") } : { error: "The receipt number must look like " + o.prefix + "-00012." };
        } },
        { key: "date", label: "Date", required: true, aliases: ["datereceived", "paymentdate"], parse: function (v) {
          const iso = parseDate(v);
          if (!iso) return { error: 'The date "' + v + '" is not valid. Use day/month/year, for example 14/03/2026.' };
          const e = V.date(iso, "Date received"); return e ? { error: e } : { value: iso };
        } },
        { key: "student", label: "Student", aliases: ["studentname", "name"] },
        { key: "adm", label: "Admission no.", aliases: ["adm", "admno", "admission", "admissionnumber"] },
        { key: "class", label: "Class", aliases: ["grade"] },
        { key: "term", label: "Term", required: true, parse: function (v) { const n = Number(v.replace(/term/i, "").trim()); return [1, 2, 3].indexOf(n) > -1 ? { value: n } : { error: "Term must be 1, 2 or 3." }; } },
        { key: "year", label: "Year", required: true, parse: function (v) { const n = Number(v); return Number.isInteger(n) && n >= 2000 && n <= new Date().getFullYear() + 1 ? { value: n } : { error: "Year must be between 2000 and next year." }; } },
        { key: "method", label: "Method", required: true, aliases: ["paymentmethod", "paidby", "mode"], parse: function (v) {
          const m = METHOD_NAMES[nk(v)]; return m ? { value: m } : { error: 'The payment method "' + v + '" is not one of: ' + Fees.METHODS.join(", ") + "." };
        } },
        { key: "reference", label: "Reference", aliases: ["ref", "reason", "mpesacode", "transactioncode"] },
        { key: "amount", label: "Amount", required: true, aliases: ["amountkes", "amountpaid", "paid"], parse: function (v) {
          const n = Number(v.replace(/,/g, "")); const e = V.amount(n, "an amount", o.maxAmount);
          if (e) return { error: e };
          return Math.abs(Math.round(n * 100) / 100 - n) > 1e-9 ? { error: "Use at most 2 decimal places." } : { value: n };
        } },
        { key: "note", label: "Note", parse: function (v) { const e = V.text(v, "Note", 1, 120); return e ? { error: e } : { value: v }; } }
      ],
      template: o.template,
      prepare: async function () {
        const base = await Promise.all([db.ref("students").once("value"), db.ref("classes").once("value"), db.ref(o.node).once("value")]);
        const students = toList(base[0]), payments = toList(base[2]), byAdm = {}, classNames = {}, byReceipt = {};
        students.forEach(function (s0) { byAdm[k(s0.adm)] = s0; });
        toList(base[1]).forEach(function (c) { classNames[k(c.name)] = c.name; });
        payments.forEach(function (p) { if (p.receiptNo) byReceipt[p.receiptNo] = p; });
        const ctx = { students: students, byAdm: byAdm, classNames: classNames, payments: payments, byReceipt: byReceipt, running: {}, maxProvided: 0 };
        if (o.loadExtra) await o.loadExtra(ctx);
        return ctx;
      },
      begin: function (ctx) { ctx.running = {}; ctx.maxProvided = 0; },
      check: function (r, ctx, raw) {
        const res = resolveStudent(raw, ctx);
        if (res.error) return res.error;
        const st0 = res.student; r._st = st0;
        if (r.class && k(r.class) !== k(st0.class) && !ctx.classNames[k(r.class)]) return 'The class "' + r.class + '" does not exist.';
        if (r.method === Fees.WAIVER) { if (V.text(r.reference || "", "Reason", 3, 60)) return "A waiver needs a reason in the Reference column (3 to 60 characters)."; }
        else if (REF_NEEDED[r.method] && !r.reference) return "Enter the " + REF_NEEDED[r.method] + " in the Reference column.";
        else if (r.reference && !/^[A-Za-z0-9][A-Za-z0-9 ._\/-]{1,39}$/.test(r.reference)) return "The reference can only contain letters, numbers and - _ / . (2 to 40 characters).";
        if (o.eligible) { const e = o.eligible(ctx, st0, r.term, r.year); if (e) return e; }
        if (existingOf(r, ctx)) return "";              // already on the system: it will be skipped, so nothing else to check
        if (r.receiptNo) { const twin = ctx.payments.find(function (p) { return sameDetails(p, r); }); if (twin) return "Looks like a payment already recorded as " + twin.receiptNo + " (same student, date, amount and method)."; }
        if (r.reference && r.method !== "Cash" && r.method !== Fees.WAIVER) {
          const used = ctx.payments.find(function (p) { return p.method === r.method && k(p.reference) === k(r.reference); });
          if (used) return "The " + r.method + ' reference "' + r.reference + '" was already used on receipt ' + used.receiptNo + ".";
        }
        // A student can never be taken above the fee for the term (this also stops a file being imported twice under new receipt numbers)
        const billed = o.billed(ctx, st0, r.term, r.year);
        if (billed !== null && billed !== undefined) {
          const before = ctx.payments.filter(function (p) { return p.studentID === st0.key && Number(p.term) === r.term && Number(p.year) === r.year; }).reduce(function (a, p) { return a + (Number(p.amount) || 0); }, 0) + (ctx.running[keyOfPay(st0, r)] || 0);
          if (before + r.amount > billed + 0.005) return "This would take " + st0.name + " above the fee for Term " + r.term + ", " + r.year + " (fee " + money(billed) + ", already paid " + money(before) + ").";
        }
        return "";
      },
      keyOf: function (r) { return r.receiptNo ? "r:" + r.receiptNo : "c:" + [r._st.key, r.date, r.amount, r.method, k(r.reference), r.term, r.year].join("|"); },
      uniqueKeys: function (r) { return r.reference && r.method !== "Cash" && r.method !== Fees.WAIVER ? [{ k: "ref:" + r.method + ":" + k(r.reference), msg: "The " + r.method + ' reference "' + r.reference + '" is repeated in this file' }] : []; },
      findExisting: function (r, ctx) { return existingOf(r, ctx); },
      accept: function (r, ctx) {
        ctx.running[keyOfPay(r._st, r)] = (ctx.running[keyOfPay(r._st, r)] || 0) + r.amount;
        if (r.receiptNo) ctx.maxProvided = Math.max(ctx.maxProvided, num(r));
      },
      describe: function (r) { return (r._st ? r._st.name : "") + ", " + money(r.amount) + " " + r.method + ", Term " + r.term + " " + r.year + (r.receiptNo ? ", " + r.receiptNo : ""); },
      summarize: function (recs) {
        const cash = recs.filter(function (r) { return r.method !== Fees.WAIVER; }).reduce(function (a, r) { return a + r.amount; }, 0);
        const waived = recs.filter(function (r) { return r.method === Fees.WAIVER; }).reduce(function (a, r) { return a + r.amount; }, 0);
        return plural(recs.length, "payment") + ": " + money(cash) + " collected" + (waived ? ", " + money(waived) + " waived" : "");
      },
      save: async function (parts, ctx) {
        const create = parts.create;
        if (!create.length) return;
        const counter = db.ref("meta/" + o.counterNode), me = session().user;
        // keep the receipt counter ahead of any receipt numbers in the file, then reserve a block for the rest
        if (ctx.maxProvided) await counter.transaction(function (n) { return Math.max(n || 0, ctx.maxProvided); });
        const need = create.filter(function (x) { return !x.rec.receiptNo; }).length;
        let first = 0;
        if (need) { const res = await counter.transaction(function (n) { return (n || 0) + need; }); first = res.snapshot.val() - need; }
        let i = 0; const ups = {}, stamp = Date.now();
        create.forEach(function (x, idx) {
          const r = x.rec, no = r.receiptNo || o.prefix + "-" + String(first + (++i)).padStart(5, "0");
          x.note = no;
          const rec = { receiptNo: no, studentID: r._st.key, studentName: r._st.name, class: r.class && ctx.classNames[k(r.class)] ? ctx.classNames[k(r.class)] : r._st.class,
            amount: r.amount, method: r.method, reference: r.reference || "", date: r.date, note: r.note || "", term: r.term, year: r.year,
            recordedBy: me, createdAt: stamp + idx, imported: true, importedAt: stamp, importedBy: me };
          if (o.extra) Object.assign(rec, o.extra(ctx, r._st, r));
          ups[o.node + "/" + db.ref(o.node).push().key] = rec;
        });
        await db.ref().update(ups);
      }
    };
  }

  /* ---------- Toasts ---------- */
  function toast(msg, type) {
    let box = document.getElementById("toasts");
    if (!box) {
      box = document.createElement("div");
      box.id = "toasts";
      box.setAttribute("aria-live", "polite");
      document.body.appendChild(box);
    }
    const t = document.createElement("div");
    t.className = "toast " + (type || "info");
    t.textContent = msg;
    box.appendChild(t);
    requestAnimationFrame(function () { t.classList.add("show"); });
    setTimeout(function () {
      t.classList.remove("show");
      setTimeout(function () { t.remove(); }, 300);
    }, 3600);
  }

  /* ---------- Modal & confirm ---------- */
  function modal(opts) {
    const wrap = document.createElement("div");
    wrap.className = "modal-backdrop";
    wrap.innerHTML =
      '<div class="modal' + (opts.wide ? " wide" : "") + '" role="dialog" aria-modal="true" aria-label="' + esc(opts.title) + '">' +
      '<div class="modal-head"><h3>' + esc(opts.title) + '</h3><button type="button" class="icon-btn" data-close aria-label="Close">&times;</button></div>' +
      '<div class="modal-body">' + (opts.body || "") + "</div>" +
      '<div class="modal-foot">' +
      (opts.hideCancel ? "" : '<button type="button" class="btn ghost" data-close>' + esc(opts.cancelText || "Cancel") + "</button>") +
      '<button type="button" class="btn ' + (opts.danger ? "danger" : "primary") + '" data-ok>' + esc(opts.okText || "Save") + "</button>" +
      "</div></div>";
    document.body.appendChild(wrap);
    document.body.classList.add("modal-open");
    let closed = false;

    function close(ok) {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKey);
      wrap.remove();
      if (!document.querySelector(".modal-backdrop")) document.body.classList.remove("modal-open");
      if (!ok && opts.onCancel) opts.onCancel();
    }
    async function submit() {
      const okBtn = wrap.querySelector("[data-ok]");
      okBtn.disabled = true;
      try {
        const r = opts.onOk ? await opts.onOk(wrap) : undefined;
        if (r === false) { okBtn.disabled = false; return; }
        close(true);
      } catch (e) {
        console.error(e);
        toast("Something went wrong. Please try again.", "error");
        okBtn.disabled = false;
      }
    }
    function onKey(e) { if (e.key === "Escape") close(false); }
    document.addEventListener("keydown", onKey);
    wrap.addEventListener("click", function (e) {
      if (e.target === wrap || e.target.closest("[data-close]")) close(false);
      else if (e.target.closest("[data-ok]")) submit();
    });
    wrap.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.tagName === "INPUT" && !e.target.closest(".tag-input")) {
        e.preventDefault();
        submit();
      }
    });
    const first = wrap.querySelector("input, select, textarea");
    setTimeout(function () { (first || wrap.querySelector("[data-ok]")).focus(); }, 30);
    return { el: wrap, close: function () { close(false); } };
  }

  // message may contain HTML, so escape any names before passing them in
  function confirmDialog(message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      modal({
        title: opts.title || "Please confirm",
        body: '<p class="confirm-text">' + message + "</p>",
        okText: opts.okText || "Yes, continue",
        danger: !!opts.danger,
        onOk: function () { resolve(true); },
        onCancel: function () { resolve(false); }
      });
    });
  }

  /* ---------- Chip picker (tick several options) ---------- */
  function chipPicker(el, opts) {
    opts = opts || {};
    let options = opts.options || [];
    let selected = new Set(opts.selected || []);
    el.classList.add("chip-picker");
    function render() {
      if (!options.length) {
        el.innerHTML = '<div class="chip-empty">' + (opts.empty || "Nothing to choose yet.") + "</div>";
        return;
      }
      el.innerHTML = options.map(function (o) {
        return '<label class="chip-check"><input type="checkbox" value="' + esc(o) + '"' +
          (selected.has(o) ? " checked" : "") + "><span>" + esc(o) + "</span></label>";
      }).join("");
    }
    el.addEventListener("change", function (e) {
      const cb = e.target;
      if (cb.type !== "checkbox") return;
      if (cb.checked) selected.add(cb.value); else selected.delete(cb.value);
      if (opts.onChange) opts.onChange(options.filter(function (o) { return selected.has(o); }));
    });
    render();
    return {
      get: function () { return options.filter(function (o) { return selected.has(o); }); },
      setOptions: function (o) {
        options = o;
        selected = new Set(Array.from(selected).filter(function (s) { return options.indexOf(s) > -1; }));
        render();
      },
      set: function (sel) { selected = new Set(sel); render(); },
      clear: function () { selected.clear(); render(); }
    };
  }

  /* ---------- Tag input (type a name, press Enter) ---------- */
  function tagInput(el, opts) {
    opts = opts || {};
    let tags = [];
    el.classList.add("tag-input");
    el.innerHTML = '<input type="text" autocomplete="off">';
    const input = el.querySelector("input");
    input.placeholder = opts.placeholder || "Type a name and press Enter";

    function render() {
      el.querySelectorAll(".tag").forEach(function (t) { t.remove(); });
      tags.forEach(function (t, i) {
        const s = document.createElement("span");
        s.className = "tag";
        s.innerHTML = esc(t) + '<button type="button" data-i="' + i + '" aria-label="Remove ' + esc(t) + '">&times;</button>';
        el.insertBefore(s, input);
      });
      if (opts.onChange) opts.onChange(tags.slice());
    }
    function has(v) { return tags.some(function (t) { return t.toLowerCase() === v.toLowerCase(); }); }
    function add(v) {
      v = String(v || "").trim();
      if (!v || has(v)) return false;
      tags.push(v);
      render();
      return true;
    }
    function commit() {
      const parts = input.value.split(",");
      input.value = "";
      parts.forEach(add);
    }
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault(); e.stopPropagation(); commit();
      } else if (e.key === "Backspace" && !input.value && tags.length) {
        tags.pop(); render();
      }
    });
    input.addEventListener("blur", commit);
    el.addEventListener("click", function (e) {
      const b = e.target.closest("button[data-i]");
      if (b) { tags.splice(Number(b.dataset.i), 1); render(); }
      input.focus();
    });
    (opts.tags || []).forEach(function (t) { if (!has(String(t))) tags.push(String(t)); });
    render();
    return {
      get: function () { commit(); return tags.slice(); },
      add: add,
      set: function (arr) {
        tags = [];
        (arr || []).forEach(function (t) { t = String(t).trim(); if (t && !has(t)) tags.push(t); });
        render();
      },
      clear: function () { tags = []; input.value = ""; render(); }
    };
  }

  /* ---------- Roles & permissions ----------
     master : built into the login page. Controls everything, including administrators.
     admin  : runs the school. Everything except creating or managing other administrators.
     user   : day-to-day staff. Can look things up, admit students and enter exam marks. */
  const ROLES = {
    master: { label: "Master Admin", blurb: "Built-in account. Full control, including creating administrators." },
    admin:  { label: "Administrator", blurb: "Runs the school: all modules, finance, and normal user accounts." },
    user:   { label: "User", blurb: "Day-to-day staff: admit students and enter marks, mostly view-only elsewhere." }
  };
  const ROLE_PERMS = {
    master: "*",
    admin: ["students.view", "students.edit", "students.delete", "staff.view", "staff.manage", "classes.view", "classes.manage",
            "exams.view", "exams.enter", "exams.manage", "inventory.view", "inventory.record", "inventory.manage", "transport.view", "transport.manage", "transport.finance", "finance.access", "users.manage_users"],
    user:  ["students.view", "students.edit", "staff.view", "classes.view", "exams.view", "exams.enter", "inventory.view", "inventory.record", "transport.view"]
  };
  const PERM_LIST = [
    { group: "Students", rows: [["View the student list", "students.view"], ["Admit and edit students", "students.edit"], ["Delete students", "students.delete"]] },
    { group: "Teachers", rows: [["View teachers", "staff.view"], ["Add, edit and delete teachers", "staff.manage"]] },
    { group: "Classes & subjects", rows: [["View classes", "classes.view"], ["Create, edit and delete classes", "classes.manage"]] },
    { group: "Exams & results", rows: [["View results and print report cards", "exams.view"], ["Enter marks", "exams.enter"], ["Edit or delete saved results", "exams.manage"]] },
    { group: "Stores & inventory", rows: [["View stock levels and movements", "inventory.view"], ["Receive and issue stock", "inventory.record"], ["Add and edit items, adjust stock, stock-take, delete records", "inventory.manage"]] },
    { group: "Transport", rows: [["View routes, vehicles and who rides", "transport.view"], ["Manage routes, vehicles and who rides", "transport.manage"], ["Transport fees, payments, balances and vehicle costs", "transport.finance"]] },
    { group: "Finance", rows: [["Fees, payments, receipts, balances and expenses", "finance.access"]] },
    { group: "User accounts", rows: [["Create and manage normal users", "users.manage_users"], ["Create and manage administrators", "users.manage_admins"]] },
    { group: "Archive", rows: [["Archive old records and open archive files", "archive.manage"]] },
    { group: "Data import", rows: [["Import data from CSV files", "import.csv"]] },
    { group: "Activity log", rows: [["View the activity log", "logs.view"]] }
  ];
  function roleCan(role, perm) {
    const p = ROLE_PERMS[role];
    return p === "*" || (Array.isArray(p) && p.indexOf(perm) > -1);
  }
  function roleLabel(role) { return (ROLES[role] || {}).label || "Unknown"; }

  /* ---------- Session ---------- */
  const SESSION_TIMEOUT_MS = 30 * 60 * 1000;   // log out after 30 minutes without activity
  function session() {
    const user = localStorage.getItem("loggedInUser");
    let role = localStorage.getItem("userRole");
    if (user === "master") role = "master";           // the built-in account is always the master
    if (!ROLES[role]) role = null;
    return { user: user, role: role, name: localStorage.getItem("userName") || user };
  }
  function can(perm) { const s = session(); return !!s.role && roleCan(s.role, perm); }
  function canAccess(m) { return !m.perm || can(m.perm); }
  function requireCan(perm) {
    if (can(perm)) return true;
    toast("You do not have permission to do that.", "error");
    return false;
  }
  function touch() { localStorage.setItem("lastActive", String(Date.now())); }
  function startSession(user, role, name) {
    View.close();
    localStorage.setItem("loggedInUser", user);
    localStorage.setItem("userRole", role);
    localStorage.setItem("userName", name || user);
    touch();
  }
  function clearSession() {
    View.close();
    ["loggedInUser", "userRole", "userName", "lastActive"].forEach(function (k) { localStorage.removeItem(k); });
  }
  /* ---------- Activity log (visible to the Master Admin only) ---------- */
  // Records who did what. Never blocks the page: it gives up after 0.7 seconds and never throws.
  function log(category, action, details, actor) {
    try {
      const s = actor || session();
      const rec = {
        ts: Date.now(),
        user: String(s.user || "unknown").slice(0, 40),
        name: String(s.name || s.user || "").slice(0, 60),
        role: s.role || "unknown",
        category: category,
        action: action,
        details: String(details == null ? "" : details).replace(/[\u0000-\u001F\u007F]/g, " ").slice(0, 300)
      };
      const p = db.ref("activityLogs").push(rec);
      return Promise.race([
        Promise.resolve(p).then(function () { return true; }, function () { return false; }),
        new Promise(function (r) { setTimeout(function () { r(false); }, 700); })
      ]);
    } catch (e) { return Promise.resolve(false); }
  }

  let loggingOut = false;
  function logout(reason) {
    if (loggingOut) return;
    loggingOut = true;
    const s = session();
    const timedOut = typeof reason === "string";
    function finish() {
      clearSession();
      if (timedOut) sessionStorage.setItem("flash", reason);
      window.location.href = "login.html";
    }
    if (s.user && s.role) {
      log("Security", timedOut ? "Session timed out" : "Logged out",
        timedOut ? "Signed out after 30 minutes of inactivity" : "Signed out", s).then(finish);
    } else finish();
  }
  function takeFlash() {
    const f = sessionStorage.getItem("flash");
    if (f) sessionStorage.removeItem("flash");
    return f;
  }
  function sessionExpired() {
    const last = Number(localStorage.getItem("lastActive"));
    return !!last && Date.now() - last > SESSION_TIMEOUT_MS;
  }

  /* ---------- Kenya's 47 counties (used by the Students module) ---------- */
  const COUNTIES = ["Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo-Marakwet", "Embu", "Garissa", "Homa Bay", "Isiolo", "Kajiado",
    "Kakamega", "Kericho", "Kiambu", "Kilifi", "Kirinyaga", "Kisii", "Kisumu", "Kitui", "Kwale", "Laikipia", "Lamu", "Machakos",
    "Makueni", "Mandera", "Marsabit", "Meru", "Migori", "Mombasa", "Murang'a", "Nairobi", "Nakuru", "Nandi", "Narok", "Nyamira",
    "Nyandarua", "Nyeri", "Samburu", "Siaya", "Taita-Taveta", "Tana River", "Tharaka-Nithi", "Trans Nzoia", "Turkana",
    "Uasin Gishu", "Vihiga", "Wajir", "West Pokot"];

  function ageFromDob(iso) {
    const d = new Date(iso + "T00:00:00"), n = new Date();
    if (isNaN(d)) return null;
    let a = n.getFullYear() - d.getFullYear();
    if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--;
    return a;
  }

  /* ---------- Validation ---------- */
  const V = {
    clean: function (s) { return String(s == null ? "" : s).replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim(); },
    personName: function (s, label) {
      label = label || "Name"; s = V.clean(s);
      if (s.length < 2 || s.length > 60) return label + " must be between 2 and 60 characters.";
      if (!/^[\p{L}][\p{L}\p{M}\s.'\-]*$/u.test(s)) return label + " can only contain letters, spaces and . ' -";
      return "";
    },
    username: function (s) {
      if (s === "master") return "That username is reserved.";
      if (!/^[a-z0-9_-]{3,20}$/.test(s)) return "Username must be 3 to 20 characters: lowercase letters, numbers, - or _.";
      return "";
    },
    password: function (s) {
      if (s.length < 8) return "Password must be at least 8 characters.";
      if (s.length > 64) return "Password must be at most 64 characters.";
      if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return "Password must contain at least one letter and one number.";
      return "";
    },
    passwordScore: function (s) {
      let n = 0;
      if (s.length >= 8) n++;
      if (s.length >= 12) n++;
      if (/[A-Z]/.test(s) && /[a-z]/.test(s)) n++;
      if (/\d/.test(s) && /[^A-Za-z0-9]/.test(s)) n++;
      return s.length ? Math.max(1, n) : 0;
    },
    code: function (s, label, max) {
      s = V.clean(s);
      if (!s) return label + " is required.";
      if (s.length > max) return label + " must be at most " + max + " characters.";
      if (!/^[A-Za-z0-9][A-Za-z0-9\-_\/.]*$/.test(s)) return label + " can only contain letters, numbers and - _ / .";
      return "";
    },
    text: function (s, label, min, max) {
      s = V.clean(s);
      if (s.length < min) return min <= 1 ? label + " is required." : label + " must be at least " + min + " characters.";
      if (s.length > max) return label + " must be at most " + max + " characters.";
      return "";
    },
    label: function (s, label, max) {   // class and subject names
      s = V.clean(s);
      if (!s) return label + " is required.";
      if (s.length > max) return label + " must be at most " + max + " characters.";
      if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M}\s&().,'\/\-]*$/u.test(s)) return label + " contains characters that are not allowed.";
      return "";
    },
    // Kenyan mobile numbers: 07xx, 01xx, 7xx, 2547xx or +2547xx. Stored as +254XXXXXXXXX.
    phoneNormal: function (s) {
      const m = /^(?:\+?254|0)?([71]\d{8})$/.exec(String(s == null ? "" : s).replace(/[\s\-().]/g, ""));
      return m ? "+254" + m[1] : "";
    },
    phone: function (s, label) {
      label = label || "Phone number";
      if (!V.clean(s)) return label + " is required.";
      return V.phoneNormal(s) ? "" : "Enter a valid " + label.toLowerCase() + ", for example 0712 345 678.";
    },
    email: function (s) {
      s = V.clean(s);
      if (!s) return "";
      if (s.length > 100) return "Email must be at most 100 characters.";
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? "" : "Enter a valid email address.";
    },
    dob: function (iso, label) {
      label = label || "Date of birth";
      const e = V.date(iso, label);
      if (e) return e;
      const age = ageFromDob(iso);
      if (age < 2) return "The student must be at least 2 years old.";
      if (age > 25) return "The date of birth gives an age over 25. Please check it.";
      return "";
    },
    county: function (s) { return COUNTIES.indexOf(s) > -1 ? "" : "Choose the home county."; },
    amount: function (n, label, max) {
      n = Number(n);
      if (!isFinite(n) || n <= 0) return "Enter " + label + " greater than zero.";
      if (n > max) return label.charAt(0).toUpperCase() + label.slice(1) + " is too large (maximum " + max.toLocaleString("en-US") + ").";
      return "";
    },
    date: function (iso, label, allowFuture) {
      if (!iso) return label + " is required.";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || isNaN(new Date(iso + "T00:00:00"))) return "Enter a valid " + label.toLowerCase() + ".";
      if (iso < "2000-01-01") return label + " is too far in the past.";
      if (!allowFuture && iso > todayISO()) return label + " cannot be in the future.";
      return "";
    }
  };

  /* ---------- Passwords: stored as a salted SHA-256 hash, never as plain text ---------- */
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
  async function sha256(text) {
    if (!(global.crypto && global.crypto.subtle)) throw new Error("Secure context required");
    return hex(await global.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  }
  async function makeCredential(pw) {
    const salt = hex(global.crypto.getRandomValues(new Uint8Array(16)));
    return { salt: salt, passHash: await sha256(salt + ":" + pw) };
  }
  // Works for new hashed accounts and for older accounts that still hold a plain password
  async function checkPassword(rec, pw) {
    if (rec.passHash) return (await sha256((rec.salt || "") + ":" + pw)) === rec.passHash;
    return rec.password != null && String(rec.password) === pw;
  }

  /* ---------- Page shell ---------- */
  let watching = false;
  function watchActivity() {
    if (watching) return;
    watching = true;
    let last = 0;
    function bump() { const n = Date.now(); if (n - last > 15000) { last = n; touch(); } }
    ["click", "keydown", "touchstart", "mousemove"].forEach(function (ev) { document.addEventListener(ev, bump, { passive: true }); });
    setInterval(function () { if (sessionExpired()) logout("Your session timed out after 30 minutes of inactivity. Please log in again."); }, 30000);
  }

  // Call at the top of every page except login. Returns false if the visitor may not be here.
  function init(page) {
    const s = session();
    if (!s.user || !s.role) { window.location.replace("login.html"); return false; }
    if (sessionExpired()) {
      clearSession();
      sessionStorage.setItem("flash", "Your session timed out. Please log in again.");
      log("Security", "Session timed out", "The session had expired when a page was opened", s).then(function () { window.location.replace("login.html"); });
      return false;
    }
    const mod = MODULES.find(function (m) { return m.id === page; });
    if (mod && !canAccess(mod)) {
      sessionStorage.setItem("flash", "You do not have access to " + mod.label + ".");
      window.location.replace("index.html");
      return false;
    }
    touch();
    watchActivity();

    const links = MODULES.filter(canAccess).map(function (m) {
      return '<a href="' + m.href + '"' + (m.id === page ? ' class="active" aria-current="page"' : "") + ">" +
        icon(m.icon, 16) + "<span>" + esc(m.short || m.label) + "</span></a>";
    }).join("");

    const shell = document.getElementById("shell");
    if (shell) {
      shell.innerHTML =
        '<header class="topbar"><div class="topbar-inner">' +
        '<a class="brand" href="index.html"><span class="crest">N</span>' +
        '<span class="brand-text"><strong>Nyambunwa Academy</strong><small>School Management System</small></span></a>' +
        '<nav class="nav" aria-label="Main">' +
        '<a href="index.html"' + (page === "index" ? ' class="active" aria-current="page"' : "") + ">" + icon("home", 16) + "<span>Home</span></a>" +
        links + "</nav>" +
        '<div class="user-chip"><span class="avatar">' + esc(s.name.charAt(0).toUpperCase()) + "</span>" +
        '<span class="user-meta"><b>' + esc(s.name) + "</b><small>" + esc(roleLabel(s.role)) + "</small></span>" +
        '<button type="button" class="icon-btn light" id="logoutBtn" title="Log out" aria-label="Log out">' + icon("logout", 18) + "</button></div>" +
        "</div></header>";
      document.getElementById("logoutBtn").addEventListener("click", function () { logout(); });
    }
    const footer = document.getElementById("footer");
    if (footer) {
      footer.className = "site-footer";
      footer.innerHTML = '<div class="dev">\u00A9 2026 INDEX ONE MEGA LIMITED. All Rights Reserved.</div>';
    }
    const v = View.info();
    if (v && shell) {
      shell.insertAdjacentHTML("beforeend", '<div class="notice warn" style="margin:12px"><strong>Archive view, read-only</strong> (' +
        (v.mode === "only" ? "archived records only" : "live and archived records") + "): " + esc(v.label) +
        '. Choose the matching year to see them. <button type="button" class="btn sm ghost" id="closeView">Close archive view</button></div>');
      document.getElementById("closeView").addEventListener("click", function () { View.close().then(function () { location.reload(); }); });
    }
    hydrateIcons();
    const flash = takeFlash();
    if (flash) toast(flash, "error");
    return s;
  }

  global.App = {
    db: db, rawDb: rawDb, View: View, esc: esc, icon: icon, hydrateIcons: hydrateIcons, init: init, session: session, logout: logout,
    toast: toast, modal: modal, confirm: confirmDialog, chipPicker: chipPicker, tagInput: tagInput,
    fillSelect: fillSelect, toList: toList, cmp: cmp, plural: plural, downloadCSV: downloadCSV,
    gradeOf: gradeOf, gradeBadge: gradeBadge, currentTerm: currentTerm,
    money: money, moneyShort: moneyShort, todayISO: todayISO, formatDate: formatDate, amountInWords: amountInWords, Fees: Fees,
    csvImport: csvImport, paymentImportConfig: paymentImportConfig, parseDate: parseDate, splitList: splitList, parseCSVText: parseCSVText, pdfTable: pdfTable, Transport: Transport, log: log, can: can, canAccess: canAccess, requireCan: requireCan, roleCan: roleCan, roleLabel: roleLabel,
    ROLES: ROLES, PERM_LIST: PERM_LIST, startSession: startSession, takeFlash: takeFlash, SESSION_TIMEOUT_MS: SESSION_TIMEOUT_MS,
    COUNTIES: COUNTIES, ageFromDob: ageFromDob,
    V: V, makeCredential: makeCredential, checkPassword: checkPassword,
    GRADES: GRADES, MAX_SCORE: MAX_SCORE, MODULES: MODULES, SCHOOL_NAME: SCHOOL_NAME
  };
})(window);
