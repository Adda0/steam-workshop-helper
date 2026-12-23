// ==UserScript==
// @name         Steam Workshop Helper
// @namespace    https://github.com/Adda0/steam-workshop-helper
// @version      2.20.0
// @description  Steam Workshop list helper with wide, collapsed and icon-rail panels: filter, open, review one by one, copy or subscribe to listed items across pages; copy Web API details, show them on cards and sort/filter by them, game version included; subscribe on item pages
// @author       David Chocholatý
// @license      GPL-3.0-or-later
// @homepageURL  https://github.com/Adda0/steam-workshop-helper
// @supportURL   https://github.com/Adda0/steam-workshop-helper/issues
// @downloadURL  https://raw.githubusercontent.com/Adda0/steam-workshop-helper/HEAD/steam-workshop-helper.user.js
// @updateURL    https://raw.githubusercontent.com/Adda0/steam-workshop-helper/HEAD/steam-workshop-helper.user.js
// @match        https://steamcommunity.com/workshop/browse/*
// @match        https://steamcommunity.com/app/*/workshop/*
// @match        https://steamcommunity.com/id/*/myworkshopfiles*
// @match        https://steamcommunity.com/profiles/*/myworkshopfiles*
// @match        https://steamcommunity.com/workshop/filedetails/*
// @match        https://steamcommunity.com/sharedfiles/filedetails/*
// @grant        GM_setValue
// @grant        GM_getValue
// @run-at       document-idle
// @noframes
// ==/UserScript==

// SPDX-License-Identifier: GPL-3.0-or-later

(() => {
  // src/bbcode.js
  function webUrl(value) {
    try {
      const url = new URL(value.trim().split(/\s/)[0]);
      return /^https?:$/.test(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  }
  function bbLink(url) {
    const href = webUrl(url);
    if (!href) return document.createElement("span");
    const link = document.createElement("a");
    link.className = "bb_link";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }
  var BB_RAW = {
    noparse: (text) => text,
    code: (text) => {
      const code = document.createElement("pre");
      code.textContent = text;
      return code;
    },
    img: (text) => {
      const src = webUrl(text);
      if (!src) return "";
      const image = document.createElement("img");
      image.loading = "lazy";
      image.alt = "";
      image.src = src;
      return image;
    },
    previewyoutube: (text, value = "") => {
      const link = bbLink(`https://www.youtube.com/watch?v=${encodeURIComponent(value.split(";")[0])}`);
      link.textContent = "YouTube video";
      return link;
    }
  };
  var BB_ELEMENTS = {
    h1: "h3",
    h2: "h4",
    h3: "h5",
    b: "b",
    i: "i",
    u: "u",
    strike: "s",
    spoiler: "span",
    quote: "blockquote",
    list: "ul",
    olist: "ol",
    "*": "li",
    table: "table",
    tr: "tr",
    th: "th",
    td: "td",
    hr: "hr",
    url: "a"
  };
  var BB_INLINE = /* @__PURE__ */ new Set(["b", "i", "u", "strike", "spoiler", "url", "noparse", "img", "previewyoutube"]);
  function renderBBCode(bbcode) {
    const source = bbcode.replaceAll("\r", "");
    const root = document.createElement("div");
    const open = [{ tag: "", element: root }];
    const add = (node) => open.at(-1).element.append(node);
    let from = 0;
    let afterBlock = false;
    const addText = (end) => {
      const text = source.slice(from, end);
      if (!text) return;
      add(afterBlock ? text.replace(/^\n/, "") : text);
      afterBlock = false;
    };
    const tagRe = /\[(\/?)([a-z0-9]+|\*)(?:=([^\]]*)|\s+\w+=[^\]]*)?\]/gi;
    for (let match; match = tagRe.exec(source); ) {
      const [, slash, name, value] = match;
      const tag = name.toLowerCase();
      const raw = Object.hasOwn(BB_RAW, tag);
      if (!raw && !Object.hasOwn(BB_ELEMENTS, tag)) continue;
      addText(match.index);
      from = tagRe.lastIndex;
      afterBlock = !BB_INLINE.has(tag);
      if (slash) {
        const depth = open.findLastIndex((entry) => entry.tag === tag);
        if (depth > 0) open.length = depth;
        continue;
      }
      if (raw) {
        const close = new RegExp(`\\[/${tag}\\]`, "gi");
        close.lastIndex = from;
        const end = close.exec(source)?.index ?? source.length;
        add(BB_RAW[tag](source.slice(from, end), value));
        from = tagRe.lastIndex = close.lastIndex || source.length;
        continue;
      }
      if (tag === "*") {
        const list = open.findLastIndex((entry) => entry.tag === "list" || entry.tag === "olist");
        if (list < 0) {
          add("• ");
          afterBlock = false;
          continue;
        }
        open.length = list + 1;
      }
      const element = tag === "url" ? bbLink(value ?? source.slice(from).split("[", 1)[0]) : document.createElement(BB_ELEMENTS[tag]);
      if (tag === "spoiler") element.className = "swh-spoiler";
      add(element);
      if (tag !== "hr") open.push({ tag, element });
    }
    addText(source.length);
    return root;
  }

  // src/hooks.js
  var nothing = () => {
  };
  var hooks = {
    applyFilter: nothing,
    updatePreview: nothing,
    updateReviewButtons: nothing,
    updateSubscribeAllButton: nothing,
    updateCollectButtons: nothing,
    updateVersionSelects: nothing,
    setDetailsStatus: nothing
  };
  var applyScheduled = false;
  function scheduleApplyFilter() {
    if (applyScheduled) return;
    applyScheduled = true;
    requestAnimationFrame(() => {
      applyScheduled = false;
      hooks.applyFilter();
    });
  }

  // src/cards.js
  var ITEM_LINK_SELECTOR = 'a[href*="/sharedfiles/filedetails/"]:not(.bb_link)';
  var CHECK_ICON_SELECTOR = "svg.SVGIcon_Check";
  var LEGACY_SUBSCRIBED_SELECTOR = ".user_action_history_icon.subscribed";
  var COLLECTION_SUBSCRIBED_SELECTOR = ".general_btn.subscribe.toggled";
  var ITEM_ID_RE = /\/sharedfiles\/filedetails\/\?id=(\d+)/;
  var MULTI = /* @__PURE__ */ Symbol("multiple items");
  function itemId(anchor) {
    const match = ITEM_ID_RE.exec(anchor.getAttribute("href") || "");
    return match ? match[1] : null;
  }
  function cardTitle(card) {
    for (const link of card.querySelectorAll(ITEM_LINK_SELECTOR)) {
      const text = link.textContent.trim() || link.querySelector("img[alt]")?.alt.trim();
      if (text) return text.replace(/\s+/g, " ");
    }
    return "";
  }
  function findCards(doc = document) {
    const anchors = [];
    const coverage = /* @__PURE__ */ new Map();
    for (const anchor of doc.querySelectorAll(ITEM_LINK_SELECTOR)) {
      const id = itemId(anchor);
      if (!id) continue;
      anchors.push([anchor, id]);
      for (let el = anchor.parentElement; el && el !== doc.body; el = el.parentElement) {
        const seen = coverage.get(el);
        if (seen === void 0) coverage.set(el, id);
        else if (seen !== id) coverage.set(el, MULTI);
      }
    }
    const groups = /* @__PURE__ */ new Map();
    for (const [anchor] of anchors) {
      let card = null;
      for (let el = anchor.parentElement; el && el !== doc.body; el = el.parentElement) {
        if (coverage.get(el) === MULTI) break;
        card = el;
      }
      if (!card || !card.parentElement || coverage.get(card.parentElement) !== MULTI) continue;
      let siblings = groups.get(card.parentElement);
      if (!siblings) groups.set(card.parentElement, siblings = /* @__PURE__ */ new Set());
      siblings.add(card);
    }
    const cards = [];
    for (const siblings of groups.values()) {
      if (siblings.size < 2) continue;
      for (const card of siblings) cards.push(card);
    }
    return cards;
  }
  function isNeutralBadge(color) {
    const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*(?:[,/]\s*([\d.]+))?/.exec(color || "");
    if (!match) return false;
    const alpha = match[4] === void 0 ? 1 : parseFloat(match[4]);
    if (!(alpha > 0.5)) return false;
    const rgb = [+match[1], +match[2], +match[3]];
    const max = Math.max(...rgb);
    return max <= 110 && max - Math.min(...rgb) <= 24;
  }
  function isSubscribed(card) {
    const view = card.ownerDocument.defaultView;
    for (const icon2 of card.querySelectorAll(CHECK_ICON_SELECTOR)) {
      const badge = icon2.parentElement;
      if (badge && isNeutralBadge(view.getComputedStyle(badge).backgroundColor)) return true;
    }
    for (const icon2 of card.querySelectorAll(LEGACY_SUBSCRIBED_SELECTOR)) {
      if (view.getComputedStyle(icon2).display !== "none") return true;
    }
    return card.querySelector(COLLECTION_SUBSCRIBED_SELECTOR) !== null;
  }
  function sortCards(items, cardById) {
    const groups = /* @__PURE__ */ new Map();
    for (const item of items) {
      const card = cardById.get(item.id);
      if (!card || !card.parentElement) continue;
      let group = groups.get(card.parentElement);
      if (!group) groups.set(card.parentElement, group = []);
      group.push(card);
    }
    for (const [parent, group] of groups) {
      const members = new Set(group);
      const current = [...parent.children].filter((child) => members.has(child));
      if (current.every((card, index) => card === group[index])) continue;
      for (const card of group) parent.appendChild(card);
    }
  }

  // src/listing.js
  var collected = /* @__PURE__ */ new Map();
  var listedItems = [];
  var knownItems = [];
  var subscribedItemIds = /* @__PURE__ */ new Set();
  var cardsById = /* @__PURE__ */ new Map();
  function setKnownItems(items, cards) {
    knownItems = items;
    cardsById = cards;
  }
  function setListedItems(items) {
    listedItems = items;
  }
  function cardItem(card, appid) {
    const link = card.querySelector(ITEM_LINK_SELECTOR);
    const id = link && itemId(link);
    return {
      id,
      // User workshop lists can mix apps; their cards carry their own.
      appid: card.querySelector("[data-appid]")?.dataset.appid ?? appid,
      title: cardTitle(card),
      subscribed: isSubscribed(card) || subscribedItemIds.has(id)
    };
  }
  function isKnownSubscribed(id) {
    const card = cardsById.get(id);
    return subscribedItemIds.has(id) || Boolean(collected.get(id)?.subscribed || card && isSubscribed(card));
  }
  function markItemSubscribed(item) {
    subscribedItemIds.add(item.id);
    const collectedItem = collected.get(item.id);
    if (collectedItem) collected.set(item.id, { ...collectedItem, subscribed: true });
    const card = cardsById.get(item.id);
    if (!card) return;
    for (const icon2 of card.querySelectorAll(LEGACY_SUBSCRIBED_SELECTOR)) icon2.style.display = "block";
    card.querySelector(".general_btn.subscribe")?.classList.add("toggled");
  }

  // src/steam-requests.js
  var COLLECTION_API_URL = "https://api.steampowered.com/ISteamRemoteStorage/GetCollectionDetails/v1/";
  async function fetchCollectionIds(id, depth = 0) {
    const body = new URLSearchParams({ collectioncount: "1", "publishedfileids[0]": id });
    const response = await fetch(COLLECTION_API_URL, { method: "POST", body });
    if (!response.ok) throw new Error(`GetCollectionDetails answered HTTP ${response.status}`);
    const data = await response.json();
    const children = data.response?.collectiondetails?.[0]?.children ?? [];
    const ids = [];
    for (const child of children) {
      if (child.filetype === 2 && depth < 3)
        ids.push(...await fetchCollectionIds(child.publishedfileid, depth + 1));
      else ids.push(child.publishedfileid);
    }
    return [...new Set(ids)];
  }
  async function loadMySubscriptions(report) {
    const items = [];
    const seen = /* @__PURE__ */ new Set();
    for (let page = 1; page <= 100; page++) {
      report(`Loading subscribed items, page ${page}…`);
      const response = await fetch(
        `https://steamcommunity.com/my/myworkshopfiles/?browsefilter=mysubscriptions&p=${page}`,
        {
          credentials: "same-origin"
        }
      );
      if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
      if (response.url && new URL(response.url).pathname.startsWith("/login"))
        throw new Error("Log into Steam in this browser first.");
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      const cards = doc.querySelectorAll(".workshopItem, .workshopItemSubscription");
      let added = 0;
      for (const card of cards) {
        const link = card.querySelector("a.ugc[data-publishedfileid]");
        const id = link?.dataset.publishedfileid;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        items.push({
          id,
          title: card.querySelector(".workshopItemTitle")?.textContent.trim() || id,
          appid: link.dataset.appid || ""
        });
        added++;
      }
      if (added === 0) break;
    }
    return items;
  }
  async function fetchChangelog(id) {
    const response = await fetch(`https://steamcommunity.com/sharedfiles/filedetails/changelog/${id}`);
    if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    return [...doc.querySelectorAll(".changeLogCtn")].slice(0, 3).map((entry) => {
      const date = entry.querySelector(".headline")?.textContent.trim() || "";
      const text = entry.querySelector("p")?.textContent.trim() || entry.textContent.trim();
      return `${date}
${text}`;
    });
  }
  function steamSessionId() {
    for (const script of document.scripts) {
      const match = /\bg_sessionID\s*=\s*"([0-9a-f]+)"/.exec(script.textContent);
      if (match) return match[1];
    }
    return null;
  }
  async function requestSubscribe(item, sessionid, includeDependencies = false) {
    if (!item.appid) throw new Error("item has no app ID");
    if (!sessionid) throw new Error("Steam session not found");
    const response = await fetch("https://steamcommunity.com/sharedfiles/subscribe", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        id: item.id,
        appid: item.appid,
        include_dependencies: String(includeDependencies),
        sessionid
      })
    });
    if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
    const data = await response.json();
    if (Number(data.success) !== 1) throw new Error(`Steam answered success ${data.success}`);
  }
  async function requestUnsubscribe(item, sessionid) {
    if (!item.appid) throw new Error("item has no app ID");
    if (!sessionid) throw new Error("Steam session not found");
    const response = await fetch("https://steamcommunity.com/sharedfiles/unsubscribe", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id: item.id, appid: item.appid, sessionid })
    });
    if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
    const data = await response.json();
    if (Number(data.success) !== 1) throw new Error(`Steam answered success ${data.success}`);
  }

  // src/bulk-subscribe.js
  var BULK_UNDO_KEY = "lastBulkSubscribe";
  var lastBulk = GM_getValue(BULK_UNDO_KEY, null);
  var subscribing = false;
  var subscribeProgress = "";
  var subscribeNotice = "";
  var subscribeRun = 0;
  function saveLastBulk(value) {
    lastBulk = value;
    GM_setValue(BULK_UNDO_KEY, lastBulk);
  }
  function abandonBulkSubscribe() {
    subscribeRun++;
    subscribing = false;
    subscribeNotice = "";
  }
  function showSubscribeNotice(text) {
    subscribeNotice = text;
    hooks.updateSubscribeAllButton();
    const run = subscribeRun;
    setTimeout(() => {
      if (run !== subscribeRun) return;
      subscribeNotice = "";
      hooks.updateSubscribeAllButton();
    }, 4e3);
  }
  async function subscribeToListedItems() {
    if (subscribing) return;
    const items = listedItems.filter((item) => !item.subscribed);
    if (items.length === 0) return;
    const sessionid = steamSessionId();
    if (!sessionid) {
      showSubscribeNotice("Steam Session Not Found; Reload the Page");
      return;
    }
    subscribing = true;
    subscribeNotice = "";
    const run = ++subscribeRun;
    let subscribed = 0;
    let failed = 0;
    const doneItems = [];
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      subscribeProgress = `Subscribing ${index + 1}/${items.length}`;
      hooks.updateSubscribeAllButton();
      try {
        await requestSubscribe(item, sessionid);
        if (run !== subscribeRun) return;
        markItemSubscribed(item);
        doneItems.push(item);
        subscribed++;
      } catch (error) {
        if (run !== subscribeRun) return;
        failed++;
        console.error(`[HideSubscribed] subscribing to ${item.id} failed:`, error);
      }
      hooks.applyFilter();
    }
    if (run !== subscribeRun) return;
    subscribing = false;
    if (doneItems.length > 0) {
      saveLastBulk({ at: Date.now(), items: doneItems.map(({ id, title, appid }) => ({ id, title, appid })) });
    }
    hooks.applyFilter();
    showSubscribeNotice(`Subscribed ${subscribed}` + (failed ? `, ${failed} Failed` : ""));
  }

  // src/steam.js
  var ITEM_URL_PREFIX = "https://steamcommunity.com/sharedfiles/filedetails/?id=";

  // src/details.js
  var DETAILS_API_URL = "https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/";
  var DETAILS_BATCH = 100;
  var DETAILS_COLUMNS = [
    "id",
    "appid",
    "title",
    "updated",
    "size_bytes",
    "subscriptions",
    "favorites",
    "tags",
    "url"
  ];
  var itemDetails = /* @__PURE__ */ new Map();
  function detailsRow(item) {
    const d = itemDetails.get(item.id);
    return {
      id: item.id,
      appid: d ? d.consumer_app_id : item.appid ?? "",
      title: d ? d.title : item.title ?? "",
      updated: d ? new Date(d.time_updated * 1e3).toISOString() : "",
      size_bytes: d ? Number(d.file_size) : "",
      subscriptions: d ? d.subscriptions : "",
      favorites: d ? d.favorited : "",
      tags: d ? d.tags.map((tag) => tag.tag).join(",") : "",
      url: ITEM_URL_PREFIX + item.id
    };
  }
  async function fetchDetails(items, report) {
    const missing = items.filter((item) => !itemDetails.has(item.id));
    for (let start = 0; start < missing.length; start += DETAILS_BATCH) {
      const batch = missing.slice(start, start + DETAILS_BATCH);
      const body = new URLSearchParams({ itemcount: String(batch.length) });
      batch.forEach((item, index) => body.set(`publishedfileids[${index}]`, item.id));
      const response = await fetch(DETAILS_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body
      });
      if (!response.ok) throw new Error(`Steam Web API answered HTTP ${response.status}`);
      const { response: data } = await response.json();
      for (const item of batch) itemDetails.set(item.id, null);
      for (const d of data.publishedfiledetails) {
        if (d.result === 1) itemDetails.set(d.publishedfileid, d);
      }
      report(`Fetching Details ${Math.min(start + batch.length, missing.length)}/${missing.length}`);
    }
  }

  // src/icons.js
  var ICON_PATHS = {
    filter: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>',
    settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/>',
    review: '<rect x="3" y="5" width="12" height="14" rx="1"/><path d="M18 7v10M21 9v6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    compare: '<rect x="3" y="4" width="7" height="16" rx="1"/><rect x="14" y="4" width="7" height="16" rx="1"/>',
    note: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="m13 6 3 3"/>',
    hide: '<path d="m3 3 18 18M10.5 10.5a3 3 0 0 0 4 4M6.2 6.2C3.6 8 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4M12 5c6.5 0 10 7 10 7s-.8 1.7-2.3 3.3"/>',
    resume: '<path d="m7 4 12 8-12 8z"/>',
    next: '<path d="m5 5 9 7-9 7zM19 5v14"/>',
    finish: '<path d="m5 12 5 5 9-10"/>',
    stop: '<path d="m6 6 12 12M18 6 6 18"/>',
    reject: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
    later: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
    subscribe: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M9 8h6M12 5v6"/>',
    subscribed: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="m9 9 2 2 4-4"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    sort: '<path d="M8 5v14m0 0-4-4m4 4 4-4M16 19V5m0 0-4 4m4-4 4 4"/>',
    pages: '<rect x="7" y="5" width="13" height="16" rx="1"/><path d="M4 18V3h10M11 10h5M11 14h5"/>',
    rail: '<rect x="3" y="3" width="5" height="18" rx="1"/><path d="M12 6h9M12 12h9M12 18h9"/>',
    move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    wide: '<rect x="2" y="5" width="20" height="14" rx="1"/><path d="M6 9h12M6 13h8"/>',
    collapse: '<path d="m6 9 6 6 6-6"/>',
    expand: '<path d="m6 15 6-6 6 6"/>'
  };
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("swh-icon");
    svg.innerHTML = ICON_PATHS[name];
    return svg;
  }

  // src/dom.js
  function downloadJson(name, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  function pickJsonFile() {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.addEventListener("change", async () => {
        try {
          resolve(JSON.parse(await input.files[0].text()));
        } catch {
          resolve(null);
        }
      });
      input.click();
    });
  }
  function makeDialogButton(name, text, onClick) {
    const control = document.createElement("button");
    control.type = "button";
    if (name) control.id = `hide-subscribed-${name}`;
    control.className = "swh-review-button";
    control.textContent = text;
    control.addEventListener("click", onClick);
    return control;
  }
  function makeDialog(name, heading, closeLabel) {
    const dialog = document.createElement("dialog");
    dialog.id = `hide-subscribed-${name}`;
    dialog.className = "swh-dialog";
    dialog.title = "";
    const title = document.createElement("strong");
    title.id = `${dialog.id}-title`;
    title.className = "swh-dialog-title";
    title.textContent = heading;
    dialog.setAttribute("aria-labelledby", title.id);
    const close = makeDialogButton(`${name}-close`, "", () => dialog.close());
    close.append(icon("stop"));
    setControlLabel(close, closeLabel);
    const row = document.createElement("div");
    row.className = "swh-dialog-row";
    row.append(title, close);
    dialog.append(row);
    return { dialog, title };
  }
  function setControlLabel(control, text) {
    if (control.title === text) return;
    control.title = text;
    control.setAttribute("aria-label", text);
  }
  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }
  function setControlDisabled(control, disabled) {
    if (control.disabled !== disabled) control.disabled = disabled;
  }
  function setTitle(element, title) {
    if (element.title !== title) element.title = title;
  }

  // src/item-notes.js
  var NOTES_KEY = "itemNotes";
  var itemNotes = new Map(Object.entries(GM_getValue(NOTES_KEY, {})));
  var notesDialog = null;
  var notesList = null;
  var noteEditor = null;
  var noteEditorTitle = null;
  var noteText = null;
  var noteTags = null;
  var noteDeleteButton = null;
  var noteEditingId = null;
  function saveNotes() {
    GM_setValue(NOTES_KEY, Object.fromEntries(itemNotes));
    hooks.applyFilter();
    if (notesDialog?.open) renderNotes();
  }
  function openNoteEditor(item) {
    noteEditingId = item.id;
    const existing = itemNotes.get(item.id);
    setText(noteEditorTitle, `Note: ${item.title || item.id}`);
    noteText.value = existing?.note ?? "";
    noteTags.value = (existing?.tags ?? []).join(", ");
    noteDeleteButton.style.display = existing ? "" : "none";
    notesDialog?.close();
    noteEditor.showModal();
    noteText.focus();
  }
  function saveNote() {
    const note = noteText.value.trim();
    const tags = [
      ...new Set(
        noteTags.value.split(",").map((tag) => tag.trim()).filter(Boolean)
      )
    ];
    if (note || tags.length > 0) itemNotes.set(noteEditingId, { note, tags });
    else itemNotes.delete(noteEditingId);
    saveNotes();
    noteEditor.close();
  }
  function renderNotes() {
    const rows = [...itemNotes].map(([id, { note, tags }]) => {
      const row = document.createElement("div");
      row.className = "swh-list-row";
      const link = bbLink(ITEM_URL_PREFIX + id);
      link.textContent = id;
      const text = document.createElement("span");
      text.textContent = [note, ...(tags ?? []).map((tag) => `#${tag}`)].filter(Boolean).join(" ");
      const edit = makeDialogButton("", "Edit", () => openNoteEditor({ id, title: id }));
      row.append(link, text, edit);
      return row;
    });
    notesList.replaceChildren(...rows);
    if (rows.length === 0) notesList.textContent = "No notes yet. Use the pencil on any card.";
  }
  function openNotes() {
    renderNotes();
    notesDialog.showModal();
  }
  function createNotesDialog() {
    notesDialog = makeDialog("notes", "Notes & Tags", "Close the notes").dialog;
    notesList = document.createElement("div");
    notesList.className = "swh-dialog-body";
    const notesActions = document.createElement("div");
    notesActions.className = "swh-dialog-row";
    notesActions.append(
      makeDialogButton(
        "notes-export",
        "Export JSON",
        () => downloadJson("workshop-notes.json", { version: 1, notes: Object.fromEntries(itemNotes) })
      ),
      makeDialogButton("notes-import", "Import JSON", async () => {
        const data = await pickJsonFile();
        if (!data || typeof data.notes !== "object" || !data.notes) return;
        for (const [id, value] of Object.entries(data.notes)) {
          if (!value || typeof value.note !== "string") continue;
          itemNotes.set(id, {
            note: value.note,
            tags: Array.isArray(value.tags) ? value.tags.filter((tag) => typeof tag === "string") : []
          });
        }
        saveNotes();
      })
    );
    notesDialog.append(notesList, notesActions);
    return notesDialog;
  }
  function createNoteEditor() {
    const editor = makeDialog("note-editor", "Item Note", "Close without saving");
    noteEditor = editor.dialog;
    noteEditorTitle = editor.title;
    noteText = document.createElement("textarea");
    noteText.id = "hide-subscribed-note-text";
    noteText.className = "swh-note-input";
    noteText.rows = 4;
    noteText.placeholder = "Breaks with X, try next run…";
    noteTags = document.createElement("input");
    noteTags.id = "hide-subscribed-note-tags";
    noteTags.className = "swh-note-input";
    noteTags.placeholder = "tags, comma separated";
    noteDeleteButton = makeDialogButton("note-delete", "Delete Note", () => {
      itemNotes.delete(noteEditingId);
      saveNotes();
      noteEditor.close();
    });
    const editorBody = document.createElement("div");
    editorBody.className = "swh-dialog-body";
    editorBody.append(noteText, noteTags);
    const editorActions = document.createElement("div");
    editorActions.className = "swh-dialog-row";
    editorActions.append(noteDeleteButton, makeDialogButton("note-save", "Save Note", saveNote));
    noteEditor.append(editorBody, editorActions);
    return noteEditor;
  }

  // src/number-formats.js
  var COMPACT_NUMBER = new Intl.NumberFormat("en", { notation: "compact" });
  var FULL_NUMBER = new Intl.NumberFormat("en");

  // src/copy-formats.js
  var lines = (strings) => strings.map((s) => s + "\n").join("");
  var titled = (value, item, withTitles) => withTitles && item.title ? `${value}	${item.title}` : value;
  var COPY_FORMATS = {
    ids: {
      label: "IDs",
      noun: "IDs",
      titles: true,
      text: (items, withTitles) => lines(items.map((item) => titled(item.id, item, withTitles)))
    },
    idsComma: { label: "IDs, comma", noun: "IDs", text: (items) => items.map((item) => item.id).join(",") },
    idsSemicolon: {
      label: "IDs, semicolon",
      noun: "IDs",
      text: (items) => items.map((item) => item.id).join(";")
    },
    urls: {
      label: "URLs",
      noun: "URLs",
      titles: true,
      text: (items, withTitles) => lines(items.map((item) => titled(ITEM_URL_PREFIX + item.id, item, withTitles)))
    },
    steamcmd: {
      label: "steamcmd",
      noun: "Commands",
      skips: (item) => !item.appid,
      text: (items) => lines(items.filter((item) => item.appid).map((item) => `workshop_download_item ${item.appid} ${item.id}`))
    },
    csv: {
      label: "CSV (details)",
      noun: "CSV Rows",
      details: true,
      text: (items) => lines([
        DETAILS_COLUMNS.join(","),
        ...items.map((item) => {
          const row = detailsRow(item);
          return DETAILS_COLUMNS.map((column) => `"${String(row[column]).replaceAll('"', '""')}"`).join(",");
        })
      ])
    },
    json: {
      label: "JSON (details)",
      noun: "JSON Items",
      details: true,
      text: (items) => JSON.stringify(items.map(detailsRow), null, 2) + "\n"
    }
  };

  // src/sorts.js
  var RATIO_MIN_SUBSCRIBERS = 100;
  var SORTS = {
    page: { label: "Page Order" },
    updated: { label: "Recently Updated", key: (d) => d ? d.time_updated : null },
    updatedAsc: { label: "Least Recently Updated", key: (d) => d ? d.time_updated : null, asc: true },
    subscriptions: { label: "Most Subscribed", key: (d) => d ? d.subscriptions : null },
    subscriptionsAsc: { label: "Least Subscribed", key: (d) => d ? d.subscriptions : null, asc: true },
    kept: {
      label: "Share Kept",
      key: (d) => d && d.lifetime_subscriptions > 0 && d.subscriptions >= RATIO_MIN_SUBSCRIBERS ? d.subscriptions / d.lifetime_subscriptions : null
    },
    favPerSub: {
      label: "Favourites per Subscriber",
      key: (d) => d && d.subscriptions >= RATIO_MIN_SUBSCRIBERS ? d.favorited / d.subscriptions : null
    },
    // Surfaces new mods that "most subscribed" buries.
    subsPerDay: {
      label: "Subscribers per Day",
      key: (d) => d && d.time_created ? d.subscriptions / Math.max(1, (Date.now() / 1e3 - d.time_created) / 86400) : null
    },
    size: { label: "Largest Files", key: (d) => d ? Number(d.file_size) : null },
    sizeAsc: { label: "Smallest Files", key: (d) => d ? Number(d.file_size) : null, asc: true },
    title: { label: "Title A–Z", text: true }
  };
  function sortComparator(sortOrder) {
    const { text, key, asc } = SORTS[sortOrder];
    if (text) return (a, b) => (a.title || "").localeCompare(b.title || "");
    if (!key) return () => 0;
    return (a, b) => {
      const av = key(itemDetails.get(a.id));
      const bv = key(itemDetails.get(b.id));
      if (av === null || bv === null) return av === bv ? 0 : av === null ? 1 : -1;
      return asc ? av - bv : bv - av;
    };
  }

  // src/settings.js
  var FILTER_MODES = {
    hide: { label: "Hide", button: "Hide Subscribed Items" },
    dim: { label: "Dim", button: "Dim Subscribed Items" },
    only: { label: "Only subscribed", button: "Show Only Subscribed" }
  };
  var AGE_FILTERS = {
    any: { label: "Any Update Date", days: 0 },
    days30: { label: "Updated ≤30 Days", days: 30 },
    months6: { label: "Updated ≤6 Months", days: 183 },
    year: { label: "Updated ≤1 Year", days: 365 }
  };
  var VERSION_MODES = {
    hide: { label: "Hide Others" },
    dim: { label: "Dim Others" },
    badge: { label: "Badge Others" }
  };
  var SEEN_MODES = { off: { label: "Ignore Seen" }, fade: { label: "Fade Seen" }, new: { label: "Only New" } };
  var SETTINGS = {
    // The key predates the dim and only modes.
    filterEnabled: { key: "hideSubscribedItems", fallback: false },
    filterMode: { key: "filterMode", fallback: "hide", options: Object.keys(FILTER_MODES) },
    panelMode: { key: "panelMode", fallback: "wide", options: ["wide", "collapsed", "rail"] },
    // Distances from the edges the panel was dropped closest to.
    panelPosition: { key: "panelPosition", fallback: { side: "left", x: 20, edge: "bottom", y: 20 } },
    copyFormat: { key: "copyFormat", fallback: "ids", options: Object.keys(COPY_FORMATS) },
    copyTitles: { key: "copyTitles", fallback: false },
    collectCount: { key: "collectPageCount", fallback: 5 },
    sortOrder: { key: "sortOrder", fallback: "page", options: Object.keys(SORTS) },
    ageFilter: { key: "ageFilter", fallback: "any", options: Object.keys(AGE_FILTERS) },
    versionMode: { key: "versionMode", fallback: "hide", options: Object.keys(VERSION_MODES) },
    cardInfo: { key: "cardInfo", fallback: false },
    seenMode: { key: "seenMode", fallback: "off", options: Object.keys(SEEN_MODES) },
    endlessReview: { key: "reviewEndless", fallback: false }
  };
  function readSettings() {
    const values = {};
    for (const [name, { key, fallback, options }] of Object.entries(SETTINGS)) {
      const value = GM_getValue(key, fallback);
      values[name] = !options || options.includes(value) ? value : fallback;
    }
    if (GM_getValue(SETTINGS.panelMode.key, null) === null && GM_getValue("panelCollapsed", false))
      values.panelMode = "collapsed";
    return values;
  }
  var settings = readSettings();
  function saveSetting(name, value) {
    settings[name] = value;
    GM_setValue(SETTINGS[name].key, value);
  }

  // src/tracked-collections.js
  var TRACKED_COLLECTIONS_KEY = "trackedCollections";
  var trackedCollections = GM_getValue(TRACKED_COLLECTIONS_KEY, {});
  var trackedIndex = null;
  function trackedTitles(itemId2) {
    if (!trackedIndex) {
      trackedIndex = /* @__PURE__ */ new Map();
      for (const collection of Object.values(trackedCollections)) {
        for (const id of collection.ids) {
          if (!trackedIndex.has(id)) trackedIndex.set(id, []);
          trackedIndex.get(id).push(collection.title);
        }
      }
    }
    return trackedIndex.get(itemId2) ?? [];
  }
  function saveTrackedCollections() {
    GM_setValue(TRACKED_COLLECTIONS_KEY, trackedCollections);
    trackedIndex = null;
  }

  // src/versions.js
  var VERSION_TAG_RE = /^(?:(?:build|version|v)\s*\d+(?:\.\d+)*|\d+(?:\.\d+)+)$/i;
  var VERSIONS_KEY = "gameVersions";
  var listingApp = null;
  var version = "";
  var knownVersions = [];
  function itemVersions(details) {
    return (details.tags ?? []).map(({ tag }) => tag).filter((tag) => VERSION_TAG_RE.test(tag)).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  }
  function selectListingApp(appid) {
    if (listingApp !== null || appid === null) return;
    listingApp = appid;
    version = GM_getValue(VERSIONS_KEY, {})[listingApp] ?? "";
  }
  function forgetListingApp() {
    listingApp = null;
    version = "";
  }
  function saveVersion(value) {
    version = value;
    GM_setValue(VERSIONS_KEY, { ...GM_getValue(VERSIONS_KEY, {}), [listingApp]: version });
  }
  function updateKnownVersions(items) {
    const ofListingApp = items.map((item) => itemDetails.get(item.id)).filter((d) => d && isOfListingApp(d));
    knownVersions = itemVersions({ tags: ofListingApp.flatMap((d) => d.tags ?? []) }).filter(
      (v, index, all) => v !== all[index - 1]
    );
  }
  function isOfListingApp(details) {
    return String(details.consumer_app_id) === listingApp;
  }
  function matchesVersion(item) {
    if (!version) return true;
    const d = itemDetails.get(item.id);
    return Boolean(d) && (!isOfListingApp(d) || itemVersions(d).includes(version));
  }

  // src/card-info.js
  var RELATIVE_TIME = new Intl.RelativeTimeFormat("en");
  var AGE_UNITS = [
    ["year", 365],
    ["month", 30],
    ["week", 7],
    ["day", 1]
  ];
  function ago(seconds) {
    const days = Math.floor((Date.now() / 1e3 - seconds) / 86400);
    const unit = AGE_UNITS.find(([, length]) => days >= length);
    return unit ? RELATIVE_TIME.format(-Math.floor(days / unit[1]), unit[0]) : "less than a day ago";
  }
  function infoLine(details) {
    const versions = itemVersions(details);
    const { subscriptions, lifetime_subscriptions: lifetime } = details;
    const subs = `${COMPACT_NUMBER.format(subscriptions)} ${subscriptions === 1 ? "sub" : "subs"}`;
    const text = [`updated ${ago(details.time_updated)}`, subs];
    const title = [`Updated ${new Date(details.time_updated * 1e3).toLocaleDateString()}`];
    if (versions.length > 0) {
      const more = versions.length > 2 ? ` +${versions.length - 2}` : "";
      text.unshift(versions.slice(0, 2).join(", ") + more);
      title.unshift(`Tagged for ${versions.join(", ")}`);
    }
    if (lifetime > 0) {
      text.push(`${Math.min(100, Math.floor(subscriptions / lifetime * 100))}% kept`);
      title.push(
        `${FULL_NUMBER.format(subscriptions)} current of ${FULL_NUMBER.format(lifetime)} lifetime subscribers`
      );
    }
    return { className: "swh-note-info", parts: text, title: title.join("\n") };
  }
  var CONFLICT_PATTERN = /incompatib|not compatible|conflicts? with|doesn'?t work with|do not use with/i;
  function conflictHint(description) {
    if (!description || !CONFLICT_PATTERN.test(description)) return null;
    const sentence = description.split(/(?<=[.!?\n])/).find((part) => CONFLICT_PATTERN.test(part));
    return sentence?.trim().slice(0, 300) || null;
  }
  function noteLines(item) {
    const d = itemDetails.get(item.id);
    const lines2 = [];
    if (settings.versionMode === "badge" && d !== void 0 && !matchesVersion(item)) {
      const versions = d ? itemVersions(d) : [];
      lines2.push({
        className: "swh-note-badge",
        text: d ? `Not Tagged ${version}` : "Version Unknown",
        title: versions.length > 0 ? `Tagged for ${versions.join(", ")}` : "No game version tags"
      });
    }
    if (settings.cardInfo && d) lines2.push(infoLine(d));
    const conflict = d && conflictHint(d.description);
    if (conflict) lines2.push({ className: "swh-note-badge", text: "Conflict Hint", title: conflict });
    const collections = trackedTitles(item.id);
    if (collections.length > 0) {
      lines2.push({
        className: "swh-note-info",
        text: `In ${collections.length} tracked collection${collections.length === 1 ? "" : "s"}`,
        title: collections.join("\n")
      });
    }
    const note = itemNotes.get(item.id);
    if (note) {
      const tags = (note.tags ?? []).map((tag) => `#${tag}`).join(" ");
      lines2.push({
        className: "swh-note-info",
        text: [note.note, tags].filter(Boolean).join(" "),
        title: "Your private note"
      });
    }
    return lines2;
  }
  function updateNote(card, item) {
    const lines2 = noteLines(item);
    const key = lines2.map(({ text, parts }) => text ?? parts.join(" · ")).join("\n");
    const old = card.querySelector(".swh-note");
    if ((old?.dataset.key ?? "") === key) return;
    old?.remove();
    if (!key) return;
    const note = document.createElement("div");
    note.className = "swh-note";
    note.dataset.key = key;
    for (const { className, text, parts, title } of lines2) {
      const line = document.createElement("div");
      line.className = className;
      line.title = title;
      if (text) line.textContent = text;
      else
        parts.forEach((part, index) => {
          const span = document.createElement("span");
          span.textContent = index === 0 ? part : `· ${part}`;
          line.append(span, index < parts.length - 1 ? " " : "");
        });
      note.append(line);
    }
    const column = card.querySelector(".collectionItemDetails");
    if (column) column.insertBefore(note, column.querySelector(":scope > .workshopItemShortDesc"));
    else card.append(note);
  }

  // src/page.js
  function pageAppId() {
    const fromQuery = new URLSearchParams(location.search).get("appid");
    if (fromQuery && fromQuery !== "0") return fromQuery;
    const fromPath = /^\/app\/(\d+)\//.exec(location.pathname);
    if (fromPath) return fromPath[1];
    return document.querySelector("[data-appid]")?.dataset.appid ?? null;
  }
  function listingKey() {
    const url = new URL(location.href);
    url.searchParams.delete("p");
    url.hash = "";
    return url.href;
  }
  var IS_PAGED_LIST = /^\/workshop\/browse\/|\/myworkshopfiles/.test(location.pathname);
  var IS_DETAILS_PAGE = /\/filedetails\/?$/.test(location.pathname);
  var ITEM_SUBSCRIBE_SELECTOR = "#SubscribeItemBtn";

  // src/collect.js
  var EMPTY_PAGE_GRACE_MS = 4e3;
  var PAGE_LOAD_TIMEOUT_MS = 3e4;
  var collectedPages = 0;
  var lastCollectedPage = 0;
  var collecting = false;
  var collectRun = 0;
  var collectNotice = "";
  var collectProgress = "";
  function stopCollecting() {
    collecting = false;
    collectRun++;
  }
  function loadPageItems(page, appid) {
    const url = new URL(location.href);
    url.searchParams.set("p", page);
    url.hash = "";
    return new Promise((resolve) => {
      const frame = document.createElement("iframe");
      frame.setAttribute("aria-hidden", "true");
      frame.tabIndex = -1;
      frame.style.cssText = `
                position: fixed;
                left: -10000px;
                top: 0;
                width: 1280px;
                height: 900px;
                pointer-events: none;
            `;
      const timeout = setTimeout(() => finish(null), PAGE_LOAD_TIMEOUT_MS);
      function finish(items) {
        clearTimeout(timeout);
        frame.remove();
        resolve(items);
      }
      frame.addEventListener("load", () => {
        const start = Date.now();
        let lastCount = -1;
        const poll = () => {
          const doc = frame.contentDocument;
          if (!doc) return finish(null);
          const cards = findCards(doc);
          if (cards.length > 0 && cards.length === lastCount) {
            return finish(cards.map((card) => cardItem(card, appid)).filter((item) => item.id));
          }
          if (cards.length === 0 && Date.now() - start > EMPTY_PAGE_GRACE_MS) return finish([]);
          lastCount = cards.length;
          setTimeout(poll, 300);
        };
        poll();
      });
      frame.src = url.href;
      document.body.appendChild(frame);
    });
  }
  function lastLoadedPage() {
    return Math.max(Number(new URLSearchParams(location.search).get("p")) || 1, lastCollectedPage);
  }
  function markPageLoaded(page) {
    lastCollectedPage = page;
  }
  async function collectPages() {
    if (collecting) {
      stopCollecting();
      hooks.applyFilter();
      return;
    }
    collecting = true;
    const run = ++collectRun;
    const appid = pageAppId();
    let page = lastLoadedPage();
    let outcome = "";
    for (let done = 0; done < settings.collectCount; done++) {
      page++;
      collectProgress = `Stop (${done + 1}/${settings.collectCount})`;
      hooks.updateCollectButtons();
      const items = await loadPageItems(page, appid);
      if (run !== collectRun) return;
      if (items === null) {
        outcome = `Page ${page} Failed to Load`;
        break;
      }
      let added = 0;
      for (const item of items) {
        if (collected.has(item.id)) continue;
        collected.set(item.id, item);
        added++;
      }
      if (added === 0) {
        outcome = "No More Pages";
        break;
      }
      collectedPages++;
      lastCollectedPage = page;
      hooks.applyFilter();
    }
    collecting = false;
    hooks.applyFilter();
    if (outcome) {
      collectNotice = outcome;
      hooks.updateCollectButtons();
      setTimeout(() => {
        collectNotice = "";
        hooks.updateCollectButtons();
      }, 2500);
    }
  }
  function resetCollected() {
    collected.clear();
    collectedPages = 0;
    lastCollectedPage = 0;
    stopCollecting();
  }
  function forgetCollected() {
    resetCollected();
    hooks.applyFilter();
  }

  // src/collection-tools.js
  var collectionDialog = null;
  var collectionBody = null;
  function openCollection() {
    collectionBody.replaceChildren();
    const items = knownItems;
    const missing = items.filter((item) => !item.subscribed);
    const summary = document.createElement("div");
    summary.textContent = `You have ${items.length - missing.length} of ${items.length} items in this collection.`;
    const sizeText = document.createElement("div");
    const sizeButton = makeDialogButton("collection-size", "Compute Missing Size", async () => {
      sizeButton.disabled = true;
      try {
        await fetchDetails(knownItems, (text) => setText(sizeText, text));
        const bytes = missing.reduce((sum, item) => sum + Number(itemDetails.get(item.id)?.file_size || 0), 0);
        const unknown = missing.filter((item) => !itemDetails.get(item.id)).length;
        setText(
          sizeText,
          `The ${missing.length} items you do not have take about ${(bytes / 1e9).toFixed(2)} GB, an estimate; downloads may be compressed.` + (unknown > 0 ? ` ${unknown} of them are unavailable, so their size is unknown.` : "")
        );
      } catch (error) {
        console.error("[HideSubscribed] fetching collection details failed:", error);
        setText(sizeText, "Fetching the details failed; try again.");
      } finally {
        sizeButton.disabled = false;
      }
    });
    const healthText = document.createElement("div");
    const healthButton = makeDialogButton("collection-health", "Check Health", async () => {
      healthButton.disabled = true;
      try {
        await fetchDetails(knownItems, (text) => setText(healthText, text));
        const gone = [];
        const banned = [];
        const stale = [];
        const cutoff = Date.now() / 1e3 - 365 * 86400;
        for (const item of knownItems) {
          const d = itemDetails.get(item.id);
          if (!d) gone.push([item.id, item.title, ""]);
          else if (d.banned === 1) banned.push([item.id, d.title, d.ban_reason || "banned"]);
          else if (d.time_updated < cutoff)
            stale.push([
              item.id,
              d.title,
              `last updated ${new Date(d.time_updated * 1e3).toLocaleDateString()}`
            ]);
        }
        healthText.replaceChildren();
        if (gone.length + banned.length + stale.length === 0) {
          setText(healthText, "Nothing removed, banned or untouched for over a year.");
          return;
        }
        for (const [label, entries] of [
          ["Removed from the Workshop", gone],
          ["Banned", banned],
          ["Not updated for over a year", stale]
        ]) {
          if (entries.length === 0) continue;
          const heading = document.createElement("strong");
          heading.textContent = `${label} (${entries.length})`;
          const section = document.createElement("div");
          section.append(heading);
          for (const [id, title, extra] of entries) {
            const link = document.createElement("a");
            link.href = `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`;
            link.target = "_blank";
            link.textContent = `${title || id}${extra ? ` — ${extra}` : ""}`;
            section.append(document.createElement("br"), link);
          }
          healthText.append(section);
        }
      } catch (error) {
        console.error("[HideSubscribed] collection health check failed:", error);
        setText(healthText, "Fetching the details failed; try again.");
      } finally {
        healthButton.disabled = false;
      }
    });
    collectionBody.append(summary, sizeButton, sizeText, healthButton, healthText);
    const collectionId = new URLSearchParams(location.search).get("id");
    const trackedList = document.createElement("div");
    function renderTracked() {
      trackedList.replaceChildren();
      for (const [id, collection] of Object.entries(trackedCollections)) {
        const row = document.createElement("div");
        const label = document.createElement("span");
        label.textContent = `${collection.title} (${collection.ids.length} items, saved ${new Date(collection.savedAt).toLocaleDateString()}) `;
        const refresh = makeDialogButton(null, "Refresh", async () => {
          refresh.disabled = true;
          try {
            collection.ids = await fetchCollectionIds(id);
            collection.savedAt = Date.now();
            saveTrackedCollections();
            hooks.applyFilter();
          } catch (error) {
            console.error("[HideSubscribed] refreshing a tracked collection failed:", error);
            label.textContent = `${collection.title}: refresh failed, kept the old list. `;
          } finally {
            renderTracked();
          }
        });
        const remove = makeDialogButton(null, "Remove", () => {
          delete trackedCollections[id];
          saveTrackedCollections();
          hooks.applyFilter();
          renderTracked();
        });
        row.append(label, refresh, remove);
        trackedList.append(row);
      }
    }
    const trackButton = makeDialogButton("collection-track", "Track This Collection", () => {
      trackedCollections[collectionId] = {
        title: document.querySelector(".workshopItemTitle")?.textContent.trim() || document.title.split("::")[0].trim() || `Collection ${collectionId}`,
        ids: knownItems.map((item) => item.id),
        savedAt: Date.now()
      };
      saveTrackedCollections();
      hooks.applyFilter();
      renderTracked();
    });
    renderTracked();
    collectionBody.append(trackButton, trackedList);
    collectionDialog.showModal();
  }
  function createCollectionDialog() {
    collectionDialog = makeDialog("collection-tools", "Collection Tools", "Close the collection tools").dialog;
    collectionBody = document.createElement("div");
    collectionBody.className = "swh-dialog-body";
    collectionDialog.append(collectionBody);
    return collectionDialog;
  }

  // src/compare.js
  var COMPARE_MAX = 3;
  var compareSelection = /* @__PURE__ */ new Map();
  var compareDialog = null;
  var compareBody = null;
  function toggleCompare(item) {
    if (compareSelection.has(item.id)) compareSelection.delete(item.id);
    else if (compareSelection.size < COMPARE_MAX) compareSelection.set(item.id, item);
    hooks.applyFilter();
    if (compareDialog?.open) renderCompare();
  }
  function compareRow(label, value) {
    return { label, value };
  }
  function renderCompare(progress = "") {
    const items = [...compareSelection.values()];
    const rows = [
      compareRow("Updated", (d) => d ? new Date(d.time_updated * 1e3).toLocaleDateString() : "?"),
      compareRow("Size", (d) => d ? `${(Number(d.file_size) / 1e6).toFixed(1)} MB` : "?"),
      compareRow("Subscribers", (d) => d ? FULL_NUMBER.format(d.subscriptions) : "?"),
      compareRow(
        "Share kept",
        (d) => d && d.lifetime_subscriptions > 0 ? `${Math.floor(d.subscriptions / d.lifetime_subscriptions * 100)}%` : "?"
      ),
      compareRow("Favourites", (d) => d ? FULL_NUMBER.format(d.favorited) : "?"),
      compareRow(
        "Subscribers/day",
        (d) => d && d.time_created ? Math.round(d.subscriptions / Math.max(1, (Date.now() / 1e3 - d.time_created) / 86400)).toString() : "?"
      )
    ];
    const table = document.createElement("table");
    table.className = "swh-compare-table";
    const head = document.createElement("tr");
    head.append(document.createElement("th"));
    for (const item of items) {
      const th = document.createElement("th");
      const link = bbLink(ITEM_URL_PREFIX + item.id);
      const d = itemDetails.get(item.id);
      link.textContent = d?.title || item.title || item.id;
      const remove = makeDialogButton("", "✕", () => toggleCompare(item));
      setControlLabel(remove, `Remove ${d?.title || item.title || item.id} from the comparison`);
      th.append(link, " ", remove);
      head.append(th);
    }
    table.append(head);
    for (const { label, value } of rows) {
      const tr = document.createElement("tr");
      const th = document.createElement("th");
      th.textContent = label;
      tr.append(th);
      for (const item of items) {
        const td = document.createElement("td");
        td.textContent = value(itemDetails.get(item.id));
        tr.append(td);
      }
      table.append(tr);
    }
    compareBody.replaceChildren(table);
    if (progress) compareBody.append(progress);
  }
  async function openCompare() {
    compareDialog.showModal();
    try {
      await fetchDetails([...compareSelection.values()], renderCompare);
    } catch (error) {
      console.error("[HideSubscribed] fetching comparison details failed:", error);
    }
    renderCompare();
  }
  function createCompareDialog() {
    compareDialog = makeDialog("compare", "Compare Items", "Close the comparison").dialog;
    compareBody = document.createElement("div");
    compareBody.className = "swh-dialog-body";
    compareDialog.append(compareBody);
    return compareDialog;
  }

  // src/hide-rules.js
  var HIDE_RULES_KEY = "hideRules";
  var hideRules = GM_getValue(HIDE_RULES_KEY, []);
  var hideRulesDialog = null;
  var hideRulesList = null;
  function matchesHideRule(item) {
    if (hideRules.length === 0) return false;
    const d = itemDetails.get(item.id);
    const title = (d?.title || item.title || "").toLowerCase();
    return hideRules.some((rule) => {
      if (rule.type === "keyword") return title.includes(rule.value);
      if (!d) return false;
      if (rule.type === "description") return (d.description || "").toLowerCase().includes(rule.value);
      if (rule.type === "author") return String(d.creator) === rule.value;
      return false;
    });
  }
  function addHideRule(rule) {
    if (hideRules.some((other) => other.type === rule.type && other.value === rule.value)) return;
    hideRules = [...hideRules, rule];
    GM_setValue(HIDE_RULES_KEY, hideRules);
    hooks.applyFilter();
    if (hideRulesDialog?.open) renderHideRules();
  }
  function removeHideRule(index) {
    hideRules = hideRules.filter((_, other) => other !== index);
    GM_setValue(HIDE_RULES_KEY, hideRules);
    hooks.applyFilter();
    renderHideRules();
  }
  function renderHideRules() {
    const rows = hideRules.map((rule, index) => {
      const row = document.createElement("div");
      row.className = "swh-list-row";
      const text = document.createElement("span");
      text.textContent = rule.label;
      row.append(
        text,
        makeDialogButton("", "Remove", () => removeHideRule(index))
      );
      return row;
    });
    hideRulesList.replaceChildren(...rows);
    if (rows.length === 0) hideRulesList.textContent = "No rules. Add one above, or use Hide Author in a preview.";
  }
  function openHideRules() {
    renderHideRules();
    hideRulesDialog.showModal();
  }
  function createHideRulesDialog() {
    hideRulesDialog = makeDialog("hide-rules", "Hide Rules", "Close the rules").dialog;
    const ruleValue = document.createElement("input");
    ruleValue.id = "hide-subscribed-rule-value";
    ruleValue.className = "swh-note-input";
    ruleValue.placeholder = "keyword, or the author’s Steam ID";
    const ruleType = document.createElement("select");
    ruleType.id = "hide-subscribed-rule-type";
    for (const [value, label] of [
      ["keyword", "Title keyword"],
      ["description", "Description keyword"],
      ["author", "Author Steam ID"]
    ])
      ruleType.add(new Option(label, value));
    const ruleAdd = makeDialogButton("rule-add", "Add Rule", () => {
      const value = ruleValue.value.trim();
      if (!value) return;
      const label = `${ruleType.selectedOptions[0].textContent}: ${value}`;
      addHideRule({
        type: ruleType.value,
        value: ruleType.value === "author" ? value : value.toLowerCase(),
        label
      });
      ruleValue.value = "";
    });
    const ruleForm = document.createElement("div");
    ruleForm.className = "swh-dialog-row";
    ruleForm.append(ruleValue, ruleType, ruleAdd);
    hideRulesList = document.createElement("div");
    hideRulesList.className = "swh-dialog-body";
    hideRulesDialog.append(ruleForm, hideRulesList);
    return hideRulesDialog;
  }

  // src/item-page.js
  var ANY_ITEM_ID_RE = /\/(?:sharedfiles|workshop)\/filedetails\/\?id=(\d+)/;
  function parseItemPage(html) {
    const page = new DOMParser().parseFromString(html, "text/html");
    const required = [];
    for (const link of page.querySelectorAll("#RequiredItems a[href]")) {
      const match = ANY_ITEM_ID_RE.exec(link.getAttribute("href"));
      const title = link.textContent.trim().replace(/\s+/g, " ");
      if (match && title) required.push({ id: match[1], title, subscribed: link.dataset.subscribed === "1" });
    }
    return { required, shots: parseScreenshots(html) };
  }
  function parseScreenshots(html) {
    const block = /rgFullScreenshotURLs\s*=\s*\[([\s\S]*?)\]/.exec(html);
    const shots = [];
    if (!block) return shots;
    for (const match of block[1].matchAll(/'url'\s*:\s*'(https:[^']+)'/g)) {
      const url = match[1].split("?")[0];
      if (!shots.includes(url)) shots.push(url);
    }
    return shots;
  }

  // src/not-interested.js
  var NOT_INTERESTED_KEY = "notInterested";
  var notInterested = new Map(GM_getValue(NOT_INTERESTED_KEY, []));
  function isRejected(item) {
    return !item.subscribed && notInterested.has(item.id);
  }
  function syncNotInterested() {
    notInterested = new Map(GM_getValue(NOT_INTERESTED_KEY, []));
  }
  function setNotInterested({ id, title }, rejected) {
    syncNotInterested();
    if (rejected) notInterested.set(id, title);
    else notInterested.delete(id);
    GM_setValue(NOT_INTERESTED_KEY, [...notInterested]);
    hooks.applyFilter();
    hooks.updatePreview();
  }

  // src/seen.js
  var SEEN_KEY = "seenItems";
  var SEEN_CAP = 5e3;
  var seenIds = new Set(GM_getValue(SEEN_KEY, []));
  var seenObserver = null;
  var seenTimers = /* @__PURE__ */ new Map();
  var seenSaveTimer = null;
  function markSeen(id) {
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    if (seenIds.size > SEEN_CAP) seenIds = new Set([...seenIds].slice(-SEEN_CAP));
    clearTimeout(seenSaveTimer);
    seenSaveTimer = setTimeout(() => GM_setValue(SEEN_KEY, [...seenIds]), 2e3);
    scheduleApplyFilter();
  }
  function watchSeen(card, item) {
    if (!item.id) return;
    card.seenItemId = item.id;
    if (settings.seenMode === "off" || seenIds.has(item.id)) return;
    seenObserver?.observe(card);
  }
  function changeSeenMode(value) {
    saveSetting("seenMode", value);
    hooks.applyFilter();
  }
  function clearSeen() {
    seenIds = /* @__PURE__ */ new Set();
    GM_setValue(SEEN_KEY, []);
    hooks.applyFilter();
  }
  function startSeenTracking() {
    seenObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = entry.target;
          clearTimeout(seenTimers.get(card));
          seenTimers.delete(card);
          if (!entry.isIntersecting || settings.seenMode === "off") continue;
          seenTimers.set(
            card,
            setTimeout(() => {
              seenTimers.delete(card);
              seenObserver.unobserve(card);
              markSeen(card.seenItemId);
            }, 1e3)
          );
        }
      },
      { threshold: [0.5] }
    );
    document.addEventListener(
      "click",
      (event) => {
        const link = event.target.closest?.('a[href*="/sharedfiles/filedetails/"]');
        if (link) markSeen(itemId(link));
      },
      true
    );
  }

  // src/item-view.js
  function keeps(subscribed) {
    return !settings.filterEnabled || settings.filterMode === "only" === subscribed;
  }
  function needsDetails() {
    return AGE_FILTERS[settings.ageFilter].days > 0 || Boolean(SORTS[settings.sortOrder].key) || version !== "" || settings.cardInfo || hideRules.some((rule) => rule.type !== "keyword");
  }
  function ageKeep(item) {
    const days = AGE_FILTERS[settings.ageFilter].days;
    if (!days) return true;
    const d = itemDetails.get(item.id);
    return Boolean(d) && d.time_updated * 1e3 >= Date.now() - days * 864e5;
  }
  function itemView(item) {
    if (isRejected(item) || !ageKeep(item) || matchesHideRule(item)) return "hide";
    if (settings.seenMode === "new" && seenIds.has(item.id)) return "hide";
    const views = [];
    if (!keeps(item.subscribed)) views.push(settings.filterMode === "dim" ? "dim" : "hide");
    if (settings.versionMode !== "badge" && !matchesVersion(item)) views.push(settings.versionMode);
    return views.includes("hide") ? "hide" : views[0] ?? "show";
  }

  // src/log.js
  var debugMode = false;
  function log(...args) {
    if (debugMode) console.log("[HideSubscribed]", ...args);
  }

  // src/panel-position.js
  var DRAG_THRESHOLD = 4;
  function viewport() {
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    return { width, height };
  }
  function nearestEdges({ left, top, width, height }, view) {
    const right = view.width - left - width;
    const bottom = view.height - top - height;
    return {
      side: right < left ? "right" : "left",
      x: Math.max(0, Math.round(Math.min(left, right))),
      edge: bottom <= top ? "bottom" : "top",
      y: Math.max(0, Math.round(Math.min(top, bottom)))
    };
  }
  function visibleDistance(distance, size, available) {
    return Math.max(0, Math.min(distance, available - size));
  }
  function placePanel(panel2, { side, x, edge, y }) {
    const view = viewport();
    const distanceX = `${visibleDistance(x, panel2.offsetWidth, view.width)}px`;
    const distanceY = `${visibleDistance(y, panel2.offsetHeight, view.height)}px`;
    panel2.style.left = side === "left" ? distanceX : "auto";
    panel2.style.right = side === "right" ? distanceX : "auto";
    panel2.style.top = edge === "top" ? distanceY : "auto";
    panel2.style.bottom = edge === "bottom" ? distanceY : "auto";
  }
  function makeMovable(panel2, handle, moveButton, onDragStart) {
    let position = settings.panelPosition;
    let start = null;
    let dragged = false;
    handle.style.touchAction = "none";
    handle.style.userSelect = "none";
    handle.style.cursor = "move";
    handle.addEventListener("pointerdown", (event) => {
      const control = event.target.closest("button");
      if (event.button !== 0 || !event.isPrimary || control && control !== moveButton) return;
      dragged = false;
      start = { pointerX: event.clientX, pointerY: event.clientY, rect: panel2.getBoundingClientRect() };
    });
    document.addEventListener("pointermove", (event) => {
      if (!start || !event.isPrimary) return;
      const moveX = event.clientX - start.pointerX;
      const moveY = event.clientY - start.pointerY;
      if (!dragged) {
        if (Math.hypot(moveX, moveY) < DRAG_THRESHOLD) return;
        dragged = true;
        handle.setPointerCapture(event.pointerId);
        onDragStart();
      }
      const { left, top, width, height } = start.rect;
      position = nearestEdges({ left: left + moveX, top: top + moveY, width, height }, viewport());
      placePanel(panel2, position);
    });
    const finish = (event) => {
      if (!start || !event.isPrimary) return;
      start = null;
      if (dragged) saveSetting("panelPosition", position);
    };
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    moveButton.addEventListener("click", (event) => {
      if (dragged && event.detail > 0) return;
      position = { ...position, side: position.side === "left" ? "right" : "left" };
      saveSetting("panelPosition", position);
      placePanel(panel2, position);
    });
    const place = () => placePanel(panel2, position);
    window.addEventListener("resize", place);
    new ResizeObserver(place).observe(panel2);
    place();
  }

  // src/subscriptions.js
  var subsDialog = null;
  var subsBody = null;
  var SUBS_KEY = "mySubscriptions";
  var mySubs = GM_getValue(SUBS_KEY, null);
  var UPDATES_KEY = "subscriptionUpdateTimes";
  var updateTimes = GM_getValue(UPDATES_KEY, {});
  var SNAPSHOTS_KEY = "subscriptionSnapshots";
  var snapshots = GM_getValue(SNAPSHOTS_KEY, {});
  function saveMySubscriptions(items) {
    mySubs = { fetchedAt: Date.now(), items };
    GM_setValue(SUBS_KEY, mySubs);
    hooks.updateReviewButtons();
  }
  function renderSubscriptions(status2 = "") {
    subsBody.replaceChildren();
    const summary = document.createElement("div");
    summary.textContent = mySubs ? `${mySubs.items.length} subscribed items, loaded ${new Date(mySubs.fetchedAt).toLocaleString()}.` : "Your subscribed items have not been loaded yet.";
    const refresh = makeDialogButton("subs-refresh", mySubs ? "Reload From Steam" : "Load From Steam", async () => {
      refresh.disabled = true;
      try {
        const items = await loadMySubscriptions((text) => setText(statusText, text));
        saveMySubscriptions(items);
        renderSubscriptions();
      } catch (error) {
        console.error("[HideSubscribed] loading subscriptions failed:", error);
        setText(
          statusText,
          error.message.includes("Log into") ? error.message : `Loading failed: ${error.message}`
        );
        refresh.disabled = false;
      }
    });
    const statusText = document.createElement("div");
    setText(statusText, status2);
    subsBody.append(summary, refresh, statusText);
    if (lastBulk?.items.length > 0) {
      const undoRow = document.createElement("div");
      const undoLabel = document.createElement("span");
      undoLabel.textContent = `Last bulk subscribe: ${lastBulk.items.length} items at ${new Date(lastBulk.at).toLocaleString()}. `;
      const undoButton = makeDialogButton("subs-undo-bulk", "Undo Bulk Subscribe", async () => {
        undoButton.disabled = true;
        const sessionid = steamSessionId();
        if (!sessionid) {
          setText(statusText, "Steam session not found; reload the page.");
          undoButton.disabled = false;
          return;
        }
        const remaining = [];
        let undone = 0;
        for (let index = 0; index < lastBulk.items.length; index++) {
          const item = lastBulk.items[index];
          setText(statusText, `Unsubscribing ${index + 1}/${lastBulk.items.length}…`);
          try {
            await requestUnsubscribe(item, sessionid);
            undone++;
            if (mySubs) {
              mySubs = { ...mySubs, items: mySubs.items.filter((other) => other.id !== item.id) };
              GM_setValue(SUBS_KEY, mySubs);
            }
          } catch (error) {
            console.error(`[HideSubscribed] undoing the subscription to ${item.id} failed:`, error);
            remaining.push(item);
          }
        }
        saveLastBulk(remaining.length > 0 ? { ...lastBulk, items: remaining } : null);
        hooks.updateReviewButtons();
        renderSubscriptions(
          `Undone ${undone}` + (remaining.length > 0 ? `, ${remaining.length} failed; undo again to retry.` : ".")
        );
      });
      undoRow.append(undoLabel, undoButton);
      subsBody.append(undoRow);
    }
    const updatesBox = document.createElement("div");
    const checkUpdates = makeDialogButton("subs-check-updates", "What Changed?", async () => {
      if (!mySubs) {
        setText(statusText, "Load your subscriptions from Steam first.");
        return;
      }
      checkUpdates.disabled = true;
      updatesBox.replaceChildren();
      try {
        await fetchDetails(mySubs.items, (text) => setText(statusText, text));
        const known = mySubs.items.filter((item) => itemDetails.get(item.id));
        const hasBaseline = known.some((item) => updateTimes[item.id] !== void 0);
        if (!hasBaseline) {
          for (const item of known) updateTimes[item.id] = itemDetails.get(item.id).time_updated;
          GM_setValue(UPDATES_KEY, updateTimes);
          setText(statusText, `Baseline saved for ${known.length} items; check again after mods update.`);
          return;
        }
        const changed = known.filter((item) => {
          const seen = updateTimes[item.id];
          return seen !== void 0 && itemDetails.get(item.id).time_updated > seen;
        });
        if (changed.length === 0) {
          setText(statusText, "No updates since the last check.");
          return;
        }
        setText(statusText, `${changed.length} items updated since the last check.`);
        for (const item of changed) {
          const details = itemDetails.get(item.id);
          const row = document.createElement("div");
          row.className = "swh-list-row";
          const link = document.createElement("a");
          link.href = ITEM_URL_PREFIX + item.id;
          link.target = "_blank";
          link.textContent = `${details.title || item.title} — updated ${new Date(details.time_updated * 1e3).toLocaleDateString()}`;
          const logBox = document.createElement("div");
          const logButton = makeDialogButton(null, "Changelog", async () => {
            logButton.disabled = true;
            try {
              const entries = await fetchChangelog(item.id);
              logBox.textContent = entries.length > 0 ? entries.join("\n\n") : "No changelog entries.";
            } catch (error) {
              console.error(`[HideSubscribed] loading the changelog of ${item.id} failed:`, error);
              logBox.textContent = "Changelog failed to load.";
            }
          });
          row.append(link, logButton, logBox);
          updatesBox.append(row);
        }
        const markSeen2 = makeDialogButton("subs-mark-seen", "Mark All Seen", () => {
          for (const item of known) updateTimes[item.id] = itemDetails.get(item.id).time_updated;
          GM_setValue(UPDATES_KEY, updateTimes);
          updatesBox.replaceChildren();
          setText(statusText, "All current versions marked as seen.");
        });
        updatesBox.append(markSeen2);
      } catch (error) {
        console.error("[HideSubscribed] checking for updates failed:", error);
        setText(statusText, "Checking for updates failed; try again.");
      } finally {
        checkUpdates.disabled = false;
      }
    });
    subsBody.append(checkUpdates, updatesBox);
    const vanishedBox = document.createElement("div");
    const findVanished = makeDialogButton("subs-find-vanished", "Find Vanished Mods", async () => {
      if (!mySubs) {
        setText(statusText, "Load your subscriptions from Steam first.");
        return;
      }
      findVanished.disabled = true;
      vanishedBox.replaceChildren();
      try {
        await fetchDetails(mySubs.items, (text) => setText(statusText, text));
        const vanished = mySubs.items.filter((item) => !itemDetails.get(item.id));
        if (vanished.length === 0) {
          setText(statusText, "Every subscribed item is still on the Workshop.");
          return;
        }
        setText(statusText, `${vanished.length} subscribed items are gone from the Workshop.`);
        for (const item of vanished) {
          const row = document.createElement("div");
          row.className = "swh-list-row";
          const label = document.createElement("span");
          label.textContent = `${item.title} (${item.id}) — removed or hidden `;
          const unsubscribe = makeDialogButton(null, "Unsubscribe", async () => {
            unsubscribe.disabled = true;
            try {
              const sessionid = steamSessionId();
              if (!sessionid) throw new Error("Steam session not found; reload the page.");
              await requestUnsubscribe(item, sessionid);
              mySubs = { ...mySubs, items: mySubs.items.filter((other) => other.id !== item.id) };
              GM_setValue(SUBS_KEY, mySubs);
              hooks.updateReviewButtons();
              row.replaceChildren(`${item.title} — Unsubscribed ✓`);
            } catch (error) {
              console.error(`[HideSubscribed] unsubscribing from ${item.id} failed:`, error);
              unsubscribe.disabled = false;
              unsubscribe.textContent = "Failed, Retry";
            }
          });
          row.append(label, unsubscribe);
          vanishedBox.append(row);
        }
      } catch (error) {
        console.error("[HideSubscribed] finding vanished mods failed:", error);
        setText(statusText, "Checking for vanished mods failed; try again.");
      } finally {
        findVanished.disabled = false;
      }
    });
    subsBody.append(findVanished, vanishedBox);
    const snapshotBox = document.createElement("div");
    const snapshotName = document.createElement("input");
    snapshotName.id = "hide-subscribed-snapshot-name";
    snapshotName.placeholder = "Snapshot name…";
    const saveSnapshot = makeDialogButton("subs-save-snapshot", "Save Snapshot", () => {
      if (!mySubs) {
        setText(statusText, "Load your subscriptions from Steam first.");
        return;
      }
      const name = snapshotName.value.trim() || `Snapshot ${Object.keys(snapshots).length + 1}`;
      snapshots[name] = { at: Date.now(), items: mySubs.items };
      GM_setValue(SNAPSHOTS_KEY, snapshots);
      renderSubscriptions(`Saved “${name}” with ${mySubs.items.length} items.`);
    });
    subsBody.append(snapshotName, saveSnapshot, snapshotBox);
    for (const [name, snapshot] of Object.entries(snapshots)) {
      const row = document.createElement("div");
      row.className = "swh-list-row";
      const label = document.createElement("span");
      label.textContent = `${name}: ${snapshot.items.length} items, ${new Date(snapshot.at).toLocaleDateString()} `;
      const compareBox = document.createElement("div");
      const compare = makeDialogButton(null, "Compare", () => {
        if (!mySubs) {
          setText(statusText, "Load your subscriptions from Steam first.");
          return;
        }
        const current = new Set(mySubs.items.map((item) => item.id));
        const inSnapshot = new Set(snapshot.items.map((item) => item.id));
        const added = mySubs.items.filter((item) => !inSnapshot.has(item.id));
        const removed = snapshot.items.filter((item) => !current.has(item.id));
        compareBox.textContent = `Since “${name}”: ${added.length} new, ${removed.length} gone.
` + (added.length > 0 ? `New: ${added.map((item) => item.title).join(", ")}
` : "") + (removed.length > 0 ? `Gone: ${removed.map((item) => item.title).join(", ")}` : "");
      });
      const restore = makeDialogButton(null, "Restore Missing", async () => {
        if (!mySubs) {
          setText(statusText, "Load your subscriptions from Steam first.");
          return;
        }
        const sessionid = steamSessionId();
        if (!sessionid) {
          setText(statusText, "Steam session not found; reload the page.");
          return;
        }
        const current = new Set(mySubs.items.map((item) => item.id));
        const missing = snapshot.items.filter((item) => !current.has(item.id));
        if (missing.length === 0) {
          setText(statusText, "Nothing to restore; the snapshot is fully subscribed.");
          return;
        }
        restore.disabled = true;
        let restored = 0;
        let failed = 0;
        for (let index = 0; index < missing.length; index++) {
          const item = missing[index];
          setText(statusText, `Restoring ${index + 1}/${missing.length}…`);
          try {
            await requestSubscribe(item, sessionid);
            mySubs = { ...mySubs, items: [...mySubs.items, item] };
            restored++;
          } catch (error) {
            console.error(`[HideSubscribed] restoring ${item.id} failed:`, error);
            failed++;
          }
        }
        GM_setValue(SUBS_KEY, mySubs);
        hooks.updateReviewButtons();
        renderSubscriptions(`Restored ${restored}` + (failed > 0 ? `, ${failed} failed.` : "."));
      });
      const exportButton = makeDialogButton(null, "Export", async () => {
        try {
          await navigator.clipboard.writeText(JSON.stringify({ name, ...snapshot }, null, 2));
          exportButton.textContent = "Copied";
        } catch (error) {
          console.error("[HideSubscribed] exporting a snapshot failed:", error);
          exportButton.textContent = "Copy failed";
        }
      });
      const remove = makeDialogButton(null, "Delete", () => {
        delete snapshots[name];
        GM_setValue(SNAPSHOTS_KEY, snapshots);
        renderSubscriptions(`Deleted “${name}”.`);
      });
      row.append(label, compare, restore, exportButton, remove, compareBox);
      snapshotBox.append(row);
    }
    if (mySubs) {
      const filter = document.createElement("input");
      filter.id = "hide-subscribed-subs-filter";
      filter.placeholder = "Filter by title…";
      const list = document.createElement("div");
      const rows = [];
      for (const item of mySubs.items) {
        const row = document.createElement("div");
        row.className = "swh-list-row";
        const link = document.createElement("a");
        link.href = ITEM_URL_PREFIX + item.id;
        link.target = "_blank";
        link.textContent = item.title;
        const unsubscribe = makeDialogButton(null, "Unsubscribe", async () => {
          unsubscribe.disabled = true;
          try {
            const sessionid = steamSessionId();
            if (!sessionid) throw new Error("Steam session not found; reload the page.");
            await requestUnsubscribe(item, sessionid);
            mySubs = { ...mySubs, items: mySubs.items.filter((other) => other.id !== item.id) };
            GM_setValue(SUBS_KEY, mySubs);
            hooks.updateReviewButtons();
            row.replaceChildren("Unsubscribed ✓");
          } catch (error) {
            console.error(`[HideSubscribed] unsubscribing from ${item.id} failed:`, error);
            unsubscribe.disabled = false;
            unsubscribe.textContent = "Failed, Retry";
          }
        });
        row.append(link, unsubscribe);
        rows.push({ row, title: item.title.toLowerCase() });
        list.append(row);
      }
      filter.addEventListener("input", () => {
        const query = filter.value.trim().toLowerCase();
        for (const { row, title } of rows) row.style.display = title.includes(query) ? "" : "none";
      });
      subsBody.append(filter, list);
    }
  }
  function openSubscriptions() {
    renderSubscriptions();
    subsDialog.showModal();
  }
  function createSubscriptionsDialog() {
    subsDialog = makeDialog("subscriptions", "My Subscriptions", "Close subscriptions").dialog;
    subsBody = document.createElement("div");
    subsBody.className = "swh-dialog-body";
    subsDialog.append(subsBody);
    return subsDialog;
  }

  // src/view-details.js
  var FIND_VERSIONS = "find";
  var detailsBusy = false;
  var detailsFailed = false;
  async function loadViewDetails() {
    detailsBusy = true;
    try {
      await fetchDetails(knownItems, hooks.setDetailsStatus);
      hooks.setDetailsStatus("");
    } catch (error) {
      console.error("[HideSubscribed] fetching details failed:", error);
      detailsFailed = true;
      hooks.setDetailsStatus("Details Fetch Failed");
    } finally {
      detailsBusy = false;
    }
    hooks.applyFilter();
  }
  function loadMissingDetails() {
    if (!detailsBusy && !detailsFailed && knownItems.some((item) => !itemDetails.has(item.id))) loadViewDetails();
  }
  function allowDetailsRetry() {
    detailsFailed = false;
  }
  function viewDetailsChanged() {
    allowDetailsRetry();
    hooks.applyFilter();
  }
  async function findVersions() {
    if (detailsBusy) return;
    detailsFailed = false;
    await loadViewDetails();
    if (detailsFailed) return;
    hooks.setDetailsStatus(
      knownVersions.length > 0 ? `${knownVersions.length} Versions Found` : "No Version Tags Found"
    );
  }
  function changeVersion(value) {
    if (value === FIND_VERSIONS) {
      hooks.updateVersionSelects();
      findVersions();
      return;
    }
    saveVersion(value);
    if (!detailsBusy) hooks.setDetailsStatus("");
    viewDetailsChanged();
  }
  function changeVersionMode(value) {
    saveSetting("versionMode", value);
    viewDetailsChanged();
  }
  function changeCardInfo(enabled) {
    saveSetting("cardInfo", enabled);
    viewDetailsChanged();
  }

  // src/main.js
  var DIM_OPACITY = "0.3";
  var panel = null;
  var button = null;
  var openButton = null;
  var modeSelect = null;
  var formatSelect = null;
  var copyRow = null;
  var copyButton = null;
  var titlesToggle = null;
  var header = null;
  var content = null;
  var itemSubscribeButton = null;
  var hasList = true;
  var status = null;
  var collectButton = null;
  var forgetButton = null;
  var REVIEW_KEY = "reviewQueue";
  var REVIEW_TAB = "steam-workshop-helper-review";
  var PREVIEW_IMAGE_QUERY = "?imw=640&imh=360&ima=fit&impolicy=Letterbox&letterbox=false";
  var PREVIEW_SHOT_QUERY = "?imw=150&imh=150&ima=fit&impolicy=Letterbox&letterbox=false";
  var review = GM_getValue(REVIEW_KEY, null);
  var reviewButton = null;
  var pasteButton = null;
  var resumeButton = null;
  var reviewRow = null;
  var reviewNextButton = null;
  var reviewStopButton = null;
  var reviewRejectButton = null;
  var reviewLaterButton = null;
  var notInterestedButton = null;
  var notInterestedDialog = null;
  var notInterestedList = null;
  var preview = null;
  var previewParts = null;
  var previewLoading = false;
  var previewFailed = false;
  var singlePreview = null;
  function previewQueue() {
    return singlePreview ?? review;
  }
  var previewPreload = document.createElement("img");
  var reviewChoice = null;
  var reviewChoiceText = null;
  var reviewResumeChoice = null;
  var reviewAddChoice = null;
  var previewSubscribes = /* @__PURE__ */ new Map();
  var compareButton = null;
  var notesButton = null;
  var hideRulesButton = null;
  var seenSelect = null;
  var seenClearButton = null;
  var collectionButton = null;
  var reviewSummaryDialog = null;
  var reviewSummaryBody = null;
  var lastFinishedReview = null;
  var pasteDialog = null;
  var pasteText = null;
  var pasteCollection = null;
  var pasteStatus = null;
  var endlessCheckbox = null;
  var subsButton = null;
  var itemPages = /* @__PURE__ */ new Map();
  var collectKey = null;
  var versionSelect = null;
  var versionModeSelect = null;
  var railVersionSelect = null;
  var cardInfoToggle = null;
  var sortSelect = null;
  var ageSelect = null;
  var detailsStatus = null;
  var subscribeAllButton = null;
  var rail = null;
  var collapseButton = null;
  var layoutButton = null;
  var configPopover = null;
  var configAnchor = null;
  var configKind = null;
  var railDetailsStatus = null;
  var railCollectButton = null;
  var railCollectInput = null;
  var railForgetButton = null;
  var railFilterCount = null;
  var collectCountInput = null;
  var railButtons = {};
  function cardAction(name, iconName, title, onClick) {
    const control = document.createElement("button");
    control.type = "button";
    control.className = "swh-card-action";
    control.dataset.action = name;
    control.append(icon(iconName));
    setControlLabel(control, title);
    control.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return control;
  }
  function updateCardActions(card, item) {
    if (!item.id) return;
    let actions = card.querySelector(":scope > .swh-card-actions");
    if (!actions) {
      if (card.ownerDocument.defaultView.getComputedStyle(card).position === "static")
        card.style.position = "relative";
      actions = document.createElement("div");
      actions.className = "swh-card-actions";
      actions.append(
        cardAction("note", "note", "Add a private note or tags to this item", () => openNoteEditor(actions.item)),
        cardAction(
          "compare",
          "compare",
          "Compare this item with up to two others",
          () => toggleCompare(actions.item)
        ),
        cardAction(
          "preview",
          "eye",
          "Preview this item here, without starting a review",
          () => openCardPreview(actions.item)
        ),
        cardAction(
          "reject",
          "reject",
          "Not interested: hide this item everywhere until you restore it",
          () => setNotInterested(actions.item, !notInterested.has(actions.item.id))
        )
      );
      card.append(actions);
    }
    actions.item = item;
    setControlDisabled(actions.querySelector('[data-action="reject"]'), item.subscribed);
    const compare = actions.querySelector('[data-action="compare"]');
    const selected = compareSelection.has(item.id);
    compare.classList.toggle("swh-active", selected);
    setControlLabel(
      compare,
      selected ? "Remove this item from the comparison" : "Compare this item with up to two others"
    );
    setControlDisabled(compare, !selected && compareSelection.size >= COMPARE_MAX);
    actions.querySelector('[data-action="note"]').classList.toggle("swh-active", itemNotes.has(item.id));
  }
  function updateVersionSelects() {
    const entries = [["", "Any Game Version"], ...knownVersions.map((v) => [v, `For ${v}`])];
    if (version && !knownVersions.includes(version)) entries.push([version, `For ${version}`]);
    if (knownItems.some((item) => !itemDetails.has(item.id))) entries.push([FIND_VERSIONS, "Find Versions…"]);
    const key = JSON.stringify(entries);
    for (const select of [versionSelect, railVersionSelect]) {
      if (!select) continue;
      if (select.dataset.key !== key) {
        select.dataset.key = key;
        select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
      }
      select.value = version;
    }
  }
  function applyFilter() {
    forgetOtherListing();
    const cards = findCards();
    const appid = pageAppId();
    selectListingApp(appid);
    const known = /* @__PURE__ */ new Map();
    const cardsById2 = /* @__PURE__ */ new Map();
    for (const card of cards) {
      const item = cardItem(card, appid);
      if (item.id) {
        known.set(item.id, item);
        cardsById2.set(item.id, card);
      }
      const view = itemView(item);
      const display = view === "hide" ? "none" : "";
      const faded = settings.seenMode === "fade" && seenIds.has(item.id);
      const opacity = view === "dim" || faded ? DIM_OPACITY : "";
      if (card.style.display !== display) card.style.display = display;
      if (card.style.opacity !== opacity) card.style.opacity = opacity;
      updateNote(card, item);
      updateCardActions(card, item);
      watchSeen(card, item);
    }
    for (const [id, item] of collected) if (!known.has(id)) known.set(id, item);
    const items = [...known.values()];
    setKnownItems(items, cardsById2);
    updateKnownVersions(items);
    updateVersionSelects();
    if (settings.sortOrder !== "page") {
      items.sort(sortComparator(settings.sortOrder));
      sortCards(items, cardsById2);
    }
    const subscribedCount = items.filter((item) => item.subscribed).length;
    setListedItems(items.filter((item) => itemView(item) === "show"));
    updateOpenButton();
    updateReviewButtons();
    updateSubscribeAllButton();
    updateCopyButton();
    updateCollectButtons();
    updateButton();
    updateStatus(cards.length, subscribedCount, items.length);
    if (needsDetails()) loadMissingDetails();
    log(`processed ${items.length} items, ${subscribedCount} subscribed`);
    return { cards: cards.length, subscribed: subscribedCount };
  }
  function forgetOtherListing() {
    const key = listingKey();
    if (key === collectKey) return;
    collectKey = key;
    allowDetailsRetry();
    forgetListingApp();
    resetCollected();
    abandonBulkSubscribe();
  }
  function changeCollectCount(value) {
    const count = Math.round(Number(value));
    if (count >= 1 && count <= 50) {
      saveSetting("collectCount", count);
    }
    if (collectCountInput) collectCountInput.value = settings.collectCount;
    if (railCollectInput) railCollectInput.value = settings.collectCount;
    updateCollectButtons();
  }
  function openListedItems() {
    if (listedItems.length === 0) return;
    for (const { id } of listedItems) window.open(ITEM_URL_PREFIX + id, "_blank");
  }
  function saveReview(value) {
    review = value;
    GM_setValue(REVIEW_KEY, review);
    refreshReview();
  }
  function syncReview() {
    review = GM_getValue(REVIEW_KEY, null);
    syncNotInterested();
    refreshReview();
  }
  function startReview() {
    if (listedItems.length === 0) return;
    syncReview();
    if (!review) {
      replaceReview();
      return;
    }
    const left = review.items.length - review.position;
    reviewChoiceText.textContent = `${left} of ${review.items.length} items are left in your last review.`;
    const added = unqueuedItems().length;
    reviewAddChoice.textContent = `Add ${added} New`;
    reviewAddChoice.disabled = added === 0;
    reviewChoice.showModal();
    reviewResumeChoice.focus();
  }
  function toReviewItems(items) {
    return items.map(({ id, title }) => ({ id, title }));
  }
  function unqueuedItems() {
    const queued = new Set(review?.items.map((item) => item.id));
    return listedItems.filter((item) => !queued.has(item.id));
  }
  function replaceReview() {
    saveReview({ items: toReviewItems(listedItems), position: 0 });
    openPreview();
  }
  function extendReview() {
    syncReview();
    const items = [...review?.items ?? [], ...toReviewItems(unqueuedItems())];
    saveReview({ items, position: review?.position ?? 0 });
    openPreview();
  }
  function resumeReview() {
    syncReview();
    if (review) openPreview();
  }
  function reviewIndex() {
    if (!review || !IS_DETAILS_PAGE) return -1;
    const id = new URLSearchParams(location.search).get("id");
    return review.items.findIndex((item) => item.id === id);
  }
  function leaveItem(index, postpone = false) {
    const items = [...review.items];
    if (postpone) items.push(...items.splice(index, 1));
    const position = postpone ? index : index + 1;
    previewFailed = false;
    if (position < items.length) {
      saveReview({ items, position });
      return;
    }
    if (settings.endlessReview && !singlePreview) {
      saveReview({ items, position });
      void extendReviewEndless(items);
      return;
    }
    saveReview(null);
    showReviewSummary(items);
  }
  async function extendReviewEndless(items) {
    const appid = pageAppId();
    let page = lastLoadedPage();
    const queued = new Set(items.map((item) => item.id));
    for (let tries = 0; tries < 5; tries++) {
      page++;
      let loaded;
      try {
        loaded = await loadPageItems(page, appid);
      } catch (error) {
        console.error("[HideSubscribed] endless review failed to load a page:", error);
        break;
      }
      if (loaded === null || loaded.length === 0) break;
      markPageLoaded(page);
      const fresh = loaded.filter((item) => !queued.has(item.id) && !notInterested.has(item.id));
      if (fresh.length === 0) continue;
      saveReview({ items: [...items, ...toReviewItems(fresh)], position: items.length });
      return;
    }
    saveReview(null);
    showReviewSummary(items);
  }
  function openPasteList() {
    setText(pasteStatus, "");
    pasteDialog.showModal();
    pasteText.focus();
  }
  async function startPastedReview() {
    const raw = pasteText.value.trim();
    if (!raw) return;
    let ids;
    if (pasteCollection.checked) {
      const match = raw.match(/\d{5,}/);
      if (!match) {
        setText(pasteStatus, "No collection ID found.");
        return;
      }
      setText(pasteStatus, "Loading the collection…");
      try {
        ids = await fetchCollectionIds(match[0]);
      } catch (error) {
        console.error("[HideSubscribed] loading a pasted collection failed:", error);
        setText(pasteStatus, "Loading the collection failed; try again.");
        return;
      }
    } else {
      ids = [...new Set([...raw.matchAll(/\d{5,}/g)].map((match) => match[0]))];
    }
    if (ids.length === 0) {
      setText(pasteStatus, "No item IDs found.");
      return;
    }
    saveReview({ items: ids.map((id) => ({ id, title: "" })), position: 0 });
    pasteDialog.close();
    openPreview();
  }
  function showReviewSummary(items) {
    lastFinishedReview = items;
    const rejected = items.filter((item) => notInterested.has(item.id));
    const kept = items.filter((item) => !notInterested.has(item.id));
    reviewSummaryBody.replaceChildren();
    const text = document.createElement("div");
    text.textContent = `Reviewed ${items.length} items: ${kept.length} kept, ${rejected.length} marked not interested.`;
    const copy = makeDialogButton("review-summary-copy", "Copy Kept List", async () => {
      try {
        await navigator.clipboard.writeText(kept.map((item) => `${item.id} ${item.title}`).join("\n"));
        copy.textContent = "Copied";
      } catch (error) {
        console.error("[HideSubscribed] copying the kept list failed:", error);
        copy.textContent = "Copy failed";
      }
    });
    const undo = makeDialogButton("review-summary-undo", "Undo Last Step", () => {
      reviewSummaryDialog.close();
      saveReview({ items: lastFinishedReview, position: lastFinishedReview.length - 1 });
      openPreview();
    });
    const keepGoing = makeDialogButton("review-summary-endless", "Keep Going: Load Next Pages", () => {
      saveSetting("endlessReview", true);
      if (endlessCheckbox) endlessCheckbox.checked = true;
      reviewSummaryDialog.close();
      saveReview({ items: lastFinishedReview, position: lastFinishedReview.length });
      void extendReviewEndless(lastFinishedReview);
      openPreview();
    });
    reviewSummaryBody.append(text, copy, undo, keepGoing);
    reviewSummaryDialog.showModal();
  }
  function leavePage(postpone = false) {
    syncReview();
    const index = reviewIndex();
    if (index < 0) return;
    leaveItem(index, postpone);
    if (review) location.assign(ITEM_URL_PREFIX + review.items[review.position].id);
  }
  function toggleNotInterested(index) {
    const item = review.items[index];
    const rejected = !notInterested.has(item.id);
    setNotInterested(item, rejected);
    return rejected;
  }
  function rejectPage() {
    syncReview();
    const index = reviewIndex();
    if (index >= 0 && toggleNotInterested(index)) leavePage();
  }
  function openNotInterested() {
    syncReview();
    const rows = [...notInterested].reverse().map(([id, title]) => {
      const row = document.createElement("div");
      row.className = "swh-list-row";
      const link = bbLink(ITEM_URL_PREFIX + id);
      link.textContent = title || id;
      const toggle = makeDialogButton("", "Restore", () => {
        const rejected = !notInterested.has(id);
        setNotInterested({ id, title }, rejected);
        toggle.textContent = rejected ? "Restore" : "Hide Again";
      });
      row.append(link, toggle);
      return row;
    });
    notInterestedList.replaceChildren(...rows);
    notInterestedDialog.showModal();
  }
  function openPreview() {
    singlePreview = null;
    previewFailed = false;
    if (!preview.open) preview.showModal();
    updatePreview();
    previewParts.next.focus();
  }
  function openCardPreview(item) {
    singlePreview = { items: [{ id: item.id, title: item.title }], position: 0 };
    previewFailed = false;
    if (!preview.open) preview.showModal();
    updatePreview();
    previewParts.subscribe.focus();
  }
  function previousPreview() {
    previewFailed = false;
    saveReview({ ...review, position: review.position - 1 });
  }
  async function loadPreviewDetails() {
    previewLoading = true;
    const queue = previewQueue();
    const start = queue.position - queue.position % DETAILS_BATCH;
    try {
      await fetchDetails(queue.items.slice(start, start + DETAILS_BATCH), () => {
      });
    } catch (error) {
      console.error("[HideSubscribed] fetching preview details failed:", error);
      previewFailed = true;
    }
    previewLoading = false;
    updatePreview();
  }
  async function loadItemPage(id) {
    itemPages.set(id, false);
    try {
      const response = await fetch(ITEM_URL_PREFIX + id, { credentials: "same-origin" });
      if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
      itemPages.set(id, parseItemPage(await response.text()));
    } catch (error) {
      console.error(`[HideSubscribed] fetching the page of ${id} failed:`, error);
      itemPages.set(id, null);
    }
    updatePreview();
  }
  function missingRequired(id) {
    const page = itemPages.get(id);
    return page ? page.required.filter((item) => !item.subscribed) : [];
  }
  async function subscribeFromPreview(includeRequired = false) {
    const queue = previewQueue();
    const item = queue.items[queue.position];
    const { id } = item;
    previewSubscribes.set(id, "busy");
    updatePreview();
    previewParts.next.focus();
    try {
      await requestSubscribe({ id, appid: itemDetails.get(id).consumer_app_id }, steamSessionId(), includeRequired);
      markItemSubscribed({ id });
      if (includeRequired) {
        for (const required of itemPages.get(id)?.required ?? []) markItemSubscribed({ id: required.id });
        itemPages.delete(id);
      }
      previewSubscribes.delete(id);
      if (notInterested.has(id)) setNotInterested(item, false);
      else applyFilter();
      syncReview();
      if (!singlePreview && review?.items[review.position].id === id) leaveItem(review.position);
    } catch (error) {
      console.error(`[HideSubscribed] subscribing to ${id} failed:`, error);
      previewSubscribes.set(id, "failed");
    }
    updatePreview();
  }
  function previewMeta(details) {
    return [
      `Updated ${new Date(details.time_updated * 1e3).toLocaleDateString()}`,
      `${(Number(details.file_size) / 1e6).toFixed(1)} MB`,
      `${details.subscriptions.toLocaleString()} subscribers`,
      ...details.tags.map(({ tag }) => tag)
    ].join(" · ");
  }
  function updatePreview() {
    if (!preview?.open) return;
    const queue = previewQueue();
    if (!queue) {
      preview.close();
      return;
    }
    const single = Boolean(singlePreview);
    const { items, position } = queue;
    const item = items[position];
    if (!item) {
      previewParts.title.textContent = "Loading the next page…";
      previewParts.meta.textContent = "";
      previewParts.description.textContent = "";
      previewParts.image.removeAttribute("src");
      previewParts.next.disabled = true;
      previewParts.later.disabled = true;
      previewParts.reject.disabled = true;
      previewParts.subscribe.disabled = true;
      return;
    }
    const details = itemDetails.get(item.id);
    if (details === void 0 && !previewLoading && !previewFailed) loadPreviewDetails();
    const {
      title,
      body,
      image,
      shotsBox,
      shotsToggle,
      meta,
      description,
      required: requiredBox,
      previous,
      subscribe,
      subscribeRequired,
      reject,
      later,
      next
    } = previewParts;
    if (!itemPages.has(item.id)) loadItemPage(item.id);
    const page = itemPages.get(item.id);
    const missing = missingRequired(item.id);
    const pageState = page === void 0 ? "new" : page === false ? "busy" : page === null ? "failed" : "ready";
    const shown = `${item.id}:${details !== void 0 || previewFailed}:${pageState}`;
    if (preview.dataset.shown !== shown) {
      preview.dataset.shown = shown;
      title.textContent = details?.title || item.title || item.id;
      const shots = page?.shots ?? [];
      setText(shotsToggle, shots.length > 1 ? `Screenshots (${shots.length})` : "");
      shotsToggle.hidden = shots.length < 2;
      shotsBox.hidden = true;
      shotsBox.replaceChildren();
      if (page === null || missing.length > 0) {
        requiredBox.hidden = false;
        requiredBox.replaceChildren(
          document.createTextNode(
            page === null ? "Steam's page for this item did not load, so its required items are unknown." : `This item requires ${missing.length === 1 ? "1 other item" : `${missing.length} other items`} you are not subscribed to: `
          )
        );
        for (const [index, required] of missing.entries()) {
          if (index > 0) requiredBox.append(document.createTextNode(", "));
          const link = bbLink(ITEM_URL_PREFIX + required.id);
          link.textContent = required.title;
          requiredBox.append(link);
        }
      } else {
        requiredBox.hidden = true;
        requiredBox.replaceChildren();
      }
      image.removeAttribute("src");
      image.style.display = details?.preview_url ? "" : "none";
      if (details?.preview_url) image.src = details.preview_url + PREVIEW_IMAGE_QUERY;
      if (details) {
        meta.textContent = previewMeta(details);
        description.replaceChildren(renderBBCode(details.description));
      } else {
        meta.textContent = details === void 0 && !previewFailed ? "Loading…" : "Steam provided no details; use Full Page instead.";
        description.replaceChildren();
      }
      body.scrollTop = 0;
      const upcoming = itemDetails.get(items[position + 1]?.id)?.preview_url;
      if (upcoming) previewPreload.src = upcoming + PREVIEW_IMAGE_QUERY;
    }
    const subscribed = isKnownSubscribed(item.id);
    const state = previewSubscribes.get(item.id);
    setControlDisabled(subscribeRequired, missing.length === 0 || state === "busy" || !details);
    setTitle(
      subscribe,
      missing.length === 0 ? "Subscribe to this item, without its required items, and move on (S)" : `Subscribe to this item alone; its ${missing.length === 1 ? "required item stays" : `${missing.length} required items stay`} unsubscribed, and move on (S)`
    );
    subscribe.textContent = subscribed ? "✓ Subscribed" : { busy: "Subscribing…", failed: "Subscribe Failed, Retry" }[state] || "Subscribe";
    subscribe.disabled = subscribed || state === "busy" || !details;
    const rejected = notInterested.has(item.id);
    reject.textContent = rejected ? "Undo Not Interested" : "Not Interested";
    reject.disabled = subscribed && !rejected;
    for (const control of [previous, later, next]) {
      control.hidden = single;
      control.disabled = single;
    }
    later.disabled ||= position + 1 === items.length;
    previous.disabled ||= position === 0;
    next.textContent = `${position + 1 < items.length ? "Next Item" : "Finish Review"} (${position + 1}/${items.length})`;
    previewParts.hideAuthor.hidden = !details?.creator;
  }
  function toggleShots() {
    const queue = previewQueue();
    const { id } = queue.items[queue.position];
    const shots = itemPages.get(id)?.shots ?? [];
    const { image, shotsBox, shotsToggle } = previewParts;
    if (!shotsBox.hidden) {
      shotsBox.hidden = true;
      setText(shotsToggle, `Screenshots (${shots.length})`);
      const previewUrl = itemDetails.get(id)?.preview_url;
      if (previewUrl) image.src = previewUrl + PREVIEW_IMAGE_QUERY;
      return;
    }
    if (shotsBox.childElementCount === 0) {
      for (const [index, shot] of shots.entries()) {
        const thumb = document.createElement("img");
        thumb.src = shot + PREVIEW_SHOT_QUERY;
        thumb.alt = `Screenshot ${index + 1} of ${shots.length}`;
        thumb.loading = "lazy";
        thumb.addEventListener("click", () => {
          image.style.display = "";
          image.src = shot + PREVIEW_IMAGE_QUERY;
          [...shotsBox.children].forEach(
            (other, otherIndex) => other.classList.toggle("swh-shot-active", otherIndex === index)
          );
        });
        shotsBox.append(thumb);
      }
    }
    shotsBox.hidden = false;
    setText(shotsToggle, `Hide Screenshots (${shots.length})`);
  }
  var PREVIEW_KEYS = {
    arrowleft: "previous",
    arrowright: "next",
    s: "subscribe",
    a: "subscribeRequired",
    x: "reject",
    l: "later",
    o: "page"
  };
  var PREVIEW_SCROLL_KEYS = { arrowup: -80, arrowdown: 80 };
  function handlePreviewKey(event) {
    if (!preview.open || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (Object.hasOwn(PREVIEW_SCROLL_KEYS, key)) previewParts.body.scrollBy(0, PREVIEW_SCROLL_KEYS[key]);
    else if (Object.hasOwn(PREVIEW_KEYS, key)) {
      if (!event.repeat) previewParts[PREVIEW_KEYS[key]].click();
    } else return;
    event.preventDefault();
  }
  function createPreview() {
    const makePart = (tag, name) => {
      const part = document.createElement(tag);
      part.id = `hide-subscribed-preview-${name}`;
      return part;
    };
    const { dialog, title } = makeDialog("preview", "", "Close the preview; Resume Review continues from this item");
    preview = dialog;
    previewParts = {
      title,
      body: makePart("div", "body"),
      image: makePart("img", "image"),
      shotsBox: makePart("div", "shots"),
      shotsToggle: makeDialogButton("preview-screenshots", "", toggleShots),
      meta: makePart("div", "meta"),
      description: makePart("div", "description"),
      required: makePart("div", "required"),
      previous: makeDialogButton("preview-previous", "Previous", previousPreview),
      subscribe: makeDialogButton("preview-subscribe", "Subscribe", () => subscribeFromPreview()),
      subscribeRequired: makeDialogButton(
        "preview-subscribe-required",
        "Subscribe with Required",
        () => subscribeFromPreview(true)
      ),
      reject: makeDialogButton("preview-reject", "", () => {
        if (singlePreview) {
          const item = singlePreview.items[0];
          setNotInterested(item, !notInterested.has(item.id));
        } else if (toggleNotInterested(review.position)) leaveItem(review.position);
      }),
      later: makeDialogButton("preview-later", "Later", () => leaveItem(review.position, true)),
      page: makeDialogButton("preview-page", "Full Page", () => {
        const queue = previewQueue();
        window.open(ITEM_URL_PREFIX + queue.items[queue.position].id, singlePreview ? "_blank" : REVIEW_TAB);
      }),
      next: makeDialogButton("preview-next", "", () => leaveItem(review.position)),
      hideAuthor: makeDialogButton("preview-hide-author", "Hide Author", () => {
        const queue = previewQueue();
        const shown = queue.items[queue.position];
        const d = itemDetails.get(shown.id);
        if (!d?.creator) return;
        addHideRule({
          type: "author",
          value: String(d.creator),
          label: `Author ${d.creator} (via ${d.title})`
        });
      })
    };
    const {
      body,
      image,
      shotsBox,
      shotsToggle,
      meta,
      description,
      required: requiredBox,
      previous,
      subscribe,
      subscribeRequired,
      reject,
      later,
      page,
      next
    } = previewParts;
    body.className = "swh-dialog-body";
    previous.title = "Go back to the item before (←)";
    subscribeRequired.title = "Subscribe to this item and to everything it requires, however deep, and move on (A)";
    shotsToggle.className = "swh-shots-toggle";
    shotsToggle.hidden = true;
    shotsToggle.title = "Show every screenshot of this item, and click one to enlarge it";
    shotsBox.hidden = true;
    requiredBox.hidden = true;
    reject.title = "Hide this item from every list until you restore it, and move on (X)";
    later.title = "Move this item to the end of the review (L)";
    page.title = "Open the item’s Steam page in the review tab, where the review can continue too (O)";
    next.title = "Move on without deciding (→)";
    image.alt = "";
    body.append(image, shotsToggle, shotsBox, meta, requiredBox, description);
    const actions = document.createElement("div");
    actions.className = "swh-dialog-row";
    actions.append(previous, subscribe, subscribeRequired, reject, later, page, next, previewParts.hideAuthor);
    previewParts.hideAuthor.title = "Hide every item by this author, until you remove the rule";
    preview.append(body, actions);
    preview.addEventListener("close", () => {
      singlePreview = null;
    });
    document.addEventListener("keydown", handlePreviewKey);
  }
  function createReviewSummary() {
    reviewSummaryDialog = makeDialog("review-summary", "Review Finished", "Close the summary").dialog;
    reviewSummaryBody = document.createElement("div");
    reviewSummaryBody.className = "swh-dialog-body";
    reviewSummaryDialog.append(reviewSummaryBody);
  }
  function createPasteDialog() {
    pasteDialog = makeDialog("paste-list", "Review a List", "Cancel").dialog;
    const body = document.createElement("div");
    body.className = "swh-dialog-body";
    pasteText = document.createElement("textarea");
    pasteText.rows = 8;
    pasteText.placeholder = "Workshop item IDs or URLs, one per line or mixed with other text";
    pasteText.style.width = "100%";
    const collectionLabel = document.createElement("label");
    pasteCollection = document.createElement("input");
    pasteCollection.type = "checkbox";
    collectionLabel.append(pasteCollection, " The input is a collection: review its items");
    pasteStatus = document.createElement("div");
    const start = makeDialogButton("paste-start", "Start Review", startPastedReview);
    body.append(pasteText, collectionLabel, start, pasteStatus);
    pasteDialog.append(body);
  }
  function createNotInterestedDialog() {
    notInterestedDialog = makeDialog("not-interested-list", "Not Interested", "Close the list").dialog;
    notInterestedList = document.createElement("div");
    notInterestedList.className = "swh-dialog-body";
    notInterestedDialog.append(notInterestedList);
  }
  function createReviewChoice() {
    reviewChoice = makeDialog("review-choice", "Unfinished Review", "Cancel").dialog;
    reviewChoiceText = document.createElement("div");
    const makeChoice = (name, text, title, onClick) => {
      const choice = makeDialogButton(`review-choice-${name}`, text, () => {
        reviewChoice.close();
        onClick();
      });
      choice.title = title;
      return choice;
    };
    reviewResumeChoice = makeChoice("resume", "Resume", "Continue where you left it", resumeReview);
    reviewAddChoice = makeChoice(
      "add",
      "",
      "Add the listed items it does not have yet to its end, and continue where you left it",
      extendReview
    );
    const replace = makeChoice(
      "replace",
      "Start Over",
      "Forget it and review the items listed now; decisions already made stay",
      replaceReview
    );
    const actions = document.createElement("div");
    actions.className = "swh-dialog-row";
    actions.append(reviewResumeChoice, reviewAddChoice, replace);
    const endlessLabel = document.createElement("label");
    endlessCheckbox = document.createElement("input");
    endlessCheckbox.type = "checkbox";
    endlessCheckbox.checked = settings.endlessReview;
    endlessCheckbox.addEventListener("change", () => {
      saveSetting("endlessReview", endlessCheckbox.checked);
    });
    endlessLabel.append(endlessCheckbox, " Endless: load the next pages when the queue runs out");
    reviewChoice.append(reviewChoiceText, actions, endlessLabel);
  }
  async function copyListedItems() {
    if (listedItems.length === 0) return;
    const format = COPY_FORMATS[settings.copyFormat];
    const skipped = format.skips ? listedItems.filter(format.skips).length : 0;
    const count = listedItems.length - skipped;
    try {
      if (format.details) {
        copyButton.disabled = true;
        copyButton.textContent = "Fetching Details…";
        updateRailButtons();
        await fetchDetails(listedItems, (text) => {
          copyButton.textContent = text;
          updateRailButtons();
        });
      }
      await navigator.clipboard.writeText(format.text(listedItems, settings.copyTitles));
      copyButton.textContent = `Copied ${count} ${format.noun}` + (skipped ? `, ${skipped} Skipped` : "");
      updateRailButtons();
    } catch (error) {
      console.error("[HideSubscribed] copying to the clipboard failed:", error);
      copyButton.textContent = "Copy Failed";
      updateRailButtons();
    } finally {
      copyButton.disabled = false;
      updateRailButtons();
    }
    setTimeout(updateCopyButton, skipped ? 4e3 : 1500);
  }
  function makeRailButton(name, iconName, onClick) {
    const control = document.createElement("button");
    control.type = "button";
    control.id = `hide-subscribed-rail-${name}`;
    control.className = "swh-rail-button";
    control.append(icon(iconName));
    control.addEventListener("click", onClick);
    railButtons[name] = control;
    return control;
  }
  function closeConfig() {
    configPopover?.remove();
    configPopover = null;
    configAnchor?.setAttribute("aria-expanded", "false");
    configAnchor = null;
    configKind = null;
    railDetailsStatus = null;
    railVersionSelect = null;
    railCollectButton = null;
    railCollectInput = null;
    railForgetButton = null;
  }
  function configSelect(options, selected, onChange) {
    const select = document.createElement("select");
    select.className = "swh-config-select";
    for (const [value, { label }] of Object.entries(options)) select.add(new Option(label, value));
    select.value = selected;
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }
  function configRow(label, control) {
    const row = document.createElement("label");
    row.className = "swh-config-row";
    const text = document.createElement("span");
    text.textContent = label;
    row.append(text, control);
    return row;
  }
  function openConfig(anchor, kind) {
    if (configAnchor === anchor && configKind === kind) {
      closeConfig();
      return;
    }
    closeConfig();
    configAnchor = anchor;
    configKind = kind;
    anchor.setAttribute("aria-expanded", "true");
    configPopover = document.createElement("div");
    configPopover.id = "hide-subscribed-config";
    configPopover.setAttribute("role", "dialog");
    const heading = document.createElement("div");
    heading.className = "swh-config-heading";
    const title = document.createElement("strong");
    const close = document.createElement("button");
    close.type = "button";
    close.className = "swh-config-close";
    close.textContent = "×";
    setControlLabel(close, "Close options");
    close.addEventListener("click", closeConfig);
    heading.append(title, close);
    configPopover.append(heading);
    if (kind === "filter") {
      title.textContent = "Filter options";
      configPopover.append(
        configRow(
          "Subscribed items",
          configSelect(FILTER_MODES, settings.filterMode, (value) => {
            saveSetting("filterMode", value);
            updateButton();
            applyFilter();
          })
        ),
        configRow("Seen items", configSelect(SEEN_MODES, settings.seenMode, changeSeenMode))
      );
    } else if (kind === "copy") {
      title.textContent = "Copy options";
      const titles = document.createElement("input");
      titles.type = "checkbox";
      titles.checked = settings.copyTitles;
      titles.disabled = !COPY_FORMATS[settings.copyFormat].titles;
      titles.addEventListener("change", () => {
        saveSetting("copyTitles", titles.checked);
        updateRailButtons();
      });
      configPopover.append(
        configRow(
          "Format",
          configSelect(COPY_FORMATS, settings.copyFormat, (value) => {
            saveSetting("copyFormat", value);
            titles.disabled = !COPY_FORMATS[settings.copyFormat].titles;
            updateCopyButton();
          })
        ),
        configRow("Include titles", titles)
      );
    } else if (kind === "view") {
      title.textContent = "Sort and filter by details";
      railVersionSelect = configSelect({}, "", changeVersion);
      updateVersionSelects();
      const railCardInfo = document.createElement("input");
      railCardInfo.type = "checkbox";
      railCardInfo.checked = settings.cardInfo;
      railCardInfo.addEventListener("change", () => changeCardInfo(railCardInfo.checked));
      railDetailsStatus = document.createElement("div");
      railDetailsStatus.className = "swh-config-status";
      railDetailsStatus.textContent = detailsStatus.textContent;
      configPopover.append(
        configRow(
          "Sort order",
          configSelect(SORTS, settings.sortOrder, (value) => {
            saveSetting("sortOrder", value);
            viewDetailsChanged();
          })
        ),
        configRow(
          "Updated",
          configSelect(AGE_FILTERS, settings.ageFilter, (value) => {
            saveSetting("ageFilter", value);
            viewDetailsChanged();
          })
        ),
        configRow("Game version", railVersionSelect),
        configRow("Other versions", configSelect(VERSION_MODES, settings.versionMode, changeVersionMode)),
        configRow("Info on cards", railCardInfo),
        railDetailsStatus
      );
    } else if (kind === "pages") {
      title.textContent = "Collect following pages";
      railCollectInput = document.createElement("input");
      railCollectInput.type = "number";
      railCollectInput.min = "1";
      railCollectInput.max = "50";
      railCollectInput.value = settings.collectCount;
      railCollectInput.addEventListener("change", () => changeCollectCount(railCollectInput.value));
      railCollectButton = document.createElement("button");
      railCollectButton.type = "button";
      railCollectButton.className = "swh-config-action";
      railCollectButton.textContent = collectButton.textContent;
      railCollectButton.addEventListener("click", collectPages);
      railForgetButton = document.createElement("button");
      railForgetButton.type = "button";
      railForgetButton.className = "swh-config-action";
      railForgetButton.textContent = "Forget collected pages";
      railForgetButton.style.display = collectedPages > 0 ? "" : "none";
      railForgetButton.addEventListener("click", forgetCollected);
      configPopover.append(configRow("Pages per run", railCollectInput), railCollectButton, railForgetButton);
    }
    document.body.append(configPopover);
    const rect = anchor.getBoundingClientRect();
    const { left, right } = panel.getBoundingClientRect();
    const roomRight = document.documentElement.clientWidth - right - 16;
    const width = Math.min(300, Math.max(left - 16, roomRight));
    configPopover.style.width = `${width}px`;
    configPopover.style.left = `${roomRight >= width ? right + 8 : left - 8 - width}px`;
    configPopover.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - configPopover.offsetHeight - 8))}px`;
  }
  function setDetailsStatus(text) {
    setText(detailsStatus, text);
    if (railDetailsStatus) setText(railDetailsStatus, text);
    updateRailButtons();
  }
  function setPanelMode(mode) {
    saveSetting("panelMode", mode);
    closeConfig();
    updatePanelLayout();
  }
  function updatePanelLayout() {
    panel.dataset.panelMode = settings.panelMode;
    panel.style.padding = settings.panelMode === "rail" ? "6px" : "10px 14px";
    header.style.gap = settings.panelMode === "rail" ? "0" : "8px";
    status.style.display = settings.panelMode === "rail" ? "none" : "";
    rail.style.display = settings.panelMode === "rail" && (hasList || itemSubscribeButton.style.display !== "none") ? "grid" : "none";
    collapseButton.replaceChildren(icon(settings.panelMode === "collapsed" ? "expand" : "collapse"));
    setControlLabel(collapseButton, settings.panelMode === "collapsed" ? "Use wide panel" : "Collapse panel");
    layoutButton.replaceChildren(icon(settings.panelMode === "rail" ? "wide" : "rail"));
    setControlLabel(layoutButton, settings.panelMode === "rail" ? "Use wide panel" : "Use icon side panel");
    itemSubscribeButton.classList.toggle("swh-rail-button", settings.panelMode === "rail");
    updateContent();
    updateItemSubscribeButton();
    updateReviewRow();
    updateRailButtons();
  }
  function updateRailButtons() {
    if (!rail || !openButton || !copyButton) return;
    sortSelect.value = settings.sortOrder;
    ageSelect.value = settings.ageFilter;
    versionModeSelect.value = settings.versionMode;
    cardInfoToggle.checked = settings.cardInfo;
    rail.style.display = settings.panelMode === "rail" && (hasList || itemSubscribeButton.style.display !== "none") ? "grid" : "none";
    for (const control of Object.values(railButtons)) {
      const shown = hasList && (IS_PAGED_LIST || control !== railButtons.collectConfig);
      control.style.display = shown ? "" : "none";
    }
    setControlLabel(railButtons.filter, `${button.textContent} (${status.textContent})`);
    railButtons.filter.style.background = button.style.background;
    setControlLabel(railButtons.filterConfig, `Filter options: ${FILTER_MODES[settings.filterMode].label}`);
    setControlLabel(railButtons.open, openButton.textContent);
    setControlDisabled(railButtons.open, listedItems.length === 0);
    setControlLabel(railButtons.review, reviewButton.textContent);
    setControlDisabled(railButtons.review, listedItems.length === 0);
    setControlLabel(railButtons.resume, review ? resumeButton.textContent : "No Review to Resume");
    setControlDisabled(railButtons.resume, !review);
    setControlLabel(railButtons.notInterested, notInterestedButton.textContent);
    setControlDisabled(railButtons.notInterested, notInterested.size === 0);
    setControlLabel(railButtons.compare, compareButton.textContent);
    setControlDisabled(railButtons.compare, compareSelection.size < 2);
    setControlLabel(railButtons.notes, notesButton.textContent);
    setControlLabel(railButtons.hideRules, hideRulesButton.textContent);
    setControlLabel(railButtons.collection, "Collection tools");
    setControlLabel(railButtons.subscriptions, subsButton.textContent);
    setControlLabel(railButtons.paste, "Review a pasted list");
    railButtons.collection.style.display = IS_DETAILS_PAGE && knownItems.length > 0 ? "" : "none";
    setControlLabel(railButtons.subscribe, subscribeAllButton.textContent);
    setControlDisabled(railButtons.subscribe, subscribeAllButton.disabled);
    setControlLabel(railButtons.copy, copyButton.textContent);
    setControlDisabled(railButtons.copy, copyButton.disabled || listedItems.length === 0);
    setControlLabel(
      railButtons.copyConfig,
      `Copy options: ${COPY_FORMATS[settings.copyFormat].label}${settings.copyTitles ? ", with titles" : ""}`
    );
    const viewLabels = [SORTS[settings.sortOrder].label, AGE_FILTERS[settings.ageFilter].label];
    if (version) viewLabels.push(`For ${version} (${VERSION_MODES[settings.versionMode].label})`);
    if (detailsStatus.textContent) viewLabels.push(detailsStatus.textContent);
    setControlLabel(railButtons.viewConfig, `Sort and filter by details: ${viewLabels.join(", ")}`);
    setControlLabel(railButtons.collectConfig, `Page collection: ${collectButton.textContent}`);
    if (railCollectButton) setText(railCollectButton, collectButton.textContent);
    if (railForgetButton) railForgetButton.style.display = collectedPages > 0 ? "" : "none";
  }
  function createRailPanel() {
    rail = document.createElement("div");
    rail.id = "hide-subscribed-rail";
    rail.append(
      makeRailButton("filter", "filter", () => button.click()),
      makeRailButton("filterConfig", "settings", (event) => openConfig(event.currentTarget, "filter")),
      makeRailButton("open", "open", openListedItems),
      makeRailButton("review", "review", startReview),
      makeRailButton("paste", "pages", openPasteList),
      makeRailButton("resume", "resume", resumeReview),
      makeRailButton("notInterested", "reject", openNotInterested),
      makeRailButton("compare", "compare", openCompare),
      makeRailButton("notes", "note", openNotes),
      makeRailButton("hideRules", "hide", openHideRules),
      makeRailButton("collection", "pages", openCollection),
      makeRailButton("subscriptions", "subscribe", openSubscriptions),
      makeRailButton("subscribe", "subscribe", subscribeToListedItems),
      makeRailButton("copy", "copy", copyListedItems),
      makeRailButton("copyConfig", "settings", (event) => openConfig(event.currentTarget, "copy")),
      makeRailButton("viewConfig", "sort", (event) => openConfig(event.currentTarget, "view")),
      makeRailButton("collectConfig", "pages", (event) => openConfig(event.currentTarget, "pages"))
    );
    railFilterCount = document.createElement("span");
    railFilterCount.className = "swh-rail-count";
    railButtons.filter.classList.add("swh-filter-action", "swh-rail-paired");
    railButtons.filter.append(railFilterCount);
    railButtons.review.classList.add("swh-rail-paired");
    railButtons.resume.classList.add("swh-rail-gear");
    railButtons.copy.classList.add("swh-rail-paired");
    railButtons.filterConfig.classList.add("swh-rail-gear");
    railButtons.copyConfig.classList.add("swh-rail-gear");
    for (const [name, control] of Object.entries(railButtons)) {
      if (!name.endsWith("Config")) continue;
      control.setAttribute("aria-haspopup", "dialog");
      control.setAttribute("aria-expanded", "false");
    }
    document.addEventListener("click", (event) => {
      if (!configPopover) return;
      if (configPopover.contains(event.target) || configAnchor?.contains(event.target)) return;
      closeConfig();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !configPopover) return;
      const anchor = configAnchor;
      closeConfig();
      anchor?.focus();
    });
  }
  function updateOpenButton() {
    if (!openButton) return;
    setText(openButton, `Open Listed Items (${listedItems.length})`);
    openButton.style.display = listedItems.length === 0 ? "none" : "";
    updateRailButtons();
  }
  function updateReviewButtons() {
    if (!reviewButton) return;
    setText(reviewButton, `Review One by One (${listedItems.length})`);
    reviewButton.style.display = listedItems.length === 0 ? "none" : "";
    if (review) setText(resumeButton, `Resume Review (${review.items.length - review.position} Left)`);
    resumeButton.style.display = review ? "" : "none";
    setText(notInterestedButton, `Not Interested (${notInterested.size})`);
    notInterestedButton.style.display = notInterested.size === 0 ? "none" : "";
    setText(compareButton, `Compare Selected (${compareSelection.size})`);
    compareButton.style.display = compareSelection.size > 0 ? "" : "none";
    setControlDisabled(compareButton, compareSelection.size < 2);
    setText(notesButton, `Notes & Tags (${itemNotes.size})`);
    setText(hideRulesButton, `Hide Rules (${hideRules.length})`);
    setText(subsButton, `Subscriptions (${mySubs?.items.length ?? 0})`);
    collectionButton.style.display = IS_DETAILS_PAGE && knownItems.length > 0 ? "" : "none";
    updateRailButtons();
  }
  function updateReviewRow() {
    const index = reviewIndex();
    const display = index < 0 ? "none" : "";
    if (reviewRow.style.display !== display) reviewRow.style.display = display;
    if (index < 0) return false;
    const item = review.items[index];
    const next = review.items[index + 1];
    const rejected = notInterested.has(item.id);
    const subscribed = Boolean(document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.classList.contains("toggled"));
    const progress = `${index + 1}/${review.items.length}`;
    const state = [settings.panelMode, progress, next?.id, rejected, subscribed].join(":");
    if (reviewRow.dataset.state !== state) {
      reviewRow.dataset.state = state;
      const isRail = settings.panelMode === "rail";
      for (const control of reviewRow.children) {
        control.classList.toggle("swh-rail-button", isRail);
        control.classList.toggle("swh-review-button", !isRail);
      }
      if (isRail) {
        const count = document.createElement("span");
        count.className = "swh-rail-count";
        count.textContent = progress;
        reviewNextButton.replaceChildren(icon(next ? "next" : "finish"), count);
      } else reviewNextButton.textContent = `${next ? "Next Item" : "Finish Review"} (${progress})`;
      setControlLabel(
        reviewNextButton,
        next ? `Done here (${progress}); next: ${next.title || next.id}` : `Finish the review (${progress})`
      );
      const rejectText = rejected ? "Undo Not Interested" : "Not Interested";
      reviewRejectButton.replaceChildren(isRail ? icon("reject") : rejectText);
      setControlLabel(
        reviewRejectButton,
        rejected ? rejectText : "Not interested: hide this item from every list, and move on"
      );
      setControlDisabled(reviewRejectButton, subscribed && !rejected);
      reviewLaterButton.replaceChildren(isRail ? icon("later") : "Later");
      setControlDisabled(reviewLaterButton, !next);
    }
    return true;
  }
  function refreshReview() {
    updateReviewButtons();
    scheduleApplyFilter();
    updatePreview();
  }
  function updateSubscribeAllButton() {
    if (!subscribeAllButton) return;
    const remaining = listedItems.filter((item) => !item.subscribed).length;
    setText(
      subscribeAllButton,
      subscribing ? subscribeProgress : subscribeNotice || `Subscribe to Listed (${remaining})`
    );
    setControlDisabled(subscribeAllButton, subscribing || remaining === 0);
    subscribeAllButton.style.display = remaining === 0 && !subscribing && !subscribeNotice ? "none" : "";
    updateRailButtons();
  }
  function updateCopyButton() {
    if (!copyButton) return;
    const format = COPY_FORMATS[settings.copyFormat];
    setText(copyButton, `Copy Listed ${format.noun} (${listedItems.length})`);
    formatSelect.value = settings.copyFormat;
    titlesToggle.checked = settings.copyTitles;
    setControlDisabled(titlesToggle, !format.titles);
    copyRow.style.display = listedItems.length === 0 ? "none" : "flex";
    updateRailButtons();
  }
  function updateStatus(cardCount, subscribedCount, itemCount) {
    if (!status) return;
    const hasItemButton = updateItemSubscribeButton();
    const inReview = updateReviewRow();
    hasList = !(IS_DETAILS_PAGE && cardCount === 0);
    const display = hasList || hasItemButton || inReview ? "flex" : "none";
    if (panel.style.display !== display) panel.style.display = display;
    const headerDisplay = hasList || settings.panelMode === "rail" ? "flex" : "none";
    if (header.style.display !== headerDisplay) header.style.display = headerDisplay;
    updateContent();
    let text = itemCount === 0 ? "no items found" : `${subscribedCount}/${itemCount} subscribed`;
    const rejectedCount = knownItems.filter(isRejected).length;
    if (rejectedCount > 0) text += `, ${rejectedCount} not interested`;
    const ruledCount = knownItems.filter(matchesHideRule).length;
    if (ruledCount > 0) text += `, ${ruledCount} hidden by rules`;
    if (collectedPages > 0) text += ` on ${collectedPages + 1} pages`;
    setText(status, text);
    if (panel.title !== text) panel.title = text;
    setText(railFilterCount, `${subscribedCount}/${itemCount}`);
    updateRailButtons();
  }
  function updateContent() {
    const display = settings.panelMode !== "wide" || !hasList ? "none" : "flex";
    if (content.style.display !== display) content.style.display = display;
  }
  function updateItemSubscribeButton() {
    const steamButton = document.querySelector(ITEM_SUBSCRIBE_SELECTOR);
    const display = steamButton ? "" : "none";
    if (itemSubscribeButton.style.display !== display) itemSubscribeButton.style.display = display;
    if (!steamButton) return false;
    const subscribed = steamButton.classList.contains("toggled");
    const text = subscribed ? "Click to unsubscribe" : "Click to subscribe";
    const state = `${settings.panelMode}:${subscribed}`;
    if (itemSubscribeButton.dataset.state !== state) {
      itemSubscribeButton.dataset.state = state;
      if (settings.panelMode === "rail")
        itemSubscribeButton.replaceChildren(icon(subscribed ? "subscribed" : "subscribe"));
      else itemSubscribeButton.textContent = subscribed ? "✓ Subscribed" : "Subscribe";
      itemSubscribeButton.style.background = subscribed ? "#5c7e10" : "#67c1f5";
      setControlLabel(itemSubscribeButton, text);
    }
    return true;
  }
  function updateCollectButtons() {
    if (!collectButton) return;
    if (collecting) setText(collectButton, collectProgress);
    else {
      setText(
        collectButton,
        collectNotice || `Add Next ${settings.collectCount} ${settings.collectCount === 1 ? "Page" : "Pages"}`
      );
      forgetButton.style.display = collectedPages > 0 ? "" : "none";
    }
    if (railCollectButton) setText(railCollectButton, collectButton.textContent);
    if (railForgetButton) railForgetButton.style.display = collectedPages > 0 ? "" : "none";
    updateRailButtons();
  }
  function updateButton() {
    setText(button, settings.filterEnabled ? "Show All Items" : FILTER_MODES[settings.filterMode].button);
    button.style.background = settings.filterEnabled ? "#5c7e10" : "#67c1f5";
    if (modeSelect) modeSelect.value = settings.filterMode;
    if (seenSelect) seenSelect.value = settings.seenMode;
    if (seenClearButton) {
      setText(seenClearButton, `Clear Seen (${seenIds.size})`);
      setControlDisabled(seenClearButton, seenIds.size === 0);
    }
    updateRailButtons();
  }
  function createFloatingPanel() {
    panel = document.createElement("div");
    panel.id = "hide-subscribed-container";
    panel.style.cssText = `
            position: fixed;
            z-index: 999999;
            display: flex;
            flex-direction: column;
            align-items: stretch;
            gap: 4px;
            padding: 10px 14px;
            background: #1b2838;
            border: 1px solid #66c0f4;
            border-radius: 4px;
            font-family: "Motiva Sans", Arial, sans-serif;
            box-shadow: 0 2px 8px rgba(0,0,0,0.5);
        `;
    button = document.createElement("button");
    button.id = "hide-subscribed-toggle";
    button.style.cssText = `
            color: #ffffff;
            border: none;
            padding: 6px 14px;
            border-radius: 2px;
            cursor: pointer;
            font-size: 13px;
            font-weight: bold;
            white-space: nowrap;
            flex: 1;
        `;
    updateButton();
    button.addEventListener("click", () => {
      saveSetting("filterEnabled", !settings.filterEnabled);
      updateButton();
      applyFilter();
    });
    const selectStyle = `
            color: #ffffff;
            background: #2a475e;
            border: none;
            border-radius: 2px;
            font-size: 13px;
            cursor: pointer;
        `;
    modeSelect = document.createElement("select");
    modeSelect.id = "hide-subscribed-filter-mode";
    modeSelect.title = "What the filter does with subscribed items";
    modeSelect.style.cssText = selectStyle;
    for (const [value, { label }] of Object.entries(FILTER_MODES)) {
      modeSelect.add(new Option(label, value, false, value === settings.filterMode));
    }
    modeSelect.addEventListener("change", () => {
      saveSetting("filterMode", modeSelect.value);
      updateButton();
      applyFilter();
    });
    const filterRow = document.createElement("div");
    filterRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;
    filterRow.append(button, modeSelect);
    status = document.createElement("div");
    status.id = "hide-subscribed-status";
    status.style.cssText = `
            flex: 1;
            color: #8f98a0;
            font-size: 11px;
        `;
    collapseButton = document.createElement("button");
    collapseButton.id = "hide-subscribed-collapse";
    collapseButton.type = "button";
    collapseButton.className = "swh-header-button";
    collapseButton.addEventListener(
      "click",
      () => setPanelMode(settings.panelMode === "collapsed" ? "wide" : "collapsed")
    );
    layoutButton = document.createElement("button");
    layoutButton.id = "hide-subscribed-layout";
    layoutButton.type = "button";
    layoutButton.className = "swh-header-button";
    layoutButton.addEventListener("click", () => setPanelMode(settings.panelMode === "rail" ? "wide" : "rail"));
    const moveButton = document.createElement("button");
    moveButton.id = "hide-subscribed-move";
    moveButton.type = "button";
    moveButton.className = "swh-header-button";
    moveButton.append(icon("move"));
    setControlLabel(moveButton, "Drag to move the panel, click to send it to the other side");
    header = document.createElement("div");
    header.id = "hide-subscribed-header";
    header.style.cssText = `
            display: flex;
            align-items: center;
        `;
    header.append(status, moveButton, layoutButton, collapseButton);
    const listButtonStyle = `
            color: #ffffff;
            border: none;
            padding: 6px 14px;
            border-radius: 2px;
            cursor: pointer;
            font-size: 13px;
            font-weight: bold;
            white-space: nowrap;
            background: #2a475e;
        `;
    openButton = document.createElement("button");
    openButton.id = "hide-subscribed-open-all";
    openButton.style.cssText = listButtonStyle;
    openButton.addEventListener("click", openListedItems);
    updateOpenButton();
    reviewButton = document.createElement("button");
    reviewButton.id = "hide-subscribed-review-start";
    reviewButton.title = "Go through the listed items one at a time in a light preview; asks first if a review is unfinished";
    reviewButton.style.cssText = listButtonStyle + "flex: 1;";
    reviewButton.addEventListener("click", startReview);
    resumeButton = document.createElement("button");
    resumeButton.id = "hide-subscribed-review-resume";
    resumeButton.title = "Continue the unfinished review where you left it";
    resumeButton.style.cssText = listButtonStyle;
    resumeButton.addEventListener("click", resumeReview);
    pasteButton = document.createElement("button");
    pasteButton.id = "hide-subscribed-paste";
    pasteButton.textContent = "List";
    pasteButton.title = "Review a pasted list of item IDs or URLs, or every item of a collection";
    pasteButton.style.cssText = listButtonStyle;
    pasteButton.addEventListener("click", openPasteList);
    subsButton = document.createElement("button");
    subsButton.id = "hide-subscribed-subscriptions";
    subsButton.title = "Your subscribed items: load them from Steam and manage them";
    subsButton.style.cssText = listButtonStyle;
    subsButton.addEventListener("click", openSubscriptions);
    const reviewStartRow = document.createElement("div");
    reviewStartRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;
    reviewStartRow.append(reviewButton, resumeButton, pasteButton);
    notInterestedButton = document.createElement("button");
    notInterestedButton.id = "hide-subscribed-not-interested";
    notInterestedButton.title = "Show the items hidden as not interesting, and restore them";
    notInterestedButton.style.cssText = listButtonStyle;
    notInterestedButton.addEventListener("click", openNotInterested);
    compareButton = document.createElement("button");
    compareButton.id = "hide-subscribed-compare";
    compareButton.title = "Show the items picked on cards side by side: update, size, subscribers and ratios";
    compareButton.style.cssText = listButtonStyle;
    compareButton.addEventListener("click", openCompare);
    notesButton = document.createElement("button");
    notesButton.id = "hide-subscribed-notes";
    notesButton.title = "Your private notes and tags, with JSON export and import";
    notesButton.style.cssText = listButtonStyle;
    notesButton.addEventListener("click", openNotes);
    hideRulesButton = document.createElement("button");
    hideRulesButton.id = "hide-subscribed-hide-rules";
    hideRulesButton.title = "Hide items for good by title or description keyword, or by author";
    hideRulesButton.style.cssText = listButtonStyle;
    hideRulesButton.addEventListener("click", openHideRules);
    collectionButton = document.createElement("button");
    collectionButton.id = "hide-subscribed-collection";
    collectionButton.title = "Collection tools: what you have, and the size of what you are missing";
    collectionButton.style.cssText = listButtonStyle;
    collectionButton.addEventListener("click", openCollection);
    updateReviewButtons();
    subscribeAllButton = document.createElement("button");
    subscribeAllButton.id = "hide-subscribed-subscribe-all";
    subscribeAllButton.title = "Subscribe to every unsubscribed listed item, without their required items";
    subscribeAllButton.style.cssText = listButtonStyle;
    subscribeAllButton.addEventListener("click", subscribeToListedItems);
    copyRow = document.createElement("div");
    copyRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;
    copyButton = document.createElement("button");
    copyButton.id = "hide-subscribed-copy-all";
    copyButton.style.cssText = listButtonStyle + "flex: 1;";
    copyButton.addEventListener("click", copyListedItems);
    formatSelect = document.createElement("select");
    formatSelect.id = "hide-subscribed-copy-format";
    formatSelect.title = "What to copy for each listed item";
    formatSelect.style.cssText = selectStyle;
    for (const [value, { label }] of Object.entries(COPY_FORMATS)) {
      formatSelect.add(new Option(label, value, false, value === settings.copyFormat));
    }
    formatSelect.addEventListener("change", () => {
      saveSetting("copyFormat", formatSelect.value);
      updateCopyButton();
    });
    titlesToggle = document.createElement("input");
    titlesToggle.type = "checkbox";
    titlesToggle.id = "hide-subscribed-copy-titles";
    titlesToggle.checked = settings.copyTitles;
    titlesToggle.addEventListener("change", () => {
      saveSetting("copyTitles", titlesToggle.checked);
    });
    const titlesLabel = document.createElement("label");
    titlesLabel.title = "Add each item’s title after a tab (IDs and URLs formats)";
    titlesLabel.style.cssText = `
            display: flex;
            align-items: center;
            color: #c6d4df;
            font-size: 12px;
            cursor: pointer;
        `;
    titlesLabel.append(titlesToggle, "Titles");
    copyRow.appendChild(copyButton);
    copyRow.appendChild(formatSelect);
    copyRow.appendChild(titlesLabel);
    updateCopyButton();
    const collectRow = document.createElement("div");
    collectRow.style.cssText = `
            display: ${IS_PAGED_LIST ? "flex" : "none"};
            gap: 4px;
        `;
    collectButton = document.createElement("button");
    collectButton.id = "hide-subscribed-collect";
    collectButton.title = "Load the following pages of this list in the background, so open and copy cover them too";
    collectButton.style.cssText = listButtonStyle + "flex: 1;";
    collectButton.addEventListener("click", collectPages);
    collectCountInput = document.createElement("input");
    collectCountInput.id = "hide-subscribed-collect-count";
    collectCountInput.type = "number";
    collectCountInput.min = "1";
    collectCountInput.max = "50";
    collectCountInput.value = settings.collectCount;
    collectCountInput.title = "How many pages to add per click";
    collectCountInput.style.cssText = selectStyle + "width: 3.5em; text-align: center;";
    collectCountInput.addEventListener("change", () => changeCollectCount(collectCountInput.value));
    forgetButton = document.createElement("button");
    forgetButton.id = "hide-subscribed-collect-forget";
    forgetButton.textContent = "✕";
    forgetButton.title = "Forget the added pages";
    forgetButton.style.cssText = listButtonStyle + "padding: 6px 10px;";
    forgetButton.addEventListener("click", forgetCollected);
    collectRow.append(collectButton, collectCountInput, forgetButton);
    updateCollectButtons();
    const detailsRow2 = document.createElement("div");
    detailsRow2.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;
    sortSelect = document.createElement("select");
    sortSelect.id = "hide-subscribed-sort";
    sortSelect.title = "Order the listed items; details sorts fetch Steam Web API data on demand";
    sortSelect.style.cssText = selectStyle;
    for (const [value, { label }] of Object.entries(SORTS)) {
      sortSelect.add(new Option(label, value, false, value === settings.sortOrder));
    }
    sortSelect.addEventListener("change", () => {
      saveSetting("sortOrder", sortSelect.value);
      viewDetailsChanged();
    });
    ageSelect = document.createElement("select");
    ageSelect.id = "hide-subscribed-age-filter";
    ageSelect.title = "Show only items updated within this period (Steam Web API data, fetched on demand)";
    ageSelect.style.cssText = selectStyle;
    for (const [value, { label }] of Object.entries(AGE_FILTERS)) {
      ageSelect.add(new Option(label, value, false, value === settings.ageFilter));
    }
    ageSelect.addEventListener("change", () => {
      saveSetting("ageFilter", ageSelect.value);
      viewDetailsChanged();
    });
    detailsStatus = document.createElement("span");
    detailsStatus.id = "hide-subscribed-details-status";
    detailsStatus.style.cssText = `
            color: #8f98a0;
            font-size: 11px;
        `;
    detailsRow2.append(sortSelect, ageSelect, detailsStatus);
    const versionRow = document.createElement("div");
    versionRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;
    versionSelect = document.createElement("select");
    versionSelect.id = "hide-subscribed-version";
    versionSelect.title = "Game version the items should be tagged for, remembered per game";
    versionSelect.style.cssText = selectStyle;
    versionSelect.addEventListener("change", () => changeVersion(versionSelect.value));
    updateVersionSelects();
    versionModeSelect = document.createElement("select");
    versionModeSelect.id = "hide-subscribed-version-mode";
    versionModeSelect.title = "What to do with items not tagged for the chosen game version";
    versionModeSelect.style.cssText = selectStyle;
    for (const [value, { label }] of Object.entries(VERSION_MODES)) {
      versionModeSelect.add(new Option(label, value, false, value === settings.versionMode));
    }
    versionModeSelect.addEventListener("change", () => changeVersionMode(versionModeSelect.value));
    cardInfoToggle = document.createElement("input");
    cardInfoToggle.type = "checkbox";
    cardInfoToggle.id = "hide-subscribed-card-info";
    cardInfoToggle.addEventListener("change", () => changeCardInfo(cardInfoToggle.checked));
    const cardInfoLabel = document.createElement("label");
    cardInfoLabel.title = "Show versions, last update, subscribers and how many of them stayed on every card (Steam Web API data)";
    cardInfoLabel.style.cssText = titlesLabel.style.cssText;
    cardInfoLabel.append(cardInfoToggle, "Card Info");
    versionRow.append(versionSelect, versionModeSelect, cardInfoLabel);
    seenSelect = document.createElement("select");
    seenSelect.id = "hide-subscribed-seen-mode";
    seenSelect.title = "Fade items you already saw, or show only what is new; seen = a second on screen or opened";
    seenSelect.style.cssText = selectStyle;
    for (const [value, { label }] of Object.entries(SEEN_MODES)) {
      seenSelect.add(new Option(label, value, false, value === settings.seenMode));
    }
    seenSelect.addEventListener("change", () => changeSeenMode(seenSelect.value));
    seenClearButton = document.createElement("button");
    seenClearButton.id = "hide-subscribed-seen-clear";
    seenClearButton.title = "Forget every seen item, so everything counts as new again";
    seenClearButton.style.cssText = listButtonStyle;
    seenClearButton.addEventListener("click", clearSeen);
    const seenRow = document.createElement("div");
    seenRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;
    seenRow.append(seenSelect, seenClearButton);
    content = document.createElement("div");
    content.style.cssText = `
            flex-direction: column;
            gap: 4px;
        `;
    content.append(
      filterRow,
      openButton,
      reviewStartRow,
      notInterestedButton,
      compareButton,
      notesButton,
      hideRulesButton,
      subsButton,
      collectionButton,
      subscribeAllButton,
      copyRow,
      detailsRow2,
      versionRow,
      seenRow,
      collectRow
    );
    itemSubscribeButton = document.createElement("button");
    itemSubscribeButton.id = "hide-subscribed-item-subscribe";
    itemSubscribeButton.type = "button";
    itemSubscribeButton.style.cssText = listButtonStyle;
    itemSubscribeButton.addEventListener("click", () => document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.click());
    reviewRow = document.createElement("div");
    reviewRow.id = "hide-subscribed-review";
    reviewNextButton = document.createElement("button");
    reviewNextButton.id = "hide-subscribed-review-next";
    reviewNextButton.type = "button";
    reviewNextButton.addEventListener("click", () => leavePage());
    reviewStopButton = document.createElement("button");
    reviewStopButton.id = "hide-subscribed-review-stop";
    reviewStopButton.type = "button";
    reviewStopButton.append(icon("stop"));
    setControlLabel(reviewStopButton, "Stop the review and forget its remaining items");
    reviewStopButton.addEventListener("click", () => saveReview(null));
    reviewRejectButton = document.createElement("button");
    reviewRejectButton.id = "hide-subscribed-review-reject";
    reviewRejectButton.type = "button";
    reviewRejectButton.addEventListener("click", rejectPage);
    reviewLaterButton = document.createElement("button");
    reviewLaterButton.id = "hide-subscribed-review-later";
    reviewLaterButton.type = "button";
    setControlLabel(reviewLaterButton, "Later: move this item to the end of the review");
    reviewLaterButton.addEventListener("click", () => leavePage(true));
    reviewRow.append(reviewNextButton, reviewStopButton, reviewRejectButton, reviewLaterButton);
    createPreview();
    createNotInterestedDialog();
    createReviewSummary();
    createPasteDialog();
    createReviewChoice();
    createRailPanel();
    const style = document.createElement("style");
    style.textContent = `
			#hide-subscribed-container {
				box-sizing: border-box;
				max-height: calc(100vh - 40px);
				overflow-y: auto;
				scrollbar-width: thin;
			}
			#hide-subscribed-rail {
				grid-template-columns: 42px 24px;
				gap: 4px;
			}
			#hide-subscribed-container .swh-rail-count {
				font-size: 9px;
				font-weight: normal;
				font-variant-numeric: tabular-nums;
				line-height: 10px;
				letter-spacing: -0.2px;
				white-space: nowrap;
				pointer-events: none;
			}
			#hide-subscribed-container .swh-icon {
				width: 20px;
				height: 20px;
				display: block;
				fill: none;
				stroke: currentColor;
				stroke-width: 1.8;
				stroke-linecap: round;
				stroke-linejoin: round;
				pointer-events: none;
			}
			#hide-subscribed-container .swh-header-button {
				width: 24px;
				height: 24px;
				padding: 2px;
				color: #c6d4df;
				background: none;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-container #hide-subscribed-move {
				cursor: move;
			}
			#hide-subscribed-container[data-panel-mode="rail"] .swh-header-button {
				width: 23px;
				padding: 2px 1px;
			}
			#hide-subscribed-container .swh-rail-button {
				box-sizing: border-box;
				width: 100%;
				height: 34px;
				display: grid;
				place-items: center;
				padding: 6px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-rail > .swh-rail-button {
				grid-column: 1 / -1;
			}
			#hide-subscribed-rail > .swh-rail-paired {
				grid-column: 1;
			}
			#hide-subscribed-rail > .swh-filter-action {
				grid-template-rows: 16px 10px;
				padding: 4px 0;
			}
			#hide-subscribed-rail > .swh-filter-action .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-rail > .swh-rail-gear {
				grid-column: 2;
				padding: 4px;
			}
			#hide-subscribed-rail > .swh-rail-gear .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-review {
				display: grid;
				grid-template-columns: 1fr auto;
				gap: 4px;
			}
			#hide-subscribed-container[data-panel-mode="rail"] #hide-subscribed-review {
				grid-template-columns: 42px 24px;
			}
			#hide-subscribed-review-stop {
				justify-items: center;
			}
			#hide-subscribed-review .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-review > .swh-rail-button {
				padding: 4px 0;
			}
			#hide-subscribed-container .swh-review-button {
				padding: 6px 10px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				font-size: 13px;
				font-weight: bold;
				white-space: nowrap;
				cursor: pointer;
			}
			#hide-subscribed-container .swh-review-button:disabled {
				opacity: 0.5;
				cursor: default;
			}
			#hide-subscribed-container .swh-dialog {
				box-sizing: border-box;
				width: min(860px, calc(100vw - 32px));
				max-width: none;
				height: min(900px, calc(100vh - 32px));
				max-height: none;
				padding: 14px;
				color: #c6d4df;
				background: #1b2838;
				border: 1px solid #66c0f4;
				border-radius: 4px;
				font-size: 14px;
				line-height: 1.45;
			}
			#hide-subscribed-container #hide-subscribed-review-choice {
				width: min(420px, calc(100vw - 32px));
				height: fit-content;
			}
			#hide-subscribed-container .swh-dialog[open] {
				display: flex;
				flex-direction: column;
				gap: 10px;
			}
			#hide-subscribed-container .swh-dialog::backdrop {
				background: rgba(0,0,0,0.65);
			}
			#hide-subscribed-container .swh-dialog-row {
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 6px;
			}
			#hide-subscribed-container .swh-dialog-title {
				flex: 1;
				color: #fff;
				font-size: 18px;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-next {
				margin-left: auto;
			}
			#hide-subscribed-container .swh-dialog-body {
				flex: 1;
				min-height: 0;
				overflow-y: auto;
				overscroll-behavior: contain;
				scrollbar-width: thin;
			}
			#hide-subscribed-container #hide-subscribed-not-interested-list {
				width: min(560px, calc(100vw - 32px));
				height: fit-content;
				max-height: calc(100vh - 32px);
			}
			#hide-subscribed-container .swh-list-row {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 12px;
				padding: 4px 8px 4px 0;
			}
			#hide-subscribed-container .swh-list-row a {
				color: #67c1f5;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-image {
				display: block;
				max-width: 100%;
				max-height: 360px;
				margin: 0 auto 10px;
			}
			#hide-subscribed-preview-required {
				margin: 0 0 10px;
				padding: 8px 10px;
				color: #ffd173;
				background: #20303f;
				border-left: 3px solid #e3b566;
				font-size: 13px;
			}
			#hide-subscribed-preview-required a {
				color: #67c1f5;
				text-decoration: underline;
			}
			#hide-subscribed-preview-screenshots {
				align-self: center;
				color: #8f98a0;
				background: none;
				border: none;
				font-size: 12px;
				text-decoration: underline;
				cursor: pointer;
			}
			#hide-subscribed-preview-screenshots:hover {
				color: #67c1f5;
			}
			#hide-subscribed-preview-shots {
				display: flex;
				flex-wrap: wrap;
				justify-content: center;
				gap: 6px;
				margin-bottom: 10px;
			}
			#hide-subscribed-preview-shots img {
				width: 96px;
				height: 96px;
				object-fit: cover;
				border: 2px solid transparent;
				border-radius: 3px;
				cursor: pointer;
			}
			#hide-subscribed-preview-shots img.swh-shot-active {
				border-color: #67c1f5;
			}
			#hide-subscribed-preview-meta {
				margin-bottom: 10px;
				color: #8f98a0;
				font-size: 12px;
			}
			#hide-subscribed-preview-description {
				white-space: pre-wrap;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-description img {
				max-width: 100%;
			}
			#hide-subscribed-preview-description a {
				color: #67c1f5;
				text-decoration: underline;
			}
			#hide-subscribed-preview-description :is(h3, h4, h5) {
				margin: 10px 0 4px;
				color: #67c1f5;
				font-weight: bold;
			}
			#hide-subscribed-preview-description h3 {
				font-size: 18px;
			}
			#hide-subscribed-preview-description h4 {
				font-size: 16px;
			}
			#hide-subscribed-preview-description h5 {
				font-size: 14px;
			}
			#hide-subscribed-preview-description :is(ul, ol) {
				margin: 4px 0;
				padding-left: 24px;
				white-space: normal;
			}
			#hide-subscribed-preview-description ul {
				list-style: disc;
			}
			#hide-subscribed-preview-description ol {
				list-style: decimal;
			}
			#hide-subscribed-preview-description li {
				white-space: pre-wrap;
			}
			#hide-subscribed-preview-description table {
				border-collapse: collapse;
				white-space: normal;
			}
			#hide-subscribed-preview-description :is(th, td) {
				padding: 4px 8px;
				border: 1px solid #4d6b80;
			}
			#hide-subscribed-preview-description :is(blockquote, pre) {
				margin: 6px 0;
				padding: 8px;
				background: #14202c;
				white-space: pre-wrap;
			}
			#hide-subscribed-preview-description .swh-spoiler:not(:hover) {
				color: #000;
				background: #000;
			}
			#hide-subscribed-container .swh-rail-button:disabled {
				opacity: 0.4;
				cursor: default;
			}
			#hide-subscribed-container .swh-rail-button:hover:not(:disabled),
			#hide-subscribed-container .swh-rail-button[aria-expanded="true"],
			#hide-subscribed-container .swh-header-button:hover {
				color: #1b2838;
				background: #67c1f5 !important;
			}
			#hide-subscribed-container button:focus-visible,
			#hide-subscribed-config button:focus-visible,
			#hide-subscribed-config select:focus-visible,
			#hide-subscribed-config input:focus-visible {
				outline: 2px solid #67c1f5;
				outline-offset: 1px;
			}
			#hide-subscribed-config {
				box-sizing: border-box;
				position: fixed;
				z-index: 1000000;
				display: flex;
				flex-direction: column;
				gap: 10px;
				max-height: calc(100vh - 16px);
				overflow-y: auto;
				padding: 12px;
				color: #c6d4df;
				background: #1b2838;
				border: 1px solid #66c0f4;
				border-radius: 4px;
				box-shadow: 0 2px 12px rgba(0,0,0,0.65);
				font-family: "Motiva Sans", Arial, sans-serif;
				font-size: 13px;
			}
			#hide-subscribed-config .swh-config-heading,
			#hide-subscribed-config .swh-config-row {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 12px;
			}
			#hide-subscribed-config .swh-config-close {
				padding: 0 4px;
				color: #c6d4df;
				background: none;
				border: none;
				font-size: 20px;
				cursor: pointer;
			}
			#hide-subscribed-config .swh-config-select,
			#hide-subscribed-config input[type="number"] {
				max-width: 175px;
				padding: 5px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
			}
			#hide-subscribed-config .swh-config-action {
				padding: 7px 10px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-config .swh-config-status {
				color: #8f98a0;
				font-size: 11px;
			}
			.swh-note {
				padding: 4px 10px;
				font-family: "Motiva Sans", Arial, sans-serif;
				font-size: 11px;
				line-height: 15px;
			}
			.workshopItem > .swh-note {
				padding: 2px 0;
			}
			.collectionItemDetails > .swh-note {
				padding: 2px 0;
			}
			.swh-note-info > span {
				white-space: nowrap;
			}
			.swh-note-info {
				color: #8f98a0;
			}
			.swh-note-badge {
				width: fit-content;
				padding: 0 6px;
				color: #1b2838;
				background: #e5b143;
				border-radius: 2px;
				font-weight: bold;
			}
			.swh-card-actions {
				position: absolute;
				top: 4px;
				right: 4px;
				z-index: 6;
				display: flex;
				gap: 4px;
				opacity: 0;
			}
			*:hover > .swh-card-actions,
			.swh-card-actions:focus-within {
				opacity: 1;
			}
			.swh-card-action {
				width: 24px;
				height: 24px;
				padding: 3px;
				color: #ffffff;
				background: rgba(27, 40, 56, 0.92);
				border: 1px solid #66c0f4;
				border-radius: 3px;
				cursor: pointer;
			}
			.swh-card-action:hover:not(:disabled) {
				color: #1b2838;
				background: #67c1f5;
			}
			.swh-card-action:disabled {
				opacity: 0.4;
				cursor: default;
			}
			.swh-card-actions:has(.swh-active) {
				opacity: 1;
			}
			.swh-card-action.swh-active {
				color: #1b2838;
				background: #e5b143;
			}
			#hide-subscribed-container .swh-compare-table {
				border-collapse: collapse;
				font-size: 12px;
			}
			#hide-subscribed-container .swh-compare-table th,
			#hide-subscribed-container .swh-compare-table td {
				padding: 4px 8px;
				text-align: left;
				vertical-align: top;
				border-bottom: 1px solid #2a475e;
			}
			#hide-subscribed-container .swh-compare-table td {
				color: #c6d4df;
			}
			#hide-subscribed-container .swh-note-input {
				box-sizing: border-box;
				width: 100%;
				padding: 6px;
				color: #c6d4df;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				font-family: inherit;
				font-size: 13px;
				resize: vertical;
			}
			.swh-card-action .swh-icon {
				width: 16px;
				height: 16px;
				display: block;
				fill: none;
				stroke: currentColor;
				stroke-width: 1.8;
				stroke-linecap: round;
				stroke-linejoin: round;
				pointer-events: none;
			}
		`;
    panel.append(
      header,
      itemSubscribeButton,
      reviewRow,
      content,
      rail,
      preview,
      notInterestedDialog,
      reviewSummaryDialog,
      pasteDialog,
      reviewChoice,
      createCompareDialog(),
      createNotesDialog(),
      createNoteEditor(),
      createHideRulesDialog(),
      createCollectionDialog(),
      createSubscriptionsDialog(),
      style
    );
    document.body.appendChild(panel);
    updatePanelLayout();
    makeMovable(panel, header, moveButton, closeConfig);
  }
  function init() {
    createFloatingPanel();
    startSeenTracking();
    applyFilter();
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) syncReview();
    });
    const observer = new MutationObserver((mutations) => {
      if (mutations.every((m) => panel && panel.contains(m.target) || configPopover?.contains(m.target))) return;
      scheduleApplyFilter();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"]
    });
    log("script initialized");
  }
  Object.assign(hooks, {
    applyFilter,
    updatePreview,
    updateReviewButtons,
    updateSubscribeAllButton,
    updateCollectButtons,
    updateVersionSelects,
    setDetailsStatus
  });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
