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
// display:none unless you are subscribed, though in practice it stays hidden
// even then. Those class names are not hashed.
//
// Collection pages (/sharedfiles/filedetails/?id=<collection>) are old-style
// too: each item has its own subscribe button, <a class="general_btn
// subscribe">, which Steam marks "toggled" while you are subscribed.
//
// Links authors write into descriptions are rendered as a.bb_link; a card
// whose description mentions another item would otherwise cover two items
// and never be recognised as a card.
export const ITEM_LINK_SELECTOR = 'a[href*="/sharedfiles/filedetails/"]:not(.bb_link)';
const CHECK_ICON_SELECTOR = 'svg.SVGIcon_Check';
export const LEGACY_SUBSCRIBED_SELECTOR = '.user_action_history_icon.subscribed';
const COLLECTION_SUBSCRIBED_SELECTOR = '.general_btn.subscribe.toggled';
const ITEM_ID_RE = /\/sharedfiles\/filedetails\/\?id=(\d+)/;
const MULTI = Symbol('multiple items');

export function itemId(anchor) {
	const match = ITEM_ID_RE.exec(anchor.getAttribute('href') || '');
	return match ? match[1] : null;
}

// React cards have a title link and an image link whose alt is the title;
// legacy cards put the title inside the item link.
export function cardTitle(card) {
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
export function findCards(doc = document) {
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

// A paged listing can end with one card and no siblings to identify its grid.
export function findPagedCards(doc = document) {
	const cards = findCards(doc);
	if (cards.length) return cards;
	const links = [...doc.querySelectorAll(ITEM_LINK_SELECTOR)].filter(itemId);
	const first = links[0];
	if (!first) return [];
	const id = itemId(first);
	if (links.some((link) => itemId(link) !== id)) return [];
	const legacy = first.closest('.workshopItem, .workshopItemSubscription');
	if (legacy) return [legacy];
	const image = links.find((link) => link.querySelector('img'));
	const title = links.find((link) => link.textContent.trim());
	if (!image || !title) return [];
	for (let card = image.parentElement; card && card !== doc.body; card = card.parentElement)
		if (card.contains(title)) return [card];
	return [];
}

// #333 -> subscribed. Steam green (#5c7e10, "accepted") and gold (#bd9751)
// are rejected, as is a transparent background.
export function isNeutralBadge(color) {
	const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*(?:[,/]\s*([\d.]+))?/.exec(color || '');
	if (!match) return false;
	const alpha = match[4] === undefined ? 1 : parseFloat(match[4]);
	if (!(alpha > 0.5)) return false;
	const rgb = [+match[1], +match[2], +match[3]];
	const max = Math.max(...rgb);
	return max <= 110 && max - Math.min(...rgb) <= 24;
}

// Cards of collected pages live in a hidden frame: use that frame's styles.
export function subscribedBadges(card) {
	const view = card.ownerDocument.defaultView;
	return [...card.querySelectorAll(CHECK_ICON_SELECTOR)]
		.map((icon) => icon.parentElement)
		.filter((badge) => badge && isNeutralBadge(view.getComputedStyle(badge).backgroundColor));
}

export function isSubscribed(card) {
	const view = card.ownerDocument.defaultView;
	// Hidden: unsubscribed since, which Steam's badge does not follow.
	if (subscribedBadges(card).some((badge) => badge.style.display !== 'none')) return true;
	// Computed display is the element's own value, unaffected by the card
	// itself being hidden by this script.
	for (const icon of card.querySelectorAll(LEGACY_SUBSCRIBED_SELECTOR)) {
		if (view.getComputedStyle(icon).display !== 'none') return true;
	}
	return card.querySelector(COLLECTION_SUBSCRIBED_SELECTOR) !== null;
}

// Leave already sorted containers untouched so moves don't trigger another pass.
export function sortCards(items, cardById) {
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
