import { changeInBulk } from './bulk-run.js';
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

function showSubscribeNotice(text, duration = 4000) {
	subscribeNotice = text;
	hooks.updateSubscribeAllButton();
	const run = subscribeRun;
	setTimeout(() => {
		if (run !== subscribeRun) return;
		subscribeNotice = '';
		hooks.updateSubscribeAllButton();
	}, duration);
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
	const { changed, failed, left, error } = await changeInBulk(items, (item) => requestSubscribe(item, sessionid), {
		onProgress(position) {
			subscribeProgress = `Subscribing ${position}/${items.length}`;
			hooks.updateSubscribeAllButton();
		},
		onChanged(item) {
			markItemSubscribed(item);
			hooks.applyFilter();
		},
		isAbandoned: () => run !== subscribeRun,
	});
	// Also when the run was abandoned.
	addSubscriptions(changed);
	if (run !== subscribeRun) return;
	subscribing = false;
	if (changed.length > 0) {
		saveLastBulk({ at: Date.now(), items: changed.map(({ id, title, appid }) => ({ id, title, appid })) });
	}
	hooks.applyFilter();
	showSubscribeNotice(
		`Subscribed ${changed.length}` +
			(failed.length > 0 ? `, ${failed.length} Failed` : '') +
			(error ? `, Stopped with ${left.length} Left: ${error.message}` : ''),
		error ? 15000 : 4000,
	);
}
