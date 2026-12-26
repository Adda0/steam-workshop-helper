import { hooks } from './hooks.js';
import { listedItems, markItemSubscribed } from './listing.js';
import { requestSubscribe, steamSessionId } from './steam-requests.js';
import { addSubscriptions } from './subscription-store.js';

const BULK_UNDO_KEY = 'lastBulkSubscribe';
// Items the last Subscribe to Listed run actually subscribed, for undo.
export let lastBulk = GM_getValue(BULK_UNDO_KEY, null);
export let subscribing = false;
export let subscribeProgress = '';
export let subscribeNotice = '';
let subscribeRun = 0;

function saveLastBulk(value) {
	lastBulk = value;
	GM_setValue(BULK_UNDO_KEY, lastBulk);
}

// After undoing `bulk` except for `items`. A newer run of another tab stays.
export function saveUndoRest(bulk, items) {
	const stored = GM_getValue(BULK_UNDO_KEY, null);
	if (stored?.at !== bulk.at) lastBulk = stored;
	else saveLastBulk(items.length > 0 ? { ...bulk, items } : null);
}

// Leaves a running batch: its remaining items belong to another listing.
export function abandonBulkSubscribe() {
	subscribeRun++;
	subscribing = false;
	subscribeNotice = '';
}

function showSubscribeNotice(text) {
	subscribeNotice = text;
	hooks.updateSubscribeAllButton();
	const run = subscribeRun;
	setTimeout(() => {
		if (run !== subscribeRun) return;
		subscribeNotice = '';
		hooks.updateSubscribeAllButton();
	}, 4000);
}

export async function subscribeToListedItems() {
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
	const doneItems = [];
	try {
		for (let index = 0; index < items.length; index++) {
			const item = items[index];
			subscribeProgress = `Subscribing ${index + 1}/${items.length}`;
			hooks.updateSubscribeAllButton();
			try {
				await requestSubscribe(item, sessionid);
				doneItems.push(item);
				if (run !== subscribeRun) return;
				markItemSubscribed(item);
				subscribed++;
			} catch (error) {
				if (run !== subscribeRun) return;
				failed++;
				console.error(`[HideSubscribed] subscribing to ${item.id} failed:`, error);
			}
			hooks.applyFilter();
		}
	} finally {
		// Also when the run was abandoned.
		addSubscriptions(doneItems);
	}
	if (run !== subscribeRun) return;
	subscribing = false;
	if (doneItems.length > 0) {
		saveLastBulk({ at: Date.now(), items: doneItems.map(({ id, title, appid }) => ({ id, title, appid })) });
	}
	hooks.applyFilter();
	showSubscribeNotice(`Subscribed ${subscribed}` + (failed ? `, ${failed} Failed` : ''));
}
