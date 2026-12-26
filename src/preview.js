import { activeListStatus } from './active-profile-status.js';
import { bbLink, renderBBCode } from './bbcode.js';
import { createPreviewCompatibility } from './compatibility-reports.js';
import { DETAILS_BATCH, fetchDetails, itemDetails } from './details.js';
import { makeDialog, makeDialogButton, setControlDisabled, setControlLabel, setText, setTitle } from './dom.js';
import { addHideRule } from './hide-rules.js';
import { icon } from './icons.js';
import { hooks } from './hooks.js';
import { parseItemPage } from './item-page.js';
import { forgetSubscription, isKnownSubscribed, markItemSubscribed } from './listing.js';
import { notInterested, setNotInterested } from './not-interested.js';
import { updatePreviewReplacements } from './replacement-suggestions.js';
import { previewFacts, previewHints, subscribeButton } from './preview-facts.js';
import { RIMWORLD_APP_ID } from './replacements.js';
import { review, saveReview, syncReview } from './review-queue.js';
import { leaveItem, toggleNotInterested } from './review.js';
import { requestSubscribe, requestUnsubscribe, steamSessionId } from './steam-requests.js';
import { ITEM_URL_PREFIX } from './steam.js';
import { addSubscriptions, noticeSubscriptions } from './subscription-store.js';

const REVIEW_TAB = 'steam-workshop-helper-review';
// Three columns; keep in step with the media queries in styles.js.
const WIDE_LAYOUT = '(min-width: 1200px)';
const UPCOMING_SHOWN = 5;
let wide = null;
// Asks Steam's image server for a scaled-down copy; originals can be megabytes.
const PREVIEW_IMAGE_QUERY = '?imw=640&imh=360&ima=fit&impolicy=Letterbox&letterbox=false';
// The strip's thumbnails: a long row of them has to stay cheap.
const PREVIEW_SHOT_QUERY = '?imw=150&imh=150&ima=fit&impolicy=Letterbox&letterbox=false';
let preview = null;
let previewParts = null;
let previewLoading = false;
let previewFailed = false;
// A card previewed on its own, without a review queue: same dialog, but
// nothing is stored and moving on just closes it.
let singlePreview = null;
function previewQueue() {
	return singlePreview ?? review;
}
// Never shown: loads the next item's image ahead, into the browser's cache.
const previewPreload = document.createElement('img');
// Item ID -> 'busy' or 'failed' for subscribing from the preview, 'removing' or
// 'removeFailed' for unsubscribing.
const previewSubscribes = new Map();
// Unsubscribed from the preview since the pages in itemPages were read.
const unsubscribed = new Set();
// Item IDs the preview fetched the page of: -> the parsed page, or null when
// it did not load, so a broken page is not retried on every render.
const itemPages = new Map();

// Moves on from the previewed item of the review.
function leavePreviewed(postpone = false) {
	previewFailed = false;
	leaveItem(review.position, postpone);
}

// The user may have moved on while Steam answered.
function leaveDecided(id) {
	syncReview();
	if (!singlePreview && review?.items[review.position]?.id === id) leavePreviewed();
}

// The preview shows Web API details instead of loading item pages: one
// request covers DETAILS_BATCH items, against ~100 requests per item page.
export function openPreview() {
	singlePreview = null;
	previewFailed = false;
	if (!preview.open) preview.showModal();
	updatePreview();
	previewParts.next.focus();
}

export function openCardPreview({ id, title, appid }) {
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
	const start = queue.position - (queue.position % DETAILS_BATCH);
	try {
		await fetchDetails(queue.items.slice(start, start + DETAILS_BATCH), () => {});
	} catch (error) {
		console.error('[HideSubscribed] fetching preview details failed:', error);
		previewFailed = true;
	}
	previewLoading = false;
	updatePreview();
}

// Required items are on no list and in no API answer: they are only in the
// item's own page. Fetching its HTML costs one request, as fetch loads
// neither images nor scripts.
async function loadItemPage(id) {
	itemPages.set(id, false);
	try {
		const response = await fetch(ITEM_URL_PREFIX + id, { credentials: 'same-origin' });
		if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
		const page = parseItemPage(await response.text());
		itemPages.set(id, page);
		// The page may have been on its way while the user unsubscribed.
		if (unsubscribed.has(id)) page.subscribed = false;
		if (page.subscribed && !isKnownSubscribed(id)) {
			markItemSubscribed({ id });
			hooks.applyFilter();
		}
	} catch (error) {
		console.error(`[HideSubscribed] fetching the page of ${id} failed:`, error);
		// Without this the item would stay "loading" forever and the box
		// would never say that its required items are unknown.
		itemPages.set(id, null);
	}
	updatePreview();
}

// An unknown page yields none, so nothing is claimed about an item whose
// page is still on its way or did not load.
function missingRequired(id) {
	const page = itemPages.get(id);
	return page ? page.required.filter((item) => !item.subscribed || unsubscribed.has(item.id)) : [];
}

async function subscribeFromPreview(includeRequired = false) {
	const queue = previewQueue();
	const item = queue.items[queue.position];
	const { id } = item;
	previewSubscribes.set(id, 'busy');
	updatePreview();
	// The button is disabled now, which would drop the keyboard focus.
	previewParts.next.focus();
	try {
		// Steam's own "Subscribe to All": it follows the whole chain itself.
		const { title, consumer_app_id: appid } = itemDetails.get(id);
		await requestSubscribe({ id, appid }, steamSessionId(), includeRequired);
		const added = [{ id, title, appid }];
		if (includeRequired) {
			// The page does not name their app; required items share it.
			for (const required of itemPages.get(id)?.required ?? []) added.push({ ...required, appid });
			// Drop what was read from the page: its required items are
			// subscribed now, and only Steam knows the chain it added.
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
		previewSubscribes.set(id, 'failed');
	}
	updatePreview();
}

// Stays on the item, as this takes a decision back instead of making one. In a
// cleanup it is the other way round.
async function unsubscribeFromPreview() {
	const queue = previewQueue();
	const { id, cleanup } = queue.items[queue.position];
	previewSubscribes.set(id, 'removing');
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
		previewSubscribes.set(id, 'removeFailed');
	}
	updatePreview();
}

function toggleSubscription() {
	const queue = previewQueue();
	if (isKnownSubscribed(queue.items[queue.position].id)) unsubscribeFromPreview();
	else subscribeFromPreview();
}

function renderFacts(details, page) {
	const facts = document.createElement('div');
	facts.className = 'swh-facts';
	for (const { label, value, title, url } of previewFacts(details, page?.facts)) {
		const fact = url ? bbLink(url) : document.createElement('span');
		const number = document.createElement('strong');
		number.textContent = value;
		if (title) fact.title = title;
		fact.append(number, document.createTextNode(label));
		facts.append(fact);
	}
	const tags = document.createElement('div');
	tags.className = 'swh-tags';
	for (const { tag } of details.tags) {
		const chip = document.createElement('span');
		chip.textContent = tag;
		tags.append(chip);
	}
	return [facts, tags];
}

// Called on every filter pass: rebuilt only when a line changed.
function showLines(box, lines) {
	const key = lines.join('\n');
	if (box.dataset.lines === key) return;
	box.dataset.lines = key;
	box.hidden = lines.length === 0;
	box.replaceChildren(
		...lines.map((line) => {
			const row = document.createElement('div');
			row.textContent = line;
			return row;
		}),
	);
}

function upcomingTitles({ items, position }) {
	return items
		.slice(position + 1, position + 1 + UPCOMING_SHOWN)
		.map(({ id, title }, index) => `${position + 2 + index}. ${itemDetails.get(id)?.title || title || id}`);
}

export function updatePreview() {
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
		// Endless mode is loading the next page past the old queue's end.
		previewParts.title.textContent = 'Loading the next page…';
		previewParts.meta.textContent = '';
		previewParts.description.textContent = '';
		updatePreviewReplacements(previewParts.replacements, '');
		previewParts.compatibility.update('');
		setText(previewParts.activeStatus, '');
		setText(previewParts.position, '');
		showLines(previewParts.hints, []);
		showLines(previewParts.upcoming, []);
		for (const name of ['required', 'shotsBox', 'shotsToggle']) previewParts[name].hidden = true;
		previewParts.image.removeAttribute('src');
		previewParts.page.removeAttribute('href');
		previewParts.next.disabled = true;
		previewParts.later.disabled = true;
		previewParts.keep.disabled = true;
		previewParts.reject.disabled = true;
		previewParts.subscribe.disabled = true;
		return;
	}
	const details = itemDetails.get(item.id);
	if (details === undefined && !previewLoading && !previewFailed) loadPreviewDetails();
	const appid = details?.consumer_app_id ?? item.appid;
	const rimworldId = String(appid) === RIMWORLD_APP_ID ? item.id : '';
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
		next,
	} = previewParts;
	previewParts.page.href = ITEM_URL_PREFIX + item.id;
	if (!itemPages.has(item.id)) loadItemPage(item.id);
	const page = itemPages.get(item.id);
	// Saving needs the app, which only the details have.
	if (page?.subscribed && details)
		noticeSubscriptions([{ id: item.id, title: details.title, appid: details.consumer_app_id }]);
	const missing = missingRequired(item.id);
	// Everything re-renders once the page arrives: an empty box while it is
	// still on its way would otherwise read as "no required items".
	const pageState = page === undefined ? 'new' : page === false ? 'busy' : page === null ? 'failed' : 'ready';
	const shown = `${item.id}:${details !== undefined || previewFailed}:${pageState}:${wide.matches}`;
	if (preview.dataset.shown !== shown) {
		preview.dataset.shown = shown;
		title.textContent = details?.title || item.title || item.id;
		const shots = page?.shots ?? [];
		setText(shotsToggle, shots.length > 1 ? `Screenshots (${shots.length})` : '');
		shotsToggle.hidden = shots.length < 2;
		shotsBox.hidden = true;
		shotsBox.replaceChildren();
		if (page === null || missing.length > 0) {
			requiredBox.hidden = false;
			requiredBox.replaceChildren(
				document.createTextNode(
					page === null
						? "Steam's page for this item did not load, so its required items are unknown."
						: `This item requires ${missing.length === 1 ? '1 other item' : `${missing.length} other items`} you are not subscribed to: `,
				),
			);
			// No missing.entries(): Prototype.js on old pages replaces it.
			missing.forEach((required, index) => {
				if (index > 0) requiredBox.append(document.createTextNode(', '));
				const link = bbLink(ITEM_URL_PREFIX + required.id);
				link.textContent = required.title;
				requiredBox.append(link);
			});
		} else {
			requiredBox.hidden = true;
			requiredBox.replaceChildren();
		}
		// Dropping src first keeps the previous item's image from lingering.
		image.removeAttribute('src');
		image.style.display = details?.preview_url ? '' : 'none';
		if (details?.preview_url) image.src = details.preview_url + PREVIEW_IMAGE_QUERY;
		if (details) {
			meta.replaceChildren(...renderFacts(details, page));
			description.replaceChildren(renderBBCode(details.description));
		} else {
			meta.textContent =
				details === undefined && !previewFailed
					? 'Loading…'
					: 'Steam provided no details; use Full Page instead.';
			description.replaceChildren();
		}
		if (wide.matches && shots.length > 1) openShots(shots);
		for (const scroller of [body, media, side, description]) scroller.scrollTop = 0;
		const upcoming = itemDetails.get(items[position + 1]?.id)?.preview_url;
		if (upcoming) previewPreload.src = upcoming + PREVIEW_IMAGE_QUERY;
	}

	const subscribed = isKnownSubscribed(item.id);
	const state = previewSubscribes.get(item.id);
	const busy = state === 'busy' || state === 'removing';
	setControlDisabled(subscribeRequired, missing.length === 0 || busy || !details);
	const button = subscribeButton(subscribed, state, missing.length, item.cleanup);
	setText(subscribe, button.text);
	setTitle(subscribe, button.title);
	setControlDisabled(subscribe, busy || !details);
	subscribe.classList.toggle('swh-unsubscribe', subscribed);
	const rejected = notInterested.has(item.id);
	if (reject.dataset.rejected !== String(rejected)) {
		reject.dataset.rejected = rejected;
		reject.classList.toggle('swh-undo', rejected);
		reject.replaceChildren(
			icon(rejected ? 'unreject' : 'reject'),
			document.createTextNode(rejected ? 'Undo Not Interested' : 'Not Interested'),
		);
		setTitle(
			reject,
			rejected
				? 'You hid this item: show it in the lists again, and stay on it (X)'
				: 'Hide this item from every list until you restore it, and move on (X)',
		);
	}
	// Hidden buttons are disabled too: the keyboard shortcuts click them.
	const canKeep = Boolean(item.cleanup) && subscribed;
	keep.hidden = !canKeep;
	setControlDisabled(keep, !canKeep || busy);
	reject.hidden = canKeep;
	setControlDisabled(reject, canKeep || (subscribed && !rejected));
	// A lone card preview has no queue to move through. Disabled buttons
	// also swallow the keyboard shortcuts, which click them.
	for (const control of [previous, later, next]) {
		control.hidden = single;
		control.disabled = single;
	}
	later.disabled ||= position + 1 === items.length;
	previous.disabled ||= position === 0;
	const upcoming = items[position + 1];
	setControlLabel(
		next,
		upcoming
			? `Next item (${position + 1}/${items.length}): ${upcoming.title || upcoming.id} (→)`
			: `Finish review (${position + 1}/${items.length}) (→)`,
	);
	setText(previewParts.position, single ? '' : `${position + 1}/${items.length}`);
	previewParts.hideAuthor.hidden = !details?.creator;
}
// The strip is built on the first click, so an item's screenshots cost
// nothing unless they are asked for.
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
			const thumb = document.createElement('img');
			thumb.src = shot + PREVIEW_SHOT_QUERY;
			thumb.alt = `Screenshot ${index + 1} of ${shots.length}`;
			thumb.loading = 'lazy';
			thumb.addEventListener('click', () =>
				enlargeShot(thumb.classList.contains('swh-shot-active') ? null : thumb, shot),
			);
			shotsBox.append(thumb);
		});
	}
	shotsBox.hidden = false;
	setText(shotsToggle, `Hide Screenshots (${shots.length})`);
}

// Without a thumbnail, the item's own preview image comes back.
function enlargeShot(thumb, shot) {
	const { image, shotsBox } = previewParts;
	const queue = previewQueue();
	const url = thumb ? shot : itemDetails.get(queue.items[queue.position].id)?.preview_url;
	image.style.display = url ? '' : 'none';
	if (url) image.src = url + PREVIEW_IMAGE_QUERY;
	for (const other of shotsBox.children) other.classList.toggle('swh-shot-active', other === thumb);
}

const PREVIEW_KEYS = {
	arrowleft: 'previous',
	arrowright: 'next',
	s: 'subscribe',
	a: 'subscribeRequired',
	k: 'keep',
	x: 'reject',
	l: 'later',
	o: 'page',
};
const PREVIEW_SCROLL_KEYS = { arrowup: -80, arrowdown: 80 };

// In the wide layout the description scrolls, otherwise the whole body does;
// the one that has nothing to scroll ignores the call.
function scrollPreview(distance) {
	previewParts.body.scrollBy(0, distance);
	previewParts.description.scrollBy(0, distance);
}

function handlePreviewKey(event) {
	if (!preview.open || event.ctrlKey || event.altKey || event.metaKey) return;
	const key = event.key.toLowerCase();
	if (Object.hasOwn(PREVIEW_SCROLL_KEYS, key)) scrollPreview(PREVIEW_SCROLL_KEYS[key]);
	else if (Object.hasOwn(PREVIEW_KEYS, key)) {
		// A held key must not decide on item after item.
		if (!event.repeat) previewParts[PREVIEW_KEYS[key]].click();
	} else return;
	event.preventDefault();
}

// A real link, so that the browser can open it in a background tab. No rel:
// noopener would open a new tab each time instead of reusing the review's.
function makePageLink() {
	const link = document.createElement('a');
	link.id = 'hide-subscribed-preview-page';
	// bb_link keeps it from being taken for a card's link.
	link.className = 'swh-review-button bb_link';
	link.textContent = 'Full Page';
	link.addEventListener('click', (event) => {
		if (event.ctrlKey || event.metaKey || event.shiftKey) return;
		event.preventDefault();
		if (link.href) window.open(link.href, singlePreview ? '_blank' : REVIEW_TAB);
	});
	return link;
}

export function createPreview() {
	const makePart = (tag, name) => {
		const part = document.createElement(tag);
		part.id = `hide-subscribed-preview-${name}`;
		return part;
	};
	const { dialog, title } = makeDialog('preview', '', 'Close the preview; Resume Review continues from this item');
	preview = dialog;
	previewParts = {
		title,
		body: makePart('div', 'body'),
		media: makePart('div', 'media'),
		side: makePart('div', 'side'),
		hints: makePart('div', 'hints'),
		upcoming: makePart('div', 'upcoming'),
		image: makePart('img', 'image'),
		shotsBox: makePart('div', 'shots'),
		shotsToggle: makeDialogButton('preview-screenshots', '', toggleShots),
		meta: makePart('div', 'meta'),
		description: makePart('div', 'description'),
		required: makePart('div', 'required'),
		replacements: makePart('div', 'replacements'),
		activeStatus: makePart('div', 'active-status'),
		compatibility: createPreviewCompatibility(),
		position: makePart('span', 'position'),
		previous: makeDialogButton('preview-previous', 'Previous', previousPreview),
		subscribe: makeDialogButton('preview-subscribe', 'Subscribe', toggleSubscription),
		subscribeRequired: makeDialogButton('preview-subscribe-required', 'Subscribe with Required', () =>
			subscribeFromPreview(true),
		),
		keep: makeDialogButton('preview-keep', 'Keep', () => leavePreviewed()),
		reject: makeDialogButton('preview-reject', '', () => {
			if (singlePreview) {
				const item = singlePreview.items[0];
				setNotInterested(item, !notInterested.has(item.id));
			} else if (toggleNotInterested(review.position)) leavePreviewed();
		}),
		later: makeDialogButton('preview-later', 'Later', () => leavePreviewed(true)),
		page: makePageLink(),
		next: makeDialogButton('preview-next', '', () => leavePreviewed()),
		hideAuthor: makeDialogButton('preview-hide-author', 'Hide Author', () => {
			const queue = previewQueue();
			const shown = queue.items[queue.position];
			const d = itemDetails.get(shown.id);
			if (!d?.creator) return;
			addHideRule({
				type: 'author',
				value: String(d.creator),
				label: `Author ${d.creator} (via ${d.title})`,
			});
		}),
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
		next,
	} = previewParts;
	body.className = 'swh-dialog-body';
	previous.replaceChildren(icon('previous'));
	setControlLabel(previous, 'Previous item (←)');
	subscribeRequired.title = 'Subscribe to this item and to everything it requires, however deep, and move on (A)';
	keep.title = 'Stay subscribed to this item, and move on (K)';
	shotsToggle.className = 'swh-shots-toggle';
	shotsToggle.hidden = true;
	shotsToggle.title = 'Show every screenshot of this item, and click one to enlarge it';
	shotsBox.hidden = true;
	requiredBox.hidden = true;
	replacements.className = 'swh-replacement';
	replacements.hidden = true;
	later.title = 'Move this item to the end of the review (L)';
	page.title =
		'Open the item’s Steam page in the review tab, where the review can continue too (O); middle-click or Ctrl+click opens it in the background';
	next.title = 'Move on without deciding (→)';
	image.alt = '';
	media.append(image, meta, shotsToggle, shotsBox);
	side.append(
		previewParts.activeStatus,
		requiredBox,
		replacements,
		previewParts.hints,
		previewParts.compatibility.control,
		previewParts.upcoming,
	);
	body.append(media, side, description);
	for (const [key, name] of Object.entries(PREVIEW_KEYS))
		if (key.length === 1) previewParts[name].dataset.key = key.toUpperCase();
	wide = window.matchMedia(WIDE_LAYOUT);
	wide.addEventListener('change', updatePreview);
	previewParts.compatibility.control.open = wide.matches;
	const actions = makePart('div', 'actions');
	actions.className = 'swh-dialog-row';
	const navigation = document.createElement('div');
	navigation.className = 'swh-review-navigation';
	next.replaceChildren(icon('next'));
	navigation.append(previewParts.position, previous, next);
	actions.append(subscribe, subscribeRequired, keep, reject, later, page, previewParts.hideAuthor, navigation);
	previewParts.hideAuthor.title = 'Hide every item by this author, until you remove the rule';
	preview.append(body, actions);
	preview.addEventListener('close', () => {
		singlePreview = null;
	});
	// On the document: a click into the text or a disabled button takes the
	// focus, and with it key events, out of the dialog.
	document.addEventListener('keydown', handlePreviewKey);
	return preview;
}
