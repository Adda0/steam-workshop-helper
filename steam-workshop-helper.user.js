// ==UserScript==
// @name         Steam Workshop Helper
// @namespace    https://github.com/Adda0/steam-workshop-helper
// @version      2.37.2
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
// @grant        GM_addValueChangeListener
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @connect      *
// @run-at       document-idle
// @noframes
// ==/UserScript==

// SPDX-License-Identifier: GPL-3.0-or-later

(() => {
  // src/backup-browser.js
  var BROWSER_KEY = "backupBrowser";
  function defaultBrowserName(userAgent) {
    const find = (names) => names.find(([token]) => userAgent.includes(token))?.[1];
    const browser = find([
      ["Firefox/", "Firefox"],
      ["Edg/", "Edge"],
      ["OPR/", "Opera"],
      ["Chrome/", "Chrome"],
      ["Safari/", "Safari"]
    ]);
    const system = find([
      ["Android", "Android"],
      ["Windows", "Windows"],
      ["Mac OS", "Mac"],
      ["Linux", "Linux"]
    ]);
    return [browser ?? "Browser", system].filter(Boolean).join(" on ");
  }
  var randomId = () => [...crypto.getRandomValues(new Uint8Array(4))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  function readBrowser() {
    const saved = GM_getValue(BROWSER_KEY, null);
    if (saved) return saved;
    const browser = { id: randomId(), name: defaultBrowserName(navigator.userAgent) };
    GM_setValue(BROWSER_KEY, browser);
    return browser;
  }
  function saveBrowserName(name) {
    const { id } = readBrowser();
    GM_setValue(BROWSER_KEY, { id, name: name || defaultBrowserName(navigator.userAgent) });
  }
  function fileNamePart(name) {
    const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return plain.replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "") || "browser";
  }

  // src/checks.js
  var isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  var isId = (id) => typeof id === "string" && /^[1-9]\d*$/.test(id);
  var isTextList = (value) => Array.isArray(value) && value.every((entry2) => typeof entry2 === "string");
  var isItem = (item) => isRecord(item) && isId(item.id) && typeof item.title === "string";

  // src/hooks.js
  var nothing = () => {
  };
  var hooks = {
    applyFilter: nothing,
    openPreview: nothing,
    updatePreview: nothing,
    updateReviewButtons: nothing,
    updateSubscribeAllButton: nothing,
    updateCollectButtons: nothing,
    updateVersionSelects: nothing,
    setDetailsStatus: nothing,
    updateBackup: nothing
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

  // src/active-profile.js
  var PROFILE_KEY = "activeProfile";
  var activeProfile = GM_getValue(PROFILE_KEY, null);
  var activeWorkshopIds = new Set(activeProfile?.workshopIds ?? []);
  var activePackageMatches = new Set(activeProfile?.matchedIds ?? []);
  function setActiveProfile(profile) {
    activeProfile = profile;
    activeWorkshopIds = new Set(profile?.workshopIds ?? []);
    activePackageMatches = new Set(profile?.matchedIds ?? []);
    GM_setValue(PROFILE_KEY, profile);
    hooks.applyFilter();
    hooks.updateReviewButtons();
  }
  function matchActivePackages(database) {
    if (!database || !activeProfile) return activePackageMatches = /* @__PURE__ */ new Set();
    const wanted = new Set(activeProfile.packageIds);
    const matchedIds = [];
    for (const [id, mod] of Object.entries(database)) {
      const pkg = String(mod?.packageId ?? mod?.packageid ?? "").toLowerCase();
      if (pkg && wanted.has(pkg)) matchedIds.push(id);
    }
    setActiveProfile({ ...activeProfile, matchedIds });
    return activePackageMatches;
  }
  var isProfile = ({ at, packageIds, workshopIds, matchedIds = [] }) => Number.isFinite(at) && [packageIds, workshopIds, matchedIds].every(isTextList);
  function restoreActiveProfile(profile) {
    if (!isProfile(profile)) return 0;
    const { at, packageIds, workshopIds, matchedIds = [] } = profile;
    setActiveProfile({ at, packageIds, workshopIds, matchedIds });
    return 1;
  }
  var activeProfileBackup = {
    accepts: isRecord,
    read: () => GM_getValue(PROFILE_KEY, null),
    restore: restoreActiveProfile
  };
  var activeProfileSync = {
    keys: [PROFILE_KEY],
    read: () => Object.entries({ list: GM_getValue(PROFILE_KEY, null) }).filter(([, profile]) => profile),
    isValid: (key, value) => key === "list" && isRecord(value) && isProfile(value),
    merge: (mine, theirs) => mine.at > theirs.at ? mine : theirs,
    apply: (changes) => setActiveProfile(changes.get("list") ?? null)
  };
  var PACKAGE_ID = /^[a-z0-9][a-z0-9._-]*\.[a-z0-9._-]+$/i;
  function packageIdToken(token) {
    const value = token.trim().toLowerCase();
    return PACKAGE_ID.test(value) && /[a-z]/i.test(value) ? value : null;
  }
  function addIds(result, ids) {
    for (const id of ids) {
      const pkg = packageIdToken(id);
      if (pkg) result.packageIds.add(pkg);
    }
  }
  function parseActiveList(text2) {
    const result = { packageIds: /* @__PURE__ */ new Set(), workshopIds: /* @__PURE__ */ new Set() };
    const trimmed = text2.trim();
    if (!trimmed) return result;
    if (trimmed.startsWith("{")) {
      try {
        const json = JSON.parse(trimmed);
        const mods = json?.activeMods ?? json?.ModsConfigData?.activeMods;
        const entries = Array.isArray(mods) ? mods : mods?.li ?? [];
        if (Array.isArray(entries))
          addIds(
            result,
            entries.map((entry2) => String(entry2))
          );
        return result;
      } catch {
        return result;
      }
    }
    for (const match of trimmed.matchAll(/packageid\s*:\s*([a-z0-9._-]+)/gi)) {
      const pkg = packageIdToken(match[1]);
      if (pkg) result.packageIds.add(pkg);
    }
    for (const match of trimmed.matchAll(/\[([a-z0-9._-]+\.[a-z0-9._-]+)\]/gi)) {
      const pkg = packageIdToken(match[1]);
      if (pkg) result.packageIds.add(pkg);
    }
    for (const match of trimmed.matchAll(/<li>\s*([^<]+?)\s*<\/li>/gi)) {
      const pkg = packageIdToken(match[1]);
      if (pkg) result.packageIds.add(pkg);
    }
    for (const line of trimmed.split(/\r?\n/)) {
      const pkg = packageIdToken(line);
      if (pkg) result.packageIds.add(pkg);
    }
    for (const match of trimmed.matchAll(/filedetails\/\?id=(\d+)/g)) result.workshopIds.add(match[1]);
    return result;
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
  var itemSummaries = /* @__PURE__ */ new Map();
  var goneIds = /* @__PURE__ */ new Set();
  var RESULT_OK = 1;
  var RESULT_NOT_FOUND = 9;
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
  function fetchDetails(items, report2) {
    return fetchInto(itemDetails, (details) => details, items, report2);
  }
  function fetchSummaries(items, report2) {
    const summary2 = ({ title, consumer_app_id, time_updated }) => ({ title, consumer_app_id, time_updated });
    return fetchInto(itemSummaries, summary2, items, report2);
  }
  async function fetchInto(cache, keep, items, report2) {
    const missing = items.filter(({ id }) => {
      const known = cache.get(id);
      return known === void 0 || known === null && !goneIds.has(id);
    });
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
      const published = (await response.json()).response?.publishedfiledetails;
      if (!Array.isArray(published)) throw new Error("Steam Web API answered without details");
      for (const item of batch) cache.set(item.id, null);
      for (const d of published) {
        if (d.result === RESULT_OK) cache.set(d.publishedfileid, keep(d));
        else if (d.result === RESULT_NOT_FOUND) goneIds.add(d.publishedfileid);
      }
      report2(`Fetching Details ${Math.min(start + batch.length, missing.length)}/${missing.length}`);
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
    compareAdd: '<rect x="3" y="4" width="7" height="16" rx="1"/><path d="M14 12h8M18 8v8"/>',
    grip: '<path d="M9 5v.01M15 5v.01M9 12v.01M15 12v.01M9 19v.01M15 19v.01" stroke-width="3"/>',
    note: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="m13 6 3 3"/>',
    notes: '<rect x="6" y="3" width="14" height="18" rx="1"/><path d="M3 7h5M3 12h5M3 17h5M12 8h5M12 12h5"/>',
    hide: '<path d="m3 3 18 18M10.5 10.5a3 3 0 0 0 4 4M6.2 6.2C3.6 8 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4M12 5c6.5 0 10 7 10 7s-.8 1.7-2.3 3.3"/>',
    resume: '<path d="m7 4 12 8-12 8z"/>',
    previous: '<path d="m15 5-7 7 7 7"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    finish: '<path d="m5 12 5 5 9-10"/>',
    stop: '<path d="m6 6 12 12M18 6 6 18"/>',
    reject: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
    unreject: '<circle cx="12" cy="12" r="7.5"/><path d="m6.7 6.7 10.6 10.6"/><path d="M22 2 2 22" stroke-width="2.6"/>',
    rejectedList: '<circle cx="8" cy="8" r="5"/><path d="m4.5 4.5 7 7M16 6h6M16 11h6M3 17h19M3 21h19"/>',
    later: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
    subscribe: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M9 8h6M12 5v6"/>',
    subscribed: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="m9 9 2 2 4-4"/>',
    subscribeAll: '<path d="M4 7h10v14l-5-3-5 3z"/><path d="M8 3h11v14M9 10v5M6.5 12.5h5"/>',
    subscriptions: '<path d="M4 3h8v12l-4-3-4 3z"/><path d="M16 5h5M16 10h5M4 20h17"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    format: '<path d="M9 4H8a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h1M15 4h1a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-1"/>',
    mod: '<path d="M4 8h4a2.5 2.5 0 1 1 5 0h4v4a2.5 2.5 0 1 1 0 5v4H4z"/>',
    import: '<path d="M12 3v11m0 0-4-4m4 4 4-4M4 15v5h16v-5"/>',
    paste: '<path d="M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h6"/>',
    collection: '<path d="M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    replace: '<path d="M3 8h17m0 0-4-4m4 4-4 4M21 17H4m0 0 4-4m-4 4 4 4"/>',
    report: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    sort: '<path d="M8 5v14m0 0-4-4m4 4 4-4M16 19V5m0 0-4 4m4-4 4 4"/>',
    pages: '<rect x="7" y="5" width="13" height="16" rx="1"/><path d="M4 18V3h10M11 10h5M11 14h5"/>',
    backup: '<path d="M4 4h13l3 3v13H4z"/><path d="M8 4v5h8V4M7 20v-7h10v7"/>',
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
  function makeDialogButton(name, text2, onClick) {
    const control = document.createElement("button");
    control.type = "button";
    if (name) control.id = `hide-subscribed-${name}`;
    control.className = "swh-review-button";
    control.textContent = text2;
    control.addEventListener("click", onClick);
    return control;
  }
  function makeItemButton(name, iconName, text2, onClick) {
    const control = makeDialogButton(name, "", onClick);
    control.classList.add("swh-item-button");
    const label = document.createElement("span");
    label.textContent = text2;
    control.append(icon(iconName), label);
    setControlLabel(control, text2);
    return control;
  }
  function makeDialog(name, heading, closeLabel) {
    const dialog = document.createElement("dialog");
    dialog.id = `hide-subscribed-${name}`;
    dialog.className = "swh-dialog";
    dialog.title = "";
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
        dialog.close();
    });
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
  function setControlLabel(control, text2) {
    if (control.title === text2) return;
    control.title = text2;
    control.setAttribute("aria-label", text2);
  }
  function setText(element, text2) {
    if (element.textContent !== text2) element.textContent = text2;
  }
  function setControlDisabled(control, disabled) {
    if (control.disabled !== disabled) control.disabled = disabled;
  }
  function setTitle(element, title) {
    if (element.title !== title) element.title = title;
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
  function syncHideRules() {
    hideRules = GM_getValue(HIDE_RULES_KEY, []);
  }
  var sameRule = (a, b) => a.type === b.type && a.value === b.value;
  function addHideRule(rule) {
    syncHideRules();
    if (hideRules.some((other) => sameRule(other, rule))) return;
    hideRules = [...hideRules, rule];
    GM_setValue(HIDE_RULES_KEY, hideRules);
    hooks.applyFilter();
    if (hideRulesDialog?.open) renderHideRules();
  }
  function removeHideRule(rule) {
    syncHideRules();
    hideRules = hideRules.filter((other) => !sameRule(other, rule));
    GM_setValue(HIDE_RULES_KEY, hideRules);
    hooks.applyFilter();
    if (hideRulesDialog?.open) renderHideRules();
  }
  var isRule = (rule) => ["keyword", "description", "author"].includes(rule?.type) && [rule.value, rule.label].every((text2) => typeof text2 === "string") && rule.value !== "";
  function restoreHideRules(saved) {
    const valid = saved.filter(isRule);
    for (const { type, value, label } of valid) addHideRule({ type, value, label });
    return valid.length;
  }
  var hideRulesBackup = {
    accepts: Array.isArray,
    read: () => GM_getValue(HIDE_RULES_KEY, []),
    restore: restoreHideRules
  };
  var ruleKey = ({ type, value }) => `${type}:${value}`;
  var hideRulesSync = {
    keys: [HIDE_RULES_KEY],
    read: () => GM_getValue(HIDE_RULES_KEY, []).map((rule) => [ruleKey(rule), rule]),
    isValid: (key, rule) => isRule(rule) && key === ruleKey(rule),
    apply(changes) {
      syncHideRules();
      const rules = new Map(hideRules.map((rule) => [ruleKey(rule), rule]));
      for (const [key, rule] of changes) {
        if (rule) rules.set(key, rule);
        else rules.delete(key);
      }
      hideRules = [...rules.values()];
      GM_setValue(HIDE_RULES_KEY, hideRules);
      hooks.applyFilter();
      if (hideRulesDialog?.open) renderHideRules();
    }
  };
  function renderHideRules() {
    const rows = hideRules.map((rule) => {
      const row = document.createElement("div");
      row.className = "swh-list-row";
      const text2 = document.createElement("span");
      text2.textContent = rule.label;
      row.append(
        text2,
        makeDialogButton("", "Remove", () => removeHideRule(rule))
      );
      return row;
    });
    hideRulesList.replaceChildren(...rows);
    if (rows.length === 0) hideRulesList.textContent = "No rules. Add one above, or use Hide Author in a preview.";
  }
  function openHideRules() {
    syncHideRules();
    renderHideRules();
    hideRulesDialog.showModal();
  }
  function createHideRulesDialog() {
    hideRulesDialog = makeDialog("hide-rules-list", "Hide Rules", "Close the rules").dialog;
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
    noparse: (text2) => text2,
    code: (text2) => {
      const code = document.createElement("pre");
      code.textContent = text2;
      return code;
    },
    img: (text2) => {
      const src = webUrl(text2);
      if (!src) return "";
      const image = document.createElement("img");
      image.loading = "lazy";
      image.alt = "";
      image.src = src;
      return image;
    },
    previewyoutube: (text2, value = "") => {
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
    const source2 = bbcode.replaceAll("\r", "");
    const root = document.createElement("div");
    const open = [{ tag: "", element: root }];
    const add = (node) => open.at(-1).element.append(node);
    let from = 0;
    let afterBlock = false;
    const addText = (end) => {
      const text2 = source2.slice(from, end);
      if (!text2) return;
      add(afterBlock ? text2.replace(/^\n/, "") : text2);
      afterBlock = false;
    };
    const tagRe = /\[(\/?)([a-z0-9]+|\*)(?:=([^\]]*)|\s+\w+=[^\]]*)?\]/gi;
    for (let match; match = tagRe.exec(source2); ) {
      const [, slash, name, value] = match;
      const tag = name.toLowerCase();
      const raw = Object.hasOwn(BB_RAW, tag);
      if (!raw && !Object.hasOwn(BB_ELEMENTS, tag)) continue;
      addText(match.index);
      from = tagRe.lastIndex;
      afterBlock = !BB_INLINE.has(tag);
      if (slash) {
        const depth = open.findLastIndex((entry2) => entry2.tag === tag);
        if (depth > 0) open.length = depth;
        continue;
      }
      if (raw) {
        const close = new RegExp(`\\[/${tag}\\]`, "gi");
        close.lastIndex = from;
        const end = close.exec(source2)?.index ?? source2.length;
        add(BB_RAW[tag](source2.slice(from, end), value));
        from = tagRe.lastIndex = close.lastIndex || source2.length;
        continue;
      }
      if (tag === "*") {
        const list = open.findLastIndex((entry2) => entry2.tag === "list" || entry2.tag === "olist");
        if (list < 0) {
          add("• ");
          afterBlock = false;
          continue;
        }
        open.length = list + 1;
      }
      const element = tag === "url" ? bbLink(value ?? source2.slice(from).split("[", 1)[0]) : document.createElement(BB_ELEMENTS[tag]);
      if (tag === "spoiler") element.className = "swh-spoiler";
      add(element);
      if (tag !== "hr") open.push({ tag, element });
    }
    addText(source2.length);
    return root;
  }

  // src/sync-record.js
  var recordSync = (key, { onApply = () => {
  }, ...rules }) => ({
    keys: [key],
    read: () => Object.entries(GM_getValue(key, {})),
    apply(changes) {
      const record = GM_getValue(key, {});
      for (const [name, value] of changes) {
        if (value === void 0) delete record[name];
        else record[name] = value;
      }
      GM_setValue(key, record);
      onApply();
    },
    ...rules
  });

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
  function syncNotes() {
    itemNotes = new Map(Object.entries(GM_getValue(NOTES_KEY, {})));
  }
  function notesChanged() {
    hooks.applyFilter();
    if (notesDialog?.open) renderNotes();
  }
  function saveNotes() {
    GM_setValue(NOTES_KEY, Object.fromEntries(itemNotes));
    notesChanged();
  }
  function setNote(id, value) {
    syncNotes();
    if (value) itemNotes.set(id, value);
    else itemNotes.delete(id);
    saveNotes();
  }
  function importNotes(notes) {
    syncNotes();
    const valid = Object.entries(notes).filter(([, value]) => typeof value?.note === "string");
    for (const [id, { note, tags }] of valid) {
      itemNotes.set(id, { note, tags: Array.isArray(tags) ? tags.filter((tag) => typeof tag === "string") : [] });
    }
    saveNotes();
    return valid.length;
  }
  var notesBackup = { accepts: isRecord, read: () => GM_getValue(NOTES_KEY, {}), restore: importNotes };
  function mergeNotes(mine, theirs) {
    const [longer, shorter] = [mine.note, theirs.note].sort((a, b) => b.length - a.length);
    return {
      note: longer.includes(shorter) ? longer : `${theirs.note}

${mine.note}`,
      tags: [.../* @__PURE__ */ new Set([...theirs.tags ?? [], ...mine.tags ?? []])]
    };
  }
  var notesSync = recordSync(NOTES_KEY, {
    isValid: (id, value) => isId(id) && typeof value?.note === "string" && isTextList(value.tags ?? []),
    merge: mergeNotes,
    onApply() {
      syncNotes();
      notesChanged();
    }
  });
  function openNoteEditor(item) {
    syncNotes();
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
    setNote(noteEditingId, note || tags.length > 0 ? { note, tags } : null);
    noteEditor.close();
  }
  function renderNotes() {
    const rows = [...itemNotes].map(([id, { note, tags }]) => {
      const row = document.createElement("div");
      row.className = "swh-list-row";
      const link = bbLink(ITEM_URL_PREFIX + id);
      link.textContent = id;
      const text2 = document.createElement("span");
      text2.textContent = [note, ...(tags ?? []).map((tag) => `#${tag}`)].filter(Boolean).join(" ");
      const edit = makeDialogButton("", "Edit", () => openNoteEditor({ id, title: id }));
      row.append(link, text2, edit);
      return row;
    });
    notesList.replaceChildren(...rows);
    if (rows.length === 0) notesList.textContent = "No notes yet. Use the pencil on any card.";
  }
  function openNotes() {
    syncNotes();
    renderNotes();
    notesDialog.showModal();
  }
  function createNotesDialog() {
    notesDialog = makeDialog("notes-list", "Notes & Tags", "Close the notes").dialog;
    notesList = document.createElement("div");
    notesList.className = "swh-dialog-body";
    const notesActions = document.createElement("div");
    notesActions.className = "swh-dialog-row";
    notesActions.append(
      makeDialogButton("notes-export", "Export JSON", () => {
        syncNotes();
        downloadJson("workshop-notes.json", { version: 1, notes: Object.fromEntries(itemNotes) });
      }),
      makeDialogButton("notes-import", "Import JSON", async () => {
        const data = await pickJsonFile();
        if (data?.notes && typeof data.notes === "object") importNotes(data.notes);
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
      setNote(noteEditingId, null);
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
  function restoreNotInterested(saved) {
    const valid = saved.filter((entry2) => Array.isArray(entry2) && isId(entry2[0]) && typeof entry2[1] === "string");
    syncNotInterested();
    for (const [id, title] of valid) notInterested.set(id, title);
    GM_setValue(NOT_INTERESTED_KEY, [...notInterested]);
    hooks.applyFilter();
    return valid.length;
  }
  var notInterestedBackup = {
    accepts: Array.isArray,
    read: () => GM_getValue(NOT_INTERESTED_KEY, []),
    restore: restoreNotInterested
  };
  var notInterestedSync = {
    keys: [NOT_INTERESTED_KEY],
    read: () => GM_getValue(NOT_INTERESTED_KEY, []),
    isValid: (id, title) => isId(id) && typeof title === "string",
    apply(changes) {
      syncNotInterested();
      for (const [id, title] of changes) {
        if (title === void 0) notInterested.delete(id);
        else notInterested.set(id, title);
      }
      GM_setValue(NOT_INTERESTED_KEY, [...notInterested]);
      hooks.applyFilter();
      hooks.updatePreview();
    }
  };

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
    url.hash = "";
    return url.href;
  }
  var IS_USER_LIST = /\/myworkshopfiles/.test(location.pathname);
  var IS_PAGED_LIST = /^\/workshop\/browse\/|\/myworkshopfiles/.test(location.pathname);
  var IS_DETAILS_PAGE = /\/filedetails\/?$/.test(location.pathname);
  var ITEM_SUBSCRIBE_SELECTOR = "#SubscribeItemBtn";
  function showPageSubscribed(id, subscribed) {
    if (!IS_DETAILS_PAGE || new URLSearchParams(location.search).get("id") !== id) return;
    document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.classList.toggle("toggled", subscribed);
    document.getElementById("SubscribeItemOptionAdd")?.classList.toggle("selected", !subscribed);
    document.getElementById("SubscribeItemOptionSubscribed")?.classList.toggle("selected", subscribed);
  }

  // src/review-queue.js
  var REVIEW_KEY = "reviewQueue";
  var review = GM_getValue(REVIEW_KEY, null);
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
  var isReview = ({ items, position }) => Array.isArray(items) && items.every(isItem) && Number.isInteger(position) && position >= 0 && position <= items.length;
  function restoreReview(saved) {
    syncReview();
    if (review || !isReview(saved)) return 0;
    saveReview({ items: toReviewItems(saved.items), position: saved.position });
    return 1;
  }
  var reviewBackup = { accepts: isRecord, read: () => GM_getValue(REVIEW_KEY, null), restore: restoreReview };
  function mergeReviews(mine, theirs) {
    const queued = new Set(theirs.items.map(({ id }) => id));
    const rest = mine.items.slice(mine.position).filter(({ id }) => !queued.has(id));
    return { items: [...theirs.items, ...rest], position: theirs.position };
  }
  var reviewSync = {
    keys: [REVIEW_KEY],
    read: () => Object.entries({ queue: GM_getValue(REVIEW_KEY, null) }).filter(([, queue]) => queue),
    isValid: (key, value) => key === "queue" && isRecord(value) && isReview(value),
    merge: mergeReviews,
    apply: (changes) => saveReview(changes.get("queue") ?? null)
  };
  function toReviewItems(items) {
    return items.map(({ id, title, cleanup }) => cleanup === true ? { id, title, cleanup } : { id, title });
  }
  function unqueuedItems(items) {
    const queued = new Set(review?.items.map((item) => item.id));
    return items.filter((item) => !queued.has(item.id));
  }
  function reviewIndex() {
    if (!review || !IS_DETAILS_PAGE) return -1;
    const id = new URLSearchParams(location.search).get("id");
    return review.items.findIndex((item) => item.id === id);
  }
  function queueAfter(index, postpone) {
    const items = [...review.items];
    if (postpone) items.push(...items.splice(index, 1));
    return { items, position: postpone ? index : index + 1 };
  }
  function refreshReview() {
    hooks.updateReviewButtons();
    scheduleApplyFilter();
    hooks.updatePreview();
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
      const text2 = link.textContent.trim() || link.querySelector("img[alt]")?.alt.trim();
      if (text2) return text2.replace(/\s+/g, " ");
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
    const cards2 = [];
    for (const siblings of groups.values()) {
      if (siblings.size < 2) continue;
      for (const card of siblings) cards2.push(card);
    }
    return cards2;
  }
  function findPagedCards(doc = document) {
    const cards2 = findCards(doc);
    if (cards2.length) return cards2;
    const links = [...doc.querySelectorAll(ITEM_LINK_SELECTOR)].filter(itemId);
    const first = links[0];
    if (!first) return [];
    const id = itemId(first);
    if (links.some((link) => itemId(link) !== id)) return [];
    const legacy = first.closest(".workshopItem, .workshopItemSubscription");
    if (legacy) return [legacy];
    const image = links.find((link) => link.querySelector("img"));
    const title = links.find((link) => link.textContent.trim());
    if (!image || !title) return [];
    for (let card = image.parentElement; card && card !== doc.body; card = card.parentElement)
      if (card.contains(title)) return [card];
    return [];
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
  function subscribedBadges(card) {
    const view2 = card.ownerDocument.defaultView;
    return [...card.querySelectorAll(CHECK_ICON_SELECTOR)].map((icon2) => icon2.parentElement).filter((badge) => badge && isNeutralBadge(view2.getComputedStyle(badge).backgroundColor));
  }
  function isSubscribed(card) {
    const view2 = card.ownerDocument.defaultView;
    if (subscribedBadges(card).some((badge) => badge.style.display !== "none")) return true;
    for (const icon2 of card.querySelectorAll(LEGACY_SUBSCRIBED_SELECTOR)) {
      if (view2.getComputedStyle(icon2).display !== "none") return true;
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
    const { text: text2, key, asc } = SORTS[sortOrder];
    if (text2) return (a, b) => (a.title || "").localeCompare(b.title || "");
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
  var BACKUP_PERIODS = {
    off: { label: "Never", days: 0 },
    day: { label: "Every Day", days: 1 },
    week: { label: "Every Week", days: 7 },
    month: { label: "Every Month", days: 30 }
  };
  var BACKUP_KEEP = {
    all: { label: "All Uploads", count: Infinity },
    last5: { label: "Newest 5", count: 5 },
    last10: { label: "Newest 10", count: 10 },
    last30: { label: "Newest 30", count: 30 }
  };
  var SEEN_MODES = { off: { label: "Ignore Seen" }, fade: { label: "Fade Seen" }, new: { label: "Only New" } };
  var bottomCorner = (side) => ({ side, x: 20, edge: "bottom", y: 20 });
  var isPosition = (value) => isRecord(value) && ["left", "right"].includes(value.side) && ["top", "bottom"].includes(value.edge) && [value.x, value.y].every(Number.isFinite);
  var isCollectCount = (value) => Number.isInteger(value) && value >= 1 && value <= 50;
  var SETTINGS = {
    // The key predates the dim and only modes.
    filterEnabled: { key: "hideSubscribedItems", fallback: false },
    filterMode: { key: "filterMode", fallback: "hide", options: Object.keys(FILTER_MODES) },
    panelMode: { key: "panelMode", fallback: "wide", options: ["wide", "collapsed", "rail"], perBrowser: true },
    panelPosition: { key: "panelPosition", fallback: bottomCorner("left"), valid: isPosition, perBrowser: true },
    // For collections and single items, whose main column is on the left.
    detailsPanelPosition: {
      key: "detailsPanelPosition",
      fallback: bottomCorner("right"),
      valid: isPosition,
      perBrowser: true
    },
    copyFormat: { key: "copyFormat", fallback: "ids", options: Object.keys(COPY_FORMATS) },
    copyTitles: { key: "copyTitles", fallback: false },
    collectCount: { key: "collectPageCount", fallback: 5, valid: isCollectCount },
    loadOnScroll: { key: "loadOnScroll", fallback: false },
    sortOrder: { key: "sortOrder", fallback: "page", options: Object.keys(SORTS) },
    ageFilter: { key: "ageFilter", fallback: "any", options: Object.keys(AGE_FILTERS) },
    versionMode: { key: "versionMode", fallback: "hide", options: Object.keys(VERSION_MODES) },
    cardInfo: { key: "cardInfo", fallback: false },
    seenMode: { key: "seenMode", fallback: "off", options: Object.keys(SEEN_MODES) },
    endlessReview: { key: "reviewEndless", fallback: false },
    autoBackupFile: { key: "autoBackupFile", fallback: "off", options: Object.keys(BACKUP_PERIODS), perBrowser: true },
    autoBackupServer: {
      key: "autoBackupServer",
      fallback: "off",
      options: Object.keys(BACKUP_PERIODS),
      perBrowser: true
    },
    autoBackupKeep: { key: "autoBackupKeep", fallback: "all", options: Object.keys(BACKUP_KEEP), perBrowser: true },
    syncEnabled: { key: "syncEnabled", fallback: false, perBrowser: true },
    pasteSkipSubscribed: { key: "pasteSkipSubscribed", fallback: true }
  };
  function isValid({ fallback, options, valid = (value2) => typeof value2 === typeof fallback }, value) {
    return options ? options.includes(value) : valid(value);
  }
  function readSettings() {
    const values = {};
    for (const [name, setting] of Object.entries(SETTINGS)) {
      const value = GM_getValue(setting.key, setting.fallback);
      values[name] = isValid(setting, value) ? value : setting.fallback;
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
  function restoreSettings(saved) {
    const names = Object.keys(SETTINGS).filter((name) => isValid(SETTINGS[name], saved[name]));
    for (const name of names) saveSetting(name, saved[name]);
    return names.length;
  }
  var settingsBackup = { accepts: isRecord, read: readSettings, restore: restoreSettings };
  var syncedNames = Object.keys(SETTINGS).filter((name) => !SETTINGS[name].perBrowser);
  var settingsSync = {
    keys: syncedNames.map((name) => SETTINGS[name].key),
    read() {
      const values = readSettings();
      return syncedNames.map((name) => [name, values[name]]);
    },
    isValid: (name, value) => syncedNames.includes(name) && isValid(SETTINGS[name], value),
    // Only stored, for the next page: this one keeps showing its own.
    apply(changes) {
      for (const [name, value] of changes) if (value !== void 0) GM_setValue(SETTINGS[name].key, value);
    }
  };

  // src/seen.js
  var SEEN_KEY = "seenItems";
  var SEEN_CAP = 5e3;
  var seenIds = new Set(GM_getValue(SEEN_KEY, []));
  var seenObserver = null;
  var seenTimers = /* @__PURE__ */ new Map();
  var unsavedSeen = /* @__PURE__ */ new Set();
  var seenSaveTimer = null;
  function saveSeen(older = []) {
    clearTimeout(seenSaveTimer);
    const all = /* @__PURE__ */ new Set([...older, ...GM_getValue(SEEN_KEY, []), ...unsavedSeen]);
    seenIds = new Set([...all].slice(-SEEN_CAP));
    unsavedSeen.clear();
    GM_setValue(SEEN_KEY, [...seenIds]);
  }
  function saveUnsaved() {
    if (unsavedSeen.size > 0) saveSeen();
  }
  function markSeen(id) {
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    unsavedSeen.add(id);
    clearTimeout(seenSaveTimer);
    seenSaveTimer = setTimeout(() => saveSeen(), 2e3);
    scheduleApplyFilter();
  }
  function watchSeen(card, item) {
    if (!item.id) return;
    card.seenItemId = item.id;
    if (settings.seenMode === "off" || seenIds.has(item.id)) return;
    seenObserver?.observe(card);
  }
  function unwatchSeen(card) {
    seenObserver?.unobserve(card);
    clearTimeout(seenTimers.get(card));
    seenTimers.delete(card);
  }
  function changeSeenMode(value) {
    saveSetting("seenMode", value);
    hooks.applyFilter();
  }
  function clearSeen() {
    clearTimeout(seenSaveTimer);
    unsavedSeen.clear();
    seenIds = /* @__PURE__ */ new Set();
    GM_setValue(SEEN_KEY, []);
    hooks.applyFilter();
  }
  function restoreSeen(saved) {
    const valid = saved.filter(isId);
    saveSeen(valid);
    hooks.applyFilter();
    return valid.length;
  }
  var seenBackup = { accepts: Array.isArray, read: () => GM_getValue(SEEN_KEY, []), restore: restoreSeen };
  var seenSync = {
    keys: [SEEN_KEY],
    read: () => GM_getValue(SEEN_KEY, []).map((id) => [id, true]),
    isValid: (id, value) => isId(id) && value === true,
    apply(changes) {
      const stored = new Set(GM_getValue(SEEN_KEY, []));
      for (const [id, seen] of changes) {
        if (seen) stored.add(id);
        else stored.delete(id);
      }
      const kept = [...stored].slice(-SEEN_CAP);
      GM_setValue(SEEN_KEY, kept);
      seenIds = /* @__PURE__ */ new Set([...kept, ...unsavedSeen]);
      hooks.applyFilter();
    }
  };
  function startSeenTracking() {
    seenObserver = new IntersectionObserver(
      (entries) => {
        for (const entry2 of entries) {
          const card = entry2.target;
          clearTimeout(seenTimers.get(card));
          seenTimers.delete(card);
          if (!entry2.isIntersecting || settings.seenMode === "off") continue;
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
    const openLink = (event) => {
      const link = event.target.closest?.('a[href*="/sharedfiles/filedetails/"]');
      if (!link) return;
      markSeen(itemId(link));
      saveUnsaved();
    };
    document.addEventListener("click", openLink, true);
    document.addEventListener("auxclick", (event) => event.button === 1 && openLink(event), true);
    window.addEventListener("pagehide", saveUnsaved);
  }

  // src/subscription-store.js
  var SUBS_KEY = "mySubscriptions";
  var mySubs = GM_getValue(SUBS_KEY, null);
  var savedIds = new Set(mySubs?.items.map(({ id }) => id));
  var UPDATES_KEY = "subscriptionUpdateTimes";
  var readUpdateTimes = () => GM_getValue(UPDATES_KEY, {});
  var SNAPSHOTS_KEY = "subscriptionSnapshots";
  var readSnapshots = () => GM_getValue(SNAPSHOTS_KEY, {});
  var noticedIds = /* @__PURE__ */ new Set();
  function useSubscriptions(subs) {
    mySubs = subs;
    savedIds = new Set(subs?.items.map(({ id }) => id));
  }
  function syncSubscriptions() {
    useSubscriptions(GM_getValue(SUBS_KEY, null));
  }
  function saveSubscriptions(subs) {
    useSubscriptions(subs);
    GM_setValue(SUBS_KEY, mySubs);
    hooks.updateReviewButtons();
  }
  function appendSubscriptions(items) {
    syncSubscriptions();
    const added = items.filter(({ id }) => !savedIds.has(id));
    if (added.length === 0) return false;
    saveSubscriptions({
      fetchedAt: mySubs?.fetchedAt ?? null,
      items: [
        ...mySubs?.items ?? [],
        ...added.map(({ id, title, appid }) => ({ id, title: title || id, appid: String(appid ?? "") }))
      ]
    });
    return true;
  }
  function replaceSubscriptions(items, before = savedIds) {
    syncSubscriptions();
    const loaded = new Set(items.map(({ id }) => id));
    const added = (mySubs?.items ?? []).filter(({ id }) => !before.has(id) && !loaded.has(id));
    saveSubscriptions({ fetchedAt: Date.now(), items: [...items, ...added] });
    hooks.applyFilter();
  }
  function addSubscriptions(items) {
    if (appendSubscriptions(items)) hooks.applyFilter();
  }
  function noticeSubscriptions(items) {
    const fresh = items.filter(({ id }) => !noticedIds.has(id));
    for (const { id } of fresh) noticedIds.add(id);
    const unsaved = fresh.filter(({ id }) => !savedIds.has(id));
    if (unsaved.length > 0) appendSubscriptions(unsaved);
  }
  function removeSubscription(id) {
    syncSubscriptions();
    if (!savedIds.has(id)) return;
    saveSubscriptions({ ...mySubs, items: mySubs.items.filter((item) => item.id !== id) });
    hooks.applyFilter();
  }
  function isSavedSubscription(id) {
    return savedIds.has(id);
  }
  function availableSubscriptions() {
    return mySubs.items.filter((item) => itemSummaries.get(item.id));
  }
  function cleanupItems(appid) {
    const updated = ({ id }) => itemSummaries.get(id).time_updated;
    return availableSubscriptions().filter(({ id }) => !appid || String(itemSummaries.get(id).consumer_app_id) === appid).sort((a, b) => updated(a) - updated(b)).map(({ id, title }) => ({ id, title, cleanup: true }));
  }
  function vanishedSubscriptions() {
    const missing = mySubs.items.filter((item) => !itemSummaries.get(item.id));
    return {
      gone: missing.filter(({ id }) => goneIds.has(id)),
      unanswered: missing.filter(({ id }) => !goneIds.has(id))
    };
  }
  function markVersionsSeen(items) {
    const updateTimes = readUpdateTimes();
    for (const { id } of items) updateTimes[id] = itemSummaries.get(id).time_updated;
    GM_setValue(UPDATES_KEY, updateTimes);
  }
  function checkForUpdates(items) {
    const updateTimes = readUpdateTimes();
    const fresh = items.filter(({ id }) => updateTimes[id] === void 0);
    if (fresh.length > 0) markVersionsSeen(fresh);
    if (fresh.length === items.length) return null;
    return items.filter(({ id }) => itemSummaries.get(id).time_updated > updateTimes[id]);
  }
  function freeSnapshotName() {
    const snapshots = readSnapshots();
    let number = Object.keys(snapshots).length + 1;
    while (Object.hasOwn(snapshots, `Snapshot ${number}`)) number++;
    return `Snapshot ${number}`;
  }
  function saveSnapshot(name) {
    GM_setValue(SNAPSHOTS_KEY, { ...readSnapshots(), [name]: { at: Date.now(), items: mySubs.items } });
  }
  function deleteSnapshot(name) {
    const snapshots = readSnapshots();
    delete snapshots[name];
    GM_setValue(SNAPSHOTS_KEY, snapshots);
  }
  function compareWithSnapshot({ items }) {
    const current = new Set(mySubs.items.map(({ id }) => id));
    const before = new Set(items.map(({ id }) => id));
    return {
      added: mySubs.items.filter(({ id }) => !before.has(id)),
      missing: items.filter(({ id }) => !current.has(id))
    };
  }
  function restoreEntries(key, read, saved, valid) {
    const entries = Object.entries(saved).filter(valid);
    GM_setValue(key, { ...read(), ...Object.fromEntries(entries) });
    return entries.length;
  }
  var isSnapshot = ([, value]) => isRecord(value) && Number.isFinite(value.at) && Array.isArray(value.items) && value.items.every(isItem);
  var snapshotsBackup = {
    accepts: isRecord,
    read: readSnapshots,
    restore: (saved) => restoreEntries(SNAPSHOTS_KEY, readSnapshots, saved, isSnapshot)
  };
  var updateTimesBackup = {
    accepts: isRecord,
    read: readUpdateTimes,
    restore: (saved) => restoreEntries(UPDATES_KEY, readUpdateTimes, saved, ([id, time]) => isId(id) && Number.isFinite(time))
  };
  var snapshotsSync = recordSync(SNAPSHOTS_KEY, {
    isValid: (name, value) => isSnapshot([name, value]),
    // Two browsers may both have made a "Snapshot 1".
    copyKey(name, taken) {
      let number = 2;
      while (taken(`${name} (${number})`)) number++;
      return `${name} (${number})`;
    }
  });
  var updateTimesSync = recordSync(UPDATES_KEY, {
    isValid: (id, time) => isId(id) && Number.isFinite(time),
    merge: Math.max
  });

  // src/tracked-collections.js
  var TRACKED_COLLECTIONS_KEY = "trackedCollections";
  var trackedCollections = GM_getValue(TRACKED_COLLECTIONS_KEY, {});
  var trackedIndex = null;
  function trackedTitles(itemId3) {
    if (!trackedIndex) {
      trackedIndex = /* @__PURE__ */ new Map();
      for (const collection of Object.values(trackedCollections)) {
        for (const id of collection.ids) {
          if (!trackedIndex.has(id)) trackedIndex.set(id, []);
          trackedIndex.get(id).push(collection.title);
        }
      }
    }
    return trackedIndex.get(itemId3) ?? [];
  }
  function syncTrackedCollections() {
    trackedCollections = GM_getValue(TRACKED_COLLECTIONS_KEY, {});
  }
  function trackingChanged() {
    trackedIndex = null;
    hooks.applyFilter();
  }
  function saveTrackedCollections() {
    GM_setValue(TRACKED_COLLECTIONS_KEY, trackedCollections);
    trackingChanged();
  }
  function trackCollection(id, title, ids) {
    syncTrackedCollections();
    trackedCollections[id] = { title, ids, savedAt: Date.now() };
    saveTrackedCollections();
  }
  function untrackCollection(id) {
    syncTrackedCollections();
    delete trackedCollections[id];
    saveTrackedCollections();
  }
  function isTracked([id, collection]) {
    if (!isId(id) || !isRecord(collection)) return false;
    const { title, ids, savedAt } = collection;
    return typeof title === "string" && Array.isArray(ids) && ids.every(isId) && Number.isFinite(savedAt);
  }
  function restoreTrackedCollections(saved) {
    const valid = Object.entries(saved).filter(isTracked);
    syncTrackedCollections();
    Object.assign(trackedCollections, Object.fromEntries(valid));
    saveTrackedCollections();
    return valid.length;
  }
  var trackedCollectionsBackup = {
    accepts: isRecord,
    read: () => GM_getValue(TRACKED_COLLECTIONS_KEY, {}),
    restore: restoreTrackedCollections
  };
  var trackedCollectionsSync = recordSync(TRACKED_COLLECTIONS_KEY, {
    isValid: (id, collection) => isTracked([id, collection]),
    merge: (mine, theirs) => mine.savedAt > theirs.savedAt ? mine : theirs,
    onApply() {
      syncTrackedCollections();
      trackingChanged();
    }
  });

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
  function restoreVersions(saved) {
    const valid = Object.entries(saved).filter(([appid, value]) => isId(appid) && typeof value === "string");
    GM_setValue(VERSIONS_KEY, { ...GM_getValue(VERSIONS_KEY, {}), ...Object.fromEntries(valid) });
    return valid.length;
  }
  var versionsBackup = {
    accepts: isRecord,
    read: () => GM_getValue(VERSIONS_KEY, {}),
    restore: restoreVersions
  };
  var versionsSync = recordSync(VERSIONS_KEY, {
    isValid: (appid, value) => isId(appid) && typeof value === "string"
  });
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

  // src/backup.js
  var FORMAT = "steam-workshop-helper-backup";
  var VERSION = 1;
  var PARTS = [
    ["settings", "settings", settingsBackup],
    ["gameVersions", "game versions", versionsBackup],
    ["notes", "notes", notesBackup],
    ["hideRules", "hide rules", hideRulesBackup],
    ["notInterested", "not interested", notInterestedBackup],
    ["seen", "seen items", seenBackup],
    ["trackedCollections", "tracked collections", trackedCollectionsBackup],
    ["snapshots", "subscription snapshots", snapshotsBackup],
    ["updateTimes", "What Changed baseline", updateTimesBackup],
    ["activeProfile", "active mod list", activeProfileBackup],
    ["review", "unfinished review", reviewBackup]
  ];
  function createBackup() {
    const parts = PARTS.map(([name, , part]) => [name, part.read()]);
    return { format: FORMAT, version: VERSION, savedAt: (/* @__PURE__ */ new Date()).toISOString(), ...Object.fromEntries(parts) };
  }
  function restoreBackup(data) {
    if (data?.format !== FORMAT || data.version !== VERSION) return null;
    return PARTS.filter(([name, , part]) => part.accepts(data[name])).map(([name, label, part]) => [label, part.restore(data[name])]).filter(([, count]) => count > 0);
  }

  // src/webdav.js
  var SERVER_KEY = "backupServer";
  var readServer = () => GM_getValue(SERVER_KEY, null);
  function folderAddress(text2) {
    if (!URL.canParse(text2)) return null;
    const { protocol, origin, pathname } = new URL(text2);
    return protocol === "https:" ? origin + pathname.replace(/\/*$/, "/") : null;
  }
  function saveServer({ address, user, password }) {
    if (!address) {
      GM_setValue(SERVER_KEY, null);
      return "";
    }
    const folder = folderAddress(address);
    if (!folder) return "Enter the full https:// address of a folder on the server.";
    const saved = readServer();
    const sameAccount = saved?.user === user && new URL(saved.folder).origin === new URL(folder).origin;
    if (!password && user && !sameAccount) return "Enter the password for this server.";
    GM_setValue(SERVER_KEY, { folder, user, password: password || (sameAccount ? saved.password : "") });
    return "";
  }
  function basicAuth(user, password) {
    return `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${user}:${password}`)))}`;
  }
  function failureText(status) {
    if (status === 401 || status === 403) return "the server refused the user name or password";
    if (status === 404 || status === 409) return "the folder does not exist on the server";
    if (status === 507) return "the server is out of space";
    return `the server answered HTTP ${status}`;
  }
  function send({ user, password }, method, url, { headers = {}, data } = {}) {
    return new Promise((resolve, reject) => {
      const failed = () => reject(new Error("the server did not answer"));
      GM_xmlhttpRequest({
        method,
        url,
        data,
        headers: { ...headers, ...user ? { Authorization: basicAuth(user, password) } : {} },
        // The cookies of a login to Nextcloud would override the password.
        anonymous: true,
        timeout: 6e4,
        onload: resolve,
        onerror: failed,
        onabort: failed,
        ontimeout: failed
      });
    });
  }
  async function uploadFile(server, name, text2) {
    const headers = { "Content-Type": "application/json" };
    const { status } = await send(server, "PUT", server.folder + name, { headers, data: text2 });
    if (status !== 201 && status !== 204) throw new Error(failureText(status));
  }
  async function downloadFile(server, name) {
    const { status, responseText } = await send(server, "GET", server.folder + name);
    if (status === 404) throw new Error("the file is no longer on the server");
    if (status !== 200) throw new Error(failureText(status));
    return responseText;
  }
  function etagOf({ responseHeaders }) {
    const etag = /^etag:\s*(.*?)\s*$/im.exec(responseHeaders ?? "")?.[1] ?? "";
    return etag.replace(/^W\//, "").replace(/-(gzip|br|zstd)"$/, '"');
  }
  async function readVersion(server, name, etag) {
    const headers = { "Cache-Control": "no-cache", ...etag ? { "If-None-Match": etag } : {} };
    const response = await send(server, "GET", server.folder + name, { headers });
    if (response.status === 304) return { unchanged: true };
    if (response.status === 404) return { text: null, etag: "" };
    if (response.status !== 200) throw new Error(failureText(response.status));
    return { text: response.responseText, etag: etagOf(response) };
  }
  async function writeVersion(server, name, text2, { etag, isNew }) {
    const condition = isNew ? { "If-None-Match": "*" } : etag ? { "If-Match": etag } : {};
    const headers = { "Content-Type": "application/json", ...condition };
    const response = await send(server, "PUT", server.folder + name, { headers, data: text2 });
    if (response.status === 412) return null;
    if (response.status !== 201 && response.status !== 204) throw new Error(failureText(response.status));
    return etagOf(response);
  }
  async function deleteFile(server, name) {
    const { status } = await send(server, "DELETE", server.folder + name);
    if (![200, 204, 404].includes(status)) throw new Error(failureText(status));
  }
  async function listFiles(server) {
    const { status, responseText } = await send(server, "PROPFIND", server.folder, { headers: { Depth: "1" } });
    if (status === 200 || status === 405) throw new Error("this address is not a WebDAV folder");
    if (status !== 207) throw new Error(failureText(status));
    const doc = new DOMParser().parseFromString(responseText, "application/xml");
    const read = (entry2, tag) => entry2.getElementsByTagNameNS("DAV:", tag)[0]?.textContent.trim() ?? "";
    return [...doc.getElementsByTagNameNS("DAV:", "response")].map((entry2) => ({
      name: read(entry2, "href").split("/").at(-1),
      size: Number(read(entry2, "getcontentlength"))
    }));
  }

  // src/auto-backup.js
  var STATE_KEY = "autoBackupState";
  var DAY_MS = 24 * 60 * 60 * 1e3;
  var RETRY_MS = 10 * 60 * 1e3;
  var backupState = (target) => GM_getValue(STATE_KEY, {})[target] ?? {};
  function saveBackupState(target, changes) {
    const state = { ...backupState(target), ...changes };
    GM_setValue(STATE_KEY, { ...GM_getValue(STATE_KEY, {}), [target]: state });
  }
  function isBackupDue(period, { savedAt = 0, triedAt = 0 }, now) {
    const { days } = BACKUP_PERIODS[period];
    return days > 0 && now - savedAt >= days * DAY_MS && now - triedAt >= RETRY_MS;
  }
  function isBackupFailing(period, { savedAt = 0, error }, now) {
    const { days } = BACKUP_PERIODS[period];
    return Boolean(error) && days > 0 && now - savedAt >= (days + 1) * DAY_MS;
  }
  function downloadBackup() {
    const backup = createBackup();
    downloadJson(`steam-workshop-helper-${backup.savedAt.slice(0, 10)}.json`, backup);
  }
  function uploadName(savedAt, { id, name }) {
    return `steam-workshop-helper-${savedAt.slice(0, 19).replaceAll(":", "-")}-${fileNamePart(name)}-${id}.json`;
  }
  function parseUploadName(name) {
    const match = /^steam-workshop-helper-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)(?:-([a-z0-9-]+)-([0-9a-f]{8}))?\.json$/.exec(
      name
    );
    if (!match) return null;
    const [, day, hours, minutes, seconds, browser = "", browserId = ""] = match;
    return { at: Date.parse(`${day}T${hours}:${minutes}:${seconds}Z`), browser, browserId };
  }
  async function listUploads() {
    const files = await listFiles(readServer());
    return files.map((file) => ({ ...file, ...parseUploadName(file.name) })).filter(({ at }) => at).sort((a, b) => b.at - a.at);
  }
  function outdatedUploads(uploads, keep, uploaded) {
    const latest = uploads.find(({ name }) => name === uploaded);
    if (!latest) return [];
    return uploads.filter(({ browserId }) => browserId === latest.browserId).slice(BACKUP_KEEP[keep].count).filter((upload) => upload !== latest);
  }
  async function deleteOldUploads(uploaded) {
    let cleanupError = "";
    try {
      if (settings.autoBackupKeep !== "all") {
        for (const { name } of outdatedUploads(await listUploads(), settings.autoBackupKeep, uploaded))
          await deleteFile(readServer(), name);
      }
    } catch (error) {
      console.error("[HideSubscribed] deleting old uploads failed:", error);
      cleanupError = error.message;
    }
    saveBackupState("server", { cleanupError });
  }
  async function uploadBackup() {
    saveBackupState("server", { triedAt: Date.now() });
    const backup = createBackup();
    const name = uploadName(backup.savedAt, readBrowser());
    try {
      await uploadFile(readServer(), name, JSON.stringify(backup, null, 2));
      saveBackupState("server", { savedAt: Date.now(), error: "" });
      await deleteOldUploads(name);
    } catch (error) {
      console.error("[HideSubscribed] uploading a backup failed:", error);
      saveBackupState("server", { error: error.message });
    }
    hooks.updateBackup();
  }
  function runAutoBackups() {
    if (document.hidden) return;
    if (isBackupDue(settings.autoBackupFile, backupState("file"), Date.now())) {
      saveBackupState("file", { savedAt: Date.now() });
      downloadBackup();
    }
    if (readServer() && isBackupDue(settings.autoBackupServer, backupState("server"), Date.now())) void uploadBackup();
  }

  // src/item-list.js
  var ROWS_STEP = 100;
  function itemLink(id, text2) {
    const link = bbLink(ITEM_URL_PREFIX + id);
    link.textContent = text2;
    return link;
  }
  function matchingTitles(items, query) {
    const wanted = query.trim().toLowerCase();
    return wanted ? items.filter(({ title }) => title.toLowerCase().includes(wanted)) : items;
  }
  function makeItemList(items, makeRow2) {
    const rows = /* @__PURE__ */ new Map();
    const box = document.createElement("div");
    let matches = [];
    let shown = 0;
    const more = makeDialogButton(null, "", () => showMore());
    function rowOf(item) {
      if (!rows.has(item.id)) rows.set(item.id, makeRow2(item));
      return rows.get(item.id);
    }
    function showMore() {
      const next = matches.slice(shown, shown + ROWS_STEP);
      more.before(...next.map(rowOf));
      shown += next.length;
      setText(more, `Show More (${matches.length - shown} Left)`);
      more.style.display = shown < matches.length ? "" : "none";
    }
    function show(query) {
      matches = matchingTitles(items, query);
      shown = 0;
      box.replaceChildren(more);
      showMore();
    }
    show("");
    return { box, show };
  }

  // src/merge.js
  var sortedKeys = (_key, value) => isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1)) : value;
  function fingerprint(value) {
    const text2 = JSON.stringify(value, sortedKeys);
    if (text2 === void 0 || text2.length <= 16) return text2;
    let a = 3735928559;
    let b = 1103547991;
    for (let i = 0; i < text2.length; i++) {
      const code = text2.charCodeAt(i);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
    b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
    return `#${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
  }
  var withPrints = (entries) => new Map(entries.map(([key, value]) => [key, { value, print: fingerprint(value) }]));
  var samePrints = (entries, prints) => entries.size === prints.size && [...entries].every(([key, { print }]) => prints.get(key) === print);
  function mergeEntries({ merge, copyKey }, base, mine, theirs) {
    const merged = /* @__PURE__ */ new Map();
    const copies = [];
    for (const key of /* @__PURE__ */ new Set([...theirs.keys(), ...mine.keys()])) {
      const [my, their, before] = [mine.get(key), theirs.get(key), base.get(key)];
      let entry2 = their;
      if (their?.print === before) entry2 = my;
      else if (my && my.print !== before && my.print !== their?.print) {
        if (their && copyKey) copies.push([key, my]);
        else if (their && merge) [[, entry2]] = withPrints([[key, merge(my.value, their.value)]]);
        else entry2 = their ?? my;
      }
      if (entry2) merged.set(key, entry2);
    }
    const known = new Set([...merged.values()].map(({ print }) => print));
    for (const [key, entry2] of copies)
      if (!known.has(entry2.print))
        merged.set(
          copyKey(key, (name) => merged.has(name)),
          entry2
        );
    return merged;
  }

  // src/sync.js
  var SYNC_FILE = "steam-workshop-helper-sync.json";
  var FORMAT2 = "steam-workshop-helper-sync";
  var VERSION2 = 1;
  var PARTS2 = {
    settings: settingsSync,
    gameVersions: versionsSync,
    notes: notesSync,
    hideRules: hideRulesSync,
    notInterested: notInterestedSync,
    seen: seenSync,
    trackedCollections: trackedCollectionsSync,
    snapshots: snapshotsSync,
    updateTimes: updateTimesSync,
    activeProfile: activeProfileSync,
    review: reviewSync
  };
  var STATE_KEY2 = "syncState";
  var BASE_KEY = "syncBase";
  var CHECK_MS = 60 * 1e3;
  var RETRY_MS2 = 10 * 60 * 1e3;
  var DAY_MS2 = 24 * 60 * 60 * 1e3;
  var CHANGE_DELAY_MS = 3e3;
  var ATTEMPTS = 4;
  var syncState = () => GM_getValue(STATE_KEY2, {});
  var isSyncOn = () => readSettings().syncEnabled && readServer() !== null;
  function resetSyncState() {
    GM_setValue(STATE_KEY2, {});
  }
  var isSyncFailing = ({ syncedAt = 0, error }, now) => Boolean(error) && now - syncedAt >= DAY_MS2;
  var syncDelay = ({ syncedAt = 0, triedAt = 0, error }, now) => Math.max(0, (error ? triedAt + RETRY_MS2 : syncedAt + CHECK_MS) - now);
  var readBase = () => GM_getValue(BASE_KEY, null);
  var printsOf = (base, name) => new Map(Object.entries(base?.parts[name] ?? {}));
  var readPart = (part) => withPrints(part.read().filter(([key, value]) => part.isValid(key, value)));
  var hasLocalChanges = (base) => Object.entries(PARTS2).some(([name, part]) => !samePrints(readPart(part), printsOf(base, name)));
  var isEntry = (entry2) => Array.isArray(entry2) && entry2.length === 2 && typeof entry2[0] === "string";
  function parseSyncFile(text2) {
    const damaged = () => new Error("the sync file on the server is damaged; delete it there to start again");
    let file;
    try {
      file = JSON.parse(text2);
    } catch {
      throw damaged();
    }
    if (file?.format !== FORMAT2 || typeof file.id !== "string" || !isRecord(file.parts)) throw damaged();
    if (file.version !== VERSION2) throw new Error("another browser has a newer version of this script; update it here");
    for (const name of Object.keys(PARTS2)) {
      const entries = file.parts[name] ?? [];
      if (!Array.isArray(entries) || !entries.every(isEntry)) throw damaged();
    }
    return file;
  }
  function mergePart(part, base, entries) {
    const foreign = new Map(entries.filter(([key, value]) => !part.isValid(key, value)));
    const theirs = withPrints(entries.filter(([key]) => !foreign.has(key)));
    const mine = readPart(part);
    for (const key of foreign.keys()) mine.delete(key);
    const merged = mergeEntries(part, base, mine, theirs);
    const mergedPrints = new Map([...merged].map(([key, { print }]) => [key, print]));
    return { part, foreign, mine, merged, mergedPrints, changed: !samePrints(theirs, mergedPrints) };
  }
  function applyMerged({ part, foreign, mine, merged }) {
    const now = readPart(part);
    const changes = /* @__PURE__ */ new Map();
    for (const key of /* @__PURE__ */ new Set([...merged.keys(), ...mine.keys()])) {
      const before = mine.get(key)?.print;
      const after = merged.get(key);
      if (foreign.has(key) || after?.print === before || now.get(key)?.print !== before) continue;
      changes.set(key, after?.value);
    }
    if (changes.size > 0) part.apply(changes);
  }
  async function trySync(server) {
    const base = readBase();
    const etag = base?.folder === server.folder && !hasLocalChanges(base) ? base.etag : "";
    const file = await readVersion(server, SYNC_FILE, etag);
    if (file.unchanged) return true;
    if (readBase()?.stamp !== base?.stamp) return false;
    const remote = file.text === null ? null : parseSyncFile(file.text);
    const known = remote && remote.id === base?.id ? base : null;
    const results = Object.entries(PARTS2).map(([name, part]) => [
      name,
      mergePart(part, printsOf(known, name), remote?.parts[name] ?? [])
    ]);
    const id = remote?.id ?? randomId();
    let newEtag = file.etag;
    if (!remote || results.some(([, { changed }]) => changed)) {
      const parts = { ...remote?.parts };
      for (const [name, { foreign, merged }] of results)
        parts[name] = [...foreign, ...[...merged].map(([key, { value }]) => [key, value])];
      const text2 = JSON.stringify({ format: FORMAT2, version: VERSION2, id, parts });
      newEtag = await writeVersion(server, SYNC_FILE, text2, { etag: file.etag, isNew: !remote });
      if (newEtag === null) return false;
    }
    for (const [, result] of results) applyMerged(result);
    GM_setValue(BASE_KEY, {
      stamp: randomId(),
      id,
      folder: server.folder,
      etag: newEtag,
      parts: Object.fromEntries(results.map(([name, { mergedPrints }]) => [name, Object.fromEntries(mergedPrints)]))
    });
    return true;
  }
  async function runSync() {
    GM_setValue(STATE_KEY2, { ...syncState(), triedAt: Date.now() });
    try {
      let done = false;
      for (let i = 0; i < ATTEMPTS && !done; i++) done = await trySync(readServer());
      if (!done) throw new Error("other browsers keep changing the sync file");
      GM_setValue(STATE_KEY2, { syncedAt: Date.now(), error: "" });
    } catch (error) {
      console.error("[HideSubscribed] syncing failed:", error);
      GM_setValue(STATE_KEY2, { ...syncState(), error: error.message });
    }
    hooks.updateBackup();
  }
  var running = null;
  var checkTimer = null;
  var changeTimer = null;
  function syncNow() {
    clearTimeout(changeTimer);
    changeTimer = null;
    running ??= runSync().finally(() => running = null);
    return running;
  }
  function syncChanges() {
    changeTimer = null;
    if (running) queueChanges();
    else if (isSyncOn() && hasLocalChanges(readBase())) void syncNow();
  }
  function queueChanges() {
    clearTimeout(changeTimer);
    changeTimer = setTimeout(syncChanges, CHANGE_DELAY_MS);
  }
  function scheduleCheck() {
    clearTimeout(checkTimer);
    if (document.hidden || !isSyncOn()) return;
    checkTimer = setTimeout(
      () => {
        if (!document.hidden && isSyncOn()) void syncNow();
      },
      syncDelay(syncState(), Date.now())
    );
  }
  function startSync() {
    for (const key of Object.values(PARTS2).flatMap(({ keys }) => keys))
      GM_addValueChangeListener(key, (_key, _old, _new, fromOtherTab) => {
        if (!fromOtherTab) queueChanges();
      });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) scheduleCheck();
      else if (changeTimer !== null) {
        clearTimeout(changeTimer);
        syncChanges();
      }
    });
    scheduleCheck();
  }

  // src/auto-backup-controls.js
  var fileStatus = null;
  var serverStatus = null;
  var serverFields = null;
  var uploadsBox = null;
  function updateAutoBackup() {
    const { savedAt } = backupState("file");
    setText(fileStatus, savedAt ? `Last saved ${new Date(savedAt).toLocaleString()}.` : "");
    setText(serverStatus, serverText());
  }
  function serverText() {
    const repeats = settings.autoBackupServer !== "off";
    if (!readServer()) return repeats ? "Nothing is uploaded yet: enter a folder on your server." : "";
    const { savedAt, error, cleanupError } = backupState("server");
    const last = savedAt ? `Last uploaded ${new Date(savedAt).toLocaleString()}.` : "";
    if (error) return `The last upload failed: ${error}. ${last}`;
    if (cleanupError) return `${last} Deleting old uploads failed: ${cleanupError}.`;
    return last && !repeats ? `${last} Choose above how often to repeat it.` : last;
  }
  function fillServerFields() {
    uploadsBox.replaceChildren();
    const server = readServer();
    const { address, user, password, browser } = serverFields;
    browser.value = readBrowser().name;
    address.value = server?.folder ?? "";
    user.value = server?.user ?? "";
    password.value = "";
    password.placeholder = server?.password ? "Saved; leave empty to keep it" : "App password";
  }
  function saveFields() {
    const before = readServer();
    const { address, user, password } = serverFields;
    const problem = saveServer({
      address: address.value.trim(),
      user: user.value.trim(),
      password: password.value
    });
    if (problem) {
      setText(serverStatus, problem);
      return false;
    }
    saveBrowserName(serverFields.browser.value.trim());
    fillServerFields();
    const server = readServer();
    if (server?.folder !== before?.folder || server?.user !== before?.user) {
      saveBackupState("server", { savedAt: 0, error: "", cleanupError: "" });
      resetSyncState();
    }
    if (!server) setText(serverStatus, "No server is saved.");
    return Boolean(server);
  }
  async function saveAndUpload(button) {
    if (!saveFields()) return;
    button.disabled = true;
    setText(serverStatus, "Uploading…");
    await uploadBackup();
    button.disabled = false;
  }
  async function showUploads(button, applyBackup2) {
    if (!saveFields()) return;
    button.disabled = true;
    setText(serverStatus, "Looking for backups…");
    try {
      const uploads = await listUploads();
      setText(
        serverStatus,
        uploads.length > 0 ? "Backups on the server, newest first:" : "There are no backups in this folder."
      );
      const items = uploads.map((upload) => ({ ...upload, id: upload.name, title: "" }));
      uploadsBox.replaceChildren(makeItemList(items, (upload) => uploadRow(upload, applyBackup2)).box);
    } catch (error) {
      console.error("[HideSubscribed] listing the uploaded backups failed:", error);
      setText(serverStatus, `Listing the backups failed: ${error.message}.`);
    } finally {
      button.disabled = false;
    }
  }
  function uploadRow({ name, at, size, browser, browserId }, applyBackup2) {
    const label = document.createElement("span");
    const source2 = browserId === readBrowser().id ? `${browser} (this browser)` : browser || "unknown browser";
    const kilobytes = size > 0 ? `, ${Math.ceil(size / 1e3)} kB` : "";
    label.textContent = `${new Date(at).toLocaleString()} — ${source2}${kilobytes}`;
    const restore = makeDialogButton(null, "Restore", async () => {
      restore.disabled = true;
      try {
        const text2 = await downloadFile(readServer(), name);
        applyBackup2(parseJson(text2));
      } catch (error) {
        console.error(`[HideSubscribed] restoring ${name} failed:`, error);
        setText(serverStatus, `Restoring failed: ${error.message}.`);
      } finally {
        restore.disabled = false;
      }
    });
    const row = document.createElement("div");
    row.className = "swh-list-row";
    row.append(label, restore);
    return row;
  }
  function parseJson(text2) {
    try {
      return JSON.parse(text2);
    } catch {
      return null;
    }
  }
  function makeField(name, type, placeholder, autocomplete) {
    const field = document.createElement("input");
    field.id = `hide-subscribed-backup-${name}`;
    field.type = type;
    field.placeholder = placeholder;
    field.setAttribute("aria-label", placeholder);
    field.autocomplete = autocomplete;
    return field;
  }
  function settingSelect(setting, text2, options) {
    const label = document.createElement("label");
    const select = document.createElement("select");
    select.id = `hide-subscribed-${setting}`;
    for (const [value, { label: name }] of Object.entries(options)) select.append(new Option(name, value));
    select.value = settings[setting];
    select.addEventListener("change", () => {
      saveSetting(setting, select.value);
      runAutoBackups();
      updateAutoBackup();
    });
    label.append(text2, select);
    return label;
  }
  function createAutoBackupControls(applyBackup2) {
    const heading = document.createElement("strong");
    heading.textContent = "Automatic Backup";
    const explanation = document.createElement("div");
    explanation.textContent = "Made when you visit a Workshop page and the last one is old enough.";
    fileStatus = document.createElement("span");
    const fileRow = document.createElement("div");
    fileRow.className = "swh-backup-row";
    fileRow.append(settingSelect("autoBackupFile", "Save a file to your downloads: ", BACKUP_PERIODS), fileStatus);
    serverFields = {
      address: makeField("address", "url", "https://cloud.example/remote.php/dav/files/USER/backup/", "off"),
      user: makeField("user", "text", "User name", "off"),
      // Keeps the browser from filling in the Steam password.
      password: makeField("password", "password", "App password", "new-password"),
      browser: makeField("browser", "text", "Name of this browser", "off")
    };
    serverFields.browser.title = "Tells the uploads of this browser from those of others in the same folder";
    serverFields.address.setAttribute("aria-label", "Address of the WebDAV folder");
    const upload = makeDialogButton("backup-upload", "Save & Upload Now", () => saveAndUpload(upload));
    const restore = makeDialogButton(
      "backup-from-server",
      "Restore From Server",
      () => showUploads(restore, applyBackup2)
    );
    uploadsBox = document.createElement("div");
    uploadsBox.id = "hide-subscribed-backup-uploads";
    const serverRow = document.createElement("div");
    serverRow.className = "swh-backup-row";
    serverRow.append(serverFields.address, serverFields.user, serverFields.password, upload, restore);
    const browserLabel = document.createElement("label");
    browserLabel.append("This browser: ", serverFields.browser);
    const serverHint = document.createElement("div");
    serverHint.textContent = "The folder has to exist. Every upload is a new file. Older ones than you keep are deleted after the next upload. Several browsers and computers can share the folder: each names its uploads and deletes only its own. Use an app password, not your main one: the userscript manager stores it unencrypted. To forget the server, save an empty address.";
    const periodRow = document.createElement("div");
    periodRow.className = "swh-backup-row";
    periodRow.append(
      settingSelect("autoBackupServer", "Upload to a WebDAV server, such as Nextcloud: ", BACKUP_PERIODS),
      settingSelect("autoBackupKeep", "Keep: ", BACKUP_KEEP),
      browserLabel
    );
    serverStatus = document.createElement("div");
    serverStatus.id = "hide-subscribed-backup-server-status";
    serverStatus.setAttribute("role", "status");
    const section = document.createElement("div");
    section.id = "hide-subscribed-auto-backup";
    section.append(heading, explanation, fileRow, periodRow, serverRow, serverStatus, uploadsBox, serverHint);
    return section;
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

  // src/listing.js
  var collected = /* @__PURE__ */ new Map();
  var listedItems = [];
  var knownItems = [];
  var subscribedItemIds = /* @__PURE__ */ new Set();
  var cardsById = /* @__PURE__ */ new Map();
  function setKnownItems(items, cards2) {
    knownItems = items;
    cardsById = cards2;
  }
  function setListedItems(items) {
    listedItems = items;
  }
  function isRemembered(id) {
    return subscribedItemIds.has(id) || isSavedSubscription(id);
  }
  function cardItem(card, appid) {
    const link = card.querySelector(ITEM_LINK_SELECTOR);
    const id = link && itemId(link);
    return {
      id,
      // User workshop lists can mix apps; their cards carry their own.
      appid: card.querySelector("[data-appid]")?.dataset.appid ?? appid,
      title: cardTitle(card),
      subscribed: isSubscribed(card) || isRemembered(id)
    };
  }
  function isKnownSubscribed(id) {
    const card = cardsById.get(id);
    return isRemembered(id) || Boolean(collected.get(id)?.subscribed || card && isSubscribed(card));
  }
  function markItemSubscribed(item, subscribed = true) {
    if (subscribed) subscribedItemIds.add(item.id);
    else subscribedItemIds.delete(item.id);
    const collectedItem = collected.get(item.id);
    if (collectedItem) collected.set(item.id, { ...collectedItem, subscribed });
    showPageSubscribed(item.id, subscribed);
    const card = cardsById.get(item.id);
    if (!card) return;
    for (const badge of subscribedBadges(card)) badge.style.display = subscribed ? "" : "none";
    for (const icon2 of card.querySelectorAll(LEGACY_SUBSCRIBED_SELECTOR))
      icon2.style.display = subscribed ? "block" : "none";
    card.querySelector(".general_btn.subscribe")?.classList.toggle("toggled", subscribed);
  }
  function forgetSubscription(item) {
    markItemSubscribed(item, false);
    removeSubscription(item.id);
    hooks.applyFilter();
  }

  // src/view-details.js
  var FIND_VERSIONS = "find";
  var detailsPending = null;
  var detailsFailed = false;
  async function fetchViewDetails() {
    try {
      await fetchDetails(knownItems, hooks.setDetailsStatus);
      hooks.setDetailsStatus("");
    } catch (error) {
      console.error("[HideSubscribed] fetching details failed:", error);
      detailsFailed = true;
      hooks.setDetailsStatus("Details Fetch Failed");
    }
  }
  function loadViewDetails() {
    detailsPending = fetchViewDetails().finally(() => {
      detailsPending = null;
      hooks.applyFilter();
    });
    return detailsPending;
  }
  function loadMissingDetails() {
    if (!detailsPending && !detailsFailed && knownItems.some((item) => !itemDetails.has(item.id)))
      return loadViewDetails();
    return detailsPending;
  }
  function allowDetailsRetry() {
    detailsFailed = false;
  }
  function viewDetailsChanged() {
    allowDetailsRetry();
    hooks.applyFilter();
  }
  async function findVersions() {
    if (detailsPending) return;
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
    if (!detailsPending) hooks.setDetailsStatus("");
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

  // src/collect.js
  var EMPTY_PAGE_GRACE_MS = 4e3;
  var PAGE_LOAD_TIMEOUT_MS = 3e4;
  var EMPTY_SCROLL_LIMIT = 3;
  var collectedPages = 0;
  var lastCollectedPage = 0;
  var previousPage = "";
  var active = null;
  var progress = "";
  var loadingPage = 0;
  var outcome = "";
  var emptyScrollPages = 0;
  var scrollTarget = null;
  var scrollObserver = null;
  function stopCollecting() {
    active?.controller.abort();
    active = null;
  }
  function snapshotCard(card, appid) {
    const item = cardItem(card, appid);
    const image = card.querySelector(ITEM_LINK_SELECTOR + " img");
    const thumbnail = image?.currentSrc || image?.src;
    if (thumbnail?.startsWith("https://")) item.thumbnail = thumbnail;
    return item;
  }
  function loadPageItems(page, appid, signal) {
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
      let pollTimer;
      const abort = () => finish(null);
      function finish(items) {
        clearTimeout(timeout);
        clearTimeout(pollTimer);
        signal?.removeEventListener("abort", abort);
        frame.remove();
        resolve(items);
      }
      signal?.addEventListener("abort", abort, { once: true });
      frame.addEventListener(
        "load",
        () => {
          const doc = frame.contentDocument;
          if (!doc || new URL(doc.URL).pathname !== url.pathname) return finish(null);
          const status = frame.contentWindow.performance.getEntriesByType("navigation")[0]?.responseStatus;
          if (status >= 400) return finish(null);
          const start = window.performance.now();
          let lastIds = "";
          const poll = () => {
            const cards2 = findPagedCards(doc);
            const ids = cards2.map((card) => itemId(card.querySelector(ITEM_LINK_SELECTOR))).filter(Boolean).join(",");
            if (ids && ids === lastIds) {
              return finish(cards2.map((card) => snapshotCard(card, appid)).filter(({ id }) => id));
            }
            if (!ids && window.performance.now() - start > EMPTY_PAGE_GRACE_MS) return finish([]);
            lastIds = ids;
            pollTimer = setTimeout(poll, 300);
          };
          poll();
        },
        { once: true }
      );
      frame.src = url.href;
      document.body.appendChild(frame);
    });
  }
  function pageSignature(items) {
    return [...new Set(items.map(({ id }) => id))].sort().join(",");
  }
  function firstLoadedPage() {
    return Number(new URLSearchParams(location.search).get("p")) || 1;
  }
  function lastLoadedPage() {
    return lastCollectedPage || firstLoadedPage();
  }
  function canCollectPages() {
    return outcome !== "end";
  }
  function canForgetCollected() {
    return Boolean(collectedPages || active || outcome === "error");
  }
  function collectButtonText() {
    if (active) return progress;
    if (outcome === "end") return "No More Pages";
    if (outcome === "error") return `Retry Page ${lastLoadedPage() + 1}`;
    if (outcome === "empty") return "Keep Looking";
    const count = settings.collectCount;
    return `Add Next ${count} ${count === 1 ? "Page" : "Pages"}`;
  }
  function collectStatusText() {
    if (active) return `Loading page ${loadingPage}…`;
    if (outcome === "error") return `Page ${lastLoadedPage() + 1} failed to load.`;
    if (outcome === "empty") return `Scroll loading paused: no matches on the last ${EMPTY_SCROLL_LIMIT} pages.`;
    if (outcome === "paused") return "Scroll loading paused.";
    return "";
  }
  function setScrollTarget(target) {
    if (scrollTarget === target) return;
    scrollTarget = target;
    refreshScrollLoading();
  }
  function refreshScrollLoading() {
    scrollObserver?.disconnect();
    if (!scrollTarget?.isConnected || !settings.loadOnScroll || document.hidden || active || outcome) return;
    scrollObserver ??= new IntersectionObserver(
      (entries) => {
        if (entries.some(({ target, isIntersecting }) => target === scrollTarget && isIntersecting))
          loadPages(1, true);
      },
      { rootMargin: "0px 0px 160px" }
    );
    scrollObserver.observe(scrollTarget);
  }
  function changeLoadOnScroll(checked) {
    saveSetting("loadOnScroll", checked);
    if (!checked && active?.automatic) stopCollecting();
    if (outcome === "empty" || outcome === "paused") outcome = "";
    emptyScrollPages = 0;
    updatePaging();
  }
  function updatePaging() {
    hooks.updateCollectButtons();
    refreshScrollLoading();
  }
  function collectPages() {
    if (active) {
      stopCollecting();
      outcome = settings.loadOnScroll ? "paused" : "";
      updatePaging();
      return;
    }
    if (!canCollectPages()) return;
    emptyScrollPages = 0;
    const single = outcome === "error" || outcome === "empty";
    outcome = "";
    return loadPages(single ? 1 : settings.collectCount, single && settings.loadOnScroll);
  }
  async function loadPages(count, automatic = false) {
    if (active || automatic && (!settings.loadOnScroll || outcome || document.hidden)) return;
    const controller = new AbortController();
    active = { controller, automatic };
    const key = listingKey();
    const cancelled = () => controller.signal.aborted || key !== listingKey();
    const appid = pageAppId();
    outcome = "";
    try {
      previousPage ||= pageSignature(knownItems);
      for (let done = 0; done < count; done++) {
        loadingPage = lastLoadedPage() + 1;
        progress = automatic ? "Stop Loading" : `Stop (${done + 1}/${count})`;
        updatePaging();
        const items = await loadPageItems(loadingPage, appid, controller.signal);
        if (cancelled()) return;
        if (items === null) {
          outcome = "error";
          break;
        }
        const signature = pageSignature(items);
        if (!signature || signature === previousPage) {
          outcome = "end";
          break;
        }
        previousPage = signature;
        const fresh = automatic ? new Set(items.map(({ id }) => id)) : null;
        if (fresh) for (const { id } of knownItems) fresh.delete(id);
        for (const item of items) {
          if (collected.has(item.id)) continue;
          item.sourcePage = loadingPage;
          collected.set(item.id, item);
        }
        collectedPages++;
        lastCollectedPage = loadingPage;
        const y = window.scrollY;
        hooks.applyFilter();
        if (window.scrollY !== y) window.scrollTo({ top: y, behavior: "instant" });
        if (fresh) {
          let pending;
          while (fresh.size && needsDetails() && (pending = loadMissingDetails())) {
            await pending;
            if (cancelled()) return;
          }
          emptyScrollPages = listedItems.some(({ id }) => fresh.has(id)) ? 0 : emptyScrollPages + 1;
          if (emptyScrollPages >= EMPTY_SCROLL_LIMIT) outcome = "empty";
        }
      }
    } finally {
      if (active?.controller === controller) {
        active = null;
        updatePaging();
      }
    }
  }
  function resetCollected() {
    collected.clear();
    collectedPages = 0;
    lastCollectedPage = 0;
    previousPage = "";
    emptyScrollPages = 0;
    outcome = "";
    stopCollecting();
  }
  function forgetCollected() {
    resetCollected();
    if (settings.loadOnScroll) outcome = "paused";
    hooks.applyFilter();
    refreshScrollLoading();
  }

  // src/collected-view.js
  var view;
  var cards = /* @__PURE__ */ new Map();
  function createView() {
    const section = document.createElement("section");
    section.className = "swh-collected-pages";
    section.setAttribute("aria-label", "Workshop page loading");
    const footer = document.createElement("div");
    footer.className = "swh-page-footer";
    const status = document.createElement("span");
    status.id = "hide-subscribed-page-status";
    status.setAttribute("role", "status");
    const button = makeDialogButton("page-more", "", collectPages);
    footer.append(status, button);
    section.append(footer);
    return { section, grids: /* @__PURE__ */ new Map(), footer, status, button };
  }
  function mountCollectedView(lastCard) {
    if (!lastCard) return;
    const grid = lastCard.parentElement;
    const display = window.getComputedStyle(grid).display;
    view ??= createView();
    if (display === "grid" || display === "inline-grid") {
      if (grid.lastElementChild !== view.section) grid.append(view.section);
    } else {
      const anchor = grid === document.body ? lastCard : grid;
      if (anchor.nextElementSibling !== view.section) anchor.after(view.section);
    }
    setScrollTarget(view.footer);
  }
  function isInCollectedView(node) {
    return Boolean(view?.section.contains(node));
  }
  function pageGrid(page) {
    let grid = view.grids.get(page);
    if (!grid) {
      grid = document.createElement("div");
      grid.className = "swh-collected-grid";
      view.grids.set(page, grid);
      view.footer.before(grid);
    }
    return grid;
  }
  function clearCards() {
    for (const card of cards.values()) unwatchSeen(card);
    cards.clear();
    for (const grid of view.grids.values()) grid.remove();
    view.grids.clear();
  }
  function clearCollectedView() {
    if (!view) return;
    setScrollTarget(null);
    clearCards();
    view.section.remove();
    view = null;
  }
  function updateCollectedCard(item, duplicate) {
    if (!view) return null;
    const grid = pageGrid(item.sourcePage);
    let card = cards.get(item.id);
    if (duplicate) {
      if (card) {
        unwatchSeen(card);
        card.remove();
        cards.delete(item.id);
      }
      return null;
    }
    if (!card) {
      card = document.createElement("article");
      card.className = "swh-collected-card";
      card.dataset.itemId = item.id;
      const link = itemLink(item.id, item.title || `Workshop item ${item.id}`);
      link.removeAttribute("target");
      if (item.thumbnail) {
        const image = document.createElement("img");
        image.alt = "";
        image.loading = "lazy";
        image.src = item.thumbnail;
        link.prepend(image);
      }
      const badge = document.createElement("div");
      badge.className = "swh-collected-subscribed";
      badge.textContent = "Subscribed";
      card.append(link, badge);
      cards.set(item.id, card);
      grid.append(card);
    }
    card.querySelector(".swh-collected-subscribed").hidden = !item.subscribed;
    return card;
  }
  function restoreCollectedOrder(items) {
    sortCards(items, cards);
  }
  function updateCollectedFooter(label, disabled, matches) {
    if (!view) return;
    if (!collectedPages && view.grids.size) clearCards();
    const first = firstLoadedPage();
    const pageLabel = collectedPages ? `Pages ${first}–${lastLoadedPage()}` : `Page ${first}`;
    const notice = collectStatusText();
    setText(
      view.status,
      `${pageLabel} loaded · ${matches} matching ${matches === 1 ? "item" : "items"}${notice ? ` · ${notice}` : ""}`
    );
    setText(view.button, label);
    setControlDisabled(view.button, disabled);
  }

  // src/steam-requests.js
  var COLLECTION_API_URL = "https://api.steampowered.com/ISteamRemoteStorage/GetCollectionDetails/v1/";
  function fetchCollectionIds(id, { strict = false } = {}) {
    return fetchCollectionChildren(id, strict, 0);
  }
  async function fetchCollectionChildren(id, strict, depth) {
    const body = new URLSearchParams({ collectioncount: "1", "publishedfileids[0]": id });
    const response = await fetch(COLLECTION_API_URL, { method: "POST", body });
    if (!response.ok) throw new Error(`GetCollectionDetails answered HTTP ${response.status}`);
    const data = await response.json();
    const collection = data.response?.collectiondetails?.[0];
    if (strict && (collection?.result !== 1 || !Array.isArray(collection.children)))
      throw new Error("Steam did not return this collection");
    const ids = [];
    for (const child of collection?.children ?? []) {
      if (strict && (typeof child?.publishedfileid !== "string" || !/^[1-9]\d*$/.test(child.publishedfileid) || !Number.isInteger(child.filetype)))
        throw new Error("Steam returned an incomplete collection item");
      if (child.filetype === 2 && depth < 3)
        ids.push(...await fetchCollectionChildren(child.publishedfileid, strict, depth + 1));
      else if (strict && child.filetype === 2) throw new Error("Steam collection nesting limit reached");
      else ids.push(child.publishedfileid);
    }
    return [...new Set(ids)];
  }
  async function fetchChangelog(id) {
    const response = await fetch(`https://steamcommunity.com/sharedfiles/filedetails/changelog/${id}`);
    if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    return [...doc.querySelectorAll(".changeLogCtn")].slice(0, 3).map((entry2) => {
      const date2 = entry2.querySelector(".headline")?.textContent.trim() || "";
      const text2 = entry2.querySelector("p")?.textContent.trim() || entry2.textContent.trim();
      return `${date2}
${text2}`;
    });
  }
  function saysLoggedOut(script) {
    return /\bg_steamID\s*=\s*false\b/.test(script);
  }
  var loggedOut;
  function isLoggedOut() {
    loggedOut ??= [...document.scripts].some((script) => saysLoggedOut(script.textContent));
    return loggedOut || document.querySelector('header a[href^="/login/"]') !== null;
  }
  function steamSessionId() {
    const cookie = /(?:^|;\s*)sessionid=([a-z0-9]+)(?:;|$)/.exec(document.cookie);
    if (cookie) return cookie[1];
    for (const script of document.scripts) {
      const match = /\bg_sessionID\s*=\s*"([0-9a-f]+)"/.exec(script.textContent);
      if (match) return match[1];
    }
    return null;
  }
  var SteamBlockedError = class extends Error {
  };
  var ItemRefusedError = class extends Error {
  };
  var LOGGED_OUT = [401, 21];
  var RATE_LIMITED = [429, 84];
  function checkBlocked(code) {
    if (LOGGED_OUT.includes(code)) throw new SteamBlockedError("log into Steam again, then retry");
    if (RATE_LIMITED.includes(code)) throw new SteamBlockedError("Steam limits your requests, retry later");
  }
  async function changeSubscription(action, item, sessionid, fields = {}) {
    if (!item.appid) throw new ItemRefusedError("item has no app ID");
    if (!sessionid) throw new SteamBlockedError("Steam session not found");
    const response = await fetch(`https://steamcommunity.com/sharedfiles/${action}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id: item.id, appid: item.appid, ...fields, sessionid })
    });
    checkBlocked(response.status);
    if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
    const { success } = await response.json();
    checkBlocked(Number(success));
    if (Number(success) !== 1) throw new ItemRefusedError(`Steam answered success ${success}`);
  }
  function requestSubscribe(item, sessionid, includeDependencies = false) {
    const fields = { include_dependencies: String(includeDependencies) };
    return changeSubscription("subscribe", item, sessionid, fields);
  }
  function requestUnsubscribe(item, sessionid) {
    return changeSubscription("unsubscribe", item, sessionid);
  }

  // src/bulk-run.js
  var FAILURES_IN_ROW = 5;
  async function changeInBulk(items, change, { onProgress, onChanged, isAbandoned = () => false }) {
    const changed = [];
    const failed = [];
    let failuresInRow = 0;
    let position = 0;
    let stoppedBy = null;
    for (const item of items) {
      onProgress(++position);
      try {
        await change(item);
        failuresInRow = 0;
        changed.push(item);
        if (!isAbandoned()) onChanged(item);
      } catch (error) {
        console.error(`[HideSubscribed] changing the subscription to ${item.id} failed:`, error);
        failed.push(item);
        failuresInRow = error instanceof ItemRefusedError ? 0 : failuresInRow + 1;
        if (error instanceof SteamBlockedError || failuresInRow === FAILURES_IN_ROW) stoppedBy = error;
      }
      if (stoppedBy || isAbandoned()) break;
    }
    return { changed, failed, left: items.slice(position), error: stoppedBy };
  }
  function bulkSummary(verb, { changed, failed, left, error }) {
    return `${verb} ${changed.length}${failed.length > 0 ? `, ${failed.length} failed` : ""}.` + (error && left.length > 0 ? ` Stopped with ${left.length} left: ${error.message}.` : "");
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
  function saveUndoRest(bulk, items) {
    const stored = GM_getValue(BULK_UNDO_KEY, null);
    if (stored?.at !== bulk.at) lastBulk = stored;
    else saveLastBulk(items.length > 0 ? { ...bulk, items } : null);
  }
  function abandonBulkSubscribe() {
    subscribeRun++;
    subscribing = false;
    subscribeNotice = "";
  }
  function showSubscribeNotice(text2, duration = 4e3) {
    subscribeNotice = text2;
    hooks.updateSubscribeAllButton();
    const run = subscribeRun;
    setTimeout(() => {
      if (run !== subscribeRun) return;
      subscribeNotice = "";
      hooks.updateSubscribeAllButton();
    }, duration);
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
    const { changed, failed, left, error } = await changeInBulk(items, (item) => requestSubscribe(item, sessionid), {
      onProgress(position) {
        subscribeProgress = `Subscribing ${position}/${items.length}`;
        hooks.updateSubscribeAllButton();
      },
      onChanged(item) {
        markItemSubscribed(item);
        hooks.applyFilter();
      },
      isAbandoned: () => run !== subscribeRun
    });
    addSubscriptions(changed);
    if (run !== subscribeRun) return;
    subscribing = false;
    if (changed.length > 0) {
      saveLastBulk({ at: Date.now(), items: changed.map(({ id, title, appid }) => ({ id, title, appid })) });
    }
    hooks.applyFilter();
    showSubscribeNotice(
      `Subscribed ${changed.length}` + (failed.length > 0 ? `, ${failed.length} Failed` : "") + (error ? `, Stopped with ${left.length} Left: ${error.message}` : ""),
      error ? 15e3 : 4e3
    );
  }

  // src/number-formats.js
  var COMPACT_NUMBER = new Intl.NumberFormat("en", { notation: "compact" });
  var FULL_NUMBER = new Intl.NumberFormat("en");

  // src/compare.js
  function clearCompare() {
    compareSelection.clear();
    compareSort = null;
    hooks.applyFilter();
  }
  function addListedToCompare(items) {
    let added = 0;
    for (const item of items)
      if (item.id && !compareSelection.has(item.id)) {
        compareSelection.set(item.id, item);
        added++;
      }
    if (added > 0) hooks.applyFilter();
    return added;
  }
  function detailsPageItem() {
    if (!IS_DETAILS_PAGE) return null;
    const id = new URLSearchParams(location.search).get("id");
    if (!id) return null;
    const known = knownItems.find((item) => item.id === id);
    return known ?? {
      id,
      appid: pageAppId(),
      title: document.querySelector(".workshopItemTitle")?.textContent.trim() || id,
      subscribed: Boolean(document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.classList.contains("toggled"))
    };
  }
  var compareSelection = /* @__PURE__ */ new Map();
  var compareSort = null;
  var COMPARE_COLUMNS = {
    title: { label: "Item", value: (d, item) => d?.title || item.title || item.id, ascendingFirst: true },
    updated: {
      label: "Updated",
      value: (d) => d?.time_updated ?? null,
      format: (seconds) => new Date(seconds * 1e3).toLocaleDateString()
    },
    size: {
      label: "Size",
      value: (d) => d ? Number(d.file_size) : null,
      format: (bytes) => `${(bytes / 1e6).toFixed(1)} MB`
    },
    subscribers: { label: "Subscribers", value: (d) => d?.subscriptions ?? null, format: FULL_NUMBER.format },
    kept: {
      label: "Share kept",
      value: (d) => d?.lifetime_subscriptions > 0 ? d.subscriptions / d.lifetime_subscriptions : null,
      format: (share) => `${Math.floor(share * 100)}%`
    },
    favourites: { label: "Favourites", value: (d) => d?.favorited ?? null, format: FULL_NUMBER.format },
    perDay: {
      label: "Subscribers/day",
      value: (d) => d?.time_created ? d.subscriptions / Math.max(1, (Date.now() / 1e3 - d.time_created) / 86400) : null,
      format: (count) => Math.round(count).toString()
    }
  };
  function compareValue(column, item) {
    return COMPARE_COLUMNS[column].value(itemDetails.get(item.id), item);
  }
  function toggleCompare(item) {
    if (!compareSelection.delete(item.id)) compareSelection.set(item.id, item);
    hooks.applyFilter();
  }
  function comparedItems() {
    const items = [...compareSelection.values()];
    if (!compareSort) return items;
    const { column, descending } = compareSort;
    const values = new Map(items.map((item) => [item, compareValue(column, item)]));
    return items.sort((a, b) => {
      const av = values.get(a);
      const bv = values.get(b);
      if (av === null || bv === null) return (av === null) - (bv === null);
      const order = typeof av === "string" ? av.localeCompare(bv) : av - bv;
      return descending ? -order : order;
    });
  }
  function changeCompareSort(column) {
    const descending = !COMPARE_COLUMNS[column].ascendingFirst;
    if (compareSort?.column !== column) compareSort = { column, descending };
    else if (compareSort.descending === descending) compareSort = { column, descending: !descending };
    else compareSort = null;
  }
  function moveCompared(id, index) {
    const items = comparedItems().filter((item) => item.id !== id);
    items.splice(Math.max(0, index), 0, compareSelection.get(id));
    compareSort = null;
    compareSelection.clear();
    for (const item of items) compareSelection.set(item.id, item);
  }

  // src/active-profile-status.js
  function activeListMatch(id) {
    if (activeWorkshopIds.has(id)) return "In active-list export";
    if (activePackageMatches.has(id)) return "Package in active list";
    return "";
  }
  function activeListStatus(id, subscribed) {
    if (!id || !activeProfile) return "";
    return activeListMatch(id) || (subscribed ? "Subscribed · no active-list match" : "No active-list match");
  }

  // src/public-data.js
  var CACHE_NAME = "steam-workshop-helper-data-1";
  var SAVED_AT = "x-saved-at";
  var FRESH_MS = 24 * 60 * 60 * 1e3;
  function download(url, timeout) {
    return new Promise((resolve, reject) => {
      const failed = () => reject(new Error("Public database request failed"));
      GM_xmlhttpRequest({
        method: "GET",
        url,
        anonymous: true,
        timeout,
        onload: ({ status, responseText }) => {
          if (status >= 200 && status < 300) resolve(responseText);
          else failed();
        },
        onerror: failed,
        onabort: failed,
        ontimeout: failed
      });
    });
  }
  async function readCache(url) {
    try {
      const response = await (await caches.open(CACHE_NAME)).match(url);
      return response ? { savedAt: Number(response.headers.get(SAVED_AT)), text: await response.text() } : null;
    } catch {
      return null;
    }
  }
  async function writeCache(url, text2) {
    try {
      const response = new Response(text2, { headers: { [SAVED_AT]: String(Date.now()) } });
      await (await caches.open(CACHE_NAME)).put(url, response);
    } catch (error) {
      console.error("[HideSubscribed] caching a public database failed:", error);
    }
  }
  async function loadCached(url, trim) {
    const cached = await readCache(url);
    if (cached && Date.now() - cached.savedAt < FRESH_MS) return cached.text;
    try {
      const text2 = trim(await download(url, 12e4));
      await writeCache(url, text2);
      return text2;
    } catch (error) {
      if (cached) return cached.text;
      throw error;
    }
  }
  function publicDataset(url, parse, trim = null) {
    let data;
    return () => {
      data ??= (trim ? loadCached(url, trim) : download(url, 15e3)).then(parse).catch((error) => {
        data = void 0;
        throw error;
      });
      return data;
    };
  }

  // src/rimworld-evidence.js
  var VERSION_REPORT_SOURCE = "https://github.com/emipa606/NoVersionWarning/blob/main/MODS.md";
  var MULTIPLAYER_SOURCE = "https://github.com/General1337/RimworldMP-Compatibility/blob/main/COMPATIBILITY.md";
  var VERSION_REPORT_URL = "https://raw.githubusercontent.com/emipa606/NoVersionWarning/main/MODS.md";
  var MULTIPLAYER_URL = "https://raw.githubusercontent.com/General1337/RimworldMP-Compatibility/main/COMPATIBILITY.md";
  var headingPattern = /^#{1,6}(?:\s+(.*))?$/;
  var workshopLinkTarget = `](${ITEM_URL_PREFIX}`;
  function workshopId(link) {
    if (!link.startsWith("[") || !link.endsWith(")")) return void 0;
    const target = link.lastIndexOf(workshopLinkTarget);
    if (target <= 1) return void 0;
    const id = link.slice(target + workshopLinkTarget.length, -1);
    return /^[1-9]\d*$/.test(id) ? id : void 0;
  }
  function bulletWorkshopId(line) {
    return line.startsWith("- ") ? workshopId(line.slice(2)) : void 0;
  }
  function parseVersionReports(markdown) {
    const reports = /* @__PURE__ */ new Map();
    let version2;
    for (const rawLine of markdown.split("\n")) {
      const line = rawLine.trim();
      const heading = headingPattern.exec(line);
      if (heading) {
        version2 = /^\d+\.\d+$/.test(heading[1]) ? heading[1] : void 0;
        continue;
      }
      if (!version2) continue;
      const id = bulletWorkshopId(line);
      if (!id) continue;
      const versions = reports.get(id);
      if (!versions) reports.set(id, [version2]);
      else if (!versions.includes(version2)) versions.push(version2);
    }
    return reports;
  }
  var WORKS = "Works in testing";
  var KNOWN_ISSUES = "Mods with known issues";
  var COMMUNITY_CLEAN = "Community-clean";
  var multiplayerHeaders = /* @__PURE__ */ new Map([
    [WORKS, "Mod|Tested|Mod version|RimWorld tested|Multiplayer tested"],
    [KNOWN_ISSUES, "Mod|Status|Tested|Mod version|Known issue"]
  ]);
  var knownIssueStatuses = /* @__PURE__ */ new Set(["Partial", "Broken", "Broken upstream"]);
  function detail(value, label) {
    if (!value || value === "—" || value === "-") return "";
    const text2 = value.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/<\/?[a-z][^>]*>/gi, " ").replace(/&nbsp;/g, " ").replace(/\\\||&#124;/g, "|").replace(/\s+/g, " ").trim();
    return label && text2 ? `${label} ${text2}` : text2;
  }
  function multiplayerReport(section, cells) {
    if (section === WORKS) {
      const [, tested2, modVersion2, rimWorld, multiplayer] = cells;
      return {
        status: WORKS,
        context: [
          detail(tested2, "Tested"),
          detail(modVersion2, "Mod version"),
          detail(rimWorld, "RimWorld"),
          detail(multiplayer, "Multiplayer")
        ].filter(Boolean).join(" · ")
      };
    }
    const [, status, tested, modVersion, issue] = cells;
    if (!knownIssueStatuses.has(status)) return void 0;
    return {
      status,
      context: [detail(tested, "Tested"), detail(modVersion, "Mod version"), detail(issue)].filter(Boolean).join(" · ")
    };
  }
  function parseMultiplayerReports(markdown) {
    const reports = /* @__PURE__ */ new Map();
    let section;
    let header;
    let inTable = false;
    for (const rawLine of markdown.split("\n")) {
      const line = rawLine.trim();
      const heading = headingPattern.exec(line);
      if (heading) {
        section = heading[1];
        header = multiplayerHeaders.get(section);
        inTable = false;
        continue;
      }
      if (section === COMMUNITY_CLEAN) {
        const id2 = bulletWorkshopId(line);
        if (id2 && !reports.has(id2)) {
          reports.set(id2, {
            status: COMMUNITY_CLEAN,
            context: "Ran cleanly in repeated multiplayer sessions; full compatibility testing still pending."
          });
        }
        continue;
      }
      if (!header || !line.startsWith("|")) {
        inTable = false;
        continue;
      }
      const cells = line.slice(1, line.endsWith("|") ? -1 : void 0).split(/(?<!\\)\|/).map((cell) => cell.trim());
      if (cells[0] === "Mod") {
        inTable = cells.join("|") === header;
        continue;
      }
      if (!inTable) continue;
      const id = workshopId(cells[0]);
      if (!id) continue;
      const report2 = multiplayerReport(section, cells);
      if (report2) reports.set(id, report2);
    }
    return reports;
  }
  var loadVersionReports = publicDataset(VERSION_REPORT_URL, parseVersionReports);
  var loadMultiplayerReports = publicDataset(MULTIPLAYER_URL, parseMultiplayerReports);

  // src/compatibility-reports.js
  function reportSection(id, label, url, load, describe) {
    const section = document.createElement("div");
    const source2 = bbLink(url);
    source2.textContent = label;
    const result = document.createElement("div");
    const retry = makeDialogButton(null, "Retry", update);
    section.append(source2, result, retry);
    update();
    return section;
    async function update() {
      retry.hidden = true;
      result.textContent = "Loading report…";
      try {
        result.textContent = describe((await load()).get(id));
      } catch (error) {
        console.error(`[HideSubscribed] loading ${label} failed:`, error);
        result.textContent = "Report could not be loaded.";
        retry.hidden = false;
      }
    }
  }
  function makeReports() {
    const body = document.createElement("div");
    body.className = "swh-compatibility";
    let shownId = "";
    return {
      body,
      show(id) {
        if (id === shownId) return;
        shownId = id;
        if (!id) {
          body.replaceChildren();
          return;
        }
        body.replaceChildren(
          reportSection(
            id,
            "Mlie’s No Version Warning",
            VERSION_REPORT_SOURCE,
            loadVersionReports,
            (versions) => versions?.length ? `Reported working on RimWorld ${versions.join(", ")}.` : "No version report for this item."
          ),
          reportSection(
            id,
            "Rimworld Multiplayer",
            MULTIPLAYER_SOURCE,
            loadMultiplayerReports,
            (report2) => report2 ? [report2.status, report2.context].filter(Boolean).join(" — ") : "Multiplayer compatibility unknown."
          )
        );
      }
    };
  }
  function createPreviewCompatibility() {
    const control = document.createElement("details");
    control.id = "hide-subscribed-preview-compatibility";
    control.hidden = true;
    const summary2 = document.createElement("summary");
    summary2.textContent = "Compatibility Reports";
    const reports = makeReports();
    control.append(summary2, reports.body);
    let itemId3 = "";
    control.addEventListener("toggle", () => {
      if (control.open) reports.show(itemId3);
    });
    return {
      control,
      update(id) {
        if (id === itemId3) return;
        itemId3 = id;
        control.hidden = !id;
        if (control.open) reports.show(id);
      }
    };
  }
  var fullItemId = "";
  var fullButton;
  var fullDialog;
  function createItemCompatibility() {
    const reports = makeReports();
    reports.body.classList.add("swh-dialog-body");
    fullDialog = makeDialog(
      "item-compatibility-reports",
      "Compatibility Reports",
      "Close compatibility reports"
    ).dialog;
    fullDialog.append(reports.body);
    fullButton = makeItemButton("item-compatibility", "report", "Mod Reports", () => {
      reports.show(fullItemId);
      fullDialog.showModal();
    });
    fullButton.hidden = true;
    return [fullButton, fullDialog];
  }
  function updateItemCompatibility(id) {
    if (id === fullItemId) return;
    fullItemId = id;
    fullButton.hidden = !id;
    if (fullDialog.open) fullDialog.close();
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
    const button = page.querySelector(ITEM_SUBSCRIBE_SELECTOR);
    const subscribed = Boolean(button?.classList.contains("toggled"));
    return { subscribed, required, shots: parseScreenshots(html), facts: parseFacts(page) };
  }
  function parseFacts(page) {
    const text2 = (selector) => page.querySelector(selector)?.textContent.trim() ?? "";
    const stars = /\/(\d)-star/.exec(page.querySelector(".fileRatingDetails img")?.getAttribute("src"));
    return {
      // The name's text node; the online state follows it.
      authors: [...page.querySelectorAll(".creatorsBlock .friendBlockContent")].map(
        (block) => block.firstChild.textContent.trim()
      ),
      stars: Number(stars?.[1] ?? 0),
      ratings: text2(".numRatings"),
      comments: text2(".sectionTab.comments .tabCount"),
      changes: /\d[\d.,]*/.exec(text2(".detailsStatNumChangeNotes"))?.[0] ?? ""
    };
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

  // src/replacements.js
  var RIMWORLD_APP_ID = "294100";
  var REPLACEMENTS_SOURCE = "https://github.com/emipa606/UseThisInstead";
  var REPLACEMENTS_URL = "https://raw.githubusercontent.com/emipa606/UseThisInstead/master/replacements.json";
  function indexReplacements(data) {
    if (!Array.isArray(data?.rules)) throw new Error("Invalid replacement database");
    const index = /* @__PURE__ */ new Map();
    for (const rule of data.rules) {
      const old = rule?.oldWorkshopId;
      const id = rule?.newWorkshopId;
      if (!isId(old) || !isId(id) || old === id) continue;
      let matches = index.get(old);
      if (!matches) index.set(old, matches = []);
      let match = matches.find((entry2) => entry2.id === id);
      if (!match) {
        match = { id, title: typeof rule.newName === "string" ? rule.newName.trim() : "", versions: /* @__PURE__ */ new Set() };
        matches.push(match);
      }
      if (Array.isArray(rule.newVersions)) {
        for (const version2 of rule.newVersions) {
          if (typeof version2 === "string" && /^\d+\.\d+$/.test(version2)) match.versions.add(version2);
        }
      }
    }
    return index;
  }
  var loadReplacements = publicDataset(REPLACEMENTS_URL, (text2) => indexReplacements(JSON.parse(text2)));

  // src/replacement-suggestions.js
  function replacementSourceLink() {
    const source2 = bbLink(REPLACEMENTS_SOURCE);
    source2.textContent = "Source: Mlie’s Use This Instead";
    return source2;
  }
  function replacementLinks(matches, makeAction = () => "") {
    const links = document.createElement("ul");
    links.className = "swh-replacement-links";
    for (const match of matches) {
      const { id, title, versions } = match;
      const row = document.createElement("li");
      row.append(itemLink(id, title || id));
      row.append(
        versions.size ? ` — RimWorld ${[...versions].join(", ")}` : " — RimWorld versions unknown",
        makeAction(match)
      );
      links.append(row);
    }
    return links;
  }
  function showMatches(id, isCurrent, show) {
    if (!id) return;
    loadReplacements().then((index) => {
      const matches = index.get(id);
      if (matches && isCurrent()) show(matches);
    }).catch((error) => console.error("[HideSubscribed] loading replacements failed:", error));
  }
  function updatePreviewReplacements(box, id) {
    if (box.dataset.item === id) return;
    box.dataset.item = id;
    box.hidden = true;
    box.replaceChildren();
    showMatches(
      id,
      () => box.dataset.item === id,
      (matches) => {
        const heading = document.createElement("strong");
        heading.textContent = matches.length === 1 ? "Replacement available" : "Replacements available";
        box.replaceChildren(heading, replacementLinks(matches), replacementSourceLink());
        box.hidden = false;
      }
    );
  }
  var itemId2 = "";
  var itemButton;
  var itemDialog;
  var itemBody;
  function createItemReplacements() {
    itemDialog = makeDialog("item-replacement-list", "Suggested Replacements", "Close replacements").dialog;
    itemBody = document.createElement("div");
    itemBody.className = "swh-dialog-body swh-replacement";
    itemDialog.append(itemBody);
    itemButton = makeItemButton("item-replacements", "replace", "Replacements", () => itemDialog.showModal());
    itemButton.hidden = true;
    return [itemButton, itemDialog];
  }
  function updateItemReplacements(id) {
    if (id === itemId2) return;
    itemId2 = id;
    itemButton.hidden = true;
    if (itemDialog.open) itemDialog.close();
    showMatches(
      id,
      () => itemId2 === id,
      (matches) => {
        itemBody.replaceChildren(replacementLinks(matches), replacementSourceLink());
        itemButton.hidden = false;
      }
    );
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
    const text2 = [`updated ${ago(details.time_updated)}`, subs];
    const title = [`Updated ${new Date(details.time_updated * 1e3).toLocaleDateString()}`];
    if (versions.length > 0) {
      const more = versions.length > 2 ? ` +${versions.length - 2}` : "";
      text2.unshift(versions.slice(0, 2).join(", ") + more);
      title.unshift(`Tagged for ${versions.join(", ")}`);
    }
    if (lifetime > 0) {
      text2.push(`${Math.min(100, Math.floor(subscriptions / lifetime * 100))}% kept`);
      title.push(
        `${FULL_NUMBER.format(subscriptions)} current of ${FULL_NUMBER.format(lifetime)} lifetime subscribers`
      );
    }
    return { className: "swh-note-info", parts: text2, title: title.join("\n") };
  }
  var CONFLICT_PATTERN = /incompatib|not compatible|conflicts? with|doesn'?t work with|do not use with/i;
  function conflictHint(description) {
    if (!description || !CONFLICT_PATTERN.test(description)) return null;
    const text2 = description.replaceAll("[*]", "\n").replace(/\[\/?[a-z][^\]]*\]/gi, "");
    const sentence = text2.split(/(?<=[.!?\n])/).find((part) => CONFLICT_PATTERN.test(part));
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
    const active2 = String(item.appid) === RIMWORLD_APP_ID ? activeListMatch(item.id) : "";
    if (active2) lines2.push({ className: "swh-note-badge", text: active2, title: "Imported active-list snapshot" });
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
    const key = lines2.map(({ text: text2, parts }) => text2 ?? parts.join(" · ")).join("\n");
    const old = card.querySelector(".swh-note");
    if ((old?.dataset.key ?? "") === key) return;
    old?.remove();
    if (!key) return;
    const note = document.createElement("div");
    note.className = "swh-note";
    note.dataset.key = key;
    for (const { className, text: text2, parts, title } of lines2) {
      const line = document.createElement("div");
      line.className = className;
      line.title = title;
      if (text2) line.textContent = text2;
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

  // src/preview-facts.js
  var date = (seconds) => new Date(seconds * 1e3).toLocaleDateString();
  function previewFacts(details, facts) {
    const { subscriptions, lifetime_subscriptions: lifetime } = details;
    const list = [
      { label: "Updated", value: ago(details.time_updated), title: date(details.time_updated) },
      { label: "Posted", value: ago(details.time_created), title: date(details.time_created) },
      { label: "Subscribers", value: FULL_NUMBER.format(subscriptions) }
    ];
    if (lifetime > 0)
      list.push({
        label: "Kept",
        value: `${Math.min(100, Math.floor(subscriptions / lifetime * 100))}%`,
        title: `${FULL_NUMBER.format(subscriptions)} current of ${FULL_NUMBER.format(lifetime)} lifetime subscribers`
      });
    list.push(
      { label: "Favourites", value: FULL_NUMBER.format(details.favorited) },
      { label: "Views", value: FULL_NUMBER.format(details.views) },
      { label: "Size", value: `${(Number(details.file_size) / 1e6).toFixed(1)} MB` }
    );
    if (!facts) return list;
    if (facts.stars > 0)
      list.push({ label: facts.ratings || "Rating", value: "★".repeat(facts.stars) + "☆".repeat(5 - facts.stars) });
    if (facts.comments) list.push({ label: "Comments", value: facts.comments });
    if (facts.changes) list.push({ label: "Change Notes", value: facts.changes });
    if (facts.authors.length > 0)
      list.push({
        label: facts.authors.length === 1 ? "Author" : "Authors",
        value: facts.authors.join(", "),
        title: "Open this author’s Workshop items",
        url: `https://steamcommunity.com/profiles/${details.creator}/myworkshopfiles/?appid=${details.consumer_app_id}`
      });
    return list;
  }
  function previewHints(id, details) {
    const hints = [];
    const saved = itemNotes.get(id);
    if (saved) {
      const text2 = [saved.note, ...(saved.tags ?? []).map((tag) => `#${tag}`)].filter(Boolean).join(" ");
      hints.push(`Your note: ${text2}`);
    }
    const collections = trackedTitles(id);
    if (collections.length > 0) hints.push(`In tracked collections: ${collections.join(", ")}`);
    const conflict = conflictHint(details?.description);
    if (conflict) hints.push(`Possible conflict: “${conflict}”`);
    return hints;
  }
  function subscribeButton(subscribed, state, missingCount, cleanup = false) {
    if (subscribed)
      return {
        text: { removing: "Unsubscribing…", removeFailed: "Unsubscribe Failed, Retry" }[state] || "Unsubscribe",
        title: `You are subscribed to this item: unsubscribe from it and ${cleanup ? "move on" : "stay on it"}; its required items stay subscribed (S)`
      };
    const then = cleanup ? "stay on it" : "move on";
    const kept = missingCount === 1 ? "required item stays" : `${missingCount} required items stay`;
    return {
      text: { busy: "Subscribing…", failed: "Subscribe Failed, Retry" }[state] || "Subscribe",
      title: missingCount === 0 ? `Subscribe to this item, without its required items, and ${then} (S)` : `Subscribe to this item alone; its ${kept} unsubscribed, and ${then} (S)`
    };
  }

  // src/manager-export.js
  var WORKSHOP_ID = /^[1-9]\d*$/;
  var RIMSTACK_DIRECTIONS = "RimStack: Downloads → Add mods; paste one Workshop URL per line.";
  var RIMSORT_DIRECTIONS = "RimSort: Mod Downloader → Add Mods by Workshop ID; paste one Workshop ID per line.";
  var managerDialog = null;
  var managerBody = null;
  var managerItems = [];
  var managerOptions = {};
  var managerGeneration = 0;
  function sourceItems(items) {
    return Array.isArray(items) ? items : [];
  }
  function itemAppId(item) {
    return String(item?.appid ?? itemSummaries.get(String(item?.id ?? ""))?.consumer_app_id ?? "");
  }
  function knownRimWorldItems(items) {
    const seen = /* @__PURE__ */ new Set();
    const selected = [];
    const skipped = [];
    for (const item of items) {
      const id = String(item?.id ?? "");
      if (seen.has(id)) continue;
      seen.add(id);
      if (!WORKSHOP_ID.test(id)) {
        skipped.push(`${id || "(missing ID)"} — invalid Workshop ID`);
      } else if (itemAppId(item) === RIMWORLD_APP_ID) selected.push({ id, title: item.title || id });
      else if (itemAppId(item)) skipped.push(`${item.title || id} (${id}) — app ${itemAppId(item)}, not RimWorld`);
      else skipped.push(`${item.title || id} (${id}) — game could not be confirmed`);
    }
    return { selected, skipped };
  }
  async function confirmRimWorldItems(items, status) {
    const unknown = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of items) {
      const id = String(item?.id ?? "");
      if (WORKSHOP_ID.test(id) && !itemAppId(item) && !itemSummaries.has(id) && !seen.has(id)) {
        seen.add(id);
        unknown.push(item);
      }
    }
    if (unknown.length > 0) {
      setText(status, `Checking the game of ${unknown.length} item${unknown.length === 1 ? "" : "s"}…`);
      await fetchSummaries(unknown, (text2) => setText(status, text2));
    }
    return knownRimWorldItems(items);
  }
  function textBlock(text2, id = "") {
    const block = document.createElement("div");
    if (id) block.id = `hide-subscribed-manager-export-${id}`;
    block.textContent = text2;
    return block;
  }
  function selectedItems(requirements) {
    const direct = knownRimWorldItems(managerItems);
    const additions = requirements.checked ? knownRimWorldItems(managerOptions.requirements) : { selected: [], skipped: [] };
    const selected = knownRimWorldItems(
      [...direct.selected, ...additions.selected].map((item) => ({ ...item, appid: RIMWORLD_APP_ID }))
    );
    return { selected: selected.selected, skipped: [...direct.skipped, ...additions.skipped] };
  }
  function managerExportText(items, manager = "rimstack") {
    return items.map(({ id }) => manager === "rimsort" ? id : `${ITEM_URL_PREFIX}${id}`).join("\n");
  }
  function renderManagerExport(body, items, options) {
    const requirementsLabel = document.createElement("label");
    const requirements = document.createElement("input");
    requirements.id = "hide-subscribed-manager-export-requirements";
    requirements.type = "checkbox";
    requirements.checked = false;
    requirementsLabel.append(
      requirements,
      ` Add ${options.requirements.length} direct Workshop requirement${options.requirements.length === 1 ? "" : "s"} (optional; unchecked by default).`
    );
    const notes = [
      "Only deduplicated RimWorld Workshop items are exported, in their current order. Requirements are direct additions, not replacements."
    ];
    if (options.dlcCount)
      notes.push(`${options.dlcCount} DLC requirement(s) are not Workshop items and are not included.`);
    if (options.conflictCount)
      notes.push(`${options.conflictCount} known conflict(s) are not resolved or changed by this export.`);
    const notesBox = textBlock(notes.join(" "), "notes");
    const managerLabel = document.createElement("label");
    managerLabel.textContent = "Manager format ";
    const manager = document.createElement("select");
    manager.id = "hide-subscribed-manager-export-manager";
    manager.append(new Option("RimStack — Workshop URLs", "rimstack"), new Option("RimSort — Workshop IDs", "rimsort"));
    managerLabel.append(manager);
    const directions = textBlock("", "directions");
    const count = textBlock("", "count");
    const skips = textBlock("", "skips");
    const status = textBlock("", "status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const copy = makeDialogButton("manager-export-copy", "", async () => {
      const { selected } = selectedItems(requirements);
      setControlDisabled(copy, true);
      try {
        await navigator.clipboard.writeText(managerExportText(selected, manager.value));
        setText(
          status,
          `Copied ${selected.length} RimWorld Workshop item${selected.length === 1 ? "" : "s"}. ${directions.textContent}`
        );
      } catch (error) {
        console.error("[HideSubscribed] copying the manager export failed:", error);
        setText(
          status,
          `Copy failed. Allow clipboard access and try again. Nothing was selected or changed in the manager. ${directions.textContent}`
        );
      } finally {
        setControlDisabled(copy, false);
      }
    });
    setControlLabel(copy, "Copy the selected RimWorld items in the chosen manager format");
    const update = () => {
      const { selected, skipped } = selectedItems(requirements);
      setText(directions, manager.value === "rimsort" ? RIMSORT_DIRECTIONS : RIMSTACK_DIRECTIONS);
      setText(copy, `Copy ${selected.length} RimWorld Items`);
      setControlDisabled(copy, selected.length === 0);
      setText(count, `${selected.length} unique RimWorld Workshop item${selected.length === 1 ? "" : "s"} selected.`);
      setText(skips, skipped.length > 0 ? `Skipped ${skipped.length}: ${skipped.join("; ")}.` : "No items skipped.");
      setText(status, directions.textContent);
    };
    requirements.addEventListener("change", update);
    manager.addEventListener("change", update);
    body.replaceChildren(notesBox, requirementsLabel, managerLabel, directions, count, skips, copy, status);
    update();
  }
  async function openManagerExport(items = listedItems, { requirements = [], dlcCount = 0, conflictCount = 0 } = {}) {
    const generation = ++managerGeneration;
    managerOptions = { requirements: sourceItems(requirements), dlcCount, conflictCount };
    managerItems = [];
    const status = textBlock("Checking RimWorld Workshop items…", "status");
    managerBody.replaceChildren(status);
    managerDialog.showModal();
    try {
      await confirmRimWorldItems([...sourceItems(items), ...managerOptions.requirements], status);
      if (generation !== managerGeneration) return;
      managerItems = sourceItems(items).map((item) => ({ ...item, appid: itemAppId(item) }));
      managerOptions.requirements = managerOptions.requirements.map((item) => ({ ...item, appid: itemAppId(item) }));
      renderManagerExport(managerBody, managerItems, managerOptions);
    } catch (error) {
      if (generation !== managerGeneration) return;
      console.error("[HideSubscribed] checking manager export items failed:", error);
      const retry = makeDialogButton("manager-export-retry", "Retry", () => {
        void openManagerExport(items, { requirements, dlcCount, conflictCount });
      });
      managerBody.replaceChildren(
        textBlock(
          "Steam could not confirm every item’s game. Nothing was copied; retry, or export only items whose RimWorld app ID is already known.",
          "status"
        ),
        retry
      );
    }
  }
  function createManagerExportDialog() {
    managerDialog = makeDialog("manager-export", "Export to Mod Manager", "Close the manager export").dialog;
    managerBody = document.createElement("div");
    managerBody.className = "swh-dialog-body";
    managerDialog.append(managerBody);
    managerDialog.addEventListener("close", () => {
      ++managerGeneration;
    });
    return managerDialog;
  }

  // src/review.js
  var reviewChoice = null;
  var reviewChoiceText = null;
  var reviewResumeChoice = null;
  var reviewAddChoice = null;
  var reviewSummaryDialog = null;
  var reviewSummaryBody = null;
  var lastFinishedReview = null;
  var endlessCheckbox = null;
  var offeredItems = [];
  function startReview(items) {
    if (items.length === 0) return;
    offeredItems = toReviewItems(items);
    syncReview();
    if (!review) {
      replaceReview();
      return;
    }
    const left = review.items.length - review.position;
    reviewChoiceText.textContent = `${left} of ${review.items.length} items are left in your last review.`;
    const added = unqueuedItems(offeredItems).length;
    reviewAddChoice.textContent = `Add ${added} New`;
    reviewAddChoice.disabled = added === 0;
    reviewChoice.showModal();
    reviewResumeChoice.focus();
  }
  function replaceReview() {
    saveReview({ items: offeredItems, position: 0 });
    hooks.openPreview();
  }
  function extendReview() {
    syncReview();
    const items = [...review?.items ?? [], ...unqueuedItems(offeredItems)];
    saveReview({ items, position: review?.position ?? 0 });
    hooks.openPreview();
  }
  function resumeReview() {
    syncReview();
    if (review) hooks.openPreview();
  }
  var isCleanup = (items) => items.every((item) => item.cleanup);
  function leaveItem(index, postpone = false) {
    const { items, position } = queueAfter(index, postpone);
    if (position < items.length) {
      saveReview({ items, position });
      return;
    }
    if (settings.endlessReview && !isCleanup(items)) {
      saveReview({ items, position });
      void extendReviewEndless(items);
      return;
    }
    saveReview(null);
    showReviewSummary(items);
  }
  var endlessKey;
  var endlessPage = 0;
  async function extendReviewEndless(items) {
    const appid = pageAppId();
    const key = listingKey();
    if (key !== endlessKey) {
      endlessKey = key;
      endlessPage = 0;
    }
    let page = Math.max(lastLoadedPage(), endlessPage);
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
      if (key !== listingKey()) return;
      endlessPage = page;
      const fresh = loaded.filter((item) => !queued.has(item.id) && !notInterested.has(item.id));
      if (fresh.length === 0) continue;
      saveReview({ items: [...items, ...toReviewItems(fresh)], position: items.length });
      return;
    }
    saveReview(null);
    showReviewSummary(items);
  }
  function showReviewSummary(items) {
    lastFinishedReview = items;
    const unsubscribed2 = items.filter((item) => item.cleanup && !isKnownSubscribed(item.id));
    const rejected = items.filter((item) => !item.cleanup && notInterested.has(item.id));
    const kept = items.filter((item) => !unsubscribed2.includes(item) && !rejected.includes(item));
    const counts = [`${kept.length} kept`];
    if (items.some((item) => item.cleanup)) counts.push(`${unsubscribed2.length} unsubscribed`);
    if (!isCleanup(items)) counts.push(`${rejected.length} marked not interested`);
    reviewSummaryBody.replaceChildren();
    const text2 = document.createElement("div");
    text2.textContent = `Reviewed ${items.length} items: ${counts.join(", ")}.`;
    const copy = makeDialogButton("review-summary-copy", "Copy Kept List", async () => {
      try {
        await navigator.clipboard.writeText(kept.map((item) => `${item.id} ${item.title}`).join("\n"));
        copy.textContent = "Copied";
      } catch (error) {
        console.error("[HideSubscribed] copying the kept list failed:", error);
        copy.textContent = "Copy failed";
      }
    });
    const managerExport = makeDialogButton("review-summary-manager-export", "Export Kept to Mod Manager", () => {
      void openManagerExport(kept);
    });
    const undo = makeDialogButton("review-summary-undo", "Undo Last Step", () => {
      reviewSummaryDialog.close();
      saveReview({ items: lastFinishedReview, position: lastFinishedReview.length - 1 });
      hooks.openPreview();
    });
    const keepGoing = makeDialogButton("review-summary-endless", "Keep Going: Load Next Pages", () => {
      saveSetting("endlessReview", true);
      if (endlessCheckbox) endlessCheckbox.checked = true;
      reviewSummaryDialog.close();
      saveReview({ items: lastFinishedReview, position: lastFinishedReview.length });
      void extendReviewEndless(lastFinishedReview);
      hooks.openPreview();
    });
    reviewSummaryBody.append(text2, copy, managerExport, undo, ...isCleanup(items) ? [] : [keepGoing]);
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
    if (index >= 0) {
      if (toggleNotInterested(index)) leavePage();
      return;
    }
    const item = detailsPageItem();
    if (item) setNotInterested(item, !notInterested.has(item.id));
  }
  function createReviewSummary() {
    reviewSummaryDialog = makeDialog("review-summary", "Review Finished", "Close the summary").dialog;
    reviewSummaryBody = document.createElement("div");
    reviewSummaryBody.className = "swh-dialog-body";
    reviewSummaryDialog.append(reviewSummaryBody);
    return reviewSummaryDialog;
  }
  function createReviewChoice() {
    reviewChoice = makeDialog("review-choice", "Unfinished Review", "Cancel").dialog;
    reviewChoiceText = document.createElement("div");
    const makeChoice = (name, text2, title, onClick) => {
      const choice = makeDialogButton(`review-choice-${name}`, text2, () => {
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
      "Add the new items it does not have yet to its end, and continue where you left it",
      extendReview
    );
    const replace = makeChoice(
      "replace",
      "Start Over",
      "Forget it and review the new items instead; decisions already made stay",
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
    return reviewChoice;
  }

  // src/preview.js
  var REVIEW_TAB = "steam-workshop-helper-review";
  var WIDE_LAYOUT = "(min-width: 1200px)";
  var UPCOMING_SHOWN = 5;
  var wide = null;
  var PREVIEW_IMAGE_QUERY = "?imw=640&imh=360&ima=fit&impolicy=Letterbox&letterbox=false";
  var PREVIEW_SHOT_QUERY = "?imw=150&imh=150&ima=fit&impolicy=Letterbox&letterbox=false";
  var preview = null;
  var previewParts = null;
  var previewLoading = false;
  var previewFailed = false;
  var singlePreview = null;
  function previewQueue() {
    return singlePreview ?? review;
  }
  var previewPreload = document.createElement("img");
  var previewSubscribes = /* @__PURE__ */ new Map();
  var unsubscribed = /* @__PURE__ */ new Set();
  var itemPages = /* @__PURE__ */ new Map();
  function leavePreviewed(postpone = false) {
    previewFailed = false;
    leaveItem(review.position, postpone);
  }
  function leaveDecided(id) {
    syncReview();
    if (!singlePreview && review?.items[review.position]?.id === id) leavePreviewed();
  }
  function openPreview() {
    singlePreview = null;
    previewFailed = false;
    if (!preview.open) preview.showModal();
    updatePreview();
    previewParts.next.focus();
  }
  function openCardPreview({ id, title, appid }) {
    singlePreview = { items: [{ id, title, appid }], position: 0 };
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
      const page = parseItemPage(await response.text());
      itemPages.set(id, page);
      if (unsubscribed.has(id)) page.subscribed = false;
      if (page.subscribed && !isKnownSubscribed(id)) {
        markItemSubscribed({ id });
        hooks.applyFilter();
      }
    } catch (error) {
      console.error(`[HideSubscribed] fetching the page of ${id} failed:`, error);
      itemPages.set(id, null);
    }
    updatePreview();
  }
  function missingRequired(id) {
    const page = itemPages.get(id);
    return page ? page.required.filter((item) => !item.subscribed || unsubscribed.has(item.id)) : [];
  }
  async function subscribeFromPreview(includeRequired = false) {
    const queue = previewQueue();
    const item = queue.items[queue.position];
    const { id } = item;
    previewSubscribes.set(id, "busy");
    updatePreview();
    previewParts.next.focus();
    try {
      const { title, consumer_app_id: appid } = itemDetails.get(id);
      await requestSubscribe({ id, appid }, steamSessionId(), includeRequired);
      const added = [{ id, title, appid }];
      if (includeRequired) {
        for (const required of itemPages.get(id)?.required ?? []) added.push({ ...required, appid });
        itemPages.delete(id);
      }
      for (const subscribed of added) {
        unsubscribed.delete(subscribed.id);
        markItemSubscribed(subscribed);
      }
      addSubscriptions(added);
      previewSubscribes.delete(id);
      if (notInterested.has(id)) setNotInterested(item, false);
      else hooks.applyFilter();
      if (!item.cleanup) leaveDecided(id);
    } catch (error) {
      console.error(`[HideSubscribed] subscribing to ${id} failed:`, error);
      previewSubscribes.set(id, "failed");
    }
    updatePreview();
  }
  async function unsubscribeFromPreview() {
    const queue = previewQueue();
    const { id, cleanup } = queue.items[queue.position];
    previewSubscribes.set(id, "removing");
    updatePreview();
    previewParts.next.focus();
    try {
      await requestUnsubscribe({ id, appid: itemDetails.get(id).consumer_app_id }, steamSessionId());
      unsubscribed.add(id);
      previewSubscribes.delete(id);
      forgetSubscription({ id });
      if (cleanup) leaveDecided(id);
    } catch (error) {
      console.error(`[HideSubscribed] unsubscribing from ${id} failed:`, error);
      previewSubscribes.set(id, "removeFailed");
    }
    updatePreview();
  }
  function toggleSubscription() {
    const queue = previewQueue();
    if (isKnownSubscribed(queue.items[queue.position].id)) unsubscribeFromPreview();
    else subscribeFromPreview();
  }
  function renderFacts(details, page) {
    const facts = document.createElement("div");
    facts.className = "swh-facts";
    for (const { label, value, title, url } of previewFacts(details, page?.facts)) {
      const fact = url ? bbLink(url) : document.createElement("span");
      const number = document.createElement("strong");
      number.textContent = value;
      if (title) fact.title = title;
      fact.append(number, document.createTextNode(label));
      facts.append(fact);
    }
    const tags = document.createElement("div");
    tags.className = "swh-tags";
    for (const { tag } of details.tags) {
      const chip = document.createElement("span");
      chip.textContent = tag;
      tags.append(chip);
    }
    return [facts, tags];
  }
  function showLines(box, lines2) {
    const key = lines2.join("\n");
    if (box.dataset.lines === key) return;
    box.dataset.lines = key;
    box.hidden = lines2.length === 0;
    box.replaceChildren(
      ...lines2.map((line) => {
        const row = document.createElement("div");
        row.textContent = line;
        return row;
      })
    );
  }
  function upcomingTitles({ items, position }) {
    return items.slice(position + 1, position + 1 + UPCOMING_SHOWN).map(({ id, title }, index) => `${position + 2 + index}. ${itemDetails.get(id)?.title || title || id}`);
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
      updatePreviewReplacements(previewParts.replacements, "");
      previewParts.compatibility.update("");
      setText(previewParts.activeStatus, "");
      setText(previewParts.position, "");
      showLines(previewParts.hints, []);
      showLines(previewParts.upcoming, []);
      for (const name of ["required", "shotsBox", "shotsToggle"]) previewParts[name].hidden = true;
      previewParts.image.removeAttribute("src");
      previewParts.page.removeAttribute("href");
      previewParts.next.disabled = true;
      previewParts.later.disabled = true;
      previewParts.keep.disabled = true;
      previewParts.reject.disabled = true;
      previewParts.subscribe.disabled = true;
      return;
    }
    const details = itemDetails.get(item.id);
    if (details === void 0 && !previewLoading && !previewFailed) loadPreviewDetails();
    const appid = details?.consumer_app_id ?? item.appid;
    const rimworldId = String(appid) === RIMWORLD_APP_ID ? item.id : "";
    updatePreviewReplacements(previewParts.replacements, rimworldId);
    previewParts.compatibility.update(rimworldId);
    setText(previewParts.activeStatus, activeListStatus(rimworldId, isKnownSubscribed(item.id)));
    showLines(previewParts.hints, previewHints(item.id, details));
    showLines(previewParts.upcoming, upcomingTitles(queue));
    const {
      title,
      body,
      media,
      side,
      image,
      shotsBox,
      shotsToggle,
      meta,
      description,
      required: requiredBox,
      previous,
      subscribe,
      subscribeRequired,
      keep,
      reject,
      later,
      next
    } = previewParts;
    previewParts.page.href = ITEM_URL_PREFIX + item.id;
    if (!itemPages.has(item.id)) loadItemPage(item.id);
    const page = itemPages.get(item.id);
    if (page?.subscribed && details)
      noticeSubscriptions([{ id: item.id, title: details.title, appid: details.consumer_app_id }]);
    const missing = missingRequired(item.id);
    const pageState = page === void 0 ? "new" : page === false ? "busy" : page === null ? "failed" : "ready";
    const shown = `${item.id}:${details !== void 0 || previewFailed}:${pageState}:${wide.matches}`;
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
        missing.forEach((required, index) => {
          if (index > 0) requiredBox.append(document.createTextNode(", "));
          const link = bbLink(ITEM_URL_PREFIX + required.id);
          link.textContent = required.title;
          requiredBox.append(link);
        });
      } else {
        requiredBox.hidden = true;
        requiredBox.replaceChildren();
      }
      image.removeAttribute("src");
      image.style.display = details?.preview_url ? "" : "none";
      if (details?.preview_url) image.src = details.preview_url + PREVIEW_IMAGE_QUERY;
      if (details) {
        meta.replaceChildren(...renderFacts(details, page));
        description.replaceChildren(renderBBCode(details.description));
      } else {
        meta.textContent = details === void 0 && !previewFailed ? "Loading…" : "Steam provided no details; use Full Page instead.";
        description.replaceChildren();
      }
      if (wide.matches && shots.length > 1) openShots(shots);
      for (const scroller of [body, media, side, description]) scroller.scrollTop = 0;
      const upcoming2 = itemDetails.get(items[position + 1]?.id)?.preview_url;
      if (upcoming2) previewPreload.src = upcoming2 + PREVIEW_IMAGE_QUERY;
    }
    const subscribed = isKnownSubscribed(item.id);
    const state = previewSubscribes.get(item.id);
    const busy = state === "busy" || state === "removing";
    setControlDisabled(subscribeRequired, missing.length === 0 || busy || !details);
    const button = subscribeButton(subscribed, state, missing.length, item.cleanup);
    setText(subscribe, button.text);
    setTitle(subscribe, button.title);
    setControlDisabled(subscribe, busy || !details);
    subscribe.classList.toggle("swh-unsubscribe", subscribed);
    const rejected = notInterested.has(item.id);
    if (reject.dataset.rejected !== String(rejected)) {
      reject.dataset.rejected = rejected;
      reject.classList.toggle("swh-undo", rejected);
      reject.replaceChildren(
        icon(rejected ? "unreject" : "reject"),
        document.createTextNode(rejected ? "Undo Not Interested" : "Not Interested")
      );
      setTitle(
        reject,
        rejected ? "You hid this item: show it in the lists again, and stay on it (X)" : "Hide this item from every list until you restore it, and move on (X)"
      );
    }
    const canKeep = Boolean(item.cleanup) && subscribed;
    keep.hidden = !canKeep;
    setControlDisabled(keep, !canKeep || busy);
    reject.hidden = canKeep;
    setControlDisabled(reject, canKeep || subscribed && !rejected);
    for (const control of [previous, later, next]) {
      control.hidden = single;
      control.disabled = single;
    }
    later.disabled ||= position + 1 === items.length;
    previous.disabled ||= position === 0;
    const upcoming = items[position + 1];
    setControlLabel(
      next,
      upcoming ? `Next item (${position + 1}/${items.length}): ${upcoming.title || upcoming.id} (→)` : `Finish review (${position + 1}/${items.length}) (→)`
    );
    setText(previewParts.position, single ? "" : `${position + 1}/${items.length}`);
    previewParts.hideAuthor.hidden = !details?.creator;
  }
  function toggleShots() {
    const queue = previewQueue();
    const { id } = queue.items[queue.position];
    const shots = itemPages.get(id)?.shots ?? [];
    const { shotsBox, shotsToggle } = previewParts;
    if (shotsBox.hidden) openShots(shots);
    else {
      shotsBox.hidden = true;
      setText(shotsToggle, `Screenshots (${shots.length})`);
      enlargeShot(null);
    }
  }
  function openShots(shots) {
    const { shotsBox, shotsToggle } = previewParts;
    if (shotsBox.childElementCount === 0) {
      shots.forEach((shot, index) => {
        const thumb = document.createElement("img");
        thumb.src = shot + PREVIEW_SHOT_QUERY;
        thumb.alt = `Screenshot ${index + 1} of ${shots.length}`;
        thumb.loading = "lazy";
        thumb.addEventListener(
          "click",
          () => enlargeShot(thumb.classList.contains("swh-shot-active") ? null : thumb, shot)
        );
        shotsBox.append(thumb);
      });
    }
    shotsBox.hidden = false;
    setText(shotsToggle, `Hide Screenshots (${shots.length})`);
  }
  function enlargeShot(thumb, shot) {
    const { image, shotsBox } = previewParts;
    const queue = previewQueue();
    const url = thumb ? shot : itemDetails.get(queue.items[queue.position].id)?.preview_url;
    image.style.display = url ? "" : "none";
    if (url) image.src = url + PREVIEW_IMAGE_QUERY;
    for (const other of shotsBox.children) other.classList.toggle("swh-shot-active", other === thumb);
  }
  var PREVIEW_KEYS = {
    arrowleft: "previous",
    arrowright: "next",
    s: "subscribe",
    a: "subscribeRequired",
    k: "keep",
    x: "reject",
    l: "later",
    o: "page"
  };
  var PREVIEW_SCROLL_KEYS = { arrowup: -80, arrowdown: 80 };
  function scrollPreview(distance) {
    previewParts.body.scrollBy(0, distance);
    previewParts.description.scrollBy(0, distance);
  }
  function handlePreviewKey(event) {
    if (!preview.open || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (Object.hasOwn(PREVIEW_SCROLL_KEYS, key)) scrollPreview(PREVIEW_SCROLL_KEYS[key]);
    else if (Object.hasOwn(PREVIEW_KEYS, key)) {
      if (!event.repeat) previewParts[PREVIEW_KEYS[key]].click();
    } else return;
    event.preventDefault();
  }
  function makePageLink() {
    const link = document.createElement("a");
    link.id = "hide-subscribed-preview-page";
    link.className = "swh-review-button bb_link";
    link.textContent = "Full Page";
    link.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (link.href) window.open(link.href, singlePreview ? "_blank" : REVIEW_TAB);
    });
    return link;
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
      media: makePart("div", "media"),
      side: makePart("div", "side"),
      hints: makePart("div", "hints"),
      upcoming: makePart("div", "upcoming"),
      image: makePart("img", "image"),
      shotsBox: makePart("div", "shots"),
      shotsToggle: makeDialogButton("preview-screenshots", "", toggleShots),
      meta: makePart("div", "meta"),
      description: makePart("div", "description"),
      required: makePart("div", "required"),
      replacements: makePart("div", "replacements"),
      activeStatus: makePart("div", "active-status"),
      compatibility: createPreviewCompatibility(),
      position: makePart("span", "position"),
      previous: makeDialogButton("preview-previous", "Previous", previousPreview),
      subscribe: makeDialogButton("preview-subscribe", "Subscribe", toggleSubscription),
      subscribeRequired: makeDialogButton(
        "preview-subscribe-required",
        "Subscribe with Required",
        () => subscribeFromPreview(true)
      ),
      keep: makeDialogButton("preview-keep", "Keep", () => leavePreviewed()),
      reject: makeDialogButton("preview-reject", "", () => {
        if (singlePreview) {
          const item = singlePreview.items[0];
          setNotInterested(item, !notInterested.has(item.id));
        } else if (toggleNotInterested(review.position)) leavePreviewed();
      }),
      later: makeDialogButton("preview-later", "Later", () => leavePreviewed(true)),
      page: makePageLink(),
      next: makeDialogButton("preview-next", "", () => leavePreviewed()),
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
      media,
      side,
      image,
      shotsBox,
      shotsToggle,
      meta,
      description,
      required: requiredBox,
      replacements,
      previous,
      subscribe,
      subscribeRequired,
      keep,
      reject,
      later,
      page,
      next
    } = previewParts;
    body.className = "swh-dialog-body";
    previous.replaceChildren(icon("previous"));
    setControlLabel(previous, "Previous item (←)");
    subscribeRequired.title = "Subscribe to this item and to everything it requires, however deep, and move on (A)";
    keep.title = "Stay subscribed to this item, and move on (K)";
    shotsToggle.className = "swh-shots-toggle";
    shotsToggle.hidden = true;
    shotsToggle.title = "Show every screenshot of this item, and click one to enlarge it";
    shotsBox.hidden = true;
    requiredBox.hidden = true;
    replacements.className = "swh-replacement";
    replacements.hidden = true;
    later.title = "Move this item to the end of the review (L)";
    page.title = "Open the item’s Steam page in the review tab, where the review can continue too (O); middle-click or Ctrl+click opens it in the background";
    next.title = "Move on without deciding (→)";
    image.alt = "";
    media.append(image, meta, shotsToggle, shotsBox);
    side.append(
      previewParts.activeStatus,
      requiredBox,
      replacements,
      previewParts.hints,
      previewParts.compatibility.control,
      previewParts.upcoming
    );
    body.append(media, side, description);
    for (const [key, name] of Object.entries(PREVIEW_KEYS))
      if (key.length === 1) previewParts[name].dataset.key = key.toUpperCase();
    wide = window.matchMedia(WIDE_LAYOUT);
    wide.addEventListener("change", updatePreview);
    previewParts.compatibility.control.open = wide.matches;
    const actions = makePart("div", "actions");
    actions.className = "swh-dialog-row";
    const navigation = document.createElement("div");
    navigation.className = "swh-review-navigation";
    next.replaceChildren(icon("next"));
    navigation.append(previewParts.position, previous, next);
    actions.append(subscribe, subscribeRequired, keep, reject, later, page, previewParts.hideAuthor, navigation);
    previewParts.hideAuthor.title = "Hide every item by this author, until you remove the rule";
    preview.append(body, actions);
    preview.addEventListener("close", () => {
      singlePreview = null;
    });
    document.addEventListener("keydown", handlePreviewKey);
    return preview;
  }

  // src/card-actions.js
  var COMPARE_LABEL = "Pick this item for the comparison";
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
        cardAction("compare", "compareAdd", COMPARE_LABEL, () => toggleCompare(actions.item)),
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
    setControlLabel(compare, selected ? "Remove this item from the comparison" : COMPARE_LABEL);
    actions.querySelector('[data-action="note"]').classList.toggle("swh-active", itemNotes.has(item.id));
  }

  // src/log.js
  var debugMode = false;
  function log(...args) {
    if (debugMode) console.log("[HideSubscribed]", ...args);
  }

  // src/panel-parts.js
  var ui = {};
  var railButtons = {};

  // src/panel-updates.js
  var hasList = true;
  function updateVersionSelects() {
    const entries = [["", "Any Game Version"], ...knownVersions.map((v) => [v, `For ${v}`])];
    if (version && !knownVersions.includes(version)) entries.push([version, `For ${version}`]);
    if (knownItems.some((item) => !itemDetails.has(item.id))) entries.push([FIND_VERSIONS, "Find Versions…"]);
    const key = JSON.stringify(entries);
    for (const select of [ui.versionSelect, ui.railVersionSelect]) {
      if (!select) continue;
      if (select.dataset.key !== key) {
        select.dataset.key = key;
        select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
      }
      select.value = version;
    }
  }
  function setDetailsStatus(text2) {
    setText(ui.detailsStatus, text2);
    if (ui.railDetailsStatus) setText(ui.railDetailsStatus, text2);
    updateRailButtons();
  }
  function updatePanelLayout() {
    ui.panel.dataset.panelMode = settings.panelMode;
    ui.panel.style.padding = settings.panelMode === "rail" ? "6px" : "10px 14px";
    ui.header.style.gap = settings.panelMode === "rail" ? "0" : "8px";
    updateHeader();
    ui.rail.style.display = settings.panelMode === "rail" && hasList ? "grid" : "none";
    ui.collapseButton.replaceChildren(icon(settings.panelMode === "collapsed" ? "expand" : "collapse"));
    setControlLabel(ui.collapseButton, settings.panelMode === "collapsed" ? "Use wide panel" : "Collapse panel");
    ui.layoutButton.replaceChildren(icon(settings.panelMode === "rail" ? "wide" : "rail"));
    setControlLabel(ui.layoutButton, settings.panelMode === "rail" ? "Use wide panel" : "Use icon side panel");
    for (const control of [
      ui.itemSubscribeButton,
      ui.itemPreviewButton,
      ui.itemCompareButton,
      ...ui.itemActions.children
    ])
      control.classList.toggle("swh-rail-button", settings.panelMode === "rail");
    updateItemSubscribeButton();
    updateReviewRow();
    updateRailButtons();
  }
  function updateRailButtons() {
    if (!ui.rail || !ui.openButton || !ui.copyButton) return;
    ui.sortSelect.value = settings.sortOrder;
    ui.ageSelect.value = settings.ageFilter;
    ui.versionModeSelect.value = settings.versionMode;
    ui.cardInfoToggle.checked = settings.cardInfo;
    ui.rail.style.display = settings.panelMode === "rail" && hasList ? "grid" : "none";
    for (const control of Object.values(railButtons)) {
      const shown = hasList && (IS_PAGED_LIST || control !== railButtons.collectConfig);
      control.style.display = shown ? "" : "none";
    }
    setControlLabel(railButtons.filter, `${ui.button.textContent} (${ui.status.textContent})`);
    railButtons.filter.style.background = ui.button.style.background;
    setControlLabel(railButtons.filterConfig, `Filter options: ${FILTER_MODES[settings.filterMode].label}`);
    setControlLabel(railButtons.open, ui.openButton.textContent);
    setControlDisabled(railButtons.open, listedItems.length === 0);
    setControlLabel(railButtons.review, ui.reviewButton.textContent);
    setControlDisabled(railButtons.review, listedItems.length === 0);
    setControlLabel(railButtons.resume, review ? ui.resumeButton.textContent : "No Review to Resume");
    setControlDisabled(railButtons.resume, !review);
    setControlLabel(railButtons.notInterested, ui.notInterestedButton.textContent);
    setControlDisabled(railButtons.notInterested, notInterested.size === 0);
    setControlLabel(railButtons.compare, ui.compareButton.textContent);
    setControlLabel(railButtons.notes, ui.notesButton.textContent);
    setControlLabel(railButtons.hideRules, ui.hideRulesButton.textContent);
    setControlLabel(railButtons.collection, "Collection tools");
    setControlLabel(railButtons.subscriptions, ui.subsButton.textContent);
    setControlLabel(railButtons.paste, "Review a pasted list");
    railButtons.collection.style.display = IS_DETAILS_PAGE && knownItems.length > 0 ? "" : "none";
    setControlLabel(railButtons.subscribe, ui.subscribeAllButton.textContent);
    setControlDisabled(railButtons.subscribe, ui.subscribeAllButton.disabled);
    setControlLabel(railButtons.copy, ui.copyButton.textContent);
    setControlDisabled(railButtons.copy, ui.copyButton.disabled || listedItems.length === 0);
    setControlLabel(railButtons.managerExport, "Copy for Mod Manager");
    setControlLabel(railButtons.activeProfile, "Import Active List");
    for (const [control, button] of [
      [railButtons.managerExport, ui.managerExportButton],
      [railButtons.activeProfile, ui.activeProfileButton]
    ]) {
      control.style.display = hasList && !button.hidden ? "" : "none";
      setControlDisabled(control, button.disabled);
    }
    setControlLabel(
      railButtons.copyConfig,
      `Copy options: ${COPY_FORMATS[settings.copyFormat].label}${settings.copyTitles ? ", with titles" : ""}`
    );
    const viewLabels = [SORTS[settings.sortOrder].label, AGE_FILTERS[settings.ageFilter].label];
    if (version) viewLabels.push(`For ${version} (${VERSION_MODES[settings.versionMode].label})`);
    if (ui.detailsStatus.textContent) viewLabels.push(ui.detailsStatus.textContent);
    setControlLabel(railButtons.viewConfig, `Sort and filter by details: ${viewLabels.join(", ")}`);
    setControlLabel(railButtons.collectConfig, `Page collection: ${ui.collectButton.textContent}`);
  }
  function updateBackupButton() {
    const now = Date.now();
    const problems = [];
    if (isBackupFailing(settings.autoBackupServer, backupState("server"), now)) problems.push("Uploads Fail");
    if (isSyncOn() && isSyncFailing(syncState(), now)) problems.push("Sync Fails");
    const suffix = problems.length > 0 ? ` (${problems.join(", ")})` : "";
    setText(ui.backupButton, `Back Up & Restore${suffix}`);
    setControlLabel(railButtons.backup, `Back up and restore${suffix}`);
    for (const control of [ui.backupButton, railButtons.backup])
      control.classList.toggle("swh-undo", problems.length > 0);
  }
  function updateOpenButton() {
    if (!ui.openButton) return;
    setText(ui.openButton, `Open Listed Items (${listedItems.length})`);
    ui.openButton.style.display = listedItems.length === 0 ? "none" : "";
    updateRailButtons();
  }
  function updateReviewButtons() {
    if (!ui.reviewButton) return;
    setText(ui.reviewButton, `Review One by One (${listedItems.length})`);
    ui.reviewButton.style.display = listedItems.length === 0 ? "none" : "";
    if (review) setText(ui.resumeButton, `Resume Review (${review.items.length - review.position} Left)`);
    ui.resumeButton.style.display = review ? "" : "none";
    setText(ui.notInterestedButton, `Not Interested (${notInterested.size})`);
    ui.notInterestedButton.style.display = notInterested.size === 0 ? "none" : "";
    setText(ui.compareButton, `Compare Selected (${compareSelection.size})`);
    ui.compareButton.style.display = compareSelection.size > 0 ? "" : "none";
    setText(ui.notesButton, `Notes & Tags (${itemNotes.size})`);
    setText(ui.hideRulesButton, `Hide Rules (${hideRules.length})`);
    setText(ui.subsButton, `Subscriptions (${mySubs?.items.length ?? 0})`);
    ui.collectionButton.style.display = IS_DETAILS_PAGE && knownItems.length > 0 ? "" : "none";
    updateRailButtons();
  }
  function updateReviewRow() {
    const index = reviewIndex();
    const display = index < 0 ? "none" : "";
    if (ui.reviewRow.style.display !== display) ui.reviewRow.style.display = display;
    if (index < 0) return false;
    const next = review.items[index + 1];
    const progress2 = `${index + 1}/${review.items.length}`;
    const state = [settings.panelMode, progress2, next?.id].join(":");
    if (ui.reviewRow.dataset.state !== state) {
      ui.reviewRow.dataset.state = state;
      const isRail = settings.panelMode === "rail";
      for (const control of ui.reviewRow.children) {
        control.classList.toggle("swh-rail-button", isRail);
        control.classList.toggle("swh-review-button", !isRail);
      }
      if (isRail) {
        const count = document.createElement("span");
        count.className = "swh-rail-count";
        count.textContent = progress2;
        ui.reviewNextButton.replaceChildren(icon(next ? "next" : "finish"), count);
      } else ui.reviewNextButton.textContent = `${next ? "Next Item" : "Finish Review"} (${progress2})`;
      setControlLabel(
        ui.reviewNextButton,
        next ? `Done here (${progress2}); next: ${next.title || next.id}` : `Finish the review (${progress2})`
      );
      ui.reviewLaterButton.replaceChildren(isRail ? icon("later") : "Later");
      setControlDisabled(ui.reviewLaterButton, !next);
    }
    return true;
  }
  function updateSubscribeAllButton() {
    if (!ui.subscribeAllButton) return;
    const remaining = listedItems.filter((item) => !item.subscribed).length;
    setText(
      ui.subscribeAllButton,
      subscribing ? subscribeProgress : subscribeNotice || `Subscribe to Listed (${remaining})`
    );
    setControlDisabled(ui.subscribeAllButton, subscribing || remaining === 0);
    ui.subscribeAllButton.style.display = remaining === 0 && !subscribing && !subscribeNotice ? "none" : "";
    updateRailButtons();
  }
  function updateCopyButton() {
    if (!ui.copyButton) return;
    const format = COPY_FORMATS[settings.copyFormat];
    setText(ui.copyButton, `Copy Listed ${format.noun} (${listedItems.length})`);
    ui.formatSelect.value = settings.copyFormat;
    ui.titlesToggle.checked = settings.copyTitles;
    setControlDisabled(ui.titlesToggle, !format.titles);
    ui.copyRow.style.display = listedItems.length === 0 ? "none" : "flex";
    updateRailButtons();
  }
  function updateStatus(cardCount, subscribedCount, itemCount) {
    if (!ui.status) return;
    const hasItemButton = updateItemSubscribeButton();
    const inReview = updateReviewRow();
    hasList = !(IS_DETAILS_PAGE && cardCount === 0);
    const rimworld = pageAppId() === RIMWORLD_APP_ID || knownItems.some((item) => String(item.appid) === RIMWORLD_APP_ID);
    ui.activeProfileButton.hidden = !rimworld;
    ui.managerExportButton.hidden = !rimworld;
    setControlDisabled(ui.managerExportButton, !listedItems.some((item) => String(item.appid) === RIMWORLD_APP_ID));
    const display = hasList || hasItemButton || inReview ? "flex" : "none";
    if (ui.panel.style.display !== display) ui.panel.style.display = display;
    updateHeader();
    updateContent();
    let text2 = itemCount === 0 ? "no items found" : `${subscribedCount}/${itemCount} subscribed`;
    const rejectedCount = knownItems.filter(isRejected).length;
    if (rejectedCount > 0) text2 += `, ${rejectedCount} not interested`;
    const ruledCount = knownItems.filter(matchesHideRule).length;
    if (ruledCount > 0) text2 += `, ${ruledCount} hidden by rules`;
    if (collectedPages > 0) text2 += ` on ${collectedPages + 1} pages`;
    if (IS_USER_LIST && !mySubs?.fetchedAt) text2 += "; load Subscriptions first, Steam does not mark them here";
    if (isLoggedOut()) text2 += ", not logged into Steam";
    setText(ui.status, text2);
    const title = hasList ? text2 : "";
    if (ui.panel.title !== title) ui.panel.title = title;
    setText(ui.railFilterCount, `${subscribedCount}/${itemCount}`);
    updateRailButtons();
  }
  function updateHeader() {
    const isRail = settings.panelMode === "rail";
    const statusDisplay = hasList && !isRail ? "" : "none";
    if (ui.status.style.display !== statusDisplay) ui.status.style.display = statusDisplay;
    const collapseDisplay = hasList || isRail ? "" : "none";
    if (ui.collapseButton.style.display !== collapseDisplay) ui.collapseButton.style.display = collapseDisplay;
  }
  function updateContent() {
    const display = settings.panelMode !== "wide" || !hasList ? "none" : "flex";
    if (ui.content.style.display !== display) ui.content.style.display = display;
  }
  function updateItemSubscribeButton() {
    const steamButton = document.querySelector(ITEM_SUBSCRIBE_SELECTOR);
    const item = steamButton && detailsPageItem();
    for (const [control, shown] of [
      [ui.itemSubscribeButton, steamButton],
      [ui.itemCompareButton, item],
      [ui.itemPreviewButton, item],
      [ui.itemActions, item]
    ]) {
      const display = shown ? "" : "none";
      if (control.style.display !== display) control.style.display = display;
    }
    if (!steamButton) {
      updateItemReplacements("");
      updateItemCompatibility("");
      setText(ui.itemActiveStatus, "");
      return false;
    }
    const rimworldId = String(item?.appid) === RIMWORLD_APP_ID ? item.id : "";
    updateItemReplacements(rimworldId);
    updateItemCompatibility(rimworldId);
    setText(ui.itemActiveStatus, activeListStatus(rimworldId, steamButton.classList.contains("toggled")));
    const subscribed = steamButton.classList.contains("toggled");
    if (item) updateItemButtons(item, subscribed);
    const text2 = subscribed ? "Click to unsubscribe" : "Click to subscribe";
    const state = `${settings.panelMode}:${subscribed}`;
    if (ui.itemSubscribeButton.dataset.state !== state) {
      ui.itemSubscribeButton.dataset.state = state;
      if (settings.panelMode === "rail")
        ui.itemSubscribeButton.replaceChildren(icon(subscribed ? "subscribed" : "subscribe"));
      else ui.itemSubscribeButton.textContent = subscribed ? "✓ Subscribed" : "Subscribe";
      ui.itemSubscribeButton.style.background = subscribed ? "#5c7e10" : "#67c1f5";
      setControlLabel(ui.itemSubscribeButton, text2);
    }
    return true;
  }
  function updateItemButtons(item, subscribed) {
    for (const control of [ui.itemPreviewButton, ui.itemRejectButton, ui.itemNoteButton]) control.item = item;
    const rejected = notInterested.has(item.id);
    const noted = itemNotes.has(item.id);
    const picked = compareSelection.has(item.id);
    const state = [settings.panelMode, item.id, rejected, subscribed, noted, picked].join(":");
    if (ui.itemActions.dataset.state === state) return;
    ui.itemActions.dataset.state = state;
    const isRail = settings.panelMode === "rail";
    for (const control of ui.itemActions.children) control.classList.toggle("swh-review-button", !isRail);
    const draw = (control, iconName, text2, label) => {
      control.replaceChildren(isRail ? icon(iconName) : text2);
      setControlLabel(control, label);
    };
    draw(
      ui.itemCompareButton,
      "compareAdd",
      picked ? "In Comparison" : "Add to Comparison",
      picked ? "This item is already in the comparison" : "Add this item to the comparison"
    );
    setControlDisabled(ui.itemCompareButton, picked);
    draw(ui.itemPreviewButton, "eye", "Preview", "Preview this item here, without starting a review");
    draw(
      ui.itemRejectButton,
      rejected ? "unreject" : "reject",
      rejected ? "Undo Not Interested" : "Not Interested",
      rejected ? "Undo Not Interested" : "Not interested: hide this item from every list"
    );
    ui.itemRejectButton.classList.toggle("swh-undo", rejected);
    setControlDisabled(ui.itemRejectButton, subscribed && !rejected);
    draw(
      ui.itemNoteButton,
      "note",
      noted ? "Edit Note & Tags" : "Note & Tags",
      noted ? "Edit this item’s private note and tags" : "Add a private note or tags to this item"
    );
  }
  function updateCollectButtons() {
    if (!ui.collectButton) return;
    const text2 = collectButtonText();
    const disable = !canCollectPages();
    const forgetDisplay = canForgetCollected() ? "" : "none";
    setText(ui.collectButton, text2);
    setControlDisabled(ui.collectButton, disable);
    ui.forgetButton.style.display = forgetDisplay;
    ui.loadOnScroll.checked = settings.loadOnScroll;
    if (ui.railCollectButton) {
      setText(ui.railCollectButton, text2);
      setControlDisabled(ui.railCollectButton, disable);
      ui.railForgetButton.style.display = forgetDisplay;
      ui.railLoadOnScroll.checked = settings.loadOnScroll;
    }
    updateCollectedFooter(text2, disable, listedItems.length);
    updateRailButtons();
  }
  function updateButton() {
    setText(ui.button, settings.filterEnabled ? "Show All Items" : FILTER_MODES[settings.filterMode].button);
    ui.button.style.background = settings.filterEnabled ? "#5c7e10" : "#67c1f5";
    if (ui.modeSelect) ui.modeSelect.value = settings.filterMode;
    if (ui.seenSelect) ui.seenSelect.value = settings.seenMode;
    if (ui.seenClearButton) {
      setText(ui.seenClearButton, `Clear Seen (${seenIds.size})`);
      setControlDisabled(ui.seenClearButton, seenIds.size === 0);
    }
    updateRailButtons();
  }

  // src/filter-pass.js
  var DIM_OPACITY = "0.3";
  var collectKey = null;
  var pageItemSubscribed = false;
  function followItemPage() {
    const subscribed = Boolean(document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.classList.contains("toggled"));
    if (subscribed === pageItemSubscribed) return;
    pageItemSubscribed = subscribed;
    const item = detailsPageItem();
    if (!item) return;
    if (subscribed) addSubscriptions([item]);
    else removeSubscription(item.id);
  }
  function applyCardView(card, item) {
    const view2 = itemView(item);
    const display = view2 === "hide" ? "none" : "";
    const faded = settings.seenMode === "fade" && seenIds.has(item.id);
    const opacity = view2 === "dim" || faded ? DIM_OPACITY : "";
    if (card.style.display !== display) card.style.display = display;
    if (card.style.opacity !== opacity) card.style.opacity = opacity;
    updateNote(card, item);
    updateCardActions(card, item);
    watchSeen(card, item);
  }
  function applyFilter() {
    followItemPage();
    forgetOtherListing();
    const cards2 = IS_PAGED_LIST ? findPagedCards() : findCards();
    const appid = pageAppId();
    selectListingApp(appid);
    const known = /* @__PURE__ */ new Map();
    const cardsById2 = /* @__PURE__ */ new Map();
    for (const card of cards2) {
      const item = cardItem(card, appid);
      if (item.id) {
        known.set(item.id, item);
        cardsById2.set(item.id, card);
      }
      applyCardView(card, item);
    }
    for (const [id, snapshot] of collected) {
      const duplicate = known.has(id);
      const item = !snapshot.subscribed && isSavedSubscription(id) ? { ...snapshot, subscribed: true } : snapshot;
      const card = updateCollectedCard(item, duplicate);
      if (duplicate) continue;
      known.set(id, item);
      if (card) {
        cardsById2.set(id, card);
        applyCardView(card, item);
      }
    }
    const items = [...known.values()];
    setKnownItems(items, cardsById2);
    if (!subscribing) noticeSubscriptions(items.filter((item) => item.subscribed));
    updateKnownVersions(items);
    updateVersionSelects();
    if (settings.sortOrder !== "page") {
      items.sort(sortComparator(settings.sortOrder));
      sortCards(items, cardsById2);
    } else if (collected.size) {
      restoreCollectedOrder(collected.values());
    }
    if (IS_PAGED_LIST) mountCollectedView(cards2.at(-1));
    const subscribedCount = items.filter((item) => item.subscribed).length;
    setListedItems(items.filter((item) => itemView(item) === "show"));
    updateOpenButton();
    updateReviewButtons();
    updateSubscribeAllButton();
    updateCopyButton();
    updateCollectButtons();
    updateButton();
    updateStatus(cards2.length, subscribedCount, items.length);
    if (needsDetails()) loadMissingDetails();
    log(`processed ${items.length} items, ${subscribedCount} subscribed`);
    return { cards: cards2.length, subscribed: subscribedCount };
  }
  function forgetOtherListing() {
    const key = listingKey();
    if (key === collectKey) return;
    collectKey = key;
    allowDetailsRetry();
    forgetListingApp();
    resetCollected();
    clearCollectedView();
    abandonBulkSubscribe();
  }

  // src/collection-readiness.js
  var STEAM_WORKSHOP_DATABASE = "https://github.com/RimSort/Steam-Workshop-Database";
  var COMMUNITY_RULES_DATABASE = "https://github.com/RimSort/Community-Rules-Database";
  var text = (value) => typeof value === "string" ? value.trim() : "";
  var packageKey = (value) => text(value).toLowerCase();
  var entry = (record, key) => record && Object.hasOwn(record, key) ? record[key] : void 0;
  function parseDatabase(json, key) {
    const data = JSON.parse(json)?.[key];
    if (!isRecord(data)) throw new Error(`Invalid RimSort ${key} database`);
    return data;
  }
  var MOD_FIELDS = ["packageId", "packageid", "steamName", "name", "appid", "dependencies"];
  function trimDatabase(json) {
    const trimMod = (mod) => isRecord(mod) && Object.fromEntries(MOD_FIELDS.map((field) => [field, mod[field]]));
    const mods = Object.entries(parseDatabase(json, "database")).map(([id, mod]) => [id, trimMod(mod)]);
    return JSON.stringify({ database: Object.fromEntries(mods) });
  }
  var loadSteamWorkshopDatabase = publicDataset(
    "https://raw.githubusercontent.com/RimSort/Steam-Workshop-Database/main/steamDB.json",
    (json) => parseDatabase(json, "database"),
    trimDatabase
  );
  var loadCommunityRules = publicDataset(
    "https://raw.githubusercontent.com/RimSort/Community-Rules-Database/main/communityRules.json",
    (json) => parseDatabase(json, "rules")
  );
  function dependencyKind(id, target, url) {
    if (target?.appid === true || typeof url === "string" && /^https:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/.exec(url)?.[1] === id) {
      return "dlc";
    }
    if (isRecord(target) || typeof url === "string" && /^https:\/\/steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/\?id=(\d+)(?:[&#]|$)/.exec(
      url
    )?.[1] === id) {
      return "workshop";
    }
    return null;
  }
  function addRequirement(requirements, id, title, requiredBy) {
    let requirement = requirements.get(id);
    if (!requirement) requirements.set(id, requirement = { id, title: title || id, requiredBy: [] });
    requirement.requiredBy.push(requiredBy);
  }
  function collectConflicts(modsByPackage, rules) {
    const pairs = /* @__PURE__ */ new Map();
    for (const [id, rule] of Object.entries(rules ?? {})) {
      const source2 = packageKey(id);
      const targets = rule?.incompatibleWith;
      if (!modsByPackage.has(source2) || !isRecord(targets)) continue;
      for (const [targetId, rule2] of Object.entries(targets)) {
        const target = packageKey(targetId);
        if (target === source2 || !modsByPackage.has(target)) continue;
        const packages = source2 < target ? [source2, target] : [target, source2];
        const key = JSON.stringify(packages);
        let pair = pairs.get(key);
        if (!pair) {
          pair = { mods: packages.map((pkg) => modsByPackage.get(pkg)), notes: /* @__PURE__ */ new Set() };
          pairs.set(key, pair);
        }
        const note = text(rule2?.comment);
        if (note) pair.notes.add(note);
      }
    }
    return [...pairs.values()];
  }
  function analyzeCollectionReadiness(ids, { database, rules, titles } = {}) {
    const present = /* @__PURE__ */ new Set();
    for (const id of ids) if (isId(id)) present.add(id);
    const dlc = /* @__PURE__ */ new Map();
    const outside = /* @__PURE__ */ new Map();
    const modsByPackage = /* @__PURE__ */ new Map();
    const coverage = { items: present.size, noEntry: 0, noDependencies: 0, noPackage: 0, unknownDependencies: 0 };
    if (database) {
      for (const id of present) {
        const mod = entry(database, id);
        if (!isRecord(mod) || mod.appid === true) {
          ++coverage.noEntry;
          continue;
        }
        const item = { id, title: titles?.get(id) || text(mod.steamName) || text(mod.name) || id };
        const pkg = packageKey(mod.packageId) || packageKey(mod.packageid);
        if (!pkg) ++coverage.noPackage;
        else {
          let mods = modsByPackage.get(pkg);
          if (!mods) modsByPackage.set(pkg, mods = []);
          mods.push(item);
        }
        if (!isRecord(mod.dependencies)) {
          ++coverage.noDependencies;
          continue;
        }
        for (const [dependencyId, dependency] of Object.entries(mod.dependencies)) {
          if (dependencyId === RIMWORLD_APP_ID || dependencyId === id) continue;
          if (!isId(dependencyId) || !Array.isArray(dependency)) {
            ++coverage.unknownDependencies;
            continue;
          }
          const target = entry(database, dependencyId);
          const kind = dependencyKind(dependencyId, target, dependency[1]);
          const title = text(dependency[0]) || text(target?.steamName) || text(target?.name);
          if (kind === "dlc") addRequirement(dlc, dependencyId, title, item);
          else if (kind === "workshop") {
            if (!present.has(dependencyId)) addRequirement(outside, dependencyId, title, item);
          } else ++coverage.unknownDependencies;
        }
      }
    }
    return {
      dlc: [...dlc.values()],
      outside: [...outside.values()],
      conflicts: collectConflicts(modsByPackage, rules),
      coverage
    };
  }
  function dlcLink(id) {
    return isId(id) ? `https://store.steampowered.com/app/${id}` : "";
  }

  // src/active-profile-dialog.js
  var profileDialog = null;
  var profileText = null;
  var profileFile = null;
  var profileStatus = null;
  function summary(profile, matches) {
    if (!profile) return "No active mod list imported.";
    return `${profile.packageIds.length} package IDs; ${profile.workshopIds.length} explicit Workshop references. ${matches.size} unique package-ID ${matches.size === 1 ? "match" : "matches"} in the Steam Workshop database.`;
  }
  async function importProfile() {
    const text2 = profileText.value.trim() || await profileFile.files[0]?.text();
    if (!text2) {
      setText(
        profileStatus,
        "Nothing to import; the previous list was kept. Paste a list or choose a local file first."
      );
      return;
    }
    const parsed = parseActiveList(text2);
    if (parsed.packageIds.size === 0 && parsed.workshopIds.size === 0) {
      setText(profileStatus, "No package IDs or Workshop references found; the previous list was kept.");
      return;
    }
    const button = profileDialog.querySelector("#hide-subscribed-active-profile-import");
    button.disabled = true;
    setText(profileStatus, "Loading the Steam Workshop database for package-ID matching…");
    try {
      setActiveProfile({ at: Date.now(), packageIds: [...parsed.packageIds], workshopIds: [...parsed.workshopIds] });
      const matches = matchActivePackages(await loadSteamWorkshopDatabase());
      setText(profileStatus, summary(activeProfile, matches));
    } catch (error) {
      console.error("[HideSubscribed] loading the Steam Workshop database failed:", error);
      setText(
        profileStatus,
        "The list was imported, but package-ID lookup failed; explicit Workshop references are available."
      );
    } finally {
      button.disabled = false;
    }
  }
  function openActiveProfile() {
    profileText.value = "";
    profileFile.value = "";
    setText(profileStatus, summary(activeProfile, activePackageMatches));
    profileDialog.showModal();
    profileText.focus();
  }
  function createActiveProfileDialog() {
    profileDialog = makeDialog("active-profile", "Import Active List", "Close").dialog;
    const body = document.createElement("div");
    body.className = "swh-dialog-body";
    profileText = document.createElement("textarea");
    profileText.id = "hide-subscribed-active-profile-text";
    profileText.rows = 10;
    profileText.style.width = "100%";
    profileFile = document.createElement("input");
    profileFile.id = "hide-subscribed-active-profile-file";
    profileFile.type = "file";
    profileFile.addEventListener("change", async () => {
      try {
        profileText.value = await profileFile.files[0]?.text();
      } catch {
        setText(profileStatus, "Reading the selected file failed; the previous list was kept.");
      }
    });
    const controls = document.createElement("div");
    controls.className = "swh-dialog-row";
    controls.append(
      makeDialogButton("active-profile-import", "Import Active List", importProfile),
      makeDialogButton("active-profile-clear", "Clear Imported List", () => {
        setActiveProfile(null);
        matchActivePackages(null);
        profileText.value = "";
        profileFile.value = "";
        setText(profileStatus, summary(null, /* @__PURE__ */ new Set()));
      })
    );
    profileStatus = document.createElement("div");
    profileStatus.id = "hide-subscribed-active-profile-status";
    body.append(profileText, profileFile, controls, profileStatus);
    profileDialog.append(body);
    return profileDialog;
  }

  // src/sync-controls.js
  var syncStatus = null;
  var syncButton = null;
  function updateSync() {
    syncButton.hidden = !settings.syncEnabled;
    setText(syncStatus, settings.syncEnabled ? statusText() : "");
  }
  function statusText() {
    if (!readServer()) return "Nothing is synced yet: enter the folder on your server above.";
    const { syncedAt, error } = syncState();
    const last = syncedAt ? `Last synced ${new Date(syncedAt).toLocaleString()}.` : "";
    return error ? `The last sync failed: ${error}. ${last}` : last;
  }
  async function sync() {
    syncButton.disabled = true;
    setText(syncStatus, "Syncing...");
    await syncNow();
    syncButton.disabled = false;
  }
  function createSyncControls(saveServer2) {
    const heading = document.createElement("strong");
    heading.textContent = "Sync";
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = "hide-subscribed-sync";
    checkbox.checked = settings.syncEnabled;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked && !saveServer2()) checkbox.checked = false;
      saveSetting("syncEnabled", checkbox.checked);
      updateSync();
      if (checkbox.checked) void sync();
    });
    label.append(checkbox, " Sync with my other browsers through this folder");
    syncButton = makeDialogButton("sync-now", "Sync Now", () => saveServer2() && sync());
    const row = document.createElement("div");
    row.className = "swh-backup-row";
    row.append(label, syncButton);
    syncStatus = document.createElement("div");
    syncStatus.id = "hide-subscribed-sync-status";
    syncStatus.setAttribute("role", "status");
    const hint = document.createElement("div");
    hint.textContent = "Turn it on in every browser, with the same folder. Changes and deletions then reach the others when they open or return to a Workshop page; settings apply from the next page on. The panel, the backup choices and the subscribed list stay separate.";
    const section = document.createElement("div");
    section.id = "hide-subscribed-sync-section";
    section.append(heading, row, syncStatus, hint);
    return section;
  }

  // src/backup-dialog.js
  var backupDialog = null;
  var backupStatus = null;
  var reloadButton = null;
  var EXPLANATION = "A backup holds your settings, notes, hide rules, not-interested and seen items, tracked collections, subscription snapshots, What Changed baseline, imported mod list and unfinished review. Restoring adds it to what is stored here; where both have an entry, the backup’s is used. Your subscribed list is not included: load it from Steam.";
  function showStatus(text2, restored = false) {
    setText(backupStatus, text2);
    reloadButton.hidden = !restored;
    backupStatus.scrollIntoView({ block: "nearest" });
  }
  function saveBackup() {
    downloadBackup();
    showStatus("Backup saved to your downloads.");
  }
  function applyBackup(data) {
    const restored = restoreBackup(data);
    if (!restored) {
      showStatus("This is not a Steam Workshop Helper backup; nothing was changed.");
      return;
    }
    if (restored.length === 0) {
      showStatus("The backup holds nothing to restore; nothing was changed.");
      return;
    }
    const counts = restored.map(([label, count]) => `${label}: ${count}`).join(", ");
    showStatus(`Restored ${counts}. Reload open Workshop pages to use the restored settings.`, true);
  }
  function openBackup() {
    showStatus("");
    fillServerFields();
    updateAutoBackup();
    updateSync();
    backupDialog.showModal();
  }
  function createBackupDialog() {
    backupDialog = makeDialog("backup-dialog", "Back Up & Restore", "Close the backup").dialog;
    const body = document.createElement("div");
    body.className = "swh-dialog-body";
    const explanation = document.createElement("div");
    explanation.textContent = EXPLANATION;
    backupStatus = document.createElement("div");
    backupStatus.id = "hide-subscribed-backup-status";
    backupStatus.setAttribute("role", "status");
    body.append(explanation, backupStatus, createAutoBackupControls(applyBackup), createSyncControls(saveFields));
    const actions = document.createElement("div");
    actions.className = "swh-dialog-row";
    reloadButton = makeDialogButton("backup-reload", "Reload Page", () => location.reload());
    actions.append(
      makeDialogButton("backup-save", "Save Backup", saveBackup),
      makeDialogButton("backup-restore", "Restore Backup", async () => applyBackup(await pickJsonFile())),
      reloadButton
    );
    backupDialog.append(body, actions);
    return backupDialog;
  }

  // src/collection-readiness-view.js
  function report(box, text2) {
    const line = document.createElement("div");
    line.textContent = text2;
    box.append(line);
  }
  function source(label, url) {
    const link = bbLink(url);
    link.textContent = label;
    return link;
  }
  function readinessList(box, title, entries, empty, renderRow) {
    const heading = document.createElement("strong");
    heading.textContent = entries.length ? `${title} (${entries.length})` : title;
    box.append(heading);
    if (!entries.length) {
      report(box, empty);
      return;
    }
    const list = document.createElement("ul");
    for (const entry2 of entries) {
      const row = document.createElement("li");
      renderRow(row, entry2);
      list.append(row);
    }
    box.append(list);
  }
  function modLinks(row, mods) {
    mods.forEach((mod, i) => {
      if (i) row.append(", ");
      row.append(itemLink(mod.id, mod.title));
    });
  }
  function requirementRow(dlc) {
    return (row, { id, title, requiredBy }) => {
      row.append(dlc ? source(title, dlcLink(id)) : itemLink(id, title), " — required by ");
      modLinks(row, requiredBy);
    };
  }
  function conflictRow(row, { mods, notes }) {
    mods.forEach((editions, i) => {
      if (i) row.append(" × ");
      modLinks(row, editions);
      if (editions.length > 1) row.append(" (same package ID)");
    });
    if (notes.size) row.append(` — ${[...notes].join("; ")}`);
  }
  function renderCollectionReadiness(box, ids, { database, rules, titles, complete }) {
    const { dlc, outside, conflicts, coverage } = analyzeCollectionReadiness(ids, { database, rules, titles });
    box.replaceChildren();
    const sources = document.createElement("div");
    sources.append(
      "Sources: ",
      source("RimSort Steam Workshop Database", STEAM_WORKSHOP_DATABASE),
      " and ",
      source("RimSort Community Rules Database", COMMUNITY_RULES_DATABASE)
    );
    box.append(sources);
    if (!complete)
      report(
        box,
        "Steam could not provide the full collection. Only items listed on this page are included; nested items may be missing."
      );
    report(
      box,
      `Direct requirements and known conflicts only · ${coverage.items} items in scope. This does not verify DLC ownership or what is installed.`
    );
    if (!database)
      report(
        box,
        "The Steam Workshop Database could not be loaded; requirements and conflict matches could not be checked. Try again."
      );
    if (!rules)
      report(box, "The Community Rules Database could not be loaded; conflicts could not be checked. Try again.");
    if (database) {
      if (coverage.noEntry) report(box, `No Steam Workshop Database entry for ${coverage.noEntry} of these items.`);
      if (coverage.noDependencies)
        report(box, `No dependency information for ${coverage.noDependencies} of the matched items.`);
      if (coverage.unknownDependencies)
        report(box, `${coverage.unknownDependencies} recorded requirements could not be identified.`);
      if (coverage.noPackage)
        report(
          box,
          `No package IDs for ${coverage.noPackage} of the matched items; they could not be checked for conflicts.`
        );
      readinessList(
        box,
        "DLC requirements",
        dlc,
        "No direct DLC requirements found in the available data.",
        requirementRow(true)
      );
      readinessList(
        box,
        complete ? "Workshop dependencies outside the collection" : "Workshop dependencies not among the checked items",
        outside,
        "No direct Workshop dependencies outside the checked items found in the available data.",
        requirementRow(false)
      );
      if (rules)
        readinessList(
          box,
          "Known pairwise conflicts",
          conflicts,
          "No pairwise conflicts found in the available data.",
          conflictRow
        );
    }
    report(box, "The databases are incomplete. An empty conflict list is not a compatibility guarantee.");
  }

  // src/collection-tools.js
  var collectionDialog = null;
  var collectionBody = null;
  var STALE_DAYS = 365;
  function openCollection() {
    const missing = knownItems.filter((item) => !item.subscribed);
    const summary2 = document.createElement("div");
    summary2.textContent = `You have ${knownItems.length - missing.length} of ${knownItems.length} items in this collection.`;
    collectionBody.replaceChildren(
      summary2,
      ...resultSection("collection-size", "Compute Missing Size", (box) => setText(box, missingSizeText(missing))),
      ...resultSection("collection-health", "Check Health", renderHealth),
      ...readinessSection(),
      ...trackingSection()
    );
    collectionDialog.showModal();
  }
  function readinessSection() {
    const id = new URLSearchParams(location.search).get("id");
    if (!IS_DETAILS_PAGE || !/^[1-9]\d*$/.test(id ?? "") || pageAppId() !== RIMWORLD_APP_ID || document.querySelector(ITEM_SUBSCRIBE_SELECTOR) || !document.querySelector(".collectionChildren, .collectionItem:not(#RequiredItems *)"))
      return [];
    const box = document.createElement("div");
    box.id = "hide-subscribed-collection-readiness-results";
    box.setAttribute("aria-live", "polite");
    const check = makeDialogButton("collection-readiness", "Check Collection", async () => {
      check.disabled = true;
      setText(box, "Loading RimSort databases and collection items…");
      try {
        const [collection, steam, community] = await Promise.allSettled([
          fetchCollectionIds(id, { strict: true }),
          loadSteamWorkshopDatabase(),
          loadCommunityRules()
        ]);
        const complete = collection.status === "fulfilled";
        const ids = complete ? collection.value : Array.from(document.querySelectorAll(`.collectionItem ${ITEM_LINK_SELECTOR}`), itemId);
        renderCollectionReadiness(box, ids, {
          database: steam.status === "fulfilled" ? steam.value : null,
          rules: community.status === "fulfilled" ? community.value : null,
          titles: new Map(knownItems.map((item) => [item.id, item.title])),
          complete
        });
      } finally {
        check.disabled = false;
      }
    });
    return [check, box];
  }
  function resultSection(name, label, renderResult) {
    const box = document.createElement("div");
    const check = makeDialogButton(name, label, async () => {
      check.disabled = true;
      try {
        await fetchDetails(knownItems, (text2) => setText(box, text2));
        renderResult(box);
      } catch (error) {
        console.error(`[HideSubscribed] ${label} failed:`, error);
        setText(box, "Fetching the details failed; try again.");
      } finally {
        check.disabled = false;
      }
    });
    return [check, box];
  }
  function missingSizeText(missing) {
    const bytes = missing.reduce((sum, item) => sum + Number(itemDetails.get(item.id)?.file_size || 0), 0);
    const unknown = missing.filter((item) => !itemDetails.get(item.id)).length;
    return `The ${missing.length} items you do not have take about ${(bytes / 1e9).toFixed(2)} GB, an estimate; downloads may be compressed.` + (unknown > 0 ? ` ${unknown} of them are unavailable, so their size is unknown.` : "");
  }
  function collectionHealth(items) {
    const removed = [];
    const banned = [];
    const stale = [];
    const unanswered = [];
    const cutoff = Date.now() / 1e3 - STALE_DAYS * 86400;
    for (const { id, title } of items) {
      const d = itemDetails.get(id);
      if (!d) (goneIds.has(id) ? removed : unanswered).push({ id, title, note: "" });
      else if (d.banned === 1) banned.push({ id, title: d.title, note: d.ban_reason || "banned" });
      else if (d.time_updated < cutoff) {
        const updated = new Date(d.time_updated * 1e3).toLocaleDateString();
        stale.push({ id, title: d.title, note: `last updated ${updated}` });
      }
    }
    return { removed, banned, stale, unanswered };
  }
  function renderHealth(box) {
    const { removed, banned, stale, unanswered } = collectionHealth(knownItems);
    box.replaceChildren(
      ...[
        ["Removed from the Workshop", removed],
        ["Banned", banned],
        ["Not updated for over a year", stale],
        ["No details from Steam, check again", unanswered]
      ].filter(([, entries]) => entries.length > 0).map(([label, entries]) => healthList(label, entries))
    );
    if (!box.hasChildNodes()) setText(box, "Nothing removed, banned or untouched for over a year.");
  }
  function healthList(label, entries) {
    const section = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = `${label} (${entries.length})`;
    section.append(heading);
    for (const { id, title, note } of entries) {
      const link = itemLink(id, `${title || id}${note ? ` — ${note}` : ""}`);
      section.append(document.createElement("br"), link);
    }
    return section;
  }
  function trackingSection() {
    const id = new URLSearchParams(location.search).get("id");
    const list = document.createElement("div");
    const track = makeDialogButton("collection-track", "Track This Collection", () => {
      const title = document.querySelector(".workshopItemTitle")?.textContent.trim() || document.title.split("::")[0].trim() || `Collection ${id}`;
      trackCollection(
        id,
        title,
        knownItems.map((item) => item.id)
      );
      renderTracked(list);
    });
    renderTracked(list);
    return [track, list];
  }
  function renderTracked(list) {
    list.replaceChildren(
      ...Object.entries(trackedCollections).map(([id, collection]) => trackedRow(id, collection, list))
    );
  }
  function trackedRow(id, { title, ids, savedAt }, list) {
    const row = document.createElement("div");
    const label = document.createElement("span");
    label.textContent = `${title} (${ids.length} items, saved ${new Date(savedAt).toLocaleDateString()}) `;
    const refresh = makeDialogButton(null, "Refresh", async () => {
      refresh.disabled = true;
      try {
        trackCollection(id, title, await fetchCollectionIds(id));
        renderTracked(list);
      } catch (error) {
        console.error("[HideSubscribed] refreshing a tracked collection failed:", error);
        label.textContent = `${title}: refresh failed, kept the old list. `;
        refresh.disabled = false;
      }
    });
    const remove = makeDialogButton(null, "Remove", () => {
      untrackCollection(id);
      renderTracked(list);
    });
    row.append(label, refresh, remove);
    return row;
  }
  function createCollectionDialog() {
    collectionDialog = makeDialog("collection-tools", "Collection Tools", "Close the collection tools").dialog;
    collectionBody = document.createElement("div");
    collectionBody.className = "swh-dialog-body";
    collectionDialog.append(collectionBody);
    return collectionDialog;
  }

  // src/compare-dialog.js
  var compareDialog = null;
  var compareBody = null;
  var addAll = null;
  var clear = null;
  var draggedRow = null;
  function toolbar() {
    const row = document.createElement("div");
    row.className = "swh-dialog-row";
    addAll = makeDialogButton("compare-add-all", "Add All Listed", () => {
      addListedToCompare(listedItems);
      openCompare();
    });
    const managerExport = makeDialogButton("compare-manager-export", "Export to Mod Manager", () => {
      void openManagerExport(comparedItems());
    });
    clear = makeDialogButton("compare-clear", "Clear", () => {
      clearCompare();
      renderCompare();
    });
    row.append(addAll, managerExport, clear);
    return row;
  }
  function renderCompare(progress2 = "") {
    if (draggedRow) return;
    setControlDisabled(addAll, listedItems.length === 0);
    setControlDisabled(clear, compareSelection.size === 0);
    const focusKey = compareBody.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const table = document.createElement("table");
    table.className = "swh-compare-table";
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    headRow.append(...Object.keys(COMPARE_COLUMNS).map(columnHeader));
    head.append(headRow);
    const rows = document.createElement("tbody");
    rows.append(...comparedItems().map(itemRow));
    rows.addEventListener("dragover", dragOver);
    rows.addEventListener("dragenter", dragOver);
    rows.addEventListener("drop", (event) => event.preventDefault());
    table.append(head, rows);
    compareBody.replaceChildren(table, progress2);
    if (focusKey) compareBody.querySelector(`[data-key="${focusKey}"]`)?.focus();
  }
  function addDetailsItemToCompare() {
    const item = detailsPageItem();
    if (item && !compareSelection.has(item.id)) {
      compareSelection.set(item.id, item);
      openCompare();
    }
    return item;
  }
  function columnHeader(column) {
    const { label } = COMPARE_COLUMNS[column];
    const cell = document.createElement("th");
    cell.scope = "col";
    const sort = document.createElement("button");
    sort.type = "button";
    sort.dataset.key = `sort-${column}`;
    sort.textContent = label;
    sort.title = "Sort by this; click again to reverse, once more for your own order";
    if (compareSort?.column === column) {
      cell.setAttribute("aria-sort", compareSort.descending ? "descending" : "ascending");
      sort.textContent += compareSort.descending ? " ▼" : " ▲";
    }
    sort.addEventListener("click", () => {
      changeCompareSort(column);
      renderCompare();
    });
    cell.append(sort);
    return cell;
  }
  function itemRow(item) {
    const row = document.createElement("tr");
    const title = compareValue("title", item);
    const link = bbLink(ITEM_URL_PREFIX + item.id);
    link.textContent = title;
    const remove = makeDialogButton("", "✕", () => {
      toggleCompare(item);
      renderCompare();
    });
    setControlLabel(remove, `Remove ${title} from the comparison`);
    const name = document.createElement("div");
    name.append(moveHandle(row, item, title), link, remove);
    const nameCell = document.createElement("th");
    nameCell.scope = "row";
    nameCell.append(name);
    row.append(nameCell);
    for (const [column, { format }] of Object.entries(COMPARE_COLUMNS)) {
      if (column === "title") continue;
      const value = compareValue(column, item);
      const cell = document.createElement("td");
      cell.textContent = value === null ? "?" : format(value);
      row.append(cell);
    }
    return row;
  }
  function moveHandle(row, item, title) {
    const handle = document.createElement("span");
    handle.className = "swh-compare-handle";
    handle.setAttribute("role", "button");
    handle.tabIndex = 0;
    handle.draggable = true;
    handle.dataset.key = `move-${item.id}`;
    handle.append(icon("grip"));
    setControlLabel(handle, `Move ${title}: drag it, or press the up and down arrow keys`);
    handle.addEventListener("keydown", (event) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      moveCompared(item.id, row.sectionRowIndex + step);
      renderCompare();
    });
    handle.addEventListener("dragstart", (event) => {
      draggedRow = row;
      row.classList.add("swh-dragged");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", title);
      event.dataTransfer.setDragImage(row, 0, 0);
    });
    handle.addEventListener("dragend", (event) => {
      draggedRow = null;
      if (event.dataTransfer.dropEffect !== "none") moveCompared(item.id, row.sectionRowIndex);
      renderCompare();
    });
    return handle;
  }
  function dragOver(event) {
    if (!draggedRow) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const row = event.target.closest("tr");
    if (!row || row === draggedRow) return;
    const { top, height } = row.getBoundingClientRect();
    if (event.clientY > top + height / 2) row.after(draggedRow);
    else row.before(draggedRow);
  }
  async function openCompare() {
    renderCompare();
    compareDialog.showModal();
    try {
      await fetchDetails([...compareSelection.values()], renderCompare);
    } catch (error) {
      console.error("[HideSubscribed] fetching comparison details failed:", error);
    }
    renderCompare();
  }
  function createCompareDialog() {
    compareDialog = makeDialog("compare-items", "Compare Items", "Close the comparison").dialog;
    compareBody = document.createElement("div");
    compareBody.className = "swh-dialog-body";
    compareDialog.append(toolbar(), compareBody);
    return compareDialog;
  }

  // src/list-actions.js
  function changeCollectCount(value) {
    const count = Math.round(Number(value));
    if (isCollectCount(count)) saveSetting("collectCount", count);
    if (ui.collectCountInput) ui.collectCountInput.value = settings.collectCount;
    if (ui.railCollectInput) ui.railCollectInput.value = settings.collectCount;
    updateCollectButtons();
  }
  function openListedItems() {
    if (listedItems.length === 0) return;
    for (const { id } of listedItems) window.open(ITEM_URL_PREFIX + id, "_blank");
  }
  async function copyListedItems() {
    if (listedItems.length === 0) return;
    const format = COPY_FORMATS[settings.copyFormat];
    const skipped = format.skips ? listedItems.filter(format.skips).length : 0;
    const count = listedItems.length - skipped;
    try {
      if (format.details) {
        ui.copyButton.disabled = true;
        ui.copyButton.textContent = "Fetching Details…";
        updateRailButtons();
        await fetchDetails(listedItems, (text2) => {
          ui.copyButton.textContent = text2;
          updateRailButtons();
        });
      }
      await navigator.clipboard.writeText(format.text(listedItems, settings.copyTitles));
      ui.copyButton.textContent = `Copied ${count} ${format.noun}` + (skipped ? `, ${skipped} Skipped` : "");
      updateRailButtons();
    } catch (error) {
      console.error("[HideSubscribed] copying to the clipboard failed:", error);
      ui.copyButton.textContent = "Copy Failed";
      updateRailButtons();
    } finally {
      ui.copyButton.disabled = false;
      updateRailButtons();
    }
    setTimeout(updateCopyButton, skipped ? 4e3 : 1500);
  }

  // src/not-interested-dialog.js
  var notInterestedDialog = null;
  var notInterestedList = null;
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
  function createNotInterestedDialog() {
    notInterestedDialog = makeDialog("not-interested-list", "Not Interested", "Close the list").dialog;
    notInterestedList = document.createElement("div");
    notInterestedList.className = "swh-dialog-body";
    notInterestedDialog.append(notInterestedList);
    return notInterestedDialog;
  }

  // src/panel-position.js
  var DRAG_THRESHOLD = 4;
  var POSITION_SETTING = IS_DETAILS_PAGE ? "detailsPanelPosition" : "panelPosition";
  function viewport() {
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    return { width, height };
  }
  function nearestEdges({ left, top, width, height }, view2) {
    const right = view2.width - left - width;
    const bottom = view2.height - top - height;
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
  function placePanel(panel, { side, x, edge, y }) {
    const view2 = viewport();
    const distanceX = `${visibleDistance(x, panel.offsetWidth, view2.width)}px`;
    const distanceY = `${visibleDistance(y, panel.offsetHeight, view2.height)}px`;
    panel.style.left = side === "left" ? distanceX : "auto";
    panel.style.right = side === "right" ? distanceX : "auto";
    panel.style.top = edge === "top" ? distanceY : "auto";
    panel.style.bottom = edge === "bottom" ? distanceY : "auto";
  }
  function makeMovable(panel, handle, moveButton, onDragStart) {
    let position = settings[POSITION_SETTING];
    let start = null;
    let dragged = false;
    handle.style.touchAction = "none";
    handle.style.userSelect = "none";
    handle.style.cursor = "move";
    handle.addEventListener("pointerdown", (event) => {
      const control = event.target.closest("button");
      if (event.button !== 0 || !event.isPrimary || control && control !== moveButton) return;
      dragged = false;
      start = { pointerX: event.clientX, pointerY: event.clientY, rect: panel.getBoundingClientRect() };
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
      placePanel(panel, position);
    });
    const finish = (event) => {
      if (!start || !event.isPrimary) return;
      start = null;
      if (dragged) saveSetting(POSITION_SETTING, position);
    };
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    moveButton.addEventListener("click", (event) => {
      if (dragged && event.detail > 0) return;
      position = bottomCorner(position.side === "left" ? "right" : "left");
      saveSetting(POSITION_SETTING, position);
      placePanel(panel, position);
    });
    const place = () => placePanel(panel, position);
    window.addEventListener("resize", place);
    new ResizeObserver(place).observe(panel);
    place();
  }

  // src/paste-list.js
  var pasteDialog = null;
  var pasteText = null;
  var pasteCollection = null;
  var pasteSkip = null;
  var pasteSkipNote = null;
  var pasteStatus = null;
  function openPasteList() {
    setText(pasteStatus, "");
    setText(pasteSkipNote, mySubs?.fetchedAt ? "" : " (only those known so far: load them in Subscriptions first)");
    pasteDialog.showModal();
    pasteText.focus();
  }
  function findItemIds(text2) {
    return [...new Set([...text2.matchAll(/\d{5,}/g)].map(([id]) => id))];
  }
  async function startPastedReview() {
    const raw = pasteText.value.trim();
    if (!raw) return;
    let ids;
    if (pasteCollection.checked) {
      const [collectionId] = findItemIds(raw);
      if (!collectionId) {
        setText(pasteStatus, "No collection ID found.");
        return;
      }
      setText(pasteStatus, "Loading the collection…");
      try {
        ids = await fetchCollectionIds(collectionId);
      } catch (error) {
        console.error("[HideSubscribed] loading a pasted collection failed:", error);
        setText(pasteStatus, "Loading the collection failed; try again.");
        return;
      }
    } else {
      ids = findItemIds(raw);
    }
    if (ids.length === 0) {
      setText(pasteStatus, "No item IDs found.");
      return;
    }
    const wanted = pasteSkip.checked ? ids.filter((id) => !isKnownSubscribed(id)) : ids;
    if (wanted.length === 0) {
      setText(pasteStatus, `You are already subscribed to ${ids.length === 1 ? "it" : `all ${ids.length} items`}.`);
      return;
    }
    pasteDialog.close();
    startReview(wanted.map((id) => ({ id, title: "" })));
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
    const skipLabel = document.createElement("label");
    pasteSkip = document.createElement("input");
    pasteSkip.type = "checkbox";
    pasteSkip.checked = settings.pasteSkipSubscribed;
    pasteSkip.addEventListener("change", () => saveSetting("pasteSkipSubscribed", pasteSkip.checked));
    pasteSkipNote = document.createElement("span");
    skipLabel.append(pasteSkip, " Skip items you are subscribed to", pasteSkipNote);
    pasteStatus = document.createElement("div");
    const start = makeDialogButton("paste-start", "Start Review", startPastedReview);
    body.append(pasteText, collectionLabel, skipLabel, start, pasteStatus);
    pasteDialog.append(body);
    return pasteDialog;
  }

  // src/subscription-loader.js
  var LIST_URL = "https://steamcommunity.com/my/myworkshopfiles/?browsefilter=mysubscriptions&numperpage=30";
  function hasMorePages(pagingText) {
    const numbers = (pagingText.match(/\d+(?:[.,\s]\d{3}(?!\d))*/g) ?? []).map((number) => Number(number.replace(/\D/g, ""))).sort((a, b) => b - a);
    return numbers.length === 3 ? numbers[0] > numbers[1] : null;
  }
  async function collectPages2(readPage) {
    const items = /* @__PURE__ */ new Map();
    let more = null;
    for (let page = 1; more !== false; page++) {
      const read = await readPage(page);
      const known = items.size;
      for (const item of read.items) items.set(item.id, item);
      if (items.size === known) {
        if (page === 1) throw new Error("Steam listed no subscribed items.");
        if (more)
          throw new Error(`Steam listed no items on page ${page}, but there should be more. Try again later.`);
        break;
      }
      more = read.more;
    }
    return [...items.values()];
  }
  function subscriptionItem(row) {
    const id = row.id.replace("Subscription", "");
    const handler = row.querySelector('[onclick*="UnsubscribeItem"]')?.getAttribute("onclick") ?? "";
    return {
      id,
      title: row.querySelector(".workshopItemTitle")?.textContent.trim() || id,
      appid: /UnsubscribeItem\(\s*['"]?\d+['"]?\s*,\s*['"]?(\d+)/.exec(handler)?.[1] ?? ""
    };
  }
  async function readSubscriptionsPage(page) {
    const response = await fetch(`${LIST_URL}&p=${page}`, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
    if (response.url && new URL(response.url).pathname.startsWith("/login"))
      throw new Error("Log into Steam in this browser first.");
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    return {
      items: [...doc.querySelectorAll('.workshopItemSubscription[id^="Subscription"]')].map(subscriptionItem),
      more: hasMorePages(doc.querySelector(".workshopBrowsePagingInfo")?.textContent ?? "")
    };
  }
  async function addMissingApps(items, report2) {
    const incomplete = items.filter((item) => !item.appid);
    try {
      await fetchSummaries(incomplete, report2);
    } catch (error) {
      console.error("[HideSubscribed] loading the apps of subscriptions failed:", error);
    }
    for (const item of incomplete) item.appid = String(itemSummaries.get(item.id)?.consumer_app_id ?? "");
  }
  async function loadMySubscriptions(report2) {
    const items = await collectPages2((page) => {
      report2(`Loading subscribed items, page ${page}…`);
      return readSubscriptionsPage(page);
    });
    await addMissingApps(items, report2);
    return items;
  }

  // src/subscriptions.js
  var subsDialog = null;
  var subsBody = null;
  var NOT_LOADED = "Load your subscriptions from Steam first.";
  var NO_SESSION = "Steam session not found; reload the page.";
  function renderSubscriptions(status = "") {
    if (!subsDialog.open) return;
    const statusText2 = document.createElement("div");
    const report2 = (text2) => setText(statusText2, text2);
    report2(status);
    subsBody.replaceChildren(
      ...loadSection(report2),
      statusText2,
      ...lastBulk?.items.length > 0 ? [undoSection(report2)] : [],
      ...updatesSection(report2),
      ...vanishedSection(report2),
      ...replacementsSection(report2),
      ...cleanupSection(report2),
      ...snapshotsSection(report2),
      ...mySubs ? listSection() : []
    );
  }
  function loadSection(report2) {
    const summary2 = document.createElement("div");
    const loaded = Boolean(mySubs?.fetchedAt);
    summary2.textContent = loaded ? `${mySubs.items.length} subscribed items, loaded ${new Date(mySubs.fetchedAt).toLocaleString()} and kept up to date since.` : `Your subscribed items have not been loaded yet; ${mySubs?.items.length ?? 0} are known so far.`;
    const refresh = makeDialogButton("subs-refresh", loaded ? "Reload From Steam" : "Load From Steam", async () => {
      refresh.disabled = true;
      try {
        const before = savedIds;
        replaceSubscriptions(await loadMySubscriptions(report2), before);
        renderSubscriptions();
      } catch (error) {
        console.error("[HideSubscribed] loading subscriptions failed:", error);
        report2(error.message.includes("Log into") ? error.message : `Loading failed: ${error.message}`);
        refresh.disabled = false;
      }
    });
    return [summary2, refresh];
  }
  function undoSection(report2) {
    const section = document.createElement("div");
    const label = document.createElement("span");
    label.textContent = `Last bulk subscribe: ${lastBulk.items.length} items at ${new Date(lastBulk.at).toLocaleString()}. `;
    const undo = makeDialogButton("subs-undo-bulk", "Undo Bulk Subscribe", async () => {
      const sessionid = steamSessionId();
      if (!sessionid) {
        report2(NO_SESSION);
        return;
      }
      undo.disabled = true;
      const bulk = lastBulk;
      const { items } = bulk;
      const result = await changeInBulk(items, (item) => requestUnsubscribe(item, sessionid), {
        onProgress: (position) => report2(`Unsubscribing ${position}/${items.length}…`),
        onChanged: forgetSubscription
      });
      const rest = [...result.failed, ...result.left];
      saveUndoRest(bulk, rest);
      renderSubscriptions(bulkSummary("Undone", result) + (rest.length > 0 ? " Undo again to retry." : ""));
    });
    section.append(label, undo);
    return section;
  }
  function checkSection(name, label, failure, report2, listFindings) {
    const box = document.createElement("div");
    const check = makeDialogButton(name, label, async () => {
      if (!mySubs?.fetchedAt) {
        report2(NOT_LOADED);
        return;
      }
      check.disabled = true;
      box.replaceChildren();
      try {
        await fetchSummaries(mySubs.items, report2);
        listFindings(box);
      } catch (error) {
        console.error(`[HideSubscribed] ${label} failed:`, error);
        report2(failure);
      } finally {
        check.disabled = false;
      }
    });
    return [check, box];
  }
  function updatesSection(report2) {
    const failure = "Checking for updates failed; try again.";
    return checkSection("subs-check-updates", "What Changed?", failure, report2, (box) => {
      const available = availableSubscriptions();
      const updated = checkForUpdates(available);
      if (!updated) {
        report2(`Baseline saved for ${available.length} items; check again after mods update.`);
        return;
      }
      if (updated.length === 0) {
        report2("No updates since the last check.");
        return;
      }
      report2(`${updated.length} items updated since the last check.`);
      const markSeen2 = makeDialogButton("subs-mark-seen", "Mark All Seen", () => {
        markVersionsSeen(available);
        box.replaceChildren();
        report2("All current versions marked as seen.");
      });
      box.append(makeItemList(updated, updatedRow).box, markSeen2);
    });
  }
  function updatedRow(item) {
    const { title, time_updated: updated } = itemSummaries.get(item.id);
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
    const text2 = `${title || item.title} — updated ${new Date(updated * 1e3).toLocaleDateString()}`;
    return listRow(itemLink(item.id, text2), logButton, logBox);
  }
  function vanishedSection(report2) {
    const failure = "Checking for vanished mods failed; try again.";
    return checkSection("subs-find-vanished", "Find Vanished Mods", failure, report2, (box) => {
      const { gone, unanswered } = vanishedSubscriptions();
      const rest = unanswered.length > 0 ? ` Steam gave no details for ${unanswered.length} more; try again.` : "";
      if (gone.length === 0) {
        report2(rest ? `No vanished items found.${rest}` : "Every subscribed item is still on the Workshop.");
        return;
      }
      report2(`${gone.length} subscribed items are gone from the Workshop.${rest}`);
      box.append(makeItemList(gone, vanishedRow).box);
    });
  }
  function replacementsSection(report2) {
    const box = document.createElement("div");
    box.className = "swh-replacement";
    const check = makeDialogButton("subs-find-replacements", "Find Replacements", async () => {
      if (!mySubs?.fetchedAt) {
        report2(NOT_LOADED);
        return;
      }
      check.disabled = true;
      box.replaceChildren();
      report2("Loading the RimWorld replacement database…");
      try {
        const index = await loadReplacements();
        if (!box.isConnected) return;
        const matches = mySubs.items.filter(
          (item) => index.has(item.id) && (!item.appid || String(item.appid) === RIMWORLD_APP_ID)
        );
        if (matches.length === 0) {
          report2("No known replacements for your RimWorld subscriptions.");
          return;
        }
        report2(
          `${matches.length} RimWorld ${matches.length === 1 ? "subscription has" : "subscriptions have"} known replacements.`
        );
        box.append(
          replacementSourceLink(),
          makeItemList(matches, (item) => replacementRow(item, index.get(item.id), report2)).box
        );
      } catch (error) {
        console.error("[HideSubscribed] loading replacements failed:", error);
        report2("Loading the replacement database failed; try again.");
      } finally {
        check.disabled = false;
      }
    });
    return [check, box];
  }
  function cleanupSection(report2) {
    const failure = "Fetching the update times failed; try again.";
    const [start, box] = checkSection("subs-cleanup", "Clean Up One by One", failure, report2, () => {
      if (!subsDialog.open) return;
      const items = cleanupItems(pageAppId());
      if (items.length === 0) {
        report2("None of your subscriptions belong to the game of this page.");
        return;
      }
      subsDialog.close();
      startReview(items);
    });
    start.title = "Review your subscriptions to the game of this page, least recently updated first: keep or unsubscribe from each";
    return [start, box];
  }
  var confirmedReplacements = /* @__PURE__ */ new Set();
  async function replaceSubscription(item, replacement) {
    const sessionid = steamSessionId();
    const { id } = replacement;
    if (!confirmedReplacements.has(id) || !isKnownSubscribed(id)) {
      await requestSubscribe(replacement, sessionid);
      confirmedReplacements.add(id);
      markItemSubscribed(replacement);
      addSubscriptions([replacement]);
    }
    await requestUnsubscribe({ ...item, appid: RIMWORLD_APP_ID }, sessionid);
    forgetSubscription(item);
  }
  function replacementRow(item, matches, report2) {
    const row = document.createElement("div");
    const title = item.title || item.id;
    const buttons = [];
    const makeReplaceButton = (match) => {
      const replacement = { id: match.id, title: match.title || match.id, appid: RIMWORLD_APP_ID };
      const button = makeDialogButton(null, "Replace", async () => {
        for (const other of buttons) other.disabled = true;
        report2(`Replacing “${title}”…`);
        try {
          await replaceSubscription(item, replacement);
          const newLink = itemLink(replacement.id, replacement.title);
          row.replaceChildren(itemLink(item.id, title), " — replaced by ", newLink, " ✓");
          report2(`Replaced “${title}” by “${replacement.title}”.`);
        } catch (error) {
          console.error(`[HideSubscribed] replacing ${item.id} by ${replacement.id} failed:`, error);
          report2(
            confirmedReplacements.has(replacement.id) ? `Subscribed to “${replacement.title}”, but unsubscribing from “${title}” failed: ${error.message}.` : `Subscribing to “${replacement.title}” failed, so “${title}” stays: ${error.message}.`
          );
          button.textContent = "Failed, Retry";
          for (const other of buttons) other.disabled = false;
        }
      });
      button.title = "Subscribe to this mod, then unsubscribe from the old one. Its required items are not subscribed to";
      buttons.push(button);
      return button;
    };
    row.append(itemLink(item.id, title), replacementLinks(matches, makeReplaceButton));
    return row;
  }
  function vanishedRow(item) {
    const label = document.createElement("span");
    label.textContent = `${item.title} (${item.id}) — removed or hidden `;
    return subscribedRow(item, label, `${item.title} — Unsubscribed ✓`);
  }
  function snapshotsSection(report2) {
    const box = document.createElement("div");
    const nameInput = document.createElement("input");
    nameInput.id = "hide-subscribed-snapshot-name";
    nameInput.placeholder = "Snapshot name…";
    const save = makeDialogButton("subs-save-snapshot", "Save Snapshot", () => {
      if (!mySubs?.fetchedAt) {
        report2(NOT_LOADED);
        return;
      }
      const name = nameInput.value.trim() || freeSnapshotName();
      saveSnapshot(name);
      renderSubscriptions(`Saved “${name}” with ${mySubs.items.length} items.`);
    });
    box.append(...Object.entries(readSnapshots()).map(([name, snapshot]) => snapshotRow(name, snapshot, report2)));
    return [nameInput, save, box];
  }
  function snapshotRow(name, snapshot, report2) {
    const label = document.createElement("span");
    label.textContent = `${name}: ${snapshot.items.length} items, ${new Date(snapshot.at).toLocaleDateString()} `;
    const compareBox = document.createElement("div");
    const compare = makeDialogButton(null, "Compare", () => {
      if (!mySubs?.fetchedAt) {
        report2(NOT_LOADED);
        return;
      }
      const { added, missing } = compareWithSnapshot(snapshot);
      const titles = (items) => items.map((item) => item.title).join(", ");
      compareBox.textContent = `Since “${name}”: ${added.length} new, ${missing.length} gone.
` + (added.length > 0 ? `New: ${titles(added)}
` : "") + (missing.length > 0 ? `Gone: ${titles(missing)}` : "");
    });
    const restore = makeDialogButton(null, "Restore Missing", () => restoreSnapshot(snapshot, restore, report2));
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
      deleteSnapshot(name);
      renderSubscriptions(`Deleted “${name}”.`);
    });
    return listRow(label, compare, restore, exportButton, remove, compareBox);
  }
  async function restoreSnapshot(snapshot, button, report2) {
    if (!mySubs?.fetchedAt) {
      report2(NOT_LOADED);
      return;
    }
    const sessionid = steamSessionId();
    if (!sessionid) {
      report2(NO_SESSION);
      return;
    }
    const { missing } = compareWithSnapshot(snapshot);
    if (missing.length === 0) {
      report2("Nothing to restore; the snapshot is fully subscribed.");
      return;
    }
    button.disabled = true;
    const result = await changeInBulk(missing, (item) => requestSubscribe(item, sessionid), {
      onProgress: (position) => report2(`Restoring ${position}/${missing.length}…`),
      onChanged: () => {
      }
    });
    addSubscriptions(result.changed);
    renderSubscriptions(bulkSummary("Restored", result));
  }
  function listSection() {
    const filter = document.createElement("input");
    filter.id = "hide-subscribed-subs-filter";
    filter.placeholder = "Filter by title…";
    const list = makeItemList(
      mySubs.items,
      (item) => subscribedRow(item, itemLink(item.id, item.title), "Unsubscribed ✓")
    );
    filter.addEventListener("input", () => list.show(filter.value));
    return [filter, list.box];
  }
  function subscribedRow(item, label, doneText) {
    const unsubscribe = makeDialogButton(null, "Unsubscribe", async () => {
      unsubscribe.disabled = true;
      try {
        await requestUnsubscribe(item, steamSessionId());
        forgetSubscription(item);
        row.replaceChildren(doneText);
      } catch (error) {
        console.error(`[HideSubscribed] unsubscribing from ${item.id} failed:`, error);
        unsubscribe.disabled = false;
        unsubscribe.textContent = "Failed, Retry";
      }
    });
    const row = listRow(label, unsubscribe);
    return row;
  }
  function listRow(...parts) {
    const row = document.createElement("div");
    row.className = "swh-list-row";
    row.append(...parts);
    return row;
  }
  function openSubscriptions() {
    subsDialog.showModal();
    renderSubscriptions();
  }
  function createSubscriptionsDialog() {
    subsDialog = makeDialog("subscriptions-list", "My Subscriptions", "Close subscriptions").dialog;
    subsBody = document.createElement("div");
    subsBody.className = "swh-dialog-body";
    subsDialog.append(subsBody);
    subsDialog.addEventListener("close", () => {
      if (!subsDialog.open) subsBody.replaceChildren();
    });
    return subsDialog;
  }

  // src/rail.js
  var configPopover = null;
  var configAnchor = null;
  var configKind = null;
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
  function isInConfig(node) {
    return Boolean(configPopover?.contains(node));
  }
  function closeConfig() {
    configPopover?.remove();
    configPopover = null;
    configAnchor?.setAttribute("aria-expanded", "false");
    configAnchor = null;
    configKind = null;
    ui.railDetailsStatus = null;
    ui.railVersionSelect = null;
    ui.railCollectButton = null;
    ui.railCollectInput = null;
    ui.railForgetButton = null;
    ui.railLoadOnScroll = null;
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
    const text2 = document.createElement("span");
    text2.textContent = label;
    row.append(text2, control);
    return row;
  }
  function filterOptions() {
    return [
      configRow(
        "Subscribed items",
        configSelect(FILTER_MODES, settings.filterMode, (value) => {
          saveSetting("filterMode", value);
          updateButton();
          applyFilter();
        })
      ),
      configRow("Seen items", configSelect(SEEN_MODES, settings.seenMode, changeSeenMode))
    ];
  }
  function copyOptions() {
    const titles = document.createElement("input");
    titles.type = "checkbox";
    titles.checked = settings.copyTitles;
    titles.disabled = !COPY_FORMATS[settings.copyFormat].titles;
    titles.addEventListener("change", () => {
      saveSetting("copyTitles", titles.checked);
      updateRailButtons();
    });
    return [
      configRow(
        "Format",
        configSelect(COPY_FORMATS, settings.copyFormat, (value) => {
          saveSetting("copyFormat", value);
          titles.disabled = !COPY_FORMATS[settings.copyFormat].titles;
          updateCopyButton();
        })
      ),
      configRow("Include titles", titles)
    ];
  }
  function viewOptions() {
    ui.railVersionSelect = configSelect({}, "", changeVersion);
    updateVersionSelects();
    const railCardInfo = document.createElement("input");
    railCardInfo.type = "checkbox";
    railCardInfo.checked = settings.cardInfo;
    railCardInfo.addEventListener("change", () => changeCardInfo(railCardInfo.checked));
    ui.railDetailsStatus = document.createElement("div");
    ui.railDetailsStatus.className = "swh-config-status";
    ui.railDetailsStatus.textContent = ui.detailsStatus.textContent;
    return [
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
      configRow("Game version", ui.railVersionSelect),
      configRow("Other versions", configSelect(VERSION_MODES, settings.versionMode, changeVersionMode)),
      configRow("Info on cards", railCardInfo),
      ui.railDetailsStatus
    ];
  }
  function pagesOptions() {
    ui.railCollectInput = document.createElement("input");
    ui.railCollectInput.type = "number";
    ui.railCollectInput.min = "1";
    ui.railCollectInput.max = "50";
    ui.railCollectInput.value = settings.collectCount;
    ui.railCollectInput.addEventListener("change", () => changeCollectCount(ui.railCollectInput.value));
    ui.railCollectButton = document.createElement("button");
    ui.railCollectButton.type = "button";
    ui.railCollectButton.className = "swh-config-action";
    ui.railCollectButton.textContent = ui.collectButton.textContent;
    ui.railCollectButton.disabled = !canCollectPages();
    ui.railCollectButton.addEventListener("click", collectPages);
    ui.railForgetButton = document.createElement("button");
    ui.railForgetButton.type = "button";
    ui.railForgetButton.className = "swh-config-action";
    ui.railForgetButton.textContent = "Forget collected pages";
    ui.railForgetButton.style.display = canForgetCollected() ? "" : "none";
    ui.railForgetButton.addEventListener("click", forgetCollected);
    ui.railLoadOnScroll = document.createElement("input");
    ui.railLoadOnScroll.type = "checkbox";
    ui.railLoadOnScroll.checked = settings.loadOnScroll;
    ui.railLoadOnScroll.addEventListener("change", () => changeLoadOnScroll(ui.railLoadOnScroll.checked));
    return [
      configRow("Pages per run", ui.railCollectInput),
      configRow("Load on scroll", ui.railLoadOnScroll),
      ui.railCollectButton,
      ui.railForgetButton
    ];
  }
  var CONFIGS = {
    filter: { heading: "Filter options", options: filterOptions },
    copy: { heading: "Copy options", options: copyOptions },
    view: { heading: "Sort and filter by details", options: viewOptions },
    pages: { heading: "Collect following pages", options: pagesOptions }
  };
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
    title.textContent = CONFIGS[kind].heading;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "swh-config-close";
    close.textContent = "×";
    setControlLabel(close, "Close options");
    close.addEventListener("click", closeConfig);
    heading.append(title, close);
    configPopover.append(heading, ...CONFIGS[kind].options());
    document.body.append(configPopover);
    const rect = anchor.getBoundingClientRect();
    const { left, right } = ui.panel.getBoundingClientRect();
    const roomRight = document.documentElement.clientWidth - right - 16;
    const width = Math.min(300, Math.max(left - 16, roomRight));
    configPopover.style.width = `${width}px`;
    configPopover.style.left = `${roomRight >= width ? right + 8 : left - 8 - width}px`;
    configPopover.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - configPopover.offsetHeight - 8))}px`;
  }
  function createRailPanel() {
    ui.rail = document.createElement("div");
    ui.rail.id = "hide-subscribed-rail";
    ui.rail.append(
      makeRailButton("filter", "filter", () => ui.button.click()),
      makeRailButton("filterConfig", "settings", (event) => openConfig(event.currentTarget, "filter")),
      makeRailButton("open", "open", openListedItems),
      makeRailButton("review", "review", () => startReview(listedItems)),
      makeRailButton("resume", "resume", resumeReview),
      makeRailButton("paste", "paste", openPasteList),
      makeRailButton("notInterested", "rejectedList", openNotInterested),
      makeRailButton("compare", "compare", openCompare),
      makeRailButton("notes", "notes", openNotes),
      makeRailButton("hideRules", "hide", openHideRules),
      makeRailButton("collection", "collection", openCollection),
      makeRailButton("subscriptions", "subscriptions", openSubscriptions),
      makeRailButton("subscribe", "subscribeAll", subscribeToListedItems),
      makeRailButton("copy", "copy", copyListedItems),
      makeRailButton("copyConfig", "format", (event) => openConfig(event.currentTarget, "copy")),
      makeRailButton("managerExport", "mod", () => ui.managerExportButton.click()),
      makeRailButton("activeProfile", "import", () => ui.activeProfileButton.click()),
      makeRailButton("backup", "backup", openBackup),
      makeRailButton("viewConfig", "sort", (event) => openConfig(event.currentTarget, "view")),
      makeRailButton("collectConfig", "pages", (event) => openConfig(event.currentTarget, "pages"))
    );
    ui.railFilterCount = document.createElement("span");
    ui.railFilterCount.className = "swh-rail-count";
    railButtons.filter.classList.add("swh-filter-action", "swh-rail-paired");
    railButtons.filter.append(ui.railFilterCount);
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
    return ui.rail;
  }

  // src/styles.js
  var PANEL_CSS = `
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
			#hide-subscribed-item-actions {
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
			/* Buttons and links have different fonts by default. */
			#hide-subscribed-preview .swh-dialog-row .swh-review-button {
				font-family: inherit;
				line-height: normal;
			}
			#hide-subscribed-container a.swh-review-button {
				text-decoration: none;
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
			#hide-subscribed-container .swh-dialog-row > .swh-review-navigation {
				display: flex;
				flex: none;
				align-items: center;
				gap: 6px;
				margin-left: auto;
			}
			/* One line: long labels shorten, so the arrows stay in view. */
			@media (min-width: 700px) {
				#hide-subscribed-container #hide-subscribed-preview-actions {
					flex-wrap: nowrap;
				}
				#hide-subscribed-preview-actions > .swh-review-button {
					overflow: hidden;
					text-overflow: ellipsis;
				}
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
			#hide-subscribed-auto-backup,
			#hide-subscribed-sync-section {
				margin-top: 16px;
				padding-top: 12px;
				border-top: 1px solid #2a475e;
			}
			#hide-subscribed-container .swh-backup-row {
				display: flex;
				flex-wrap: wrap;
				align-items: center;
				gap: 8px;
				margin-top: 8px;
			}
			#hide-subscribed-backup-address {
				flex: 1 1 100%;
			}
			#hide-subscribed-backup-server-status:not(:empty) {
				margin: 8px 0;
				color: #fff;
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
			/* The preview takes the whole window. In percent, as 100vw would
			   reach under the page's scroll bar. */
			#hide-subscribed-container #hide-subscribed-preview {
				width: 100%;
				height: 100%;
				padding: 10px 14px;
				border: none;
				border-radius: 0;
				scrollbar-color: #4d6b80 transparent;
			}
			#hide-subscribed-preview-image {
				display: block;
				max-width: 100%;
				max-height: 360px;
				margin: 0 auto 10px;
			}
			#hide-subscribed-preview-upcoming {
				display: none;
			}
			#hide-subscribed-preview-hints:not([hidden]) {
				margin: 0 0 10px;
				padding: 8px 10px;
				background: #20303f;
				border-left: 3px solid #8f98a0;
				font-size: 13px;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-hints > div + div {
				margin-top: 6px;
			}
			/* Image beside the facts while the description is below them. */
			@media (min-width: 700px) and (max-width: 1199.98px) {
				#hide-subscribed-preview-media {
					display: grid;
					grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
					column-gap: 14px;
				}
				#hide-subscribed-preview-image {
					max-height: 260px;
				}
				#hide-subscribed-preview-shots {
					grid-column: 1 / -1;
				}
			}
			/* Media | description | notes above the buttons. */
			@media (min-width: 1200px) {
				#hide-subscribed-container #hide-subscribed-preview[open] {
					display: grid;
					grid-template:
						"media head head" auto
						"media text side" minmax(0, 1fr)
						"media text actions" auto / clamp(340px, 30vw, 900px) minmax(0, 1fr) 280px;
					gap: 10px 16px;
				}
				#hide-subscribed-container #hide-subscribed-preview-body {
					display: contents;
				}
				#hide-subscribed-preview > .swh-dialog-row {
					grid-area: head;
				}
				#hide-subscribed-preview-media {
					grid-area: media;
				}
				#hide-subscribed-preview-description {
					grid-area: text;
				}
				#hide-subscribed-preview-side {
					grid-area: side;
				}
				#hide-subscribed-preview :is(#hide-subscribed-preview-media, #hide-subscribed-preview-description, #hide-subscribed-preview-side) {
					overflow-y: auto;
					padding-right: 6px;
					overscroll-behavior: contain;
					scrollbar-width: thin;
				}
				#hide-subscribed-preview-image {
					max-height: 45vh;
				}
				#hide-subscribed-preview-shots:not([hidden]) {
					display: grid;
					grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
				}
				#hide-subscribed-preview #hide-subscribed-preview-shots img {
					box-sizing: border-box;
					width: 100%;
					height: auto;
					aspect-ratio: 16 / 9;
				}
				#hide-subscribed-container #hide-subscribed-preview-screenshots {
					display: none;
				}
				#hide-subscribed-preview-upcoming:not([hidden]) {
					display: block;
					color: #8f98a0;
					font-size: 12px;
				}
				#hide-subscribed-preview-upcoming::before {
					content: "Up next";
					color: #67c1f5;
				}
				#hide-subscribed-preview-upcoming > div {
					overflow: hidden;
					text-overflow: ellipsis;
					white-space: nowrap;
				}
				#hide-subscribed-container #hide-subscribed-preview-actions {
					grid-area: actions;
					display: grid;
					grid-template-columns: minmax(0, 1fr) auto;
					align-items: stretch;
				}
				#hide-subscribed-preview-actions > .swh-review-button {
					text-align: center;
				}
				#hide-subscribed-preview-actions > :is(#hide-subscribed-preview-subscribe, #hide-subscribed-preview-subscribe-required, .swh-review-navigation) {
					grid-column: 1 / -1;
				}
				#hide-subscribed-preview-actions > .swh-review-button[data-key]::after {
					content: attr(data-key) / "";
					margin-left: 6px;
					opacity: 0.6;
					font-weight: normal;
				}
				#hide-subscribed-preview-actions .swh-review-navigation > * {
					flex: 1;
					text-align: center;
				}
			}
			#hide-subscribed-container #hide-subscribed-preview-subscribe {
				background: #4c6b22;
			}
			#hide-subscribed-container #hide-subscribed-preview-subscribe.swh-unsubscribe {
				background: #7a3b34;
			}
			/* Over the inline colours of the panel's buttons. */
			#hide-subscribed-container .swh-undo {
				color: #1b2838 !important;
				background: #e5b143 !important;
			}
			#hide-subscribed-container #hide-subscribed-preview-reject .swh-icon {
				display: inline-block;
				width: 15px;
				height: 15px;
				margin-right: 5px;
				vertical-align: -3px;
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
			#hide-subscribed-container :is(.swh-replacement, .swh-compatibility, #hide-subscribed-collection-readiness-results) a {
				color: #67c1f5;
				text-decoration: underline;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-container .swh-replacement-links button {
		margin-left: 8px;
	}
	#hide-subscribed-container :is(.swh-replacement-links, #hide-subscribed-collection-readiness-results ul) {
				list-style: disc;
				margin: 4px 0 8px;
				padding-left: 24px;
			}
			#hide-subscribed-preview-replacements:not([hidden]) {
				margin: 8px 0 10px;
				padding: 8px 10px;
				background: #20303f;
				border-left: 3px solid #67c1f5;
			}
			#hide-subscribed-container :is(#hide-subscribed-item-replacement-list, #hide-subscribed-item-compatibility-reports) {
				width: min(560px, calc(100vw - 32px));
				height: fit-content;
				max-height: calc(100vh - 32px);
			}
			#hide-subscribed-container:not([data-panel-mode="rail"]) .swh-item-button .swh-icon,
			#hide-subscribed-container[data-panel-mode="rail"] .swh-item-button > span {
				display: none;
			}
			#hide-subscribed-container[data-panel-mode="rail"] .swh-item-button:not([hidden]) {
				display: grid;
				place-items: center;
				height: 34px;
				padding: 6px;
			}
			#hide-subscribed-preview-compatibility:not([hidden]) {
				margin: 8px 0;
			}
			#hide-subscribed-preview-compatibility summary {
				cursor: pointer;
				color: #67c1f5;
			}
			#hide-subscribed-container .swh-compatibility > div + div {
				margin-top: 8px;
			}
			#hide-subscribed-item-active-status:not(:empty),
			#hide-subscribed-preview-active-status:not(:empty) {
				color: #a4d7f5;
				font-size: 12px;
				white-space: normal;
			}
			#hide-subscribed-container[data-panel-mode="rail"] #hide-subscribed-item-active-status {
				width: 70px;
				font-size: 10px;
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
			#hide-subscribed-preview-shots:not([hidden]) {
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
			#hide-subscribed-preview-meta .swh-facts {
				display: grid;
				grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
				gap: 4px;
			}
			#hide-subscribed-preview-meta .swh-facts > * {
				padding: 4px 8px;
				color: #8f98a0;
				background: #20303f;
				border-radius: 2px;
				font-size: 11px;
				line-height: 1.35;
				text-decoration: none;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-meta .swh-facts strong {
				display: block;
				color: #fff;
				font-size: 13px;
			}
			#hide-subscribed-preview-meta .swh-facts a strong {
				color: #67c1f5;
			}
			#hide-subscribed-preview-meta .swh-tags {
				display: flex;
				flex-wrap: wrap;
				gap: 4px;
				margin-top: 6px;
			}
			#hide-subscribed-preview-meta .swh-tags > span {
				padding: 1px 7px;
				color: #c6d4df;
				background: #2a475e;
				border-radius: 8px;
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
			#hide-subscribed-container a.swh-review-button:focus-visible,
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
			.swh-collected-pages {
				grid-column: 1 / -1;
				clear: both;
				min-width: 0;
				color: #c6d4df;
				font: 13px "Motiva Sans", Arial, sans-serif;
			}
			.swh-collected-grid {
				display: grid;
				grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
				column-gap: 12px;
			}
			.swh-collected-card {
				position: relative;
				min-width: 0;
				margin-bottom: 12px;
				background: #1b2838;
			}
			.swh-collected-card a {
				display: block;
				padding: 6px;
				color: #fff;
				overflow-wrap: anywhere;
			}
			.swh-collected-card img {
				display: block;
				width: 100%;
				aspect-ratio: 1;
				object-fit: cover;
				margin-bottom: 6px;
			}
			.swh-collected-card .swh-collected-subscribed {
				padding: 0 6px 6px;
				color: #a4d7f5;
			}
			.swh-page-footer {
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 8px;
				padding: 12px 0;
				overflow-anchor: none;
			}
			.swh-page-footer button {
				padding: 6px 12px;
				border: 0;
				border-radius: 2px;
				background: #2a475e;
				color: #fff;
				cursor: pointer;
			}
			.swh-page-footer button:disabled {
				opacity: 0.6;
				cursor: default;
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
			#hide-subscribed-container #hide-subscribed-compare-items {
				width: min(920px, calc(100vw - 32px));
			}
			#hide-subscribed-container .swh-compare-table {
				border-collapse: separate;
				border-spacing: 0;
				font-size: 12px;
			}
			#hide-subscribed-container .swh-compare-table th,
			#hide-subscribed-container .swh-compare-table td {
				padding: 4px 8px;
				color: #c6d4df;
				background: #1b2838;
				border-bottom: 1px solid #2a475e;
				white-space: nowrap;
			}
			#hide-subscribed-container .swh-compare-table td,
			#hide-subscribed-container .swh-compare-table thead th {
				text-align: right;
				font-variant-numeric: tabular-nums;
			}
			#hide-subscribed-container .swh-compare-table thead th {
				position: sticky;
				top: 0;
				z-index: 1;
			}
			#hide-subscribed-container .swh-compare-table th:first-child {
				position: sticky;
				left: 0;
				text-align: left;
			}
			#hide-subscribed-container .swh-compare-table thead th:first-child {
				z-index: 2;
			}
			#hide-subscribed-container .swh-compare-table thead button {
				padding: 0;
				color: inherit;
				background: none;
				border: none;
				font: inherit;
				cursor: pointer;
			}
			#hide-subscribed-container .swh-compare-table tbody th > div {
				display: flex;
				align-items: center;
				gap: 8px;
				width: min(340px, 45vw);
				white-space: normal;
			}
			#hide-subscribed-container .swh-compare-table a {
				flex: 1;
				color: #67c1f5;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-container .swh-compare-handle {
				cursor: grab;
			}
			#hide-subscribed-container .swh-compare-handle .swh-icon {
				display: block;
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-container .swh-dragged {
				opacity: 0.5;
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

  // src/panel.js
  function setPanelMode(mode) {
    saveSetting("panelMode", mode);
    closeConfig();
    updatePanelLayout();
  }
  var LIST_BUTTON_STYLE = `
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
  var SELECT_STYLE = `
	color: #ffffff;
	background: #2a475e;
	border: none;
	border-radius: 2px;
	font-size: 13px;
	cursor: pointer;
`;
  var LABEL_STYLE = `
	display: flex;
	align-items: center;
	color: #c6d4df;
	font-size: 12px;
	cursor: pointer;
`;
  var ROW_STYLE = "display: flex; gap: 4px;";
  var CENTERED_ROW_STYLE = "display: flex; align-items: center; gap: 4px;";
  function makeControl(tag, id) {
    const control = document.createElement(tag);
    control.id = `hide-subscribed-${id}`;
    return control;
  }
  function makeButton(id, onClick) {
    const button = makeControl("button", id);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  }
  function makeListButton(id, title, onClick, extraStyle = "") {
    const button = makeControl("button", id);
    if (title) button.title = title;
    button.style.cssText = LIST_BUTTON_STYLE + extraStyle;
    button.addEventListener("click", onClick);
    return button;
  }
  function makeSelect(id, title, options, selected, onChange) {
    const select = makeControl("select", id);
    select.title = title;
    select.style.cssText = SELECT_STYLE;
    for (const [value, { label }] of Object.entries(options))
      select.add(new Option(label, value, false, value === selected));
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }
  function makeCheckbox(id, checked, onChange) {
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = `hide-subscribed-${id}`;
    checkbox.checked = checked;
    checkbox.addEventListener("change", () => onChange(checkbox.checked));
    return checkbox;
  }
  function makeLabel(title, control, text2) {
    const label = document.createElement("label");
    label.title = title;
    label.style.cssText = LABEL_STYLE;
    label.append(control, text2);
    return label;
  }
  function makeRow(style, ...controls) {
    const row = document.createElement("div");
    row.style.cssText = style;
    row.append(...controls);
    return row;
  }
  function createHeader(moveButton) {
    ui.status = makeControl("div", "status");
    ui.status.style.cssText = "flex: 1; color: #8f98a0; font-size: 11px;";
    ui.collapseButton = makeButton(
      "collapse",
      () => setPanelMode(settings.panelMode === "collapsed" ? "wide" : "collapsed")
    );
    ui.layoutButton = makeButton("layout", () => setPanelMode(settings.panelMode === "rail" ? "wide" : "rail"));
    for (const button of [ui.layoutButton, ui.collapseButton]) button.className = "swh-header-button";
    ui.header = makeControl("div", "header");
    ui.header.style.cssText = "display: flex; align-items: center; justify-content: flex-end;";
    ui.header.append(ui.status, moveButton, ui.layoutButton, ui.collapseButton);
    return ui.header;
  }
  function createFilterRow() {
    ui.button = makeControl("button", "toggle");
    ui.button.style.cssText = `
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
    ui.button.addEventListener("click", () => {
      saveSetting("filterEnabled", !settings.filterEnabled);
      updateButton();
      applyFilter();
    });
    ui.modeSelect = makeSelect(
      "filter-mode",
      "What the filter does with subscribed items",
      FILTER_MODES,
      settings.filterMode,
      (value) => {
        saveSetting("filterMode", value);
        updateButton();
        applyFilter();
      }
    );
    return makeRow(ROW_STYLE, ui.button, ui.modeSelect);
  }
  function createReviewStartRow() {
    ui.reviewButton = makeListButton(
      "review-start",
      "Go through the listed items one at a time in a light preview; asks first if a review is unfinished",
      () => startReview(listedItems),
      "flex: 1;"
    );
    ui.resumeButton = makeListButton("review-resume", "Continue the unfinished review where you left it", resumeReview);
    const pasteButton = makeListButton(
      "paste",
      "Review a pasted list of item IDs or URLs, or every item of a collection",
      openPasteList
    );
    pasteButton.textContent = "List";
    return makeRow(ROW_STYLE, ui.reviewButton, ui.resumeButton, pasteButton);
  }
  function createToolButtons() {
    ui.notInterestedButton = makeListButton(
      "not-interested",
      "Show the items hidden as not interesting, and restore them",
      openNotInterested
    );
    ui.compareButton = makeListButton(
      "compare",
      "Show the picked items side by side, one row each: update, size, subscribers and ratios",
      openCompare
    );
    ui.notesButton = makeListButton("notes", "Your private notes and tags, with JSON export and import", openNotes);
    ui.hideRulesButton = makeListButton(
      "hide-rules",
      "Hide items for good by title or description keyword, or by author",
      openHideRules
    );
    ui.subsButton = makeListButton(
      "subscriptions",
      "Your subscribed items: load them from Steam and manage them",
      openSubscriptions
    );
    ui.collectionButton = makeListButton(
      "collection",
      "Collection tools: what you have, and the size of what you are missing",
      openCollection
    );
    ui.collectionButton.textContent = "Collection";
    ui.managerExportButton = makeListButton(
      "manager-export",
      "Copy listed RimWorld items for RimStack or RimSort",
      () => openManagerExport()
    );
    ui.managerExportButton.textContent = "Copy for Mod Manager";
    ui.activeProfileButton = makeListButton(
      "active-profile",
      "Import a RimWorld active-list snapshot",
      openActiveProfile
    );
    ui.activeProfileButton.textContent = "Import Active List";
    ui.backupButton = makeListButton(
      "backup",
      "Save your settings, notes, rules and lists to a file, or restore them",
      openBackup
    );
    return [
      ui.notInterestedButton,
      ui.compareButton,
      ui.notesButton,
      ui.hideRulesButton,
      ui.subsButton,
      ui.collectionButton,
      ui.managerExportButton,
      ui.activeProfileButton,
      ui.backupButton
    ];
  }
  function createCopyRow() {
    ui.copyButton = makeListButton("copy-all", "", copyListedItems, "flex: 1;");
    ui.formatSelect = makeSelect(
      "copy-format",
      "What to copy for each listed item",
      COPY_FORMATS,
      settings.copyFormat,
      (value) => {
        saveSetting("copyFormat", value);
        updateCopyButton();
      }
    );
    ui.titlesToggle = makeCheckbox("copy-titles", settings.copyTitles, (checked) => saveSetting("copyTitles", checked));
    const titles = makeLabel("Add each item’s title after a tab (IDs and URLs formats)", ui.titlesToggle, "Titles");
    ui.copyRow = makeRow(ROW_STYLE, ui.copyButton, ui.formatSelect, titles);
    return ui.copyRow;
  }
  function createDetailsRow() {
    ui.sortSelect = makeSelect(
      "sort",
      "Order the listed items; details sorts fetch Steam Web API data on demand",
      SORTS,
      settings.sortOrder,
      (value) => {
        saveSetting("sortOrder", value);
        viewDetailsChanged();
      }
    );
    ui.ageSelect = makeSelect(
      "age-filter",
      "Show only items updated within this period (Steam Web API data, fetched on demand)",
      AGE_FILTERS,
      settings.ageFilter,
      (value) => {
        saveSetting("ageFilter", value);
        viewDetailsChanged();
      }
    );
    ui.detailsStatus = makeControl("span", "details-status");
    ui.detailsStatus.style.cssText = "color: #8f98a0; font-size: 11px;";
    return makeRow(CENTERED_ROW_STYLE, ui.sortSelect, ui.ageSelect, ui.detailsStatus);
  }
  function createVersionRow() {
    ui.versionSelect = makeSelect(
      "version",
      "Game version the items should be tagged for, remembered per game",
      {},
      "",
      changeVersion
    );
    ui.versionModeSelect = makeSelect(
      "version-mode",
      "What to do with items not tagged for the chosen game version",
      VERSION_MODES,
      settings.versionMode,
      changeVersionMode
    );
    ui.cardInfoToggle = makeCheckbox("card-info", settings.cardInfo, changeCardInfo);
    const cardInfo = makeLabel(
      "Show versions, last update, subscribers and how many of them stayed on every card (Steam Web API data)",
      ui.cardInfoToggle,
      "Card Info"
    );
    return makeRow(CENTERED_ROW_STYLE, ui.versionSelect, ui.versionModeSelect, cardInfo);
  }
  function createSeenRow() {
    ui.seenSelect = makeSelect(
      "seen-mode",
      "Fade items you already saw, or show only what is new; seen = a second on screen or opened",
      SEEN_MODES,
      settings.seenMode,
      changeSeenMode
    );
    ui.seenClearButton = makeListButton(
      "seen-clear",
      "Forget every seen item, so everything counts as new again",
      clearSeen
    );
    return makeRow(CENTERED_ROW_STYLE, ui.seenSelect, ui.seenClearButton);
  }
  function createCollectRow() {
    ui.collectButton = makeListButton(
      "collect",
      "Append the following pages to this list and include them in listed actions",
      collectPages,
      "flex: 1;"
    );
    ui.collectCountInput = makeControl("input", "collect-count");
    ui.collectCountInput.type = "number";
    ui.collectCountInput.min = "1";
    ui.collectCountInput.max = "50";
    ui.collectCountInput.value = settings.collectCount;
    ui.collectCountInput.title = "How many pages to add per click";
    ui.collectCountInput.style.cssText = SELECT_STYLE + "width: 3.5em; text-align: center;";
    ui.collectCountInput.addEventListener("change", () => changeCollectCount(ui.collectCountInput.value));
    ui.forgetButton = makeListButton("collect-forget", "Forget the added pages", forgetCollected, "padding: 6px 10px;");
    ui.forgetButton.textContent = "✕";
    ui.loadOnScroll = makeCheckbox("load-on-scroll", settings.loadOnScroll, changeLoadOnScroll);
    const scroll = makeLabel("Automatically load one page near the bottom", ui.loadOnScroll, "Load on scroll");
    const style = `display: ${IS_PAGED_LIST ? "flex" : "none"}; flex-direction: column; gap: 4px;`;
    return makeRow(style, makeRow(ROW_STYLE, ui.collectButton, ui.collectCountInput, ui.forgetButton), scroll);
  }
  function createContent() {
    ui.openButton = makeListButton("open-all", "", openListedItems);
    ui.subscribeAllButton = makeListButton(
      "subscribe-all",
      "Subscribe to every unsubscribed listed item, without their required items",
      subscribeToListedItems
    );
    ui.content = makeRow(
      "flex-direction: column; gap: 4px;",
      createFilterRow(),
      ui.openButton,
      createReviewStartRow(),
      ...createToolButtons(),
      ui.subscribeAllButton,
      createCopyRow(),
      createDetailsRow(),
      createVersionRow(),
      createSeenRow(),
      createCollectRow()
    );
    return ui.content;
  }
  function createItemSubscribeButton() {
    ui.itemSubscribeButton = makeButton(
      "item-subscribe",
      () => document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.click()
    );
    ui.itemSubscribeButton.style.cssText = LIST_BUTTON_STYLE;
    return ui.itemSubscribeButton;
  }
  function createItemActiveStatus() {
    ui.itemActiveStatus = makeControl("div", "item-active-status");
    ui.itemActiveStatus.style.cssText = "color: #a4d7f5; font-size: 12px; white-space: normal;";
    return ui.itemActiveStatus;
  }
  function createItemCompareButton() {
    ui.itemCompareButton = makeListButton("item-compare", "Add this item to the comparison", addDetailsItemToCompare);
    ui.itemCompareButton.style.cssText = LIST_BUTTON_STYLE;
    return ui.itemCompareButton;
  }
  function createItemPreviewButton() {
    ui.itemPreviewButton = makeListButton(
      "item-preview",
      "Preview this item here, without starting a review",
      () => openCardPreview(ui.itemPreviewButton.item)
    );
    ui.itemPreviewButton.style.cssText = LIST_BUTTON_STYLE;
    return ui.itemPreviewButton;
  }
  function createItemActions() {
    const item = () => ui.itemRejectButton.item;
    ui.itemRejectButton = makeListButton("item-reject", "", rejectPage);
    ui.itemNoteButton = makeListButton("item-note", "", () => openNoteEditor(item()));
    ui.itemActions = makeRow(ROW_STYLE, ui.itemRejectButton, ui.itemNoteButton);
    ui.itemActions.id = "hide-subscribed-item-actions";
    return ui.itemActions;
  }
  function createReviewRow() {
    ui.reviewNextButton = makeButton("review-next", () => leavePage());
    const stopButton = makeButton("review-stop", () => saveReview(null));
    stopButton.append(icon("stop"));
    setControlLabel(stopButton, "Stop the review and forget its remaining items");
    ui.reviewLaterButton = makeButton("review-later", () => leavePage(true));
    setControlLabel(ui.reviewLaterButton, "Later: move this item to the end of the review");
    ui.reviewRow = makeControl("div", "review");
    ui.reviewRow.append(ui.reviewNextButton, stopButton, ui.reviewLaterButton);
    return ui.reviewRow;
  }
  function createFloatingPanel() {
    ui.panel = makeControl("div", "container");
    ui.panel.style.cssText = `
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
    const moveButton = makeControl("button", "move");
    moveButton.type = "button";
    moveButton.className = "swh-header-button";
    moveButton.append(icon("move"));
    setControlLabel(moveButton, "Drag to move the panel, click to send it to the other bottom corner");
    const style = document.createElement("style");
    style.textContent = PANEL_CSS;
    ui.panel.append(
      createHeader(moveButton),
      createItemSubscribeButton(),
      createItemCompareButton(),
      createItemPreviewButton(),
      createItemActions(),
      createItemActiveStatus(),
      ...createItemReplacements(),
      ...createItemCompatibility(),
      createReviewRow(),
      createContent(),
      createRailPanel(),
      createPreview(),
      createNotInterestedDialog(),
      createReviewSummary(),
      createPasteDialog(),
      createReviewChoice(),
      createCompareDialog(),
      createNotesDialog(),
      createNoteEditor(),
      createHideRulesDialog(),
      createCollectionDialog(),
      createSubscriptionsDialog(),
      createManagerExportDialog(),
      createActiveProfileDialog(),
      createBackupDialog(),
      style
    );
    document.body.appendChild(ui.panel);
    updateButton();
    updateOpenButton();
    updateReviewButtons();
    updateSubscribeAllButton();
    updateCopyButton();
    updateCollectButtons();
    updateVersionSelects();
    updatePanelLayout();
    makeMovable(ui.panel, ui.header, moveButton, closeConfig);
  }

  // src/main.js
  function init() {
    createFloatingPanel();
    startSeenTracking();
    applyFilter();
    updateBackupButton();
    runAutoBackups();
    startSync();
    document.addEventListener("visibilitychange", () => {
      refreshScrollLoading();
      if (document.hidden) return;
      syncReview();
      runAutoBackups();
    });
    window.addEventListener("popstate", scheduleApplyFilter);
    const observer = new MutationObserver((mutations) => {
      if (mutations.every((m) => ui.panel.contains(m.target) || isInConfig(m.target) || isInCollectedView(m.target)))
        return;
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
    openPreview,
    updatePreview,
    updateReviewButtons,
    updateSubscribeAllButton,
    updateCollectButtons,
    updateVersionSelects,
    setDetailsStatus,
    updateBackup: () => {
      updateBackupButton();
      updateAutoBackup();
      updateSync();
    }
  });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
