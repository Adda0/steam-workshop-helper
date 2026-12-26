import { abandonBulkSubscribe, subscribing } from './bulk-subscribe.js';
import { updateCardActions } from './card-actions.js';
import { updateNote } from './card-info.js';
import { findCards, findPagedCards, sortCards } from './cards.js';
import { resetCollected } from './collect.js';
import {
	clearCollectedView,
	mountCollectedView,
	restoreCollectedOrder,
	updateCollectedCard,
} from './collected-view.js';
import { detailsPageItem } from './compare.js';
import { itemView, needsDetails } from './item-view.js';
import { cardItem, collected, setKnownItems, setListedItems } from './listing.js';
import { log } from './log.js';
import { IS_PAGED_LIST, ITEM_SUBSCRIBE_SELECTOR, listingKey, pageAppId } from './page.js';
import {
	updateButton,
	updateCollectButtons,
	updateCopyButton,
	updateOpenButton,
	updateReviewButtons,
	updateStatus,
	updateSubscribeAllButton,
	updateVersionSelects,
} from './panel-updates.js';
import { seenIds, watchSeen } from './seen.js';
import { settings } from './settings.js';
import { sortComparator } from './sorts.js';
import {
	addSubscriptions,
	isSavedSubscription,
	noticeSubscriptions,
	removeSubscription,
} from './subscription-store.js';
import { forgetListingApp, selectListingApp, updateKnownVersions } from './versions.js';
import { allowDetailsRetry, loadMissingDetails } from './view-details.js';

const DIM_OPACITY = '0.3';
let collectKey = null;

let pageItemSubscribed = false;

// What Steam's button on an item's own page says has to reach the saved list as
// well.
function followItemPage() {
	const subscribed = Boolean(document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.classList.contains('toggled'));
	if (subscribed === pageItemSubscribed) return;
	pageItemSubscribed = subscribed;
	const item = detailsPageItem();
	if (!item) return;
	if (subscribed) addSubscriptions([item]);
	else removeSubscription(item.id);
}

function applyCardView(card, item) {
	const view = itemView(item);
	const display = view === 'hide' ? 'none' : '';
	const faded = settings.seenMode === 'fade' && seenIds.has(item.id);
	const opacity = view === 'dim' || faded ? DIM_OPACITY : '';
	if (card.style.display !== display) card.style.display = display;
	if (card.style.opacity !== opacity) card.style.opacity = opacity;
	updateNote(card, item);
	updateCardActions(card, item);
	watchSeen(card, item);
}

export function applyFilter() {
	followItemPage();
	forgetOtherListing();
	const cards = IS_PAGED_LIST ? findPagedCards() : findCards();
	const appid = pageAppId();
	selectListingApp(appid);
	const known = new Map();
	const cardsById = new Map();

	for (const card of cards) {
		const item = cardItem(card, appid);
		if (item.id) {
			known.set(item.id, item);
			cardsById.set(item.id, card);
		}

		applyCardView(card, item);
	}
	// When Steam re-renders, its live card wins over the saved snapshot.
	for (const [id, snapshot] of collected) {
		const duplicate = known.has(id);
		const item = !snapshot.subscribed && isSavedSubscription(id) ? { ...snapshot, subscribed: true } : snapshot;
		const card = updateCollectedCard(item, duplicate);
		if (duplicate) continue;
		known.set(id, item);
		if (card) {
			cardsById.set(id, card);
			applyCardView(card, item);
		}
	}

	const items = [...known.values()];
	setKnownItems(items, cardsById);
	// A bulk run saves its items itself, all at once: the list can be long.
	if (!subscribing) noticeSubscriptions(items.filter((item) => item.subscribed));
	updateKnownVersions(items);
	updateVersionSelects();
	if (settings.sortOrder !== 'page') {
		items.sort(sortComparator(settings.sortOrder));
		sortCards(items, cardsById);
	} else if (collected.size) {
		restoreCollectedOrder(collected.values());
	}
	// Keep the continuation after the native cards, even when sorting moves them.
	if (IS_PAGED_LIST) mountCollectedView(cards.at(-1));
	const subscribedCount = items.filter((item) => item.subscribed).length;
	setListedItems(items.filter((item) => itemView(item) === 'show'));
	updateOpenButton();
	updateReviewButtons();
	updateSubscribeAllButton();
	updateCopyButton();
	updateCollectButtons();
	updateButton();
	updateStatus(cards.length, subscribedCount, items.length);
	// Items can appear at any time: collected pages, React navigation.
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
	clearCollectedView();
	abandonBulkSubscribe();
}
