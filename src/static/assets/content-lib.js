// Shared by the public site and /admin: reading edited content and turning it into safe page elements.
window.AIAA = (function () {
  var PROJECT = "housegames-parampatel", KEY = "AIzaSyCIYSw-jdZAlp0WSoHeGTnAipcsgTI1dLI";
  var DOCS = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents/aiaa_content/";

  // Edited content: only the fields an admin changed. {} when nothing has been edited.
  function readEdits() {
    return fetch(DOCS + "site?key=" + KEY, { cache: "no-store" }).then(function (r) {
      if (r.status === 404) return {};
      if (!r.ok) throw new Error("content unavailable");
      return r.json().then(function (d) { return JSON.parse(d.fields.json.stringValue || "{}"); });
    });
  }
  function readBase() { return fetch("/content.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("base unavailable"); return r.json(); }); }

  function merge(base, edits) {
    var out = JSON.parse(JSON.stringify(base));
    Object.keys(edits || {}).forEach(function (sec) {
      if (!out[sec]) return;
      Object.keys(edits[sec]).forEach(function (k) {
        if (sec === "committees") { if (out[sec][k]) Object.assign(out[sec][k], edits[sec][k]); }
        else out[sec][k] = edits[sec][k];
      });
    });
    return out;
  }

  function vpText(c) {
    var vp = c.about.officers.filter(function (o) { return /vp of membership/i.test(o.role || ""); })[0];
    return vp && vp.name ? vp.name + " (VP of Membership)" : "the VP of Membership";
  }
  function contactFor(c, id) {
    var t = c.committees[id], o = c.about.officers.filter(function (x) { return (x.role || "").trim().toLowerCase() === (t.officerRole || "").toLowerCase(); })[0];
    if (!o || !o.name) return { name: t.chair, email: t.email };
    return { name: o.name, email: (o.email || "").trim() || (o.name === t.chair ? t.email : c.site.email) };
  }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === "text") n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function safeUrl(u) { return /^(https:\/\/|mailto:|\/(?!\/))/i.test(u || "") ? u : ""; }

  // Plain-text markup to paragraphs. Never uses innerHTML.
  function paragraphs(text) {
    return String(text || "").split(/\n\s*\n/).filter(function (p) { return p.trim(); }).map(function (p) {
      var out = el("p"), re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\n/g, last = 0, m;
      while ((m = re.exec(p))) {
        out.appendChild(document.createTextNode(p.slice(last, m.index))); last = re.lastIndex;
        if (m[1]) out.appendChild(safeUrl(m[2]) ? el("a", { href: m[2], text: m[1] }) : document.createTextNode(m[1]));
        else if (m[3]) out.appendChild(el("strong", { text: m[3] }));
        else out.appendChild(el("br"));
      }
      out.appendChild(document.createTextNode(p.slice(last)));
      return out;
    });
  }

  var photos = {};
  // Photos uploaded in /admin are stored as "fsimg:<id>".
  function setPhoto(img, ref) {
    if (!ref) return;
    if (ref.indexOf("fsimg:") !== 0) { if (safeUrl(ref)) img.src = ref; return; }
    var id = ref.slice(6); if (!/^img_[a-z0-9]+$/.test(id)) return;
    photos[id] = photos[id] || fetch(DOCS + id + "?key=" + KEY).then(function (r) { return r.json(); }).then(function (d) { return d.fields.data.stringValue; });
    photos[id].then(function (data) { if (/^data:image\/jpeg;base64,/.test(data)) img.src = data; }).catch(function () {});
  }

  return { PROJECT: PROJECT, KEY: KEY, DOCS: DOCS, readEdits: readEdits, readBase: readBase, merge: merge, vpText: vpText, contactFor: contactFor, el: el, safeUrl: safeUrl, paragraphs: paragraphs, setPhoto: setPhoto };
})();
