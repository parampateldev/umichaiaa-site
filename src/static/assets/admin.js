// Michigan AIAA admin: visitor numbers, direct editing of the website, change log with rollback, and access.
(function () {
  var A = window.AIAA, el = A.el;
  var OWNER = "parampat@umich.edu";
  var ROOT = "projects/" + A.PROJECT + "/databases/(default)/documents";
  var API = "https://firestore.googleapis.com/v1/" + ROOT;
  var $ = function (s) { return document.querySelector(s); };
  var user = null, claims = {}, owner = false, base = null, edits = {}, draft = null, dirty = false, tab = "stats";
  var days = 7, docs = null;
  firebase.initializeApp({ apiKey: A.KEY, authDomain: "umichaiaa.web.app", projectId: A.PROJECT });
  var auth = firebase.auth();

  // ---------- database helpers ----------
  function call(url, opts) {
    return user.getIdToken().then(function (t) {
      opts = opts || {}; opts.cache = "no-store"; opts.headers = { Authorization: "Bearer " + t, "Content-Type": "application/json" };
      return fetch(url, opts);
    });
  }
  function ok(r) { if (!r.ok) { var e = new Error(r.status === 403 ? "You don't have permission to do that." : r.status === 409 || r.status === 400 ? "Someone else saved at the same time. Reload and try again." : "Something went wrong. Try again."); e.status = r.status; throw e; } return r.json(); }
  function str(v) { return { stringValue: String(v) }; }
  function val(f) { if (!f) return ""; if ("stringValue" in f) return f.stringValue; if ("booleanValue" in f) return f.booleanValue; if ("integerValue" in f) return +f.integerValue; if ("timestampValue" in f) return f.timestampValue; return ""; }
  function plain(d) { var o = { id: d.name.split("/").pop() }; Object.keys(d.fields || {}).forEach(function (k) { o[k] = val(d.fields[k]); }); return o; }
  function newId(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function logWrite(id, where, summary, before, after) {
    return { update: { name: ROOT + "/aiaa_history/" + id, fields: { email: str(user.email), name: str(claims.name || ""), where: str(where), summary: str(summary.slice(0, 5500)), before: str(before), after: str(after) } },
      updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }], currentDocument: { exists: false } };
  }
  function commit(writes) { return call(API + ":commit", { method: "POST", body: JSON.stringify({ writes: writes }) }).then(ok); }
  // Every content change is saved together with its log entry; the database refuses one without the other.
  function saveSite(beforeRaw, next, where, summary) {
    var rev = newId("h_"), raw = JSON.stringify(next);
    return commit([logWrite(rev, where, summary, beforeRaw, raw), { update: { name: ROOT + "/aiaa_content/site", fields: { json: str(raw), rev: str(rev), updatedAt: { timestampValue: new Date().toISOString() } } } }]).then(function () { edits = next; });
  }

  // ---------- sign in ----------
  function msg(t) { var m = $("#login-msg"); m.textContent = t || ""; m.className = "msg err"; }
  function showLogin(t) { $("#app").hidden = true; $("#login").hidden = false; msg(t); }
  $("#google").addEventListener("click", function () {
    msg("");
    var provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    auth.signInWithPopup(provider).catch(function (er) {
      if (er.code === "auth/popup-closed-by-user" || er.code === "auth/cancelled-popup-request") return;
      msg(er.code === "auth/popup-blocked" ? "Your browser blocked the sign-in window. Allow pop-ups for this site and try again." : "Couldn't sign in with Google. Please try again.");
    });
  });
  $("#logout").addEventListener("click", function () {
    (dirty ? ask("Unsaved changes", "Sign out without saving your changes?", "Sign out", true) : Promise.resolve(true)).then(function (yes) { if (yes) { dirty = false; clearLogCache(); auth.signOut(); } });
  });

  function checkAccess() {
    var email = user.email.toLowerCase();
    if (email === OWNER) return Promise.resolve(true);
    return call(API + "/aiaa_admins/" + encodeURIComponent(email)).then(function (r) {
      if (!r.ok) return false;
      return r.json().then(function (d) {
        var active = plain(d).active === true;
        // remember the person's name so the access list can show it
        if (active) call(API + "/aiaa_admins/" + encodeURIComponent(email) + "?updateMask.fieldPaths=name&updateMask.fieldPaths=lastSeen", { method: "PATCH", body: JSON.stringify({ fields: { name: str(claims.name || ""), lastSeen: { timestampValue: new Date().toISOString() } } }) });
        return active;
      });
    });
  }
  auth.onAuthStateChanged(function (u) {
    if (!u) { user = null; showLogin($("#login-msg").textContent); return; }
    user = u;
    if (!u.emailVerified) { auth.signOut(); return showLogin("That email isn't verified."); }
    u.getIdTokenResult().then(function (r) { claims = r.claims || {}; return checkAccess(); }).then(function (allowed) {
      if (!allowed) { showLogin(u.email + " isn't on the admin list. Ask the owner (" + OWNER + ") to add it."); return auth.signOut(); }
      owner = u.email.toLowerCase() === OWNER;
      $("#login").hidden = true; $("#app").hidden = false;
      $("#who").textContent = "Signed in as " + (claims.name ? claims.name + " (" + u.email + ")" : u.email) + (owner ? " \u00b7 Owner" : "");
      open(savedTab());
    }).catch(function () { showLogin("Couldn't check your access. Try again."); });
  });

  // ---------- what can be edited ----------
  var MARKUP = "Leave a blank line between paragraphs. Bold: **words**. Link: [words](https://...).";
  var VPHINT = MARKUP + " {{VP_MEMBERSHIP}} shows the current VP of Membership.";
  function F(k, label, type, extra) { var f = { k: k, label: label, type: type || "text" }; Object.keys(extra || {}).forEach(function (x) { f[x] = extra[x]; }); return f; }
  var OFFICER = [F("photo", "Photo", "photo"), F("name", "Name"), F("role", "Position", "text", { hint: "Committee chairs: Professional Development Chair, Outreach Chair, Public Policy Chair or Social Chair" }), F("email", "Email"), F("year", "Grade"), F("major", "Major"), F("minor", "Minor"), F("bio", "Extra text", "area")];
  var MEMBER = [F("image", "Photo", "photo"), F("title", "Title"), F("subtitle", "Subtitle"), F("body", "Text", "area"), F("imageAlt", "Photo description (for screen readers)")];
  var ENTRY = [F("when", "Year or date"), F("title", "Title"), F("text", "What happened", "area", { hint: MARKUP })];
  var SHOT = [F("photo", "Photo", "photo", { size: 1400 }), F("alt", "Description (for screen readers)")];
  function banner(k) { return F(k, "Big photo at the top of the page", "photo", { size: 1900, wide: true }); }

  var TABS = {
    home: { title: "Home page", view: "/", cards: [
      { title: "Top of the page", path: ["home"], fields: [banner("heroImage"), F("heroTagline", "Tagline over the big photo", "text", { wide: true }), F("joinLabel", "Join button words")] },
      { title: "What we are about", path: ["home"], fields: [F("aboutHeading", "Heading", "text", { wide: true }), F("aboutIntro", "Text", "area", { hint: MARKUP, rows: 8 })] },
      { title: "What members do", path: ["home"], fields: [F("memberHeading", "Heading"), F("memberIntro", "Intro", "area"), F("memberCards", "Cards", "list", { item: MEMBER, name: "title", add: "Add card" })] },
      { title: "Join box", path: ["home"], fields: [F("joinHeading", "Heading"), F("joinSubheading", "Subheading"), F("joinText", "Text", "area", { hint: VPHINT, rows: 5 })] },
      { title: "Follow us box", path: ["home"], fields: [F("followHeading", "Heading"), F("followText", "Text", "area")] } ] },
    committees: { title: "Committees", view: "/committees", cards: function (d) {
      return [{ title: "Committees overview page", path: ["committeesPage"], fields: [banner("banner"), F("heading", "Heading", "text", { wide: true }), F("intro", "Intro", "area")] }].concat(Object.keys(d.committees).map(function (id) {
        var who = A.contactFor(d, id);
        return { title: d.committees[id].name, path: ["committees", id], note: "Contact shown: " + who.name + " (" + who.email + "). Change it under About Us, in the officers list.",
          fields: [F("name", "Committee name"), F("short", "Short name in the menu"), F("body", "Description", "area", { rows: 5 }), F("photo", "Photo", "photo", { size: 1400 }), F("photoAlt", "Photo description (for screen readers)"), banner("banner")] };
      })); } },
    about: { title: "About Us", view: "/officers", cards: [
      { title: "Top of the page", path: ["about"], fields: [banner("heroImage"), F("intro", "Intro text", "area", { hint: MARKUP, rows: 7 })] },
      { title: "Member spotlight", path: ["about"], fields: [F("spotlightHeading", "Section heading", "text", { wide: true }), F("spotlightPhoto", "Photo (empty box if none)", "photo"), F("spotlightName", "Name or headline"), F("spotlightDate", "Date"), F("spotlightText", "Text", "area", { hint: "One paragraph per line." })] },
      { title: "Officers", path: ["about"], fields: [F("officersHeading", "Section heading", "text", { wide: true }), F("officers", "Officers", "list", { item: OFFICER, name: "name", sub: "role", add: "Add officer" })] } ] },
    events: { title: "Events", view: "/events", cards: [
      { title: "Page", path: ["events"], fields: [banner("heroImage"), F("socialHeading", "Social feed heading"), F("calendarHeading", "Calendar heading")] },
      { title: "Google embeds", path: ["events"], fields: [F("calendarEmail", "Calendar ID", "text", { wide: true, hint: "The calendar must be public to show." }), F("sheetUrl", "Published sheet link", "text", { wide: true, hint: "Must start with https://docs.google.com/" })] } ] },
    contact: { title: "Contact and links", view: "/contact", cards: [
      { title: "Contact page", path: ["contact"], fields: [banner("heroImage"), F("heading", "Heading", "text", { wide: true }), F("body", "Text", "area", { hint: VPHINT, rows: 7 })] },
      { title: "Links", path: ["site"], fields: [F("email", "Club email (footer)"), F("joinLink", "Join AIAA button link"), F("facebookUrl", "Facebook page"), F("instagramUrl", "Instagram"), F("xUrl", "X (Twitter)")] },
      { title: "Footer", path: ["site"], fields: [F("footerName", "Name after the copyright sign", "text", { wide: true }), F("footerLegal", "Small print", "area")] } ] },
    gallery: { title: "Photo gallery", view: "/#gallery", cards: [ { title: "Gallery at the bottom of every page", path: ["gallery"], fields: [F("heading", "Heading", "text", { wide: true }), F("photos", "Photos", "list", { item: SHOT, name: "alt", thumb: "photo", add: "Add photo" })] } ] },
    history: { title: "History page", view: "/history", cards: [ { title: "History", path: ["history"], fields: [banner("heroImage"), F("heading", "Heading", "text", { wide: true }), F("entries", "Timeline entries", "list", { item: ENTRY, name: "title", sub: "when", add: "Add entry" })] } ] }
  };
  function cardsOf(name, d) { var c = TABS[name].cards; return typeof c === "function" ? c(d) : c; }
  function at(o, path) { return path.reduce(function (x, k) { return x[k]; }, o); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  // ---------- describing a change ----------
  function quote(v) { v = String(v || "").replace(/\s+/g, " ").trim(); return v ? "\u201c" + (v.length > 70 ? v.slice(0, 70) + "\u2026" : v) + "\u201d" : "(empty)"; }
  function describe(oldEdits, newEdits) {
    var a = A.merge(base, oldEdits), b = A.merge(base, newEdits), lines = [], places = [];
    Object.keys(TABS).forEach(function (name) {
      cardsOf(name, b).forEach(function (card) {
        var x = at(a, card.path), y = at(b, card.path);
        card.fields.forEach(function (f) {
          if (same(x[f.k], y[f.k])) return;
          var where = TABS[name].title, head = card.title + " \u203a " + f.label + ": ";
          if (places.indexOf(where) < 0) places.push(where);
          if (f.type === "photo") return lines.push(head + (!x[f.k] ? "photo added" : !y[f.k] ? "photo removed" : "photo replaced"));
          if (f.type !== "list") return lines.push(head + quote(x[f.k]) + " \u2192 " + quote(y[f.k]));
          var key = f.thumb || f.name, label = function (it) { return (f.thumb ? it[f.name] || "photo" : it[f.name]) || "untitled"; };
          var before = {}, after = {}, n = 0;
          (x[f.k] || []).forEach(function (it) { before[it[key]] = it; });
          (y[f.k] || []).forEach(function (it) { after[it[key]] = it; });
          Object.keys(after).forEach(function (k) {
            if (!before[k]) { n++; return lines.push(head + "added " + quote(label(after[k]))); }
            var changed = f.item.filter(function (g) { return !same(before[k][g.k], after[k][g.k]); });
            if (changed.length) { n++; lines.push(head + quote(label(after[k])) + " changed " + changed.map(function (g) { return g.type === "photo" ? "photo" : g.label.toLowerCase() + " (" + quote(before[k][g.k]) + " \u2192 " + quote(after[k][g.k]) + ")"; }).join(", ")); }
          });
          Object.keys(before).forEach(function (k) { if (!after[k]) { n++; lines.push(head + "removed " + quote(label(before[k]))); } });
          if (!n) lines.push(head + "order changed");
        });
      });
    });
    return { where: places.join(", ") || "Website", summary: lines.join("\n") };
  }

  // ---------- on-page dialogs (instead of the browser's own pop-ups) ----------
  function dialog(title, text, yes, no, danger) {
    return new Promise(function (done) {
      var okBtn = el("button", { type: "button", "class": danger ? "pill solid-danger" : "pill", text: yes });
      var noBtn = no ? el("button", { type: "button", "class": "pill quiet", text: no }) : null;
      var box = el("dialog", { "class": "modal", "aria-labelledby": "modal-title" }, [el("h3", { id: "modal-title", text: title }), el("p", { text: text }), el("div", { "class": "modal-actions" }, [noBtn, okBtn])]);
      function close(v) { box.close(); box.remove(); done(v); }
      okBtn.addEventListener("click", function () { close(true); });
      if (noBtn) noBtn.addEventListener("click", function () { close(false); });
      box.addEventListener("cancel", function (e) { e.preventDefault(); close(false); });
      box.addEventListener("click", function (e) { if (e.target === box) close(false); });
      document.body.appendChild(box); box.showModal();
      (danger && noBtn ? noBtn : okBtn).focus();
    });
  }
  function ask(title, text, yes, danger) { return dialog(title, text, yes, "Cancel", danger); }
  function tell(title, text) { return dialog(title, text, "OK"); }

  // ---------- editor ----------
  function say(t, bad) { var m = $("#save-msg"); m.textContent = t || ""; m.className = "msg " + (bad ? "err" : "ok"); }
  function changed() { dirty = true; say(""); }
  function button(text, fn, cls) { var b = el("button", { type: "button", "class": cls || "pill quiet", text: text }); b.addEventListener("click", fn); return b; }

  // Photos are resized in the browser (which also drops camera location data) and never overwritten.
  function upload(file, size) {
    return new Promise(function (done, no) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, size / Math.max(img.width, img.height)), c = document.createElement("canvas"), q = 0.84, data;
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        do { data = c.toDataURL("image/jpeg", q); q -= 0.08; } while (data.length > 950000 && q > 0.4);
        URL.revokeObjectURL(url);
        if (data.length > 990000) no(new Error("That photo is too large. Try a smaller one.")); else done(data);
      };
      img.onerror = function () { no(new Error("That file isn't a photo this browser can read. Try a JPG or PNG.")); };
      img.src = url;
    }).then(function (data) {
      var id = newId("img_");
      return call(A.DOCS + id, { method: "PATCH", body: JSON.stringify({ fields: { data: str(data) } }) }).then(ok).then(function () { return "fsimg:" + id; });
    });
  }
  function photoField(f, obj) {
    var img = el("img", { alt: "" }), box = el("div", { "class": "photo" + (f.size > 1500 ? " banner-photo" : "") }, [img]);
    function paint() { box.classList.toggle("empty", !obj[f.k]); img.removeAttribute("src"); A.setPhoto(img, obj[f.k]); }
    var pick = el("input", { type: "file", accept: "image/*" });
    pick.addEventListener("change", function () {
      if (!pick.files[0]) return; say("Uploading photo...");
      upload(pick.files[0], f.size || 900).then(function (ref) { obj[f.k] = ref; paint(); changed(); say("Photo ready. Press Save changes."); }).catch(function (e) { say(e.message, true); });
    });
    paint();
    return el("div", { "class": "field photo-field" }, [el("span", { text: f.label }), box, el("label", { "class": "pill quiet" }, ["Choose photo", pick]), button("Remove", function () { obj[f.k] = ""; paint(); changed(); })]);
  }
  function listField(f, obj) {
    var wrap = el("div", { "class": "field wide" }, [el("span", { text: f.label })]), items = obj[f.k] = obj[f.k] || [];
    function redraw(openIndex) {
      while (wrap.childNodes.length > 1) wrap.removeChild(wrap.lastChild);
      items.forEach(function (it, i) {
        function move(to) { if (to < 0 || to >= items.length) return; items.splice(to, 0, items.splice(i, 1)[0]); changed(); redraw(to); }
        var title = el("strong", { text: it[f.name] || "New item" }), thumb = null;
        if (f.thumb) { thumb = el("img", { "class": "thumb", alt: "" }); A.setPhoto(thumb, it[f.thumb]); }
        var fields = el("div", { "class": "fields" }, f.item.map(function (g) { return field(g, it); }));
        fields.addEventListener("input", function () { title.textContent = it[f.name] || "New item"; });
        var d = el("details", { "class": "item" }, [el("summary", {}, [thumb, title, f.sub ? el("span", { text: it[f.sub] || "" }) : null]), fields,
          el("div", { "class": "row-actions" }, [button("Move up", function () { move(i - 1); }), button("Move down", function () { move(i + 1); }),
            button("Remove", function () { ask("Remove item", "Remove " + (it[f.name] || "this item") + "? It leaves the site once you press Save changes.", "Remove", true).then(function (yes) { if (yes) { items.splice(i, 1); changed(); redraw(); } }); }, "pill danger")])]);
        if (i === openIndex) d.open = true;
        wrap.appendChild(d);
      });
      wrap.appendChild(button("+ " + f.add, function () { var blank = {}; f.item.forEach(function (g) { blank[g.k] = ""; }); items.push(blank); changed(); redraw(items.length - 1); }, "pill"));
    }
    redraw();
    return wrap;
  }
  function field(f, obj) {
    if (f.type === "photo") return photoField(f, obj);
    if (f.type === "list") return listField(f, obj);
    var area = f.type === "area";
    var input = el(area ? "textarea" : "input", area ? { rows: f.rows || 4 } : { type: "text" });
    input.value = obj[f.k] || "";
    input.addEventListener("input", function () { obj[f.k] = input.value; changed(); });
    return el("label", { "class": "field" + (f.wide || area ? " wide" : "") }, [el("span", { text: f.label }), input, f.hint ? el("small", { text: f.hint }) : null]);
  }
  function build() {
    var form = $("#form"); form.textContent = "";
    cardsOf(tab, draft).forEach(function (card) {
      var obj = at(draft, card.path);
      form.appendChild(el("div", { "class": "card" }, [el("h3", { text: card.title }), el("div", { "class": "fields" }, card.fields.map(function (f) { return field(f, obj); }).concat(card.note ? [el("p", { "class": "note wide", text: card.note })] : []))]));
    });
  }
  function fresh() { return Promise.all([A.readBase(), A.readRaw()]).then(function (r) { base = r[0]; edits = JSON.parse(r[1]); draft = A.merge(base, edits); }); }

  function link(v) { return /^https:\/\//.test(v) || /^\/(?!\/)/.test(v); }
  function check() {
    if (tab === "contact") {
      if (!/^[^@\s]+@[^@\s]+\.[a-z]+$/i.test(draft.site.email)) return "Enter a valid club email.";
      if (["joinLink", "facebookUrl", "instagramUrl", "xUrl"].some(function (k) { return !link(draft.site[k]); })) return "Links must start with https://";
    }
    if (tab === "events" && !/^https:\/\/docs\.google\.com\//.test(draft.events.sheetUrl)) return "The sheet link must start with https://docs.google.com/";
    if (tab === "about" && draft.about.officers.some(function (o) { return !o.name.trim(); })) return "Every officer needs a name.";
    if (tab === "gallery" && draft.gallery.photos.some(function (g) { return !g.photo; })) return "Every gallery item needs a photo (or remove it).";
    return "";
  }
  // The sections this tab edits, keeping only what differs from the original.
  function apply(latest) {
    cardsOf(tab, draft).forEach(function (card) {
      var sec = card.path[0], id = card.path[1];
      card.fields.forEach(function (f) {
        var mine = at(draft, card.path)[f.k], orig = at(base, card.path)[f.k];
        latest[sec] = latest[sec] || {};
        var target = id ? (latest[sec][id] = latest[sec][id] || {}) : latest[sec];
        if (same(mine, orig)) delete target[f.k]; else target[f.k] = copy(mine);
      });
    });
    return prune(latest);
  }
  function prune(e) {
    if (e.committees) Object.keys(e.committees).forEach(function (id) { if (!Object.keys(e.committees[id]).length) delete e.committees[id]; });
    Object.keys(e).forEach(function (s) { if (!Object.keys(e[s]).length) delete e[s]; });
    return e;
  }
  function change(make, doneText) {
    $("#save").disabled = true; say("Saving...");
    return A.readRaw().then(function (raw) {
      var before = JSON.parse(raw), next = make(copy(before)), d = describe(before, next);
      if (!d.summary) { edits = before; say("Nothing to change."); return false; }
      return saveSite(raw, next, d.where, d.summary).then(function () { dirty = false; say(doneText); return true; });
    }).then(function (x) { $("#save").disabled = false; return x; }, function (e) { $("#save").disabled = false; say(e.message, true); throw e; });
  }
  $("#save").addEventListener("click", function () {
    var problem = check(); if (problem) return say(problem, true);
    A.readRaw().then(function (raw) {
      var before = JSON.parse(raw), d = describe(before, apply(copy(before)));
      if (!d.summary) return say("Nothing to change.");
      return ask("Publish changes", d.summary, "Publish").then(function (yes) { if (yes) return change(apply, "Saved. It's live on the site now."); });
    }).catch(function (e) { say(e.message, true); });
  });
  $("#revert").addEventListener("click", function () {
    ask("Restore original", "Undo all edits made on this tab and go back to the original content? You can bring them back from the change log.", "Restore", true).then(function (yes) {
      if (!yes) return;
      return change(function (latest) { draft = copy(base); return apply(latest); }, "Original content restored.").then(function () { draft = A.merge(base, edits); build(); });
    }).catch(function () {});
  });
  $("#form").addEventListener("submit", function (e) { e.preventDefault(); });
  window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

  // ---------- change log ----------
  function when(t) { return new Date(t).toLocaleString("en-US", { timeZone: "America/Detroit", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); }
  // The full log is kept forever; it is shown one week (Sunday to Saturday, Ann Arbor time) at a time.
  var weekOf = null;
  function annArborDay(d) { return d.toLocaleDateString("en-CA", { timeZone: "America/Detroit" }); }
  function addDays(day, n) { return new Date(Date.parse(day + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
  function sunday(date) { var day = annArborDay(date); return addDays(day, -new Date(day + "T12:00:00Z").getUTCDay()); }
  // the moment that day begins in Ann Arbor (05:00 UTC in winter, 04:00 in summer)
  function midnight(day) { var t = new Date(day + "T05:00:00Z"); if (+t.toLocaleString("en-US", { timeZone: "America/Detroit", hour: "numeric", hourCycle: "h23" }) !== 0) t = new Date(t - 36e5); return t.toISOString(); }
  function query(filters, direction, limit) {
    var q = { from: [{ collectionId: "aiaa_history" }], orderBy: [{ field: { fieldPath: "at" }, direction: direction }] };
    var list = filters.map(function (f) { return { fieldFilter: { field: { fieldPath: "at" }, op: f[0], value: { timestampValue: f[1] } } }; });
    if (list.length) q.where = list.length === 1 ? list[0] : { compositeFilter: { op: "AND", filters: list } };
    if (limit) q.limit = limit;
    return call(API + ":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery: q }) }).then(ok).then(function (r) { return r.filter(function (x) { return x.document; }).map(function (x) { return plain(x.document); }); });
  }
  // Finished weeks never change (entries cannot be edited or deleted), so they are cached for this browser tab.
  function weekEntries(start) {
    var key = "aiaa_log_" + start, past = start < sunday(new Date());
    if (past) try { var hit = sessionStorage.getItem(key); if (hit) return Promise.resolve(JSON.parse(hit)); } catch (e) {}
    return query([["GREATER_THAN_OR_EQUAL", midnight(start)], ["LESS_THAN", midnight(addDays(start, 7))]], "DESCENDING").then(function (rows) {
      if (past) try { sessionStorage.setItem(key, JSON.stringify(rows)); } catch (e) {}
      return rows;
    });
  }
  function clearLogCache() { try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf("aiaa_log_") === 0) sessionStorage.removeItem(k); }); } catch (e) {} }
  function loadLog(start) {
    var box = $("#log"), now = sunday(new Date());
    weekOf = typeof start === "string" ? start : now;
    var week = weekOf; box.textContent = "Loading...";
    Promise.all([A.readBase(), weekEntries(week),
      query([["LESS_THAN", midnight(week)]], "DESCENDING", 1),
      week < now ? query([["GREATER_THAN_OR_EQUAL", midnight(addDays(week, 7))]], "ASCENDING", 1) : Promise.resolve([])]).then(function (r) {
      if (week !== weekOf) return;
      base = r[0]; var rows = r[1], older = r[2][0], newer = r[3][0];
      box.textContent = "";
      var prev = button("\u2190 Older", function () { loadLog(sunday(new Date(older.at))); }), next = button("Newer \u2192", function () { loadLog(newer ? sunday(new Date(newer.at)) : now); });
      prev.disabled = !older; next.disabled = week >= now;
      var range = fmt(week, { month: "short", day: "numeric" }) + " to " + fmt(addDays(week, 6), { month: "short", day: "numeric", year: "numeric" });
      box.appendChild(el("div", { "class": "weekbar" }, [prev, el("div", {}, [el("strong", { text: range }), el("span", { text: (week === now ? "This week \u00b7 " : "") + rows.length + (rows.length === 1 ? " change" : " changes") })]), next]));
      var tools = [week !== now ? button("Back to this week", function () { loadLog(now); }) : null, owner ? button("Reset whole site to original", function () { restore(function () { return {}; }, "Reset the whole site to its original content? You can bring edits back from the change log.", "Reset whole site", "Reset site"); }, "pill danger") : null];
      if (tools[0] || tools[1]) box.appendChild(el("div", { "class": "logtools" }, tools));
      if (!rows.length) box.appendChild(el("div", { "class": "card center" }, [el("p", { text: week === now ? "No changes yet this week." + (older ? " Press Older to see earlier weeks." : "") : "No changes in this week." })]));
      rows.forEach(function (h) { box.appendChild(entry(h)); });
      box.appendChild(el("p", { "class": "note center", text: "Every change made on this page is kept. Edits made in Sanity are not listed." }));
    }).catch(function (e) { box.textContent = e.message || "Couldn't load the change log."; });
  }
  function entry(h) {
    var access = h.where === "Admin access";
    var who = el("div", { "class": "who" }, [el("b", { text: (h.name || h.email || "?").charAt(0).toUpperCase() }), el("div", {}, [el("strong", { text: h.name || "(no name)" }), el("span", { text: h.email })]), el("time", { text: when(h.at) })]);
    var actions = access ? null : el("div", { "class": "row-actions" }, [
      button("Undo this change", function () { restore(function (now) { var was = JSON.parse(h.before), is = JSON.parse(h.after); Object.keys(Object.assign({}, was, is)).forEach(function (s) { if (same(was[s], is[s])) return; var keys = Object.assign({}, was[s], is[s]); now[s] = now[s] || {}; Object.keys(keys).forEach(function (k) { if (same((was[s] || {})[k], (is[s] || {})[k])) return; if (was[s] && k in was[s]) now[s][k] = was[s][k]; else delete now[s][k]; }); }); return prune(now); }, "Undo this change? Later changes to other items are kept.", "Undo change", "Undo"); }),
      button("Restore site to this version", function () { restore(function () { return JSON.parse(h.after); }, "Put the whole site back to how it was right after this change?", "Restore version", "Restore"); })]);
    return el("article", { "class": "card entry" }, [who, el("p", { "class": "badge", text: h.where }), el("ul", {}, h.summary.split("\n").map(function (l) { return el("li", { text: l }); })), actions]);
  }
  function restore(make, question, title, yesText) {
    ask(title || "Confirm change", question, yesText || "Confirm", true).then(function (yes) {
      if (!yes) return;
      return A.readRaw().then(function (raw) {
        var before = JSON.parse(raw), next = make(copy(before)), d = describe(before, next);
        if (!d.summary) return tell("Nothing to change", "The site already matches that version.");
        return saveSite(raw, next, d.where, "Rollback\n" + d.summary).then(function () { loadLog(); });
      });
    }).catch(function (e) { tell("That didn't work", e.message); });
  }

  // ---------- access ----------
  function loadAccess() {
    var box = $("#access"); box.textContent = "Loading...";
    call(API + "/aiaa_admins?pageSize=200").then(ok).then(function (j) {
      var listed = {}; (j.documents || []).map(plain).forEach(function (p) { listed[p.id] = p; });
      var people = [{ id: OWNER, role: "Owner" }];
      Object.keys(listed).sort().forEach(function (k) { if (listed[k].active) people.push({ id: k, role: "Admin", name: listed[k].name, note: listed[k].addedBy ? "Added by " + listed[k].addedBy : "", seen: listed[k].lastSeen }); });
      box.textContent = "";
      if (owner) {
        var input = el("input", { type: "email", placeholder: "officer@umich.edu", "aria-label": "Email to add" }), note = el("p", { "class": "msg", role: "status" });
        var form = el("form", { "class": "addrow" }, [input, el("button", { type: "submit", "class": "pill", text: "Add admin" })]);
        form.addEventListener("submit", function (e) {
          e.preventDefault(); var email = input.value.trim().toLowerCase();
          if (!/^[^@\s\/]+@[^@\s\/]+\.[a-z]+$/.test(email)) { note.textContent = "Enter a full email address."; note.className = "msg err"; return; }
          if (email === OWNER || people.some(function (p) { return p.id === email; })) { note.textContent = "That email already has access."; note.className = "msg err"; return; }
          setAccess(email, true).catch(function (er) { note.textContent = er.message; note.className = "msg err"; });
        });
        box.appendChild(el("div", { "class": "card" }, [el("h3", { text: "Add an admin" }), form, note, el("p", { "class": "note", text: "They sign in with Google using this exact email. A umich.edu address works with a U-M Google sign-in." })]));
      } else box.appendChild(el("p", { "class": "note center", text: "Only the owner (" + OWNER + ") can add or remove admins." }));
      box.appendChild(el("div", { "class": "card" }, [el("h3", { text: people.length + " people have access" })].concat(people.map(function (p) {
        return el("div", { "class": "person" }, [el("b", { text: (p.name || p.id).charAt(0).toUpperCase() }),
          el("div", {}, [el("strong", { text: p.name || p.id }), el("span", { text: [p.name ? p.id : "", p.note, p.seen ? "Last signed in " + when(p.seen) : ""].filter(Boolean).join(" \u00b7 ") })]),
          el("em", { "class": p.role === "Owner" ? "tag owner" : "tag", text: p.role }),
          owner && p.role !== "Owner" ? button("Remove", function () { ask("Remove access", "Remove admin access for " + p.id + "?", "Remove", true).then(function (yes) { if (yes) return setAccess(p.id, false); }).catch(function (er) { tell("That didn't work", er.message); }); }, "pill danger") : null]);
      }))));
    }).catch(function (e) { box.textContent = e.message || "Couldn't load the list."; });
  }
  function setAccess(email, active) {
    return commit([logWrite(newId("h_"), "Admin access", (active ? "Gave admin access to " : "Removed admin access for ") + email, "", ""),
      { update: { name: ROOT + "/aiaa_admins/" + email, fields: { active: { booleanValue: active }, addedBy: str(user.email), addedAt: { timestampValue: new Date().toISOString() } } } }]).then(loadAccess);
  }

  // ---------- visitors ----------
  var PAGES = { home: "Home", events: "Events", officers: "About Us", contact: "Contact", history: "History", committees: "Committees", committees_pdc: "Professional Development", committees_outreach: "Outreach", committees_policy: "Public Policy", committees_social: "Social" };
  function loadStats() {
    var all = {};
    function page(token) {
      return call(API + "/aiaa_stats?pageSize=300" + (token ? "&pageToken=" + encodeURIComponent(token) : "")).then(ok).then(function (j) {
        (j.documents || []).forEach(function (d) { var o = plain(d); all[o.id] = o; delete o.id; });
        return j.nextPageToken ? page(j.nextPageToken) : all;
      });
    }
    $("#stats").textContent = "Loading...";
    page().then(function (a) { docs = a; renderStats(); }).catch(function (e) { $("#stats").textContent = e.message; });
  }
  // Calendar days in Ann Arbor, newest last. Noon avoids daylight-saving slips.
  function dayList(n, skip) {
    var today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "America/Detroit" }) + "T12:00:00Z"), out = [];
    for (var i = n - 1 + skip; i >= skip; i--) out.push(new Date(today.getTime() - i * 864e5).toISOString().slice(0, 10));
    return out;
  }
  function fmt(day, o) { o.timeZone = "UTC"; return new Date(day + "T12:00:00Z").toLocaleDateString("en-US", o); }
  function views(o) { return Object.keys(o || {}).reduce(function (s, k) { return k.indexOf("pv_") === 0 ? s + o[k] : s; }, 0); }
  function totals(list) { var t = { views: 0 }; list.forEach(function (d) { var o = docs[d] || {}; t.views += views(o); Object.keys(o).forEach(function (k) { var n = k.replace(/^pv_subteams/, "pv_committees"); t[n] = (t[n] || 0) + o[k]; }); }); return t; }
  function tile(label, value, now, prev, hint) {
    var delta = null;
    if (prev) { var p = Math.round((now - prev) / prev * 100); delta = el("em", { "class": p > 0 ? "up" : p < 0 ? "down" : "", text: (p > 0 ? "\u25b2 " : p < 0 ? "\u25bc " : "") + Math.abs(p) + "% vs. previous " + days + " days" }); }
    else delta = el("em", { text: hint || "No earlier data to compare" });
    return el("div", { "class": "card stat" }, [el("span", { text: label }), el("b", { text: String(value) }), delta]);
  }
  function columns(title, cols, note) {
    var max = Math.max.apply(null, cols.map(function (c) { return c.v; }).concat([1]));
    var plot = el("div", { "class": "cols" + (cols.length > 14 ? " many" : "") }, cols.map(function (c) {
      var bar = el("i"); bar.style.height = (c.v ? Math.max(3, c.v / max * 100) : 0) + "%";
      return el("div", { "class": "col", title: c.full + ": " + c.v + " page views" }, [el("div", { "class": "plot" }, [el("span", { text: String(c.v) }), bar]), el("strong", { text: c.top }), el("small", { text: c.bottom })]);
    }));
    var card = el("div", { "class": "card" }, [el("h3", { text: title }), plot, note ? el("p", { "class": "note", text: note }) : null]);
    setTimeout(function () { plot.scrollLeft = plot.scrollWidth; }, 0);
    return card;
  }
  function bars(title, rows, empty, percent) {
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([1])), sum = rows.reduce(function (s, r) { return s + r[1]; }, 0);
    var body = sum ? rows.map(function (r) { var i = el("i"); i.style.width = (r[1] / max * 100) + "%"; return el("div", { "class": "hbar" }, [el("div", {}, [el("span", { text: r[0] }), el("strong", { text: percent ? Math.round(r[1] / sum * 100) + "%" : String(r[1]) })]), el("div", { "class": "pct" }, [i])]); }) : [el("p", { "class": "note", text: empty || "Nothing recorded in this period yet." })];
    return el("div", { "class": "card" }, [el("h3", { text: title })].concat(body));
  }
  function renderStats() {
    var list = dayList(days, 0), t = totals(list), p = totals(dayList(days, days)), box = $("#stats"); box.textContent = "";
    var busiest = list.reduce(function (best, d) { return views(docs[d]) > views(docs[best]) ? d : best; }, list[list.length - 1]);
    function n(o, k) { return o[k] || 0; }
    box.appendChild(el("div", { "class": "grid four" }, [
      tile("Page views", t.views, t.views, p.views), tile("Visits", n(t, "visits"), n(t, "visits"), n(p, "visits")),
      tile("Join button clicks", n(t, "click_join"), n(t, "click_join"), n(p, "click_join")), tile("Gallery photos opened", n(t, "click_gallery"), n(t, "click_gallery"), n(p, "click_gallery"))]));
    var per = n(t, "visits") ? (t.views / t.visits).toFixed(1) : "0", rate = n(t, "visits") ? Math.round(n(t, "click_join") / t.visits * 100) + "%" : "0%";
    box.appendChild(el("div", { "class": "grid three" }, [
      el("div", { "class": "card stat small" }, [el("span", { text: "Pages per visit" }), el("b", { text: per })]),
      el("div", { "class": "card stat small" }, [el("span", { text: "Join clicks per 100 visits" }), el("b", { text: rate.replace("%", "") })]),
      el("div", { "class": "card stat small" }, [el("span", { text: "Busiest day" }), el("b", { text: views(docs[busiest]) ? fmt(busiest, { month: "short", day: "numeric" }) : "None yet" })])]));
    var cols;
    if (days <= 30) cols = list.map(function (d) { return { v: views(docs[d]), top: fmt(d, { weekday: "short" }), bottom: fmt(d, { month: "numeric", day: "numeric" }), full: fmt(d, { weekday: "long", month: "long", day: "numeric" }) }; });
    else { cols = []; for (var i = list.length; i > 0; i -= 7) { var w = list.slice(Math.max(0, i - 7), i); cols.unshift({ v: w.reduce(function (s, d) { return s + views(docs[d]); }, 0), top: fmt(w[0], { month: "short" }), bottom: fmt(w[0], { month: "numeric", day: "numeric" }), full: "Week from " + fmt(w[0], { month: "long", day: "numeric" }) }); } }
    box.appendChild(columns(days <= 30 ? "Page views per day" : "Page views per week", cols, days === 30 ? "Swipe sideways to see earlier days." : days === 90 ? "Each bar is one week, labelled with its first day." : ""));
    var pages = Object.keys(t).filter(function (k) { return k.indexOf("pv_") === 0; }).map(function (k) { return [PAGES[k.slice(3)] || k.slice(3), t[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var byDay = [0, 0, 0, 0, 0, 0, 0]; list.forEach(function (d) { byDay[new Date(d + "T12:00:00Z").getUTCDay()] += views(docs[d]); });
    box.appendChild(el("div", { "class": "grid two" }, [
      bars("Most visited pages", pages),
      bars("Where visitors came from", [["Typed or unknown", n(t, "src_direct")], ["Search engine", n(t, "src_search")], ["Instagram", n(t, "src_instagram")], ["Facebook", n(t, "src_facebook")], ["LinkedIn", n(t, "src_linkedin")], ["U-M websites", n(t, "src_umich")], ["Other sites", n(t, "src_other")]].sort(function (a, b) { return b[1] - a[1]; }), "Started collecting with this update.", true),
      bars("What people click", [["Join button", n(t, "click_join")], ["Gallery photos", n(t, "click_gallery")], ["Email links", n(t, "click_email")], ["Instagram", n(t, "click_instagram")], ["Facebook", n(t, "click_facebook")], ["X (Twitter)", n(t, "click_x")]]),
      bars("Phone vs. computer", [["Phone", n(t, "dev_mobile")], ["Computer", n(t, "dev_desktop")]], "", true),
      bars("Time of day", [["Morning (6am to noon)", n(t, "t_morning")], ["Afternoon (noon to 6pm)", n(t, "t_afternoon")], ["Evening (6pm to midnight)", n(t, "t_evening")], ["Night (midnight to 6am)", n(t, "t_night")]], "Started collecting with this update.", true),
      bars("Day of the week", ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(function (name, i) { return [name, byDay[i]]; }))]));
  }
  $("#range").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; days = +b.dataset.d;
    [].forEach.call($("#range").children, function (x) { x.classList.toggle("on", x === b); }); if (docs) renderStats(); });

  // ---------- tabs ----------
  // The open tab is kept in the address (/admin/#log), so a refresh stays where you were.
  function savedTab() { var h = location.hash.slice(1); return TABS.hasOwnProperty(h) || h === "log" || h === "access" ? h : "stats"; }
  function open(name) {
    tab = name; dirty = false; say("");
    history.replaceState(null, "", name === "stats" ? location.pathname : "#" + name);
    var current = $('#tabs button[data-tab="' + name + '"]'); if (current) $("#tabs").scrollLeft = current.offsetLeft - $("#tabs").offsetLeft - 16;
    [].forEach.call($("#tabs").children, function (b) { b.classList.toggle("on", b.dataset.tab === name); });
    $("#tab-stats").hidden = name !== "stats"; $("#tab-log").hidden = name !== "log"; $("#tab-access").hidden = name !== "access"; $("#editor").hidden = !TABS[name];
    if (name === "stats") return loadStats();
    if (name === "log") return loadLog();
    if (name === "access") return loadAccess();
    $("#ed-title").textContent = TABS[name].title; $("#view").href = TABS[name].view; $("#form").textContent = "Loading..."; $("#save").disabled = true;
    fresh().then(function () { if (tab !== name) return; build(); $("#save").disabled = false; }).catch(function () { $("#form").textContent = ""; say("Couldn't load the content. Check your connection and try again.", true); });
  }
  window.addEventListener("hashchange", function () {
    if (!user || $("#app").hidden || savedTab() === tab) return;
    if (dirty) { history.replaceState(null, "", "#" + tab); return; }
    open(savedTab());
  });
  $("#tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || b.dataset.tab === tab) return;
    if (!dirty) return open(b.dataset.tab);
    ask("Unsaved changes", "Leave this tab without saving your changes?", "Leave without saving", true).then(function (yes) { if (yes) open(b.dataset.tab); });
  });
})();
