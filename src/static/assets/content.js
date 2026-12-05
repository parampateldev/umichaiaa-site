// Shows changes made in /admin on top of the built page.
(function () {
  var A = window.AIAA; if (!A) return;
  var el = A.el, $ = function (s) { return document.querySelector(s); }, all = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  var STORE = "aiaa_content_v1", page = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";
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

  function apply(c) {
    if (has("site.email")) all(".sf-links a[href^='mailto:']").forEach(function (a) { a.href = "mailto:" + c.site.email; a.textContent = c.site.email; });
    if (has("site.joinLink") && A.safeUrl(c.site.joinLink)) all("a.join-hero").forEach(function (a) { a.href = c.site.joinLink; });

    if (page === "/" || page === "/index") {
      if (has("home.heroTagline")) text($(".hero-cta-text"), c.home.heroTagline);
      if (has("home.joinHeading")) text($(".article-list > h2"), c.home.joinHeading);
      if (has("home.joinSubheading")) text($(".article-list .excerpt h3 a"), c.home.joinSubheading);
      var jh = $(".article-list .excerpt header");
      if (jh && (has("home.joinText") || has("about.officers"))) after(jh, A.paragraphs(fill(c, c.home.joinText)));
    }
    if (page === "/officers") {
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
      var head = $("#content article header.major");
      if (head && has("contact.heading")) text(head.querySelector("h2"), c.contact.heading);
      if (head && (has("contact.body") || has("about.officers"))) after(head, A.paragraphs(fill(c, c.contact.body)));
    }
    if (page === "/events") {
      if (has("events.socialHeading")) text($("#sidebar header.major h2"), c.events.socialHeading);
      if (has("events.calendarHeading")) text($("#content header.major h2"), c.events.calendarHeading);
      var cal = $("iframe[src*='calendar.google.com']");
      if (cal && has("events.calendarEmail")) cal.src = cal.src.replace(/src=[^&]*/, "src=" + encodeURIComponent(c.events.calendarEmail));
      var sheet = $("iframe[src*='docs.google.com/spreadsheets']");
      if (sheet && has("events.sheetUrl") && /^https:\/\/docs\.google\.com\//.test(c.events.sheetUrl)) sheet.src = c.events.sheetUrl;
    }
    var m = page.match(/^\/committees\/([a-z]+)$/);
    if (m && c.committees[m[1]]) {
      if (touched.committees && touched.committees[m[1]]) text($(".team-lead"), c.committees[m[1]].body);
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
    Object.keys(edits).forEach(function (s) { touched[s] = touched[s] || {}; Object.keys(edits[s]).forEach(function (k) { touched[s][k] = 1; }); });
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
