// Loads site content. Uses Sanity when sanity.config.json (or env vars) is present, and
// falls back per-field to src/_data/seed.json, so the site always builds.
const fs = require("fs");
const path = require("path");
const seed = require("../_data/seed.json");

let cache;

// Small HTML to plain-text markup: paragraphs, **bold** and [label](link).
function toMarkup(html) {
  const ent = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'", "&#39;": "'", "&nbsp;": " " };
  return String(html || "")
    .replace(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs, "[$2]($1)")
    .replace(/<\/?(strong|b)>/g, "**")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/(p|h4)>/g, "\n\n")
    .replace(/\]\((?!https:|mailto:|\/)/g, "](/")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#x27|#39|nbsp);/g, (m) => ent[m])
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sanityConfig() {
  const file = path.join(__dirname, "../../sanity.config.json");
  let cfg = {};
  if (fs.existsSync(file)) cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  return {
    projectId: process.env.SANITY_PROJECT_ID || cfg.projectId,
    dataset: process.env.SANITY_DATASET || cfg.dataset || "production",
  };
}

const isEmpty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
function merge(base, over) {
  if (isEmpty(over)) return base;
  if (Array.isArray(over)) return over;
  if (typeof over === "object" && typeof base === "object" && !Array.isArray(base)) {
    const out = { ...base };
    for (const k of Object.keys(over)) out[k] = merge(base[k], over[k]);
    return out;
  }
  return over;
}

module.exports = async function load() {
  if (cache) return cache;
  const data = JSON.parse(JSON.stringify(seed));
  const { projectId, dataset } = sanityConfig();
  if (projectId) {
    try {
      const { createClient } = require("@sanity/client");
      const imageUrlBuilder = require("@sanity/image-url");
      const { toHTML } = require("@portabletext/to-html");
      const client = createClient({ projectId, dataset, apiVersion: "2024-01-01", useCdn: false });
      const builder = imageUrlBuilder({ projectId, dataset });
      const img = (i, w = 1600) => (i && i.asset ? builder.image(i).width(w).auto("format").url() : undefined);
      const blocks = (b, tag) =>
        b && b.length
          ? toHTML(b, { components: { block: { normal: ({ children }) => `<${tag}>${children}</${tag}>` } } })
          : undefined;
      const lines = (t) => (t ? String(t).split(/\n+/).map((s) => s.trim()).filter(Boolean) : undefined);
      const q = async (type) => client.fetch(`*[_type == $t][0]`, { t: type });
      const [site, home, about, contact, events] = await Promise.all(
        ["siteSettings", "homePage", "aboutPage", "contactPage", "eventsPage"].map(q)
      );
      const over = {
        site: site && {
          email: site.email, facebookUrl: site.facebookUrl, xUrl: site.xUrl, instagramUrl: site.instagramUrl,
          footerName: site.footerName, footerLegal: site.footerLegal, joinLink: site.joinLink,
        },
        home: home && {
          heroImage: img(home.heroImage, 2400), heroTagline: home.heroTagline, joinLabel: home.joinLabel,
          aboutHeading: home.aboutHeading, aboutIntroHtml: blocks(home.aboutIntro, "p"),
          memberHeading: home.memberHeading, memberIntro: home.memberIntro,
          memberCards: (home.memberCards || []).map((c) => ({
            image: img(c.image, 1200), imageAlt: c.imageAlt || c.title, title: c.title, subtitle: c.subtitle, body: c.body,
          })),
          joinHeading: home.joinHeading, joinSubheading: home.joinSubheading, joinTextHtml: blocks(home.joinText, "span"),
          followHeading: home.followHeading, followText: home.followText,
        },
        about: about && {
          heroImage: img(about.heroImage, 2400), introHtml: blocks(about.intro, "h4"), officersHeading: about.officersHeading,
          officers: (about.officers || []).map((o) => ({ photo: img(o.photo, 600), name: o.name, role: o.role, email: o.email, year: o.year, major: o.major, minor: o.minor, bio: o.bio })),
          spotlightHeading: about.spotlightHeading, spotlightName: about.spotlightName, spotlightDate: about.spotlightDate,
          spotlightText: lines(about.spotlightText), spotlightImage: img(about.spotlightImage, 800),
        },
        contact: contact && { heroImage: img(contact.heroImage, 2400), heading: contact.heading, bodyHtml: blocks(contact.body, "p") },
        events: events && {
          heroImage: img(events.heroImage, 2400), socialHeading: events.socialHeading, calendarHeading: events.calendarHeading,
          calendarEmail: events.calendarEmail, sheetUrl: events.sheetUrl,
        },
      };
      for (const k of Object.keys(over)) if (over[k]) data[k] = merge(data[k], JSON.parse(JSON.stringify(over[k])));
      console.log("[content] loaded from Sanity project", projectId);
    } catch (e) {
      console.warn("[content] Sanity unavailable, using seed content:", e.message);
    }
  } else {
    console.log("[content] no Sanity project configured, using seed content");
  }
  // Snapshot of the text before tokens are filled in: the starting point for the /admin editor.
  const rawJoin = (data.home && data.home.joinTextHtml) || "";
  const rawContact = (data.contact && data.contact.bodyHtml) || "";
  // VP of Membership as a variable: the live officer name, shown as "Name (VP of Membership)".
  // Use the token {{VP_MEMBERSHIP}} in any text field (contact page, home join box).
  const vp = ((data.about && data.about.officers) || []).find((o) => /vp of membership/i.test(o.role || ""));
  const vpText = vp && vp.name ? `${vp.name} (VP of Membership)` : "the VP of Membership";
  const fill = (v) => (typeof v === "string" ? v.replace(/\{\{VP_MEMBERSHIP\}\}/g, vpText) : v);
  if (data.contact) data.contact.bodyHtml = fill(data.contact.bodyHtml);
  if (data.home) data.home.joinTextHtml = fill(data.home.joinTextHtml);
  // Committee contacts come from the officers list (matched by Position), so they are editable in the Studio.
  // subteams.json holds the fallback pair, used only if no officer has that Position.
  const officers = (data.about && data.about.officers) || [];
  data.subteams = JSON.parse(JSON.stringify(require("./subteams.json")));
  for (const t of data.subteams.teams) {
    const o = officers.find((x) => (x.role || "").trim().toLowerCase() === t.officerRole.toLowerCase());
    if (o && o.name) {
      // never pair a new chair's name with the previous chair's address
      t.email = (o.email || "").trim() || (o.name === t.chair ? t.email : (data.site && data.site.email));
      t.chair = o.name;
    }
  }
  const pick = (o, keys) => keys.reduce((r, k) => ((r[k] = (o && o[k]) || ""), r), {});
  const about = data.about || {};
  const home = data.home || {};
  data.editable = {
    site: pick(data.site, ["email", "joinLink", "facebookUrl", "xUrl", "instagramUrl", "footerName", "footerLegal"]),
    home: {
      ...pick(home, ["heroImage", "heroTagline", "joinLabel", "aboutHeading", "memberHeading", "memberIntro", "joinHeading", "joinSubheading", "followHeading", "followText"]),
      aboutIntro: toMarkup(home.aboutIntroHtml),
      memberCards: (home.memberCards || []).map((c) => pick(c, ["image", "imageAlt", "title", "subtitle", "body"])),
      joinText: toMarkup(rawJoin),
    },
    about: {
      ...pick(about, ["heroImage", "officersHeading", "spotlightHeading", "spotlightName", "spotlightDate"]),
      intro: toMarkup(about.introHtml),
      officers: (about.officers || []).map((o) => pick(o, ["photo", "name", "role", "email", "year", "major", "minor", "bio"])),
      spotlightText: [].concat(about.spotlightText || []).join("\n"),
      spotlightPhoto: "",
    },
    contact: { ...pick(data.contact, ["heroImage", "heading"]), body: toMarkup(rawContact) },
    events: pick(data.events, ["heroImage", "socialHeading", "calendarHeading", "calendarEmail", "sheetUrl"]),
    committeesPage: pick(data.subteams, ["heading", "intro", "banner"]),
    committees: data.subteams.teams.reduce((r, t) => ((r[t.id] = pick(t, ["name", "short", "body", "banner", "photo", "photoAlt", "officerRole", "chair", "email"])), r), {}),
    history: JSON.parse(JSON.stringify(require("./history.json"))),
    gallery: JSON.parse(JSON.stringify(require("./gallery.json"))),
  };
  data.build = { stamp: Date.now().toString(36), year: new Date().getFullYear() };
  cache = data;
  return data;
};
