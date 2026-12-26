import {
	cardTitle,
	isSubscribed,
	ITEM_LINK_SELECTOR,
	itemId,
	LEGACY_SUBSCRIBED_SELECTOR,
	subscribedBadges,
} from './cards.js';
import { hooks } from './hooks.js';
import { showPageSubscribed } from './page.js';
import { isSavedSubscription, removeSubscription } from './subscription-store.js';

// Items of other pages of the same listing, by ID, for open and copy.
export const collected = new Map();
export let listedItems = [];
// Every item of the page and the collected pages, listed or not.
export let knownItems = [];
// Steam's list endpoints do not add a React badge after subscribing.
const subscribedItemIds = new Set();
let cardsById = new Map();

export function setKnownItems(items, cards) {
	knownItems = items;
	cardsById = cards;
}

export function setListedItems(items) {
	listedItems = items;
}

// Steam does not always tell the page what you are subscribed to, so the saved
// list counts too.
function isRemembered(id) {
	return subscribedItemIds.has(id) || isSavedSubscription(id);
}

export function cardItem(card, appid) {
	const link = card.querySelector(ITEM_LINK_SELECTOR);
	const id = link && itemId(link);
	return {
		id,
		// User workshop lists can mix apps; their cards carry their own.
		appid: card.querySelector('[data-appid]')?.dataset.appid ?? appid,
		title: cardTitle(card),
		subscribed: isSubscribed(card) || isRemembered(id),
	};
}

export function isKnownSubscribed(id) {
	const card = cardsById.get(id);
	return isRemembered(id) || Boolean(collected.get(id)?.subscribed || (card && isSubscribed(card)));
}

export function markItemSubscribed(item, subscribed = true) {
	if (subscribed) subscribedItemIds.add(item.id);
	else subscribedItemIds.delete(item.id);
	const collectedItem = collected.get(item.id);
	if (collectedItem) collected.set(item.id, { ...collectedItem, subscribed });
	showPageSubscribed(item.id, subscribed);
	const card = cardsById.get(item.id);
	if (!card) return;
	for (const badge of subscribedBadges(card)) badge.style.display = subscribed ? '' : 'none';
	for (const icon of card.querySelectorAll(LEGACY_SUBSCRIBED_SELECTOR))
		icon.style.display = subscribed ? 'block' : 'none';
	card.querySelector('.general_btn.subscribe')?.classList.toggle('toggled', subscribed);
}

// After Steam confirmed unsubscribing.
export function forgetSubscription(item) {
	markItemSubscribed(item, false);
	removeSubscription(item.id);
	hooks.applyFilter();
}
