// ==UserScript==
// @name         Steam Workshop Helper
// @namespace    https://github.com/Adda0/steam-workshop-helper
// @version      2.9.0
// @description  Hides, dims or singles out Steam Workshop items you're subscribed to on browse pages, user workshop lists and collections; opens, copies or subscribes to all listed items, across pages too; copies item details as CSV/JSON via the Steam Web API and sorts or filters items by update date, subscribers or size; shows a subscribe button on item pages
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

(function () {
	'use strict';

	// Whether the filter is on; the key predates the dim/only modes.
	const STORAGE_KEY = 'hideSubscribedItems';
	const FILTER_MODE_KEY = 'filterMode';
	// `button` is the toggle's label while the filter is off.
	const FILTER_MODES = {
		hide: { label: 'Hide', button: 'Hide Subscribed Items' },
		dim: { label: 'Dim', button: 'Dim Subscribed Items' },
		only: { label: 'Only subscribed', button: 'Show Only Subscribed' },
	};
	const DIM_OPACITY = '0.3';
	const COLLAPSED_KEY = 'panelCollapsed';
	const COLLECT_COUNT_KEY = 'collectPageCount';
	// A page that loads but shows no cards for this long is past the end.
	const EMPTY_PAGE_GRACE_MS = 4000;
	const PAGE_LOAD_TIMEOUT_MS = 30000;

	// Steam's workshop UI is a React app whose CSS-module class names are
	// content hashes ("tmIrUKf-Mh8-"): every Steam deploy changes them, which is
	// what broke earlier versions of this script. Nothing below depends on a
	// hashed class name.
	//
	// Item cards are found structurally, from the workshop item links they
	// contain. Subscription state is read from the status badge Steam renders in
	// the card's badge strip: the badge markup is <div class="<hash>"><svg
	// class="SVGIcon_Button SVGIcon_Check">. SVGIcon_* names are hand-written in
	// Steam's icon components, not hashed, so they survive rebuilds.
	//
	// Two badges use the checkmark icon: "Subscribed" (neutral #333 background)
	// and "Accepted" (Steam green #5c7e10). They are told apart by background
	// colour, not by class: a checkmark badge only counts as "subscribed" when
	// its background is dark and achromatic. A palette change therefore fails
	// visibly (nothing gets hidden) instead of silently hiding accepted items.
	//
	// User workshop lists (/id/<name>/myworkshopfiles/) are still the old
	// server-rendered page: each card carries a
	// <div class="user_action_history_icon subscribed"> that Steam renders with
	// display:none unless you are subscribed. Those class names are not hashed.
	//
	// Collection pages (/sharedfiles/filedetails/?id=<collection>) are old-style
	// too: each item has its own subscribe button, <a class="general_btn
	// subscribe">, which Steam marks "toggled" while you are subscribed.
	//
	// Links authors write into descriptions are rendered as a.bb_link; a card
	// whose description mentions another item would otherwise cover two items
	// and never be recognised as a card.
	const ITEM_LINK_SELECTOR = 'a[href*="/sharedfiles/filedetails/"]:not(.bb_link)';
	const ITEM_URL_PREFIX = 'https://steamcommunity.com/sharedfiles/filedetails/?id=';
	const CHECK_ICON_SELECTOR = 'svg.SVGIcon_Check';
	const LEGACY_SUBSCRIBED_SELECTOR = '.user_action_history_icon.subscribed';
	const COLLECTION_SUBSCRIBED_SELECTOR = '.general_btn.subscribe.toggled';
	const ITEM_ID_RE = /\/sharedfiles\/filedetails\/\?id=(\d+)/;
	const MULTI = Symbol('multiple items');
	const COPY_FORMAT_KEY = 'copyFormat';
	const COPY_TITLES_KEY = 'copyTitles';
	const lines = (strings) => strings.map((s) => s + '\n').join('');
	// Tab-separated, so a paste into a spreadsheet splits into columns.
	const titled = (value, item, withTitles) => (withTitles && item.title ? `${value}\t${item.title}` : value);
	// `noun` names what the copy button copies; `titles` marks the one-per-line
	// formats that can carry a title. steamcmd lines need the item's app ID;
	// items whose app is unknown are left out (copyListedItems says so).
	const COPY_FORMATS = {
		ids: {
			label: 'IDs',
			noun: 'IDs',
			titles: true,
			text: (items, withTitles) => lines(items.map((item) => titled(item.id, item, withTitles))),
		},
		idsComma: { label: 'IDs, comma', noun: 'IDs', text: (items) => items.map((item) => item.id).join(',') },
		idsSemicolon: {
			label: 'IDs, semicolon',
			noun: 'IDs',
			text: (items) => items.map((item) => item.id).join(';'),
		},
		urls: {
			label: 'URLs',
			noun: 'URLs',
			titles: true,
			text: (items, withTitles) =>
				lines(items.map((item) => titled(ITEM_URL_PREFIX + item.id, item, withTitles))),
		},
		steamcmd: {
			label: 'steamcmd',
			noun: 'Commands',
			skips: (item) => !item.appid,
			text: (items) =>
				lines(
					items.filter((item) => item.appid).map((item) => `workshop_download_item ${item.appid} ${item.id}`),
				),
		},
		csv: {
			label: 'CSV (details)',
			noun: 'CSV Rows',
			details: true,
			text: (items) =>
				lines([
					DETAILS_COLUMNS.join(','),
					...items.map((item) => {
						const row = detailsRow(item);
						return DETAILS_COLUMNS.map((column) => `"${String(row[column]).replaceAll('"', '""')}"`).join(
							',',
						);
					}),
				]),
		},
		json: {
			label: 'JSON (details)',
			noun: 'JSON Items',
			details: true,
			text: (items) => JSON.stringify(items.map(detailsRow), null, 2) + '\n',
		},
	};

	// ISteamRemoteStorage/GetPublishedFileDetails needs no API key and allows
	// CORS from steamcommunity.com. Unavailable items stay null (blank fields).
	const DETAILS_API_URL = 'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/';
	const DETAILS_BATCH = 100;
	const DETAILS_COLUMNS = [
		'id',
		'appid',
		'title',
		'updated',
		'size_bytes',
		'subscriptions',
		'favorites',
		'tags',
		'url',
	];
	const itemDetails = new Map();

	function detailsRow(item) {
		const d = itemDetails.get(item.id);
		return {
			id: item.id,
			appid: d ? d.consumer_app_id : (item.appid ?? ''),
			title: d ? d.title : (item.title ?? ''),
			updated: d ? new Date(d.time_updated * 1000).toISOString() : '',
			size_bytes: d ? Number(d.file_size) : '',
			subscriptions: d ? d.subscriptions : '',
			favorites: d ? d.favorited : '',
			tags: d ? d.tags.map((tag) => tag.tag).join(',') : '',
			url: ITEM_URL_PREFIX + item.id,
		};
	}

	async function fetchDetails(items, report) {
		const missing = items.filter((item) => !itemDetails.has(item.id));
		for (let start = 0; start < missing.length; start += DETAILS_BATCH) {
			const batch = missing.slice(start, start + DETAILS_BATCH);
			const body = new URLSearchParams({ itemcount: String(batch.length) });
			batch.forEach((item, index) => body.set(`publishedfileids[${index}]`, item.id));
			const response = await fetch(DETAILS_API_URL, {
				method: 'POST',
				headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body,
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

	// Sorting by title uses the cards' own titles; every other sort and the age
	// filter need the Web API details, fetched on demand by ensureViewDetails.
	// Keys return null for items without details, which always sort last.
	const SORT_KEY = 'sortOrder';
	const AGE_FILTER_KEY = 'ageFilter';
	const SORTS = {
		page: { label: 'Page Order' },
		updated: { label: 'Recently Updated', key: (d) => (d ? d.time_updated : null) },
		updatedAsc: { label: 'Least Recently Updated', key: (d) => (d ? d.time_updated : null), asc: true },
		subscriptions: { label: 'Most Subscribed', key: (d) => (d ? d.subscriptions : null) },
		subscriptionsAsc: { label: 'Least Subscribed', key: (d) => (d ? d.subscriptions : null), asc: true },
		size: { label: 'Largest Files', key: (d) => (d ? Number(d.file_size) : null) },
		sizeAsc: { label: 'Smallest Files', key: (d) => (d ? Number(d.file_size) : null), asc: true },
		title: { label: 'Title A–Z', text: true },
	};
	const AGE_FILTERS = {
		any: { label: 'Any Update Date', days: 0 },
		days30: { label: 'Updated ≤30 Days', days: 30 },
		months6: { label: 'Updated ≤6 Months', days: 183 },
		year: { label: 'Updated ≤1 Year', days: 365 },
	};

	let filterEnabled = GM_getValue(STORAGE_KEY, false);
	let filterMode = GM_getValue(FILTER_MODE_KEY, 'hide');
	if (!Object.hasOwn(FILTER_MODES, filterMode)) filterMode = 'hide';
	let collapsed = GM_getValue(COLLAPSED_KEY, false);
	let copyFormat = GM_getValue(COPY_FORMAT_KEY, 'ids');
	if (!Object.hasOwn(COPY_FORMATS, copyFormat)) copyFormat = 'ids';
	let copyTitles = GM_getValue(COPY_TITLES_KEY, false);
	let debugMode = false;
	let applyScheduled = false;
	let panel = null;
	let button = null;
	let openButton = null;
	let copyRow = null;
	let copyButton = null;
	let titlesToggle = null;
	let header = null;
	let content = null;
	let itemSubscribeButton = null;
	// False on a single item page that holds no list (no required items).
	let hasList = true;
	let status = null;
	let collectButton = null;
	let forgetButton = null;
	let collectCount = GM_getValue(COLLECT_COUNT_KEY, 5);
	// Items of other pages of the same listing, by ID, for open and copy.
	const collected = new Map();
	let collectedPages = 0;
	let lastCollectedPage = 0;
	let collectKey = null;
	let collecting = false;
	// Bumped to abandon a running collection; its in-flight page is discarded.
	let collectRun = 0;
	// Shown on the collect button for a moment after a run ends early.
	let collectNotice = '';
	let listedItems = [];
	let sortOrder = GM_getValue(SORT_KEY, 'page');
	if (!Object.hasOwn(SORTS, sortOrder)) sortOrder = 'page';
	let ageFilter = GM_getValue(AGE_FILTER_KEY, 'any');
	if (!Object.hasOwn(AGE_FILTERS, ageFilter)) ageFilter = 'any';
	let sortSelect = null;
	let ageSelect = null;
	let detailsStatus = null;
	let detailsBusy = false;
	let subscribeAllButton = null;
	let subscribing = false;
	let subscribeProgress = '';
	let subscribeNotice = '';
	let subscribeRun = 0;
	// Steam's list endpoints do not add a React badge after subscribing.
	const subscribedItemIds = new Set();
	let cardsById = new Map();

	function log(...args) {
		if (debugMode) console.log('[HideSubscribed]', ...args);
	}

	function itemId(anchor) {
		const match = ITEM_ID_RE.exec(anchor.getAttribute('href') || '');
		return match ? match[1] : null;
	}

	// React cards have a title link and an image link whose alt is the title;
	// legacy cards put the title inside the item link.
	function cardTitle(card) {
		for (const link of card.querySelectorAll(ITEM_LINK_SELECTOR)) {
			const text = link.textContent.trim() || link.querySelector('img[alt]')?.alt.trim();
			if (text) return text.replace(/\s+/g, ' ');
		}
		return '';
	}

	// A card is the largest ancestor of an item link that still covers exactly
	// one workshop item, and only when the ancestor above it covers several -
	// i.e. the card is one cell of a repeated group. Without that second
	// condition a page holding a single item would climb up to <body>.
	function findCards(doc = document) {
		const anchors = [];
		const coverage = new Map();

		for (const anchor of doc.querySelectorAll(ITEM_LINK_SELECTOR)) {
			const id = itemId(anchor);
			if (!id) continue;
			anchors.push([anchor, id]);
			for (let el = anchor.parentElement; el && el !== doc.body; el = el.parentElement) {
				const seen = coverage.get(el);
				if (seen === undefined) coverage.set(el, id);
				else if (seen !== id) coverage.set(el, MULTI);
			}
		}

		const groups = new Map();
		for (const [anchor] of anchors) {
			let card = null;
			for (let el = anchor.parentElement; el && el !== doc.body; el = el.parentElement) {
				if (coverage.get(el) === MULTI) break;
				card = el;
			}
			// Climb ended at <body> rather than at a shared container: not a grid
			// cell, so there is nothing safe to hide.
			if (!card || !card.parentElement || coverage.get(card.parentElement) !== MULTI) continue;
			let siblings = groups.get(card.parentElement);
			if (!siblings) groups.set(card.parentElement, (siblings = new Set()));
			siblings.add(card);
		}

		const cards = [];
		for (const siblings of groups.values()) {
			if (siblings.size < 2) continue;
			for (const card of siblings) cards.push(card);
		}
		return cards;
	}

	// #333 -> subscribed. Steam green (#5c7e10, "accepted") and gold (#bd9751)
	// are rejected, as is a transparent background.
	function isNeutralBadge(color) {
		const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*(?:[,/]\s*([\d.]+))?/.exec(color || '');
		if (!match) return false;
		const alpha = match[4] === undefined ? 1 : parseFloat(match[4]);
		if (!(alpha > 0.5)) return false;
		const rgb = [+match[1], +match[2], +match[3]];
		const max = Math.max(...rgb);
		return max <= 110 && max - Math.min(...rgb) <= 24;
	}

	// Cards of collected pages live in a hidden frame: use that frame's styles.
	function isSubscribed(card) {
		const view = card.ownerDocument.defaultView;
		for (const icon of card.querySelectorAll(CHECK_ICON_SELECTOR)) {
			const badge = icon.parentElement;
			if (badge && isNeutralBadge(view.getComputedStyle(badge).backgroundColor)) return true;
		}
		// Computed display is the element's own value, unaffected by the card
		// itself being hidden by this script.
		for (const icon of card.querySelectorAll(LEGACY_SUBSCRIBED_SELECTOR)) {
			if (view.getComputedStyle(icon).display !== 'none') return true;
		}
		return card.querySelector(COLLECTION_SUBSCRIBED_SELECTOR) !== null;
	}

	// The app a page belongs to: browse pages carry ?appid=, app workshop pages
	// /app/<appid>/, collections the app hub's store button (data-appid).
	function pageAppId() {
		const fromQuery = new URLSearchParams(location.search).get('appid');
		if (fromQuery && fromQuery !== '0') return fromQuery;
		const fromPath = /^\/app\/(\d+)\//.exec(location.pathname);
		if (fromPath) return fromPath[1];
		return document.querySelector('[data-appid]')?.dataset.appid ?? null;
	}

	function keeps(subscribed) {
		return !filterEnabled || (filterMode === 'only') === subscribed;
	}

	function needsDetails() {
		return AGE_FILTERS[ageFilter].days > 0 || Boolean(SORTS[sortOrder].key);
	}

	// Items whose update date is unknown are hidden while an age filter is on.
	function ageKeep(item) {
		const days = AGE_FILTERS[ageFilter].days;
		if (!days) return true;
		const d = itemDetails.get(item.id);
		return Boolean(d) && d.time_updated * 1000 >= Date.now() - days * 86400000;
	}

	function compareItems(a, b) {
		const sort = SORTS[sortOrder];
		if (sort.text) return (a.title || '').localeCompare(b.title || '');
		if (!sort.key) return 0;
		const av = sort.key(itemDetails.get(a.id));
		const bv = sort.key(itemDetails.get(b.id));
		if (av === null || bv === null) return av === bv ? 0 : av === null ? 1 : -1;
		return sort.asc ? av - bv : bv - av;
	}

	// Fetch details for every known item (listed or not, collected pages too),
	// then re-apply. Sorting and the age filter are only as good as full data.
	async function ensureViewDetails() {
		if (detailsBusy || !needsDetails()) {
			applyFilter();
			return;
		}
		detailsBusy = true;
		sortSelect.disabled = ageSelect.disabled = true;
		try {
			const appid = pageAppId();
			const items = [...collected.values()];
			const seen = new Set(items.map((item) => item.id));
			for (const card of findCards()) {
				const item = cardItem(card, appid);
				if (item.id && !seen.has(item.id)) {
					seen.add(item.id);
					items.push(item);
				}
			}
			await fetchDetails(items, (text) => {
				detailsStatus.textContent = text;
			});
			detailsStatus.textContent = '';
		} catch (error) {
			console.error('[HideSubscribed] fetching details failed:', error);
			detailsStatus.textContent = 'Details Fetch Failed';
		} finally {
			detailsBusy = false;
			sortSelect.disabled = ageSelect.disabled = false;
		}
		applyFilter();
	}

	function viewDetailsChanged() {
		if (needsDetails()) ensureViewDetails();
		else applyFilter();
	}

	function cardItem(card, appid) {
		const link = card.querySelector(ITEM_LINK_SELECTOR);
		const id = link && itemId(link);
		return {
			id,
			// User workshop lists can mix apps; their cards carry their own.
			appid: card.querySelector('[data-appid]')?.dataset.appid ?? appid,
			title: cardTitle(card),
			subscribed: isSubscribed(card) || subscribedItemIds.has(id),
		};
	}

	function applyFilter() {
		forgetOtherListing();
		const cards = findCards();
		const appid = pageAppId();
		const known = new Map();
		const cardById = new Map();

		for (const card of cards) {
			const item = cardItem(card, appid);
			if (item.id) {
				known.set(item.id, item);
				cardsById.set(item.id, card);
			}

			// Kept items are the ones the filter is after: all of them while it is
			// off, otherwise the unsubscribed ones (hide, dim) or the subscribed
			// ones (only). Only kept items count as "listed" for open and copy.
			// The age filter narrows this further and hides outright, never dims.
			const inAge = ageKeep(item);
			const keep = keeps(item.subscribed) && inAge;
			const display = keep || (filterMode === 'dim' && inAge) ? '' : 'none';
			const opacity = keep || filterMode !== 'dim' ? '' : DIM_OPACITY;
			if (card.style.display !== display) card.style.display = display;
			if (card.style.opacity !== opacity) card.style.opacity = opacity;
		}
		// The page's own state wins: it is live, collected pages are snapshots.
		for (const [id, item] of collected) if (!known.has(id)) known.set(id, item);

		const items = [...known.values()];
		if (sortOrder !== 'page') {
			items.sort(compareItems);
			sortCards(items, cardById);
		}
		const subscribedCount = items.filter((item) => item.subscribed).length;
		listedItems = items.filter((item) => keeps(item.subscribed) && ageKeep(item));
		updateOpenButton();
		updateSubscribeAllButton();
		updateCopyButton();
		updateCollectButtons();
		updateStatus(cards.length, subscribedCount, items.length);
		log(`processed ${items.length} items, ${subscribedCount} subscribed`);
		return { cards: cards.length, subscribed: subscribedCount };
	}

	// Collecting continues the listing the page shows; the same listing is the
	// URL without its page number.
	function listingKey() {
		const url = new URL(location.href);
		url.searchParams.delete('p');
		url.hash = '';
		return url.href;
	}

	function forgetOtherListing() {
		const key = listingKey();
		if (key === collectKey) return;
		collectKey = key;
		collected.clear();
		collectedPages = 0;
		lastCollectedPage = 0;
		stopCollecting();
		subscribeRun++;
		subscribing = false;
		subscribeNotice = '';
	}

	function stopCollecting() {
		collecting = false;
		collectRun++;
	}

	// Loads a page of the listing in a hidden same-origin frame, so Steam renders
	// it (React pages build their cards client-side) and badge colours resolve.
	// Resolves to the page's items, [] past the last page, null on failure.
	function loadPageItems(page, appid) {
		const url = new URL(location.href);
		url.searchParams.set('p', page);
		url.hash = '';
		return new Promise((resolve) => {
			const frame = document.createElement('iframe');
			frame.setAttribute('aria-hidden', 'true');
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
			frame.addEventListener('load', () => {
				const start = Date.now();
				let lastCount = -1;
				// Wait until the card count holds still between two polls.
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

	// Move each container's cards into the sorted order. Collected pages have
	// no live cards. Containers already in order are left untouched, so the
	// mutation observer does not feed our own moves back into endless passes.
	function sortCards(items, cardById) {
		const groups = new Map();
		for (const item of items) {
			const card = cardById.get(item.id);
			if (!card || !card.parentElement) continue;
			let group = groups.get(card.parentElement);
			if (!group) groups.set(card.parentElement, (group = []));
			group.push(card);
		}
		for (const [parent, group] of groups) {
			const members = new Set(group);
			const current = [...parent.children].filter((child) => members.has(child));
			if (current.every((card, index) => card === group[index])) continue;
			for (const card of group) parent.appendChild(card);
		}
	}

	async function collectPages() {
		if (collecting) {
			stopCollecting();
			applyFilter();
			return;
		}
		collecting = true;
		const run = ++collectRun;
		const appid = pageAppId();
		const currentPage = Number(new URLSearchParams(location.search).get('p')) || 1;
		let page = Math.max(currentPage, lastCollectedPage);
		let outcome = '';
		for (let done = 0; done < collectCount; done++) {
			page++;
			collectButton.textContent = `Stop (${done + 1}/${collectCount})`;
			const items = await loadPageItems(page, appid);
			if (run !== collectRun) return; // stopped, forgotten or another listing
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
			// Past the last page there is nothing new to add.
			if (added === 0) {
				outcome = 'No More Pages';
				break;
			}
			collectedPages++;
			lastCollectedPage = page;
			applyFilter();
		}
		collecting = false;
		applyFilter();
		if (outcome) {
			collectNotice = outcome;
			updateCollectButtons();
			setTimeout(() => {
				collectNotice = '';
				updateCollectButtons();
			}, 2500);
		}
	}

	function forgetCollected() {
		collected.clear();
		collectedPages = 0;
		lastCollectedPage = 0;
		stopCollecting();
		applyFilter();
	}

	function openListedItems() {
		if (listedItems.length === 0) return;
		// Synchronous loop inside the click handler, so the browser's popup
		// blocker sees every window.open as part of the same user gesture.
		for (const { id } of listedItems) window.open(ITEM_URL_PREFIX + id, '_blank');
	}
	function steamSessionId() {
		for (const script of document.scripts) {
			const match = /\bg_sessionID\s*=\s*"([0-9a-f]+)"/.exec(script.textContent);
			if (match) return match[1];
		}
		return null;
	}

	function markItemSubscribed(item) {
		subscribedItemIds.add(item.id);
		const collectedItem = collected.get(item.id);
		if (collectedItem) collected.set(item.id, { ...collectedItem, subscribed: true });
		const card = cardsById.get(item.id);
		if (!card) return;
		for (const icon of card.querySelectorAll(LEGACY_SUBSCRIBED_SELECTOR)) icon.style.display = 'block';
		card.querySelector('.general_btn.subscribe')?.classList.add('toggled');
	}

	function showSubscribeNotice(text) {
		subscribeNotice = text;
		updateSubscribeAllButton();
		const run = subscribeRun;
		setTimeout(() => {
			if (run !== subscribeRun) return;
			subscribeNotice = '';
			updateSubscribeAllButton();
		}, 4000);
	}

	async function subscribeToListedItems() {
		if (subscribing) return;
		// Freeze the targets: each success can hide its card and change listedItems.
		const items = listedItems.filter((item) => !item.subscribed);
		if (items.length === 0) return;
		const sessionid = steamSessionId();
		if (!sessionid) {
			showSubscribeNotice('Steam Session Not Found; Reload the Page');
			return;
		}

		subscribing = true;
		subscribeNotice = '';
		const run = ++subscribeRun;
		let subscribed = 0;
		let failed = 0;
		for (let index = 0; index < items.length; index++) {
			const item = items[index];
			subscribeProgress = `Subscribing ${index + 1}/${items.length}`;
			updateSubscribeAllButton();
			try {
				if (!item.appid) throw new Error('item has no app ID');
				const response = await fetch('https://steamcommunity.com/sharedfiles/subscribe', {
					method: 'POST',
					credentials: 'same-origin',
					headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
					body: new URLSearchParams({
						id: item.id,
						appid: item.appid,
						include_dependencies: 'false',
						sessionid,
					}),
				});
				if (run !== subscribeRun) return;
				if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
				const data = await response.json();
				if (run !== subscribeRun) return;
				if (Number(data.success) !== 1) throw new Error(`Steam answered success ${data.success}`);
				markItemSubscribed(item);
				subscribed++;
			} catch (error) {
				if (run !== subscribeRun) return;
				failed++;
				console.error(`[HideSubscribed] subscribing to ${item.id} failed:`, error);
			}
			applyFilter();
		}
		if (run !== subscribeRun) return;
		subscribing = false;
		applyFilter();
		showSubscribeNotice(`Subscribed ${subscribed}` + (failed ? `, ${failed} Failed` : ''));
	}

	async function copyListedItems() {
		if (listedItems.length === 0) return;
		const format = COPY_FORMATS[copyFormat];
		const skipped = format.skips ? listedItems.filter(format.skips).length : 0;
		const count = listedItems.length - skipped;
		try {
			if (format.details) {
				copyButton.disabled = true;
				copyButton.textContent = 'Fetching Details…';
				await fetchDetails(listedItems, (text) => {
					copyButton.textContent = text;
				});
			}
			await navigator.clipboard.writeText(format.text(listedItems, copyTitles));
			// Skipped: steamcmd lines for items whose app ID the page did not show.
			copyButton.textContent = `Copied ${count} ${format.noun}` + (skipped ? `, ${skipped} Skipped` : '');
		} catch (error) {
			console.error('[HideSubscribed] copying to the clipboard failed:', error);
			copyButton.textContent = 'Copy Failed';
		} finally {
			copyButton.disabled = false;
		}
		setTimeout(updateCopyButton, skipped ? 4000 : 1500);
	}

	function scheduleApplyFilter() {
		if (applyScheduled) return;
		applyScheduled = true;
		requestAnimationFrame(() => {
			applyScheduled = false;
			applyFilter();
		});
	}

	function updateOpenButton() {
		if (!openButton) return;
		openButton.textContent = `Open Listed Items (${listedItems.length})`;
		openButton.style.display = listedItems.length === 0 ? 'none' : '';
	}
	function updateSubscribeAllButton() {
		if (!subscribeAllButton) return;
		const remaining = listedItems.filter((item) => !item.subscribed).length;
		subscribeAllButton.textContent = subscribing
			? subscribeProgress
			: subscribeNotice || `Subscribe to Listed (${remaining})`;
		subscribeAllButton.disabled = subscribing || remaining === 0;
		subscribeAllButton.style.display = remaining === 0 && !subscribing && !subscribeNotice ? 'none' : '';
	}

	function updateCopyButton() {
		if (!copyButton) return;
		const format = COPY_FORMATS[copyFormat];
		copyButton.textContent = `Copy Listed ${format.noun} (${listedItems.length})`;
		titlesToggle.disabled = !format.titles;
		copyRow.style.display = listedItems.length === 0 ? 'none' : 'flex';
	}

	// /filedetails/ serves both collections and single items. A single item
	// has nothing to filter: the panel shows just its subscribe button there.
	// List pages keep showing "no items found" so broken selectors stay visible.
	const IS_DETAILS_PAGE = /\/filedetails\/?$/.test(location.pathname);
	// Steam's own subscribe button on a single item page, far down the page.
	// SubscribeItem() toggles its "toggled" class when the request succeeds.
	const ITEM_SUBSCRIBE_SELECTOR = '#SubscribeItemBtn';

	function updateStatus(cardCount, subscribedCount, itemCount) {
		if (!status) return;
		const hasItemButton = updateItemSubscribeButton();
		hasList = !(IS_DETAILS_PAGE && cardCount === 0);
		const display = hasList || hasItemButton ? 'flex' : 'none';
		if (panel.style.display !== display) panel.style.display = display;
		const headerDisplay = hasList ? 'flex' : 'none';
		if (header.style.display !== headerDisplay) header.style.display = headerDisplay;
		updateContent();
		let text = itemCount === 0 ? 'no items found' : `${subscribedCount}/${itemCount} subscribed`;
		if (collectedPages > 0) text += ` on ${collectedPages + 1} pages`;
		if (status.textContent !== text) status.textContent = text;
	}

	function updateContent() {
		const display = collapsed || !hasList ? 'none' : 'flex';
		if (content.style.display !== display) content.style.display = display;
	}

	// Mirrors Steam's subscribe button; returns whether the page has one.
	function updateItemSubscribeButton() {
		const steamButton = document.querySelector(ITEM_SUBSCRIBE_SELECTOR);
		const display = steamButton ? '' : 'none';
		if (itemSubscribeButton.style.display !== display) itemSubscribeButton.style.display = display;
		if (!steamButton) return false;
		const subscribed = steamButton.classList.contains('toggled');
		const text = subscribed ? '✓ Subscribed' : 'Subscribe';
		if (itemSubscribeButton.textContent !== text) {
			itemSubscribeButton.textContent = text;
			itemSubscribeButton.style.background = subscribed ? '#5c7e10' : '#67c1f5';
			itemSubscribeButton.title = subscribed ? 'Click to unsubscribe' : 'Click to subscribe';
		}
		return true;
	}

	function updateCollectButtons() {
		if (!collectButton || collecting) return;
		collectButton.textContent =
			collectNotice || `Add Next ${collectCount} ${collectCount === 1 ? 'Page' : 'Pages'}`;
		forgetButton.style.display = collectedPages > 0 ? '' : 'none';
	}

	function updateButton() {
		button.textContent = filterEnabled ? 'Show All Items' : FILTER_MODES[filterMode].button;
		button.style.background = filterEnabled ? '#5c7e10' : '#67c1f5';
	}

	function createFloatingPanel() {
		panel = document.createElement('div');
		panel.id = 'hide-subscribed-container';
		panel.style.cssText = `
            position: fixed;
            bottom: 20px;
            left: 20px;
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

		button = document.createElement('button');
		button.id = 'hide-subscribed-toggle';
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

		button.addEventListener('click', () => {
			filterEnabled = !filterEnabled;
			GM_setValue(STORAGE_KEY, filterEnabled);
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

		const modeSelect = document.createElement('select');
		modeSelect.id = 'hide-subscribed-filter-mode';
		modeSelect.title = 'What the filter does with subscribed items';
		modeSelect.style.cssText = selectStyle;
		for (const [value, { label }] of Object.entries(FILTER_MODES)) {
			modeSelect.add(new Option(label, value, false, value === filterMode));
		}
		modeSelect.addEventListener('change', () => {
			filterMode = modeSelect.value;
			GM_setValue(FILTER_MODE_KEY, filterMode);
			updateButton();
			applyFilter();
		});

		const filterRow = document.createElement('div');
		filterRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;
		filterRow.append(button, modeSelect);

		// Makes the "selectors went stale again" failure mode obvious instead of
		// silent: it reads "no items found" or "0/30 subscribed". It sits in the
		// header, so it stays visible while the panel is collapsed.
		status = document.createElement('div');
		status.id = 'hide-subscribed-status';
		status.style.cssText = `
            flex: 1;
            color: #8f98a0;
            font-size: 11px;
        `;

		const collapseButton = document.createElement('button');
		collapseButton.id = 'hide-subscribed-collapse';
		collapseButton.style.cssText = `
            color: #8f98a0;
            background: none;
            border: none;
            padding: 0 2px;
            cursor: pointer;
            font-size: 16px;
            line-height: 1;
        `;

		header = document.createElement('div');
		header.style.cssText = `
            display: flex;
            align-items: center;
            gap: 8px;
        `;
		header.append(status, collapseButton);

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

		openButton = document.createElement('button');
		openButton.id = 'hide-subscribed-open-all';
		openButton.style.cssText = listButtonStyle;
		openButton.addEventListener('click', openListedItems);
		updateOpenButton();
		subscribeAllButton = document.createElement('button');
		subscribeAllButton.id = 'hide-subscribed-subscribe-all';
		subscribeAllButton.title = 'Subscribe to every unsubscribed listed item, without their required items';
		subscribeAllButton.style.cssText = listButtonStyle;
		subscribeAllButton.addEventListener('click', subscribeToListedItems);

		copyRow = document.createElement('div');
		copyRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;

		copyButton = document.createElement('button');
		copyButton.id = 'hide-subscribed-copy-all';
		copyButton.style.cssText = listButtonStyle + 'flex: 1;';
		copyButton.addEventListener('click', copyListedItems);

		const formatSelect = document.createElement('select');
		formatSelect.id = 'hide-subscribed-copy-format';
		formatSelect.title = 'What to copy for each listed item';
		formatSelect.style.cssText = selectStyle;
		for (const [value, { label }] of Object.entries(COPY_FORMATS)) {
			formatSelect.add(new Option(label, value, false, value === copyFormat));
		}
		formatSelect.addEventListener('change', () => {
			copyFormat = formatSelect.value;
			GM_setValue(COPY_FORMAT_KEY, copyFormat);
			updateCopyButton();
		});

		titlesToggle = document.createElement('input');
		titlesToggle.type = 'checkbox';
		titlesToggle.id = 'hide-subscribed-copy-titles';
		titlesToggle.checked = copyTitles;
		titlesToggle.addEventListener('change', () => {
			copyTitles = titlesToggle.checked;
			GM_setValue(COPY_TITLES_KEY, copyTitles);
		});
		const titlesLabel = document.createElement('label');
		titlesLabel.title = 'Add each item’s title after a tab (IDs and URLs formats)';
		titlesLabel.style.cssText = `
            display: flex;
            align-items: center;
            color: #c6d4df;
            font-size: 12px;
            cursor: pointer;
        `;
		titlesLabel.append(titlesToggle, 'Titles');

		copyRow.appendChild(copyButton);
		copyRow.appendChild(formatSelect);
		copyRow.appendChild(titlesLabel);
		updateCopyButton();

		// Only browse pages and user lists are paged: collections are one page,
		// and an app's workshop front page (/app/<appid>/workshop/) is a set of
		// carousels, not a paged list.
		const isPagedList = /^\/workshop\/browse\/|\/myworkshopfiles/.test(location.pathname);
		const collectRow = document.createElement('div');
		collectRow.style.cssText = `
            display: ${isPagedList ? 'flex' : 'none'};
            gap: 4px;
        `;

		collectButton = document.createElement('button');
		collectButton.id = 'hide-subscribed-collect';
		collectButton.title =
			'Load the following pages of this list in the background, so open and copy cover them too';
		collectButton.style.cssText = listButtonStyle + 'flex: 1;';
		collectButton.addEventListener('click', collectPages);

		const countInput = document.createElement('input');
		countInput.id = 'hide-subscribed-collect-count';
		countInput.type = 'number';
		countInput.min = '1';
		countInput.max = '50';
		countInput.value = collectCount;
		countInput.title = 'How many pages to add per click';
		countInput.style.cssText = selectStyle + 'width: 3.5em; text-align: center;';
		countInput.addEventListener('change', () => {
			const count = Math.round(Number(countInput.value));
			if (!(count >= 1 && count <= 50)) {
				countInput.value = collectCount;
				return;
			}
			collectCount = count;
			GM_setValue(COLLECT_COUNT_KEY, collectCount);
			updateCollectButtons();
		});

		forgetButton = document.createElement('button');
		forgetButton.id = 'hide-subscribed-collect-forget';
		forgetButton.textContent = '✕';
		forgetButton.title = 'Forget the added pages';
		forgetButton.style.cssText = listButtonStyle + 'padding: 6px 10px;';
		forgetButton.addEventListener('click', forgetCollected);

		collectRow.append(collectButton, countInput, forgetButton);
		updateCollectButtons();

		const detailsRow = document.createElement('div');
		detailsRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;

		sortSelect = document.createElement('select');
		sortSelect.id = 'hide-subscribed-sort';
		sortSelect.title = 'Order the listed items; details sorts fetch Steam Web API data on demand';
		sortSelect.style.cssText = selectStyle;
		for (const [value, { label }] of Object.entries(SORTS)) {
			sortSelect.add(new Option(label, value, false, value === sortOrder));
		}
		sortSelect.addEventListener('change', () => {
			sortOrder = sortSelect.value;
			GM_setValue(SORT_KEY, sortOrder);
			viewDetailsChanged();
		});

		ageSelect = document.createElement('select');
		ageSelect.id = 'hide-subscribed-age-filter';
		ageSelect.title = 'Show only items updated within this period (Steam Web API data, fetched on demand)';
		ageSelect.style.cssText = selectStyle;
		for (const [value, { label }] of Object.entries(AGE_FILTERS)) {
			ageSelect.add(new Option(label, value, false, value === ageFilter));
		}
		ageSelect.addEventListener('change', () => {
			ageFilter = ageSelect.value;
			GM_setValue(AGE_FILTER_KEY, ageFilter);
			viewDetailsChanged();
		});

		detailsStatus = document.createElement('span');
		detailsStatus.id = 'hide-subscribed-details-status';
		detailsStatus.style.cssText = `
            color: #8f98a0;
            font-size: 11px;
        `;

		detailsRow.append(sortSelect, ageSelect, detailsStatus);

		content = document.createElement('div');
		content.style.cssText = `
            flex-direction: column;
            gap: 4px;
        `;
		content.append(filterRow, openButton, subscribeAllButton, copyRow, detailsRow, collectRow);

		const updateCollapsed = () => {
			updateContent();
			collapseButton.textContent = collapsed ? '+' : '−';
			collapseButton.title = collapsed ? 'Expand the panel' : 'Collapse the panel';
		};
		collapseButton.addEventListener('click', () => {
			collapsed = !collapsed;
			GM_setValue(COLLAPSED_KEY, collapsed);
			updateCollapsed();
		});
		updateCollapsed();

		// Outside the collapsible content: it is the point of the panel on a
		// single item page, and stays visible while the panel is collapsed.
		itemSubscribeButton = document.createElement('button');
		itemSubscribeButton.id = 'hide-subscribed-item-subscribe';
		itemSubscribeButton.style.cssText = listButtonStyle;
		// Steam's inline onclick (SubscribeItem) does the work, including its
		// required-items dialog and the login prompt when logged out.
		itemSubscribeButton.addEventListener('click', () => document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.click());

		panel.append(header, itemSubscribeButton, content);
		document.body.appendChild(panel);
	}

	function init() {
		createFloatingPanel();
		applyFilter();
		// A sort or age filter remembered from the last page needs the details
		// again: they are cached only for this page's lifetime.
		if (needsDetails()) ensureViewDetails();

		const observer = new MutationObserver((mutations) => {
			// Ignore our own panel updates, otherwise the status text feeds the
			// observer back into another pass.
			if (mutations.every((m) => panel && panel.contains(m.target))) return;
			scheduleApplyFilter();
		});
		// Subscribing from a collection page only toggles a class on the item's
		// button, so class changes have to trigger a pass as well.
		observer.observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ['class'],
		});

		log('script initialized');
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();
