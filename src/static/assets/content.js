// Shows changes made in /admin on top of the built page.
(function () {
  var A = window.AIAA; if (!A) return;
  var el = A.el, $ = function (s) { return document.querySelector(s); }, all = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  var STORE = "aiaa_content_v2", page = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";
  var shown = "", touched = {};

  function text(node, value) { if (node && value != null) node.textContent = value; }
  function after(head, nodes) { while (head.nextSibling) head.parentNode.removeChild(head.nextSibling); nodes.forEach(function (n) { head.parentNode.appendChild(n); }); }
  function fill(c, s) { return String(s || "").split("{{VP_MEMBERSHIP}}").join(A.vpText(c)); }
  function has(path) { var p = path.split("."); return !!(touched[p[0]] && (!p[1] || touched[p[0]][p[1]])); }

  function officerCard(o) {
    var img = el("img", { alt: o.name || "" }); A.setPhoto(img, o.photo);
    var body = el("div", {}, [el("header", {}, [el("span", { "class": "date", text: o.name || "" }), el("h3", {}, [el("a", { text: o.role || "" })])])]);
    if (o.year || o.major) body.appendChild(el("p", { "class": "officer-line" }, [o.year ? el("span", { "class": "yr", text: o.year }) : null, o.year && o.major ? " in " : null, o.major ? el("span", { "class": "mj", text: o.major }) : null]));
    if (o.minor) body.appendChild(el("p", { "class": "officer-line" }, ["Minor" + (o.minor.indexOf(" & ") > -1 ? "s" : "") + " in ", el("span", { "class": "mj", text: o.minor })]));
    if (o.bio) body.appendChild(el("p", { text: o.bio }));
    return el("article", { "class": "box excerpt officer-row" }, [el("a", { "class": "image left" }, [img]), body]);
  }

  function banner(ref) {
    A.resolve(ref).then(function (u) { var h = document.getElementById("header-wrapper"); if (h) h.style.setProperty("background-image", "url(" + JSON.stringify(u) + ")", "important"); }).catch(function () {});
  }
  function link(node, url) { if (node && A.safeUrl(url)) node.href = url; }
  function photo(img, ref, alt) { if (!img) return; A.setPhoto(img, ref); if (alt != null) img.alt = alt; }
  function paras(tag, text) { return A.paragraphs(text).map(function (p) { if (tag === "p") return p; var h = el(tag); while (p.firstChild) h.appendChild(p.firstChild); return h; }); }

  function memberCard(m) {
    var img = el("img", { loading: "lazy" }); photo(img, m.image, m.imageAlt || m.title);
    return el("article", { "class": "member-card" }, [el("div", { "class": "member-media" }, [img]), el("div", { "class": "member-body" }, [el("h3", { text: m.title }), el("p", { "class": "member-sub", text: m.subtitle }), el("p", { text: m.body })])]);
  }

  function everywhere(c) {
    if (has("site.email")) all(".sf-links a[href^='mailto:']").forEach(function (a) { a.href = "mailto:" + c.site.email; a.textContent = c.site.email; });
    if (has("site.joinLink")) all("a.join-hero").forEach(function (a) { link(a, c.site.joinLink); });
    if (has("site.footerName")) text($(".sf-main"), "\u00a9 " + new Date().getFullYear() + " " + c.site.footerName + ". All rights reserved.");
    if (has("site.footerLegal")) text($(".sf-legal"), c.site.footerLegal);
    if (has("gallery.heading")) text($(".gallery-title"), c.gallery.heading);
    var track = $(".g-track");
    if (track && has("gallery.photos")) { track.textContent = ""; c.gallery.photos.forEach(function (g) { var i = el("img", { loading: "lazy", width: "900", height: "600" }); photo(i, g.photo, g.alt); track.appendChild(i); }); }
    Object.keys(c.committees).forEach(function (id) {
      if (touched.committees && touched.committees[id] && touched.committees[id].short) all(".sh-menu a[href='/committees/" + id + "'], .sh-acc-panel a[href='/committees/" + id + "']").forEach(function (a) { a.textContent = c.committees[id].short; });
    });
  }

  function apply(c) {
    everywhere(c);
    if (page === "/" || page === "/index") {
      if (has("home.heroImage")) banner(c.home.heroImage);
      if (has("home.heroTagline")) text($(".hero-cta-text"), c.home.heroTagline);
      var jb = $("a.join-hero");
      if (jb && has("home.joinLabel")) { jb.textContent = c.home.joinLabel + " "; jb.appendChild(el("span", { "aria-hidden": "true", text: "\u2192" })); }
      var ah = $(".feature1 header h2");
      if (ah && has("home.aboutHeading")) text(ah, c.home.aboutHeading);
      if (ah && has("home.aboutIntro")) after(ah, A.paragraphs(c.home.aboutIntro));
      if (has("home.memberHeading")) text($(".member-head h2"), c.home.memberHeading);
      if (has("home.memberIntro")) text($(".member-head p"), c.home.memberIntro);
      var grid = $(".member-grid");
      if (grid && has("home.memberCards")) { grid.textContent = ""; c.home.memberCards.forEach(function (m) { grid.appendChild(memberCard(m)); }); }
      if (has("home.joinHeading")) text($(".article-list > h2"), c.home.joinHeading);
      if (has("home.joinSubheading")) text($(".article-list .excerpt h3 a"), c.home.joinSubheading);
      var jh = $(".article-list .excerpt header");
      if (jh && (has("home.joinText") || has("about.officers"))) after(jh, A.paragraphs(fill(c, c.home.joinText)));
      if (has("home.followHeading")) text($(".box.spotlight > h2"), c.home.followHeading);
      if (has("home.followText")) text($(".box.spotlight article > p"), c.home.followText);
      [["Facebook", "facebookUrl"], ["X (Twitter)", "xUrl"], ["Instagram", "instagramUrl"]].forEach(function (s) {
        var i = $(".box.spotlight img[alt='" + s[0] + "']"); if (i && has("site." + s[1])) link(i.parentNode, c.site[s[1]]);
      });
    }
    if (page === "/officers") {
      if (has("about.heroImage")) banner(c.about.heroImage);
      var intro = $("#main-wrapper .wrapper.style2 article");
      if (intro && has("about.intro")) { intro.textContent = ""; paras("h4", c.about.intro).forEach(function (n) { intro.appendChild(n); }); }
      if (has("about.officersHeading")) text($(".box.article-list > h2"), c.about.officersHeading);
      if (has("about.spotlightHeading")) text($(".box.spotlight > h2"), c.about.spotlightHeading);
      var list = $(".box.article-list");
      if (list && has("about.officers")) { all(".officer-row").forEach(function (n) { n.remove(); }); c.about.officers.forEach(function (o) { list.appendChild(officerCard(o)); }); }
      var card = $(".spot-card");
      if (card && (has("about.spotlightName") || has("about.spotlightDate") || has("about.spotlightText") || has("about.spotlightPhoto"))) {
        var box;
        if (c.about.spotlightPhoto) { box = el("img", { "class": "spot-photo", alt: c.about.spotlightName || "Member spotlight" }); A.setPhoto(box, c.about.spotlightPhoto); }
        else box = el("div", { "class": "spot-empty", role: "img", "aria-label": "No member of the month at the moment" });
        card.textContent = "";
        [box, el("h3", { text: c.about.spotlightName }), el("p", { "class": "spot-date", text: c.about.spotlightDate })].concat(
          String(c.about.spotlightText || "").split("\n").filter(Boolean).map(function (l) { return el("p", { text: l }); })).forEach(function (n) { card.appendChild(n); });
      }
    }
    if (page === "/contact") {
      if (has("contact.heroImage")) banner(c.contact.heroImage);
      var head = $("#content article header.major");
      if (head && has("contact.heading")) text(head.querySelector("h2"), c.contact.heading);
      if (head && (has("contact.body") || has("about.officers"))) after(head, A.paragraphs(fill(c, c.contact.body)));
    }
    if (page === "/events") {
      if (has("events.heroImage")) banner(c.events.heroImage);
      if (has("events.socialHeading")) text($("#sidebar header.major h2"), c.events.socialHeading);
      if (has("events.calendarHeading")) text($("#content header.major h2"), c.events.calendarHeading);
      var cal = $("iframe[src*='calendar.google.com']");
      if (cal && has("events.calendarEmail")) cal.src = cal.src.replace(/src=[^&]*/, "src=" + encodeURIComponent(c.events.calendarEmail));
      var sheet = $("iframe[src*='docs.google.com/spreadsheets']");
      if (sheet && has("events.sheetUrl") && /^https:\/\/docs\.google\.com\//.test(c.events.sheetUrl)) sheet.src = c.events.sheetUrl;
      if (has("site.facebookUrl") && /^https:\/\/(www\.)?facebook\.com\//.test(c.site.facebookUrl)) {
        link($(".fb-open a"), c.site.facebookUrl);
        var f = $("#fb-embed iframe"); if (f) f.src = f.src.replace(/href=[^&]*/, "href=" + encodeURIComponent(c.site.facebookUrl));
      }
    }
    if (page === "/history") {
      if (has("history.heroImage")) banner(c.history.heroImage);
      if (has("history.heading")) text($("#content header.major h2"), c.history.heading);
      var line = $(".timeline");
      if (line && has("history.entries") && c.history.entries.length) {
        line.textContent = ""; line.classList.add("has-entries"); line.removeAttribute("aria-hidden");
        c.history.entries.forEach(function (h) { line.appendChild(el("div", { "class": "tl-item" }, [el("span", { "class": "tl-dot" }), el("div", { "class": "tl-text" }, [el("p", { "class": "tl-when", text: h.when }), el("h3", { text: h.title })].concat(A.paragraphs(h.text)))])); });
      }
    }
    if (page === "/committees") {
      if (has("committeesPage.banner")) banner(c.committeesPage.banner);
      if (has("committeesPage.heading")) text($("#content header.major h2"), c.committeesPage.heading);
      if (has("committeesPage.intro")) text($(".team-intro"), c.committeesPage.intro);
      Object.keys((touched.committees) || {}).forEach(function (id) {
        var cardEl = $(".team-card[href='/committees/" + id + "']"), t = c.committees[id], k = touched.committees[id]; if (!cardEl || !t) return;
        if (k.name) text(cardEl.querySelector("h3"), t.name);
        if (k.photo || k.photoAlt) photo(cardEl.querySelector("img"), t.photo, t.photoAlt);
      });
    }
    var m = page.match(/^\/committees\/([a-z]+)$/);
    if (m && c.committees[m[1]]) {
      var team = c.committees[m[1]], keys = (touched.committees && touched.committees[m[1]]) || {};
      if (keys.banner) banner(team.banner);
      if (keys.name) text($(".team-page header h2"), team.name);
      if (keys.body) text($(".team-lead"), team.body);
      if (keys.photo || keys.photoAlt) photo($(".team-photo"), team.photo, team.photoAlt);
      var note = $(".team-contact");
      if (note && (has("about.officers") || has("site.email"))) {
        var who = A.contactFor(c, m[1]);
        note.textContent = "";
        ["If you have any questions or want to get involved, please reach out to " + who.name + " (", el("a", { href: "mailto:" + who.email, text: who.email }), ")."].forEach(function (n) { note.appendChild(typeof n === "string" ? document.createTextNode(n) : n); });
      }
    }
  }

  function show(base, edits) {
    var sig = JSON.stringify([base, edits]); if (sig === shown) return; shown = sig;
    // keep earlier fields marked so that undoing an edit restores the original
    Object.keys(edits).forEach(function (s) { touched[s] = touched[s] || {}; Object.keys(edits[s]).forEach(function (k) {
      if (s !== "committees") touched[s][k] = 1;
      else { touched[s][k] = touched[s][k] || {}; Object.keys(edits[s][k]).forEach(function (f) { touched[s][k][f] = 1; }); }
    }); });
    if (Object.keys(touched).length) apply(A.merge(base, edits));
  }

  try { var c = JSON.parse(localStorage.getItem(STORE)); if (c) show(c.base, c.edits); } catch (e) {}
  A.readEdits().then(function (edits) {
    if (!Object.keys(edits).length && !shown) { try { localStorage.removeItem(STORE); } catch (e) {} return; }
    return A.readBase().then(function (base) {
      show(base, edits);
      try { if (Object.keys(edits).length) localStorage.setItem(STORE, JSON.stringify({ base: base, edits: edits })); else localStorage.removeItem(STORE); } catch (e) {}
    });
  }).catch(function () {});
})();
