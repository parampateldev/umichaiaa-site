// Michigan AIAA admin: visitor numbers and direct editing of the website.
(function () {
  var A = window.AIAA, el = A.el, KEY = A.KEY, PROJECT = A.PROJECT;
  var ALLOWED = ["theparampatel@gmail.com", "parampat@umich.edu"];
  var $ = function (s) { return document.querySelector(s); };
  var NAMES = { home: "Home", events: "Events", officers: "About Us (officers)", contact: "Contact Us", subteams: "Committees", history: "History",
    committees: "Committees", committees_pdc: "Professional Development", committees_outreach: "Outreach", committees_policy: "Public Policy", committees_social: "Social",
    subteams_pdc: "Professional Development", subteams_outreach: "Outreach", subteams_policy: "Public Policy", subteams_social: "Social" };
  var days = 7, docs = null, user = null, base = null, edits = {}, tab = "stats", draft = null, dirty = false;
  firebase.initializeApp({ apiKey: KEY, authDomain: "umichaiaa.web.app", projectId: PROJECT });
  var auth = firebase.auth();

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
  $("#logout").addEventListener("click", function () { auth.signOut(); });
  $("#range").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; days = +b.dataset.d;
    [].forEach.call($("#range").children, function (x) { x.classList.toggle("on", x === b); }); if (docs) render(); });

  auth.onAuthStateChanged(function (u) {
    if (!u) { user = null; showLogin(); return; }
    var email = (u.email || "").toLowerCase();
    if (ALLOWED.indexOf(email) < 0 || !u.emailVerified) {
      auth.signOut(); showLogin(email + " isn't on the admin list. Sign in with an approved account."); return;
    }
    user = u; start();
  });

  function load() {
    return user.getIdToken().then(function (token) {
      return fetch("https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents/aiaa_stats?pageSize=200", { headers: { Authorization: "Bearer " + token } });
    }).then(function (r) {
      if (r.status === 403) throw new Error("This account isn't on the admin list yet. Ask the site owner to add " + user.email + ".");
      if (!r.ok) throw new Error("Stats aren't available right now. Try again in a minute.");
      return r.json();
    }).then(function (j) {
      docs = {}; (j.documents || []).forEach(function (d) {
        var day = d.name.split("/").pop(), o = {};
        Object.keys(d.fields || {}).forEach(function (k) { o[k] = +(d.fields[k].integerValue || 0); }); docs[day] = o;
      }); render();
    });
  }

  function dayList(n) {
    var out = [], now = new Date();
    for (var i = n - 1; i >= 0; i--) { var d = new Date(now.getTime() - i * 864e5); out.push(d.toLocaleDateString("en-CA", { timeZone: "America/Detroit" })); }
    return out;
  }
  function render() {
    var list = dayList(days), tot = {}, perDay = list.map(function (d) {
      var o = docs[d] || {}, pv = 0;
      Object.keys(o).forEach(function (k) { tot[k] = (tot[k] || 0) + o[k]; if (k.indexOf("pv_") === 0) pv += o[k]; });
      return pv;
    });
    var views = perDay.reduce(function (a, b) { return a + b; }, 0);
    $("#s-views").textContent = views; $("#s-visits").textContent = tot.visits || 0;
    $("#s-join").textContent = tot.click_join || 0; $("#s-gal").textContent = tot.click_gallery || 0;
    // chart
    var W = 720, H = 190, max = Math.max.apply(null, perDay.concat([1])), bw = W / list.length, svg = "<g class='bars'>";
    perDay.forEach(function (v, i) { var h = Math.round((v / max) * (H - 36)); svg += "<rect x='" + (i * bw + bw * .15) + "' y='" + (H - 22 - h) + "' width='" + bw * .7 + "' height='" + h + "' rx='3'><title>" + list[i] + ": " + v + "</title></rect>"; });
    svg += "</g><text class='axis' x='0' y='" + (H - 5) + "'>" + list[0].slice(5) + "</text><text class='axis' x='" + W + "' y='" + (H - 5) + "' text-anchor='end'>" + list[list.length - 1].slice(5) + "</text><text class='axis' x='0' y='12'>peak " + max + "</text>";
    $("#chart").setAttribute("viewBox", "0 0 " + W + " " + H); $("#chart").setAttribute("preserveAspectRatio", "none"); $("#chart").innerHTML = svg;
    // pages
    var rows = Object.keys(tot).filter(function (k) { return k.indexOf("pv_") === 0; }).map(function (k) { return [k.slice(3), tot[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    $("#pages").innerHTML = rows.length ? rows.map(function (r) { return "<tr><td>" + (NAMES[r[0]] || r[0]) + "</td><td class='n'>" + r[1] + "</td></tr>"; }).join("") : "<tr><td>No visits recorded yet.</td></tr>";
    var m = tot.dev_mobile || 0, c = tot.dev_desktop || 0, t = m + c || 1;
    $("#devices").innerHTML = [["Phone", m], ["Computer", c]].map(function (r) { return "<tr><td>" + r[0] + "</td><td class='n'>" + Math.round(r[1] / t * 100) + "%</td></tr><tr><td colspan='2'><div class='pct'><i style='width:" + (r[1] / t * 100) + "%'></i></div></td></tr>"; }).join("");
  }

  function start() {
    $("#login").hidden = true; $("#app").hidden = false; $("#who").textContent = "Signed in as " + user.email;
    load().catch(function (er) { $("#stat-note").textContent = er.message; $("#stat-note").className = "note err"; });
  }

  // ---------- editing ----------
  var TITLES = { home: "Home page", committees: "Committees", about: "About Us", events: "Events", contact: "Contact and links" };
  var VIEW = { home: "/", committees: "/committees", about: "/officers", events: "/events", contact: "/contact" };
  var SECTIONS = { home: ["home"], committees: ["committees"], about: ["about"], events: ["events"], contact: ["contact", "site"] };
  var MARKUP = "Leave a blank line between paragraphs. Bold: **words**. Link: [words](https://...). {{VP_MEMBERSHIP}} shows the current VP of Membership.";

  function say(t, bad) { var m = $("#save-msg"); m.textContent = t || ""; m.className = "msg " + (bad ? "err" : "ok"); }
  function changed() { dirty = true; say(""); }

  function field(label, obj, key, opts) {
    opts = opts || {};
    var input = el(opts.rows ? "textarea" : "input", opts.rows ? { rows: opts.rows } : { type: opts.type || "text" });
    input.value = obj[key] || "";
    input.addEventListener("input", function () { obj[key] = input.value; changed(); });
    return el("label", { "class": "field" + (opts.wide ? " wide" : "") }, [el("span", { text: label }), input, opts.hint ? el("small", { text: opts.hint }) : null]);
  }
  function card(title, kids) { return el("div", { "class": "card" }, [title ? el("h3", { text: title }) : null, el("div", { "class": "fields" }, kids)]); }
  function button(text, fn, cls) { var b = el("button", { type: "button", "class": cls || "pill quiet", text: text }); b.addEventListener("click", fn); return b; }

  function token() { return user.getIdToken(); }
  function write(id, fields) {
    return token().then(function (t) {
      return fetch(A.DOCS + id, { method: "PATCH", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ fields: fields }) });
    }).then(function (r) { if (!r.ok) throw new Error(r.status === 403 ? "This account isn't allowed to save." : "Couldn't save. Try again."); });
  }

  // Resize in the browser (this also drops camera location data), then store.
  function upload(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, 700 / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = function () { no(new Error("That file isn't a photo this browser can read. Try a JPG or PNG.")); };
      img.src = url;
    }).then(function (data) {
      if (data.length > 700000) throw new Error("That photo is too large. Try a smaller one.");
      var id = "img_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      return write(id, { data: { stringValue: data } }).then(function () { return "fsimg:" + id; });
    });
  }

  function photoField(label, obj, key) {
    var img = el("img", { alt: "" }), box = el("div", { "class": "photo" }, [img]);
    function paint() { box.classList.toggle("empty", !obj[key]); img.removeAttribute("src"); A.setPhoto(img, obj[key]); }
    var pick = el("input", { type: "file", accept: "image/*" });
    pick.addEventListener("change", function () {
      if (!pick.files[0]) return; say("Uploading photo...");
      upload(pick.files[0]).then(function (ref) { obj[key] = ref; paint(); changed(); say("Photo ready. Press Save changes."); }).catch(function (e) { say(e.message, true); });
    });
    paint();
    return el("div", { "class": "field photo-field" }, [el("span", { text: label }), box, el("label", { "class": "pill quiet" }, ["Choose photo", pick]), button("Remove", function () { obj[key] = ""; paint(); changed(); })]);
  }

  function officers(form) {
    var list = draft.about.officers;
    list.forEach(function (o, i) {
      function move(to) { if (to < 0 || to >= list.length) return; list.splice(to, 0, list.splice(i, 1)[0]); changed(); build(); }
      var d = el("details", { "class": "card officer" }, [
        el("summary", {}, [el("strong", { text: o.name || "New officer" }), el("span", { text: o.role || "" })]),
        el("div", { "class": "fields" }, [photoField("Photo", o, "photo"), field("Name", o, "name"), field("Position", o, "role", { hint: "Committee chairs: Professional Development Chair, Outreach Chair, Public Policy Chair or Social Chair" }),
          field("Email", o, "email", { type: "email" }), field("Grade", o, "year"), field("Major", o, "major"), field("Minor", o, "minor"), field("Extra text", o, "bio", { rows: 3, wide: true })]),
        el("div", { "class": "row-actions" }, [button("Move up", function () { move(i - 1); }), button("Move down", function () { move(i + 1); }),
          button("Remove officer", function () { if (window.confirm("Remove " + (o.name || "this officer") + "?")) { list.splice(i, 1); changed(); build(); } }, "pill danger")])]);
      if (!o.name) d.open = true;
      form.appendChild(d);
    });
    form.appendChild(button("+ Add officer", function () { list.push({ photo: "", name: "", role: "", email: "", year: "", major: "", minor: "", bio: "" }); changed(); build(); }, "pill"));
  }

  function build() {
    var form = $("#form"), d = draft; form.textContent = "";
    var add = function (n) { form.appendChild(n); };
    if (tab === "home") {
      add(card("Top of the page", [field("Tagline over the big photo", d.home, "heroTagline", { wide: true })]));
      add(card("Join box", [field("Heading", d.home, "joinHeading"), field("Subheading", d.home, "joinSubheading"), field("Text", d.home, "joinText", { rows: 5, wide: true, hint: MARKUP })]));
    } else if (tab === "committees") {
      Object.keys(d.committees).forEach(function (id) {
        var who = A.contactFor(d, id);
        add(card(d.committees[id].name, [field("Description", d.committees[id], "body", { rows: 5, wide: true }), el("p", { "class": "note wide", text: "Contact shown: " + who.name + " (" + who.email + "). Change it under About Us, in the officers list." })]));
      });
    } else if (tab === "about") {
      add(card("Member spotlight", [photoField("Photo (empty box if none)", d.about, "spotlightPhoto"), field("Name or headline", d.about, "spotlightName"), field("Date", d.about, "spotlightDate"), field("Text", d.about, "spotlightText", { rows: 4, wide: true, hint: "One paragraph per line." })]));
      add(el("h3", { "class": "sub", text: "Officers" })); officers(form);
    } else if (tab === "events") {
      add(card("Headings", [field("Social feed heading", d.events, "socialHeading"), field("Calendar heading", d.events, "calendarHeading")]));
      add(card("Google embeds", [field("Calendar ID", d.events, "calendarEmail", { wide: true, hint: "The calendar must be public to show." }), field("Published sheet link", d.events, "sheetUrl", { wide: true, hint: "Must start with https://docs.google.com/" })]));
    } else if (tab === "contact") {
      add(card("Contact page", [field("Heading", d.contact, "heading", { wide: true }), field("Text", d.contact, "body", { rows: 7, wide: true, hint: MARKUP })]));
      add(card("Site links", [field("Club email (footer)", d.site, "email", { type: "email" }), field("Join AIAA button link", d.site, "joinLink", { wide: true })]));
    }
  }

  function fresh() { return Promise.all([A.readBase(), A.readEdits()]).then(function (r) { base = r[0]; edits = r[1]; draft = A.merge(base, edits); }); }

  function open(name) {
    tab = name; dirty = false; say("");
    [].forEach.call($("#tabs").children, function (b) { b.classList.toggle("on", b.dataset.tab === name); });
    $("#tab-stats").hidden = name !== "stats"; $("#editor").hidden = name === "stats";
    if (name === "stats") return;
    $("#ed-title").textContent = TITLES[name]; $("#view").href = VIEW[name]; $("#form").textContent = "Loading..."; $("#save").disabled = true;
    fresh().then(function () { if (tab !== name) return; build(); $("#save").disabled = false; }).catch(function () { $("#form").textContent = ""; say("Couldn't load the content. Check your connection and try again.", true); });
  }

  function check() {
    if (tab === "contact") {
      if (!/^[^@\s]+@[^@\s]+\.[a-z]+$/i.test(draft.site.email)) return "Enter a valid club email.";
      if (!/^https:\/\//.test(draft.site.joinLink) && draft.site.joinLink.charAt(0) !== "/") return "The join link must start with https://";
    }
    if (tab === "events" && !/^https:\/\/docs\.google\.com\//.test(draft.events.sheetUrl)) return "The sheet link must start with https://docs.google.com/";
    if (tab === "about" && draft.about.officers.some(function (o) { return !o.name.trim(); })) return "Every officer needs a name.";
    return "";
  }

  // Keep only what differs from the original, section by section.
  function diff(sec) {
    var out = {};
    Object.keys(draft[sec]).forEach(function (k) {
      if (sec === "committees") { if (draft[sec][k].body !== base[sec][k].body) out[k] = { body: draft[sec][k].body }; }
      else if (JSON.stringify(draft[sec][k]) !== JSON.stringify(base[sec][k])) out[k] = draft[sec][k];
    });
    return out;
  }
  function store(change) {
    $("#save").disabled = true; say("Saving...");
    var secs = SECTIONS[tab];
    return A.readEdits().then(function (latest) {
      secs.forEach(function (s) { var v = change(s); if (v && Object.keys(v).length) latest[s] = v; else delete latest[s]; });
      return write("site", { json: { stringValue: JSON.stringify(latest) }, updatedAt: { timestampValue: new Date().toISOString() } }).then(function () { edits = latest; dirty = false; });
    }).then(function () { $("#save").disabled = false; }, function (e) { $("#save").disabled = false; say(e.message, true); throw e; });
  }

  $("#save").addEventListener("click", function () {
    var problem = check(); if (problem) return say(problem, true);
    store(diff).then(function () { say("Saved. It's live on the site now."); }).catch(function () {});
  });
  $("#revert").addEventListener("click", function () {
    if (!window.confirm("Undo all edits made here for this tab and go back to the original content?")) return;
    store(function () { return null; }).then(function () { draft = A.merge(base, edits); build(); say("Original content restored."); }).catch(function () {});
  });
  $("#tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || b.dataset.tab === tab) return;
    if (dirty && !window.confirm("Leave without saving your changes?")) return;
    open(b.dataset.tab);
  });
  $("#form").addEventListener("submit", function (e) { e.preventDefault(); });
  window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
})();
