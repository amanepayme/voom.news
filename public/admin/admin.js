/*
 * Voom News admin panel.
 *
 * There is no server behind this page. It talks straight to GitHub with the editor's own access token:
 * every save is a commit to the site's repository, and the "Publish site" workflow rebuilds voom.news
 * a couple of minutes later. Nothing an editor types is ever inserted as HTML.
 */
(function () {
  "use strict";
  const API = "https://api.github.com";
  const S = { token: "", user: "", data: null, repo: "", branch: "main", tab: "dashboard", view: null };
  const app = document.getElementById("app");

  // ---------- small helpers ----------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "style") e.style.cssText = v; // set through the DOM: the page's security policy blocks inline style attributes
      else if (k === "value") e.value = v;
      else if (k === "checked" || k === "disabled" || k === "selected") e[k] = !!v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return e;
  }
  const field = (label, input, hint) => h("label", {}, label, input, hint ? h("small", {}, hint) : null);
  const text = (obj, key, extra) => h("input", Object.assign({ type: "text", value: obj[key] || "", oninput: (e) => (obj[key] = e.target.value) }, extra || {}));
  const area = (obj, key, rows, extra) => h("textarea", Object.assign({ rows: rows || 3, oninput: (e) => (obj[key] = e.target.value) }, extra || {}), obj[key] || "");
  const check = (obj, key, label) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!obj[key], onchange: (e) => (obj[key] = e.target.checked) }), label);
  const lines = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const paras = (s) => String(s || "").split(/\n\s*\n/).map((x) => x.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  const slugify = (s) => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
  const when = (iso) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "");
  const httpsOrPath = (u) => !u || /^https:\/\//.test(u) || /^\/[^/]/.test(u) || u === "/";

  let toastTimer;
  function toast(msg, kind) {
    document.querySelector(".toast")?.remove();
    clearTimeout(toastTimer);
    const t = h("div", { class: "toast " + (kind || ""), role: "status" }, msg, h("button", { "aria-label": "Dismiss", onclick: () => t.remove() }, "×"));
    document.body.append(t);
    if (kind !== "err") toastTimer = setTimeout(() => t.remove(), 9000);
  }
  const LIVE = "Saved. It will be live on voom.news in about 2 minutes.";

  // ---------- GitHub ----------
  async function gh(path, opts) {
    const o = opts || {};
    const r = await fetch(API + path, {
      method: o.method || "GET",
      headers: Object.assign({ Authorization: "Bearer " + S.token, Accept: o.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, o.body ? { "Content-Type": "application/json" } : {}),
      body: o.body ? JSON.stringify(o.body) : undefined,
      cache: "no-store",
    });
    if (r.status === 404 && o.missingOk) return null;
    if (!r.ok) {
      let m = r.status + " " + r.statusText;
      try { m = (await r.json()).message || m; } catch (e) { /* keep the status text */ }
      const err = new Error(m); err.status = r.status; throw err;
    }
    return o.raw ? r.text() : r.status === 204 ? null : r.json();
  }
  const repoPath = (p) => "/repos/" + S.repo + p;
  const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");
  async function readJSON(path, fallback) {
    const t = await gh(repoPath("/contents/" + encPath(path) + "?ref=" + S.branch), { raw: true, missingOk: true });
    if (t == null) return fallback;
    return JSON.parse(t);
  }
  function b64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  const jsonFile = (path, data) => ({ path, base64: b64(JSON.stringify(data, null, 2) + "\n") });

  /** Save several files as one commit. files: [{path, base64}] or [{path, remove: true}]. */
  async function commit(message, files) {
    try {
      for (let attempt = 0; ; attempt++) {
        const ref = await gh(repoPath("/git/ref/heads/" + S.branch));
        const head = await gh(repoPath("/git/commits/" + ref.object.sha));
        const tree = [];
        for (const f of files) {
          if (f.remove) { tree.push({ path: f.path, mode: "100644", type: "blob", sha: null }); continue; }
          const blob = await gh(repoPath("/git/blobs"), { method: "POST", body: { content: f.base64, encoding: "base64" } });
          tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
        }
        const t = await gh(repoPath("/git/trees"), { method: "POST", body: { base_tree: head.tree.sha, tree } });
        const c = await gh(repoPath("/git/commits"), { method: "POST", body: { message, tree: t.sha, parents: [ref.object.sha] } });
        try { await gh(repoPath("/git/refs/heads/" + S.branch), { method: "PATCH", body: { sha: c.sha } }); return; }
        catch (e) { if (e.status === 422 && attempt < 2) continue; throw e; } // someone else saved first: redo on top of it
      }
    } catch (e) {
      if (e.status === 401 || e.status === 403) throw e;
      // Fallback: one file at a time through the simpler contents API.
      for (const f of files) {
        const url = repoPath("/contents/" + encPath(f.path));
        const cur = await gh(url + "?ref=" + S.branch, { missingOk: true });
        if (f.remove) { if (cur) await gh(url, { method: "DELETE", body: { message, sha: cur.sha, branch: S.branch } }); }
        else await gh(url, { method: "PUT", body: Object.assign({ message, content: f.base64, branch: S.branch }, cur ? { sha: cur.sha } : {}) });
      }
    }
  }

  async function save(button, message, files, after) {
    const label = button.textContent;
    button.disabled = true; button.textContent = "Saving…";
    try { await commit(message + " (admin: " + S.user + ")", files); toast(LIVE, "ok"); if (after) after(); }
    catch (e) { toast("Not saved: " + e.message + (e.status === 401 ? ". Your access token was rejected; sign in again." : e.status === 403 ? ". Your token cannot write to this repository." : ""), "err"); }
    finally { button.disabled = false; button.textContent = label; }
  }

  // ---------- images (resized in the browser before upload) ----------
  async function resize(file, w, hgt) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Use a JPEG, PNG or WebP image.");
    const bmp = await createImageBitmap(file);
    const scale = Math.max(w / bmp.width, hgt / bmp.height);
    const sw = w / scale, sh = hgt / scale;
    const c = document.createElement("canvas"); c.width = w; c.height = hgt;
    c.getContext("2d").drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, w, hgt);
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.82));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return { base64: btoa(bin), url: URL.createObjectURL(blob) };
  }
  /** A file picker that stores {base64, url} on holder[key] and shows a preview. sitePath is where it will be served. */
  function imagePicker(holder, key, w, hgt, cls) {
    const img = h("img", { class: "thumb " + (cls || ""), alt: "", src: holder[key + "_preview"] || holder[key] || "" });
    if (!img.getAttribute("src")) img.hidden = true;
    const input = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const r = await resize(f, w, hgt); holder[key + "_upload"] = r.base64; holder[key + "_preview"] = r.url; img.src = r.url; img.hidden = false; }
      catch (err) { toast(err.message, "err"); }
    } });
    return h("div", { class: "row" }, img, input, holder[key] ? h("button", { class: "btn ghost small", type: "button", onclick: () => { holder[key] = ""; delete holder[key + "_upload"]; delete holder[key + "_preview"]; img.hidden = true; } }, "Remove") : null);
  }
  /** Turn pending uploads on a list of objects into files, and set the site path on each object. */
  function collectUploads(objs, key, name) {
    const files = [];
    objs.forEach((o, i) => {
      if (o[key + "_upload"]) {
        const p = "images/admin/" + name + "-" + Date.now().toString(36) + i + ".jpg";
        files.push({ path: "content/" + p, base64: o[key + "_upload"] });
        o[key] = "/" + p;
      }
      delete o[key + "_upload"]; delete o[key + "_preview"];
    });
    return files;
  }

  // ---------- sign in ----------
  function loginView(msg) {
    const f = { user: "", token: "", keep: false };
    const go = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector("button");
      btn.disabled = true;
      try { S.token = f.token.trim(); await start(); if (f.keep) localStorage.setItem("voom-admin-token", S.token); }
      catch (err) { S.token = ""; btn.disabled = false; toast("Could not sign in: " + err.message, "err"); }
    };
    app.replaceChildren(h("form", { class: "login", onsubmit: go, autocomplete: "on" },
      h("h1", {}, "V", h("b", {}, "OO"), "M admin"),
      h("p", { class: "sub" }, "Sign in with a GitHub access token for the site's repository."),
      msg ? h("div", { class: "note" }, msg) : null,
      field("GitHub username", h("input", { type: "text", name: "username", autocomplete: "username", oninput: (e) => (f.user = e.target.value) })),
      field("Access token", h("input", { type: "password", name: "password", autocomplete: "current-password", required: true, oninput: (e) => (f.token = e.target.value) }), "Your browser can save this like a password."),
      check(f, "keep", "Keep me signed in on this device"),
      h("button", { class: "btn primary" }, "Sign in"),
      h("ol", {}, h("li", {}, "On GitHub open Settings → Developer settings → Fine-grained tokens → Generate new token."), h("li", {}, "Repository access: only the voom.news repository."), h("li", {}, "Permissions: Contents → Read and write. Nothing else."), h("li", {}, "Set an expiry, then paste the token here."))));
  }

  async function start() {
    if (!S.data) {
      const r = await fetch("/admin/data.json", { cache: "no-store" });
      if (!r.ok) throw new Error("the site has not been built yet");
      S.data = await r.json();
      S.repo = S.data.repository; S.branch = S.data.branch || "main";
    }
    if (!/^[\w.-]+\/[\w.-]+$/.test(S.repo)) throw new Error("the repository is not configured");
    const repo = await gh(repoPath(""));
    if (!repo.permissions || !repo.permissions.push) throw new Error("this token cannot write to " + S.repo);
    S.user = (await gh("/user").catch(() => ({ login: "editor" }))).login;
    document.querySelector(".toast")?.remove();
    render();
  }

  // ---------- shell ----------
  const TABS = [["dashboard", "Dashboard"], ["stories", "Stories"], ["breaking", "Breaking news"], ["recap", "Year recap"], ["sections", "Sections"], ["magazines", "Magazines"], ["ads", "Advertisers"], ["help", "Help"]];
  const VIEWS = {};
  function go(tab, view) { S.tab = tab; S.view = view || null; render(); window.scrollTo(0, 0); }
  function render() {
    const main = h("main", {}, h("p", { class: "boot" }, "Loading…"));
    app.replaceChildren(h("div", { class: "shell" },
      h("nav", { class: "side" }, h("div", { class: "brand" }, "V", h("b", {}, "OO"), "M", h("small", {}, "ADMIN")),
        TABS.map(([id, name]) => h("button", { class: S.tab === id ? "on" : "", onclick: () => go(id) }, name)),
        h("div", { class: "who" }, "Signed in as " + S.user, h("br"), h("button", { onclick: () => { localStorage.removeItem("voom-admin-token"); S.token = ""; loginView(); } }, "Sign out"), " · ", h("a", { href: "/", target: "_blank", style: "color:#fff" }, "View site"))),
      main));
    Promise.resolve(VIEWS[S.tab](main)).catch((e) => main.replaceChildren(h("div", { class: "note" }, "Could not load this page: " + e.message)));
  }
  const page = (main, title, sub, ...kids) => main.replaceChildren(h("h1", {}, title), h("p", { class: "sub" }, sub), ...kids.filter((k) => k != null && k !== false));

  // ---------- dashboard ----------
  VIEWS.dashboard = async (main) => {
    const [spend, runs, home] = await Promise.all([readJSON("content/state/spend.json", { months: {} }), readJSON("content/state/runs.json", []), readJSON("content/admin/home.json", { pinned_slug: "" })]);
    const month = new Date().toISOString().slice(0, 7), m = spend.months[month];
    const arts = S.data.articles, held = arts.filter((a) => a.status === "held");
    page(main, "Dashboard", "Site last rebuilt " + when(S.data.generated_at) + " (Dubai time). Lists on these pages refresh with each rebuild.",
      h("div", { class: "stats" },
        h("div", { class: "stat" }, h("b", {}, arts.filter((a) => a.status === "published").length), h("span", {}, "published stories")),
        h("div", { class: "stat" }, h("b", {}, runs[0] ? runs[0].held.length : 0), h("span", {}, "held in last edition")),
        h("div", { class: "stat" }, h("b", {}, "$" + (m ? (m.usd + (m.reserved_usd || 0)).toFixed(2) : "0.00")), h("span", {}, "AI spend + reservations (estimate)")),
        h("div", { class: "stat" }, h("b", {}, runs[0] ? runs[0].published.length + runs[0].updated.length : 0), h("span", {}, "stories in the last edition"))),
      h("h2", {}, "Waiting for an editor"),
      h("div", { class: "panel" }, held.length + S.data.held_drafts.length === 0 ? h("p", { class: "hint" }, "Private drafts are not shown in this public site index. Use the private local newsroom preview.") : h("table", {}, h("tbody", {},
        held.map((a) => h("tr", {}, h("td", { class: "t" }, a.headline), h("td", {}, "New story, fact-check score " + (a.score ?? "?")), h("td", {}, h("button", { class: "btn small", onclick: () => go("stories", { path: a.path }) }, "Review")))),
        S.data.held_drafts.map((f) => h("tr", {}, h("td", { class: "t" }, f.replace(/^held-|\.json$/g, "").replace(/-/g, " ")), h("td", {}, "Held update to a published story"), h("td", {}, h("button", { class: "btn small", onclick: () => go("stories", { path: "content/state/" + f, heldDraft: true }) }, "Review"))))))),
      h("h2", {}, "Recent editions"),
      h("div", { class: "panel" }, h("table", {}, h("thead", {}, h("tr", {}, ["When", "Edition", "New", "Updated", "Held", "Errors", "Spent"].map((x) => h("th", {}, x)))), h("tbody", {},
        runs.slice(0, 8).map((r) => h("tr", {}, h("td", {}, when(r.started_at)), h("td", {}, r.edition), h("td", {}, r.published.length), h("td", {}, r.updated.length), h("td", {}, r.held.length), h("td", {}, r.errors.length), h("td", {}, r.spent_usd != null ? "$" + r.spent_usd : "")))))),
      h("h2", {}, "Top story"),
      h("div", { class: "panel" }, h("p", { class: "hint" }, home.pinned_slug ? "Pinned to the top of its front page: " + home.pinned_slug : "No story is pinned. The newest story leads each front page. Pin one from its edit page."),
        home.pinned_slug ? h("button", { class: "btn ghost small", onclick: (e) => save(e.target, "Unpin top story", [jsonFile("content/admin/home.json", { pinned_slug: "" })], () => go("dashboard")) }, "Unpin") : null));
  };

  // ---------- stories ----------
  const blankText = () => ({ headline: "", dek: "", key_points: [], what_happened: [], why_it_matters: [], whats_next: [], meta_description: "", keywords: [] });
  VIEWS.stories = async (main) => {
    if (S.view) return storyEditor(main, S.view);
    const f = S.filter || (S.filter = { q: "", status: "", cat: "" });
    const tbody = h("tbody");
    const draw = () => {
      const q = f.q.toLowerCase();
      const rows = S.data.articles.filter((a) => (!q || a.headline.toLowerCase().includes(q)) && (!f.status || a.status === f.status) && (!f.cat || a.category === f.cat));
      tbody.replaceChildren(...rows.slice(0, 150).map((a) => h("tr", {},
        h("td", { class: "t" }, a.headline, " ", a.breaking ? h("span", { class: "pill brk" }, "breaking") : null, a.locked ? h("span", { class: "pill lock" }, "editor") : null, a.image ? null : h("span", { class: "pill held" }, "no photo")),
        h("td", {}, a.category), h("td", {}, h("span", { class: "pill " + (a.status === "held" ? "held" : "") }, a.status)), h("td", {}, when(a.updated_at)),
        h("td", {}, h("button", { class: "btn small", onclick: () => go("stories", { path: a.path }) }, "Edit")))),
        rows.length > 150 ? h("tr", {}, h("td", { colspan: 5, class: "hint" }, "Showing the newest 150 of " + rows.length + ". Search to narrow the list.")) : null);
    };
    page(main, "Stories", "Edit any story, add a photo, or write a new one.",
      h("div", { class: "row", style: "margin-bottom:14px" },
        h("input", { type: "search", placeholder: "Search headlines", value: f.q, style: "max-width:340px", oninput: (e) => { f.q = e.target.value; draw(); } }),
        h("select", { style: "max-width:160px", onchange: (e) => { f.status = e.target.value; draw(); } }, [["", "Any status"], ["published", "Published"], ["held", "Held"]].map(([v, n]) => h("option", { value: v, selected: f.status === v }, n))),
        h("select", { style: "max-width:200px", onchange: (e) => { f.cat = e.target.value; draw(); } }, h("option", { value: "" }, "Any section"), S.data.categories.map((c) => h("option", { value: c.slug, selected: f.cat === c.slug }, c.en))),
        h("span", { class: "spacer" }), h("button", { class: "btn primary", onclick: () => go("stories", { isNew: true }) }, "Write a new story")),
      h("div", { class: "panel" }, h("table", {}, h("thead", {}, h("tr", {}, ["Headline", "Section", "Status", "Updated", ""].map((x) => h("th", {}, x)))), tbody)));
    draw();
  };

  async function storyEditor(main, view) {
    const now = new Date().toISOString();
    let a;
    if (view.isNew) a = { id: "", slug: "", story_key: "", category: S.data.categories[0].slug, countries: ["AE"], published_at: now, updated_at: now, updates: [], sources: [], en: blankText(), social: { x: "", telegram: "", facebook: "", instagram: "", linkedin: "", whatsapp: "" }, factcheck: { score: 10, notes: "Written by an editor." }, breaking: false, status: "published" };
    else { a = await readJSON(view.path, null); if (!a) throw new Error("this story was not found in the repository"); }
    const home = await readJSON("content/admin/home.json", { pinned_slug: "" });
    const wasPublished = !view.isNew && !view.heldDraft && a.status === "published";
    // The form edits plain strings; they are turned back into the story's lists on save.
    const form = { status: view.heldDraft ? "published" : a.status, category: a.category, breaking: a.breaking, countries: (a.countries || []).join(", "), byline: a.byline || "", pin: !!a.slug && home.pinned_slug === a.slug,
      sources: (a.sources || []).map((s) => s.name + " | " + s.url).join("\n"), note: "", lang: "en", img: Object.assign({ alt: "", alt_ar: "", caption: "", caption_ar: "", credit: "", license: "", source_url: "" }, a.image || {}), hasImage: !!a.image };
    const toForm = (x) => ({ headline: x.headline || "", dek: x.dek || "", key_points: (x.key_points || []).join("\n"), what_happened: (x.what_happened || []).join("\n\n"), why_it_matters: (x.why_it_matters || []).join("\n\n"), whats_next: (x.whats_next || []).join("\n\n"), meta_description: x.meta_description || "", keywords: (x.keywords || []).join(", ") });
    const fromForm = (x) => ({ headline: x.headline.trim(), dek: x.dek.trim(), key_points: lines(x.key_points), what_happened: paras(x.what_happened), why_it_matters: paras(x.why_it_matters), whats_next: paras(x.whats_next), meta_description: (x.meta_description || x.dek).trim(), keywords: x.keywords.split(",").map((k) => k.trim()).filter(Boolean) });
    form.en = toForm(a.en); form.ar = toForm(a.ar || blankText());

    const body = h("div");
    const drawText = () => {
      const x = form[form.lang], dir = form.lang === "ar" ? "rtl" : "ltr", d = { dir };
      body.replaceChildren(
        field("Headline", text(x, "headline", d)), field("Summary line", area(x, "dek", 2, d), "One sentence under the headline."),
        field("Key points", area(x, "key_points", 4, d), "One per line. Shown as \"Voom in 30 seconds\"."),
        field("What happened", area(x, "what_happened", 8, d), "Leave an empty line between paragraphs."),
        field("Why it matters", area(x, "why_it_matters", 5, d)), field("What's next", area(x, "whats_next", 4, d)),
        h("div", { class: "grid2" }, field("Search description", area(x, "meta_description", 2, d), "Shown in Google. Leave empty to use the summary line."), field("Keywords", text(x, "keywords", d), "Separated by commas.")));
    };
    const langTabs = h("div", { class: "tabs" });
    const drawTabs = () => langTabs.replaceChildren(...[["en", "English"], ["ar", "Arabic"]].map(([l, n]) => h("button", { type: "button", class: form.lang === l ? "on" : "", onclick: () => { form.lang = l; drawTabs(); drawText(); } }, n)));
    drawTabs(); drawText();

    const preview = h("div");
    const drawPhoto = () => preview.replaceChildren(form.imgPreview || (form.hasImage && form.img.file) ? h("img", { src: form.imgPreview || form.img.file, alt: "" }) : h("div", { class: "none" }, "No photo"));
    drawPhoto();
    const pick = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const big = await resize(f, 1200, 675), small = await resize(f, 600, 338); form.upload = { big: big.base64, small: small.base64 }; form.imgPreview = big.url; form.hasImage = true; form.img.provider = "own"; drawPhoto(); }
      catch (err) { toast(err.message, "err"); }
    } });

    const doSave = async (btn, publishNow) => {
      const en = fromForm(form.en);
      if (!publishNow && form.status === "held") return toast("Drafts cannot be saved to the public GitHub repository. Keep a private local draft until ready to publish.", "err");
      if (!en.headline || !en.dek || !en.what_happened.length) return toast("A story needs a headline, a summary line and at least one paragraph under \"What happened\".", "err");
      if (form.upload && !form.img.credit.trim()) return toast("Add a photo credit: who took the photo or who owns it.", "err");
      const arText = fromForm(form.ar), hasAr = !!arText.headline && arText.what_happened.length > 0;
      const t = new Date().toISOString(), files = [];
      const out = Object.assign({}, a);
      if (view.isNew) {
        let slug = slugify(en.headline) || "story-" + Date.now().toString(36);
        if (S.data.articles.some((x) => x.slug === slug)) slug += "-" + Date.now().toString(36).slice(-4);
        Object.assign(out, { slug, id: Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join(""), story_key: "editor-" + slug, published_at: t });
      }
      const ym = out.published_at.slice(0, 4) + "/" + out.published_at.slice(5, 7);
      const path = "content/articles/" + ym + "/" + out.slug + ".json";
      Object.assign(out, { en, category: form.category, breaking: form.breaking, status: publishNow ? "published" : form.status, updated_at: t, locked: true, photo_tries: 9,
        countries: form.countries.split(",").map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)),
        sources: lines(form.sources).map((l) => { const i = l.lastIndexOf("|"); return i < 0 ? { name: l, url: l } : { name: l.slice(0, i).trim(), url: l.slice(i + 1).trim() }; }).filter((s) => /^https?:\/\//.test(s.url)) });
      if (form.byline.trim()) out.byline = form.byline.trim(); else delete out.byline;
      if (hasAr) out.ar = Object.assign({}, arText, { meta_description: arText.meta_description || arText.dek }); else delete out.ar;
      if (wasPublished && form.note.trim()) out.updates = (out.updates || []).concat([{ at: t, note: form.note.trim() }]);
      if (form.upload) {
        const stamp = Date.now().toString(36);
        files.push({ path: "content/images/" + ym + "/" + out.slug + "-" + stamp + ".jpg", base64: form.upload.big }, { path: "content/images/" + ym + "/" + out.slug + "-" + stamp + "-thumb.jpg", base64: form.upload.small });
        form.img.file = "/images/" + ym + "/" + out.slug + "-" + stamp + ".jpg"; form.img.thumb = "/images/" + ym + "/" + out.slug + "-" + stamp + "-thumb.jpg";
        form.img.provider = "own"; form.img.kind = form.img.kind || "file_photo"; form.img.license = form.img.license || "Used with permission"; form.img.license_url = form.img.license_url || "";
      }
      if (form.hasImage && form.img.file) out.image = Object.assign({}, form.img, { alt: form.img.alt || en.headline, alt_ar: form.img.alt_ar || form.img.alt || en.headline, caption_ar: form.img.caption_ar || form.img.caption }); else delete out.image;
      files.push(jsonFile(path, out));
      if (view.heldDraft) files.push({ path: view.path, remove: true });
      if (form.pin !== (home.pinned_slug === out.slug)) files.push(jsonFile("content/admin/home.json", { pinned_slug: form.pin ? out.slug : "" }));
      await save(btn, (view.isNew ? "Add story: " : "Edit story: ") + en.headline.slice(0, 60), files, () => {
        const row = { slug: out.slug, path, headline: en.headline, category: out.category, status: out.status, breaking: out.breaking, locked: true, image: !!out.image, published_at: out.published_at, updated_at: t, score: out.factcheck && out.factcheck.score };
        S.data.articles = [row].concat(S.data.articles.filter((x) => x.slug !== out.slug));
        if (view.heldDraft) S.data.held_drafts = S.data.held_drafts.filter((f) => "content/state/" + f !== view.path);
        go("stories");
      });
    };

    page(main, view.isNew ? "Write a new story" : "Edit story", view.heldDraft ? "This is a held update to a published story. Saving replaces the published version." : view.isNew ? "It goes live when you save it as Published." : "Changes replace what is on the site. The AI newsroom will not rewrite a story an editor has saved.",
      !view.isNew && a.factcheck && a.factcheck.notes && (a.status === "held" || view.heldDraft) ? h("div", { class: "note" }, h("b", {}, "Why it was held (score " + a.factcheck.score + "): "), a.factcheck.notes) : null,
      h("div", { class: "panel" }, h("div", { class: "grid4" },
        field("Status", h("select", { onchange: (e) => (form.status = e.target.value) }, [["published", "Published"], ["held", "Draft (not saved to GitHub)"]].map(([v, n]) => h("option", { value: v, selected: form.status === v }, n)))),
        field("Section", h("select", { onchange: (e) => (form.category = e.target.value) }, S.data.categories.concat(S.data.categories.some((c) => c.slug === a.category) ? [] : [{ slug: a.category, en: a.category }]).map((c) => h("option", { value: c.slug, selected: form.category === c.slug }, c.en)))),
        field("Countries", text(form, "countries"), "Two-letter codes, e.g. AE, SA"), field("Byline", text(form, "byline"), "Optional")),
        h("div", { class: "row" }, check(form, "breaking", "Mark as breaking news"), check(form, "pin", "Pin to the top of the front page"))),
      h("div", { class: "panel" }, langTabs, body),
      h("div", { class: "panel" }, h("h2", { style: "margin-top:0" }, "Photo"), h("div", { class: "photo" }, preview, h("div", {},
        field("Upload a photo", pick, "It is cropped to 16:9 automatically. Only upload photos you own or have permission to use."),
        h("div", { class: "grid2" }, field("Credit", text(form.img, "credit"), "Photographer or owner. Required."), field("Licence or permission", text(form.img, "license"), "e.g. Supplied, Used with permission")),
        field("Caption", text(form.img, "caption")), field("Description for screen readers", text(form.img, "alt")),
        form.hasImage ? h("button", { class: "btn ghost small", type: "button", onclick: () => { form.hasImage = false; form.upload = null; form.imgPreview = ""; drawPhoto(); } }, "Remove the photo") : null))),
      h("div", { class: "panel" }, field("Sources", area(form, "sources", 4), "One per line: Name | https://link"),
        wasPublished ? field("Note for readers about this change", text(form, "note"), "Optional. Shown on the story, e.g. \"Corrects the opening date.\" Use it for corrections.") : null),
      h("div", { class: "row" },
        h("button", { class: "btn primary", onclick: (e) => doSave(e.target, false) }, "Save"),
        form.status === "held" ? h("button", { class: "btn", onclick: (e) => doSave(e.target, true) }, "Save and publish") : null,
        h("button", { class: "btn ghost", onclick: () => go("stories") }, "Cancel"), h("span", { class: "spacer" }),
        wasPublished ? h("a", { href: "/news/" + a.published_at.slice(0, 4) + "/" + a.published_at.slice(5, 7) + "/" + a.slug + "/", target: "_blank" }, "View on site") : null,
        !view.isNew ? h("button", { class: "btn danger", onclick: (e) => { if (confirm("Delete this story for good? Its link will stop working.")) save(e.target, "Delete story: " + a.slug, [{ path: view.path, remove: true }], () => { S.data.articles = S.data.articles.filter((x) => x.path !== view.path); go("stories"); }); } }, "Delete") : null));
  }

  // ---------- breaking news ----------
  VIEWS.breaking = async (main) => {
    const f = await readJSON("content/admin/breaking.json", { active: false, mode: "bar", headline: "", headline_ar: "", text: "", text_ar: "", link: "", expires_at: "" });
    const st = { hours: "6" };
    const live = f.active && f.headline && (!f.expires_at || Date.now() < Date.parse(f.expires_at));
    const modes = h("div", { class: "modes" });
    const drawModes = () => modes.replaceChildren(...[["bar", "Flash bar", "A red bar under the menu on every page."], ["popup", "Pop-up", "A pop-up each visitor sees once, then the bar."], ["takeover", "Big breaking news", "A full-width red headline on top of the home page, and the bar on other pages."]].map(([v, n, d]) =>
      h("label", { class: f.mode === v ? "on" : "" }, h("span", {}, h("input", { type: "radio", name: "mode", checked: f.mode === v, onchange: () => { f.mode = v; drawModes(); } }), " " + n), h("small", {}, d))));
    drawModes();
    const publish = (btn, active) => {
      if (active && !f.headline.trim()) return toast("Write the headline first.", "err");
      if (!httpsOrPath(f.link.trim())) return toast("The link must start with https:// or be a page on this site (starting with /).", "err");
      const out = Object.assign({}, f, { active, link: f.link.trim(), updated_at: new Date().toISOString(), expires_at: active ? new Date(Date.now() + Number(st.hours) * 3600000).toISOString() : f.expires_at });
      save(btn, active ? "News flash: " + f.headline.slice(0, 60) : "Take down news flash", [jsonFile("content/admin/breaking.json", out)], () => go("breaking"));
    };
    page(main, "Breaking news", "Put a news flash on every page of the site. It comes down by itself when it expires.",
      h("div", { class: "note" }, live ? "A flash is live now and expires " + when(f.expires_at) + " (Dubai time)." : "No flash is live."),
      h("div", { class: "panel" }, modes,
        field("Headline", text(f, "headline", { maxlength: 140 })), field("More detail", area(f, "text", 2), "Optional. Shown in the pop-up and the big version."),
        h("div", { class: "grid2" }, field("Arabic headline", text(f, "headline_ar", { dir: "rtl" }), "Optional. Arabic pages show the English one without it."), field("Arabic detail", text(f, "text_ar", { dir: "rtl" }))),
        h("div", { class: "grid2" },
          field("Link to a story", h("select", { onchange: (e) => { if (e.target.value) { f.link = e.target.value; linkInput.value = f.link; } } }, h("option", { value: "" }, "Choose a recent story…"), S.data.articles.filter((a) => a.status === "published").slice(0, 40).map((a) => h("option", { value: "/news/" + a.published_at.slice(0, 4) + "/" + a.published_at.slice(5, 7) + "/" + a.slug + "/" }, a.headline.slice(0, 90))))),
          field("or paste a link", (linkInput = text(f, "link")), "Optional.")),
        field("Keep it up for", h("select", { style: "max-width:220px", onchange: (e) => (st.hours = e.target.value) }, [["1", "1 hour"], ["3", "3 hours"], ["6", "6 hours"], ["12", "12 hours"], ["24", "24 hours"], ["72", "3 days"]].map(([v, n]) => h("option", { value: v, selected: v === "6" }, n)))),
        h("div", { class: "row" }, h("button", { class: "btn danger", onclick: (e) => publish(e.target, true) }, live ? "Update the flash" : "Publish the flash"), live ? h("button", { class: "btn ghost", onclick: (e) => publish(e.target, false) }, "Take it down now") : null)));
  };
  let linkInput;

  // ---------- list editors (recap, sections, magazines, sponsors) ----------
  function listEditor(items, title, drawItem, blank) {
    const box = h("div");
    const draw = () => box.replaceChildren(...items.map((it, i) => h("div", { class: "item" },
      h("div", { class: "head" }, h("b", {}, title(it, i)),
        h("button", { class: "btn ghost small", type: "button", disabled: i === 0, onclick: () => { items.splice(i - 1, 0, items.splice(i, 1)[0]); draw(); } }, "↑"),
        h("button", { class: "btn ghost small", type: "button", disabled: i === items.length - 1, onclick: () => { items.splice(i + 1, 0, items.splice(i, 1)[0]); draw(); } }, "↓"),
        h("button", { class: "btn ghost small", type: "button", onclick: () => { if (confirm("Remove this?")) { items.splice(i, 1); draw(); } } }, "Remove")),
      drawItem(it, i))), h("button", { class: "btn ghost", type: "button", onclick: () => { items.push(blank()); draw(); } }, "+ Add"));
    draw();
    return box;
  }

  VIEWS.recap = async (main) => {
    const r = await readJSON("content/admin/recap.json", {});
    const d = Object.assign({ enabled: true, year: 2026, until: "2027-01-05T23:59:59+04:00", title: "2026 in Dubai: the year in entertainment", title_ar: "دبي 2026: عام من الترفيه", intro: "The shows, openings, festivals and records that brought the world to Dubai this year.", intro_ar: "العروض والافتتاحات والمهرجانات والأرقام القياسية التي جذبت العالم إلى دبي هذا العام.", items: [] }, r);
    const st = { until: d.until.slice(0, 10) };
    page(main, "Year recap", "The " + d.year + " section at the top of the home page. It comes down by itself at the end of the last day.",
      h("div", { class: "note" }, d.items.length ? d.items.length + " highlights. The section also shows our own latest entertainment stories." : "No highlights yet, so the section shows our own entertainment stories. Add highlights below, or let the AI newsroom compile them on its next edition."),
      h("div", { class: "panel" }, h("div", { class: "row" }, check(d, "enabled", "Show the section on the home page")),
        h("div", { class: "grid2" }, field("Title", text(d, "title")), field("Arabic title", text(d, "title_ar", { dir: "rtl" }))),
        h("div", { class: "grid2" }, field("Introduction", area(d, "intro", 2)), field("Arabic introduction", area(d, "intro_ar", 2, { dir: "rtl" }))),
        field("Last day on the home page", h("input", { type: "date", value: st.until, style: "max-width:200px", oninput: (e) => (st.until = e.target.value) }), "Dubai time. The full page at /" + d.year + "/ stays up as an archive.")),
      h("h2", {}, "Highlights"),
      listEditor(d.items, (it) => (it.month ? it.month + ": " : "") + (it.title || "New highlight") + (it.by === "ai" ? " (AI, checked against its source)" : ""), (it) => h("div", {},
        h("div", { class: "grid2" }, field("Month", text(it, "month")), field("Title", text(it, "title"))), field("Text", area(it, "text", 2), "One or two factual sentences."),
        h("div", { class: "grid2" }, field("Arabic title", text(it, "title_ar", { dir: "rtl" })), field("Arabic text", text(it, "text_ar", { dir: "rtl" }))),
        h("div", { class: "grid3" }, field("Source name", text(it, "source_name")), field("Source link", text(it, "source_url")), field("Link to open", text(it, "link"), "Optional. A story on this site, e.g. /news/…")),
        h("div", { class: "grid2" }, field("Photo", imagePicker(it, "image", 600, 338)), field("Photo credit", text(it, "image_credit")))),
        () => ({ id: Date.now().toString(36), month: "", title: "", text: "", by: "editor" })),
      h("div", { class: "row", style: "margin-top:16px" }, h("button", { class: "btn primary", onclick: (e) => {
        if (d.items.some((i) => !i.title || !i.text)) return toast("Every highlight needs a title and text.", "err");
        if (d.items.some((i) => !httpsOrPath(i.link) || (i.source_url && !/^https:\/\//.test(i.source_url)))) return toast("Links must start with https:// (or / for a page on this site).", "err");
        if (d.items.some((i) => i.image_upload && !(i.image_credit || "").trim())) return toast("Add a photo credit for each uploaded photo.", "err");
        const files = collectUploads(d.items, "image", "recap");
        d.until = st.until + "T23:59:59+04:00";
        save(e.target, "Update year recap", files.concat([jsonFile("content/admin/recap.json", d)]), () => go("recap"));
      } }, "Save")));
  };

  VIEWS.sections = async (main) => {
    const saved = await readJSON("content/admin/sections.json", null);
    const cats = JSON.parse(JSON.stringify(saved && saved.categories && saved.categories.length ? saved.categories : S.data.categories));
    cats.forEach((c) => (c._old = true));
    page(main, "Sections", "Add, remove, rename and reorder the sections in the menu. Highlighted sections get a coloured button and a block under the main story.",
      h("div", { class: "note" }, "Removing a section takes it out of the menu and the AI newsroom stops filing to it. Stories already in it stay online."),
      listEditor(cats, (c) => c.en || "New section", (c) => h("div", {},
        h("div", { class: "grid4" }, field("Name", text(c, "en")), field("Arabic name", text(c, "ar", { dir: "rtl" })), field("Web address", c._old ? h("input", { type: "text", value: "/" + c.slug + "/", disabled: true }) : text(c, "slug"), c._old ? "Fixed, so links keep working." : "Lower-case letters. Leave empty to use the name."), field("Colour", h("input", { type: "text", value: c.color || "", placeholder: "#1d4ed8", oninput: (e) => (c.color = e.target.value) }), "Optional.")),
        check(c, "featured", "Highlight on the home page"),
        h("div", { class: "grid2" }, field("Short description", text(c, "blurb")), field("Arabic description", text(c, "blurbAr", { dir: "rtl" }))),
        field("Brief for the AI newsroom", area(c, "editorial", 2), "What this section covers and how to write for it.")),
        () => ({ slug: "", en: "", ar: "", featured: false })),
      h("div", { class: "row", style: "margin-top:16px" }, h("button", { class: "btn primary", onclick: (e) => {
        const out = cats.map((c) => { const o = Object.assign({}, c); delete o._old; o.slug = c._old ? c.slug : slugify(c.slug || c.en); o.ar = o.ar || o.en; if (!/^#[0-9a-fA-F]{6}$/.test(o.color || "")) delete o.color; for (const k of ["blurb", "blurbAr", "editorial"]) if (!o[k]) delete o[k]; return o; });
        if (out.some((c) => !c.en || !c.slug)) return toast("Every section needs a name.", "err");
        if (new Set(out.map((c) => c.slug)).size !== out.length) return toast("Two sections have the same web address.", "err");
        if (out.some((c) => ["ar", "news", "admin", "brief", "og", "images", "brand", "magazines", "2026"].includes(c.slug))) return toast("That web address is used by another part of the site. Choose a different name.", "err");
        if (!out.length) return toast("Keep at least one section.", "err");
        save(e.target, "Update sections", [jsonFile("content/admin/sections.json", { categories: out })], () => { S.data.categories = out; go("sections"); });
      } }, "Save")));
  };

  VIEWS.magazines = async (main) => {
    const d = await readJSON("content/admin/magazines.json", { publications: [] });
    page(main, "Magazines and journals", "Publications listed on the Business section and at /magazines/. Each can link to an online edition and list its issues.",
      listEditor(d.publications, (p) => p.title || "New publication", (p) => h("div", {},
        h("div", { class: "grid2" }, field("Title", text(p, "title")), field("Publisher", text(p, "publisher"))), field("Description", area(p, "description", 2)),
        h("div", { class: "grid2" }, field("Link to the latest issue", text(p, "url"), "A web page or PDF, starting with https://"), field("Cover", imagePicker(p, "cover", 600, 800, "cover"))),
        h("b", {}, "Issues"), listEditor(p.issues, (i) => i.title || "New issue", (i) => h("div", { class: "grid3" }, field("Title", text(i, "title")), field("Date", h("input", { type: "date", value: i.date || "", oninput: (e) => (i.date = e.target.value) })), field("Link", text(i, "url"))), () => ({ title: "", date: "", url: "" }))),
        () => ({ slug: "", title: "", publisher: "", description: "", url: "", issues: [] })),
      h("div", { class: "row", style: "margin-top:16px" }, h("button", { class: "btn primary", onclick: (e) => {
        if (d.publications.some((p) => !p.title)) return toast("Every publication needs a title.", "err");
        if (d.publications.some((p) => (p.url && !/^https:\/\//.test(p.url)) || p.issues.some((i) => i.url && !/^https:\/\//.test(i.url)))) return toast("Links must start with https://", "err");
        d.publications.forEach((p) => { p.slug = p.slug || slugify(p.title); p.issues = p.issues.filter((i) => i.title && i.url); });
        const files = collectUploads(d.publications, "cover", "magazine");
        save(e.target, "Update magazines", files.concat([jsonFile("content/admin/magazines.json", d)]), () => go("magazines"));
      } }, "Save")));
  };

  VIEWS.ads = async (main) => {
    const d = await readJSON("content/admin/ads.json", { enquiryFormAction: "", sponsors: [] });
    page(main, "Advertisers", "Book sponsors into the top slot of the site, and set where enquiries from advertisers and publishers are sent.",
      h("h2", {}, "Sponsor bookings"),
      h("p", { class: "hint" }, "The sponsor whose dates include today shows as \"Sponsored by\" at the top of the home and section pages. It changes at the next site rebuild after the start date."),
      listEditor(d.sponsors, (s) => (s.name || "New sponsor") + (s.from ? " · " + s.from + " to " + (s.to || "open") : ""), (s) => h("div", {},
        h("div", { class: "grid2" }, field("Sponsor name", text(s, "name")), field("Link", text(s, "url"), "Starting with https://")), field("Message", text(s, "text", { maxlength: 120 })),
        h("div", { class: "grid2" }, field("First day", h("input", { type: "date", value: s.from || "", oninput: (e) => (s.from = e.target.value) })), field("Last day", h("input", { type: "date", value: s.to || "", oninput: (e) => (s.to = e.target.value) })))),
        () => ({ name: "", url: "", text: "", from: "", to: "" })),
      h("h2", {}, "Enquiries from advertisers and publishers"),
      h("div", { class: "panel" },
        h("p", { class: "hint" }, "This site has no private database, and everything saved here is stored in a public repository, so messages and contact details must not be kept in this panel. Connect a form service (for example Formspree, Web3Forms or Getform): it gives you a private inbox, and an enquiry form appears on the Advertise and Submit pages."),
        field("Form address from your form service", text(d, "enquiryFormAction"), "Starts with https://. Leave empty to show email addresses only.")),
      h("div", { class: "row" }, h("button", { class: "btn primary", onclick: (e) => {
        if (d.enquiryFormAction && !/^https:\/\//.test(d.enquiryFormAction.trim())) return toast("The form address must start with https://", "err");
        if (d.sponsors.some((s) => !s.name || !/^https:\/\//.test(s.url || ""))) return toast("Every sponsor needs a name and a link starting with https://", "err");
        d.enquiryFormAction = d.enquiryFormAction.trim();
        save(e.target, "Update advertisers", [jsonFile("content/admin/ads.json", d)], () => go("ads"));
      } }, "Save")));
  };

  VIEWS.help = (main) => page(main, "Help", "How this panel works.",
    h("div", { class: "panel" },
      h("p", {}, h("b", {}, "Saving. "), "Every save is recorded in the site's GitHub repository under your name, and the site rebuilds itself. Changes are live in about 2 minutes. Nothing is lost: every earlier version can be restored from the repository's history."),
      h("p", {}, h("b", {}, "Everything saved here is public. "), "The repository is public. Held drafts cannot be saved here. Keep unpublished material in the private local preview; older held records may remain in repository history."),
      h("p", {}, h("b", {}, "Editors. "), "Each editor needs their own GitHub account with write access to the repository and their own access token. Remove a person's access in the repository settings on GitHub."),
      h("p", {}, h("b", {}, "The AI newsroom. "), "Stories an editor has saved are marked \"editor\" and are never rewritten by the AI. Rejected drafts are not committed to the public repository. The private local preview retains review drafts on disk."),
      h("p", {}, h("b", {}, "Photos. "), "Only upload photos you own or have written permission to use, and always fill in the credit.")));

  // ---------- boot ----------
  const kept = localStorage.getItem("voom-admin-token");
  if (kept) { S.token = kept; start().catch((e) => { S.token = ""; loginView(e.status === 401 ? "Your saved access token no longer works. Sign in with a new one." : "Could not sign in: " + e.message); }); }
  else loginView();
})();
