import { itemSummaries } from './details.js';
import { hooks } from './hooks.js';

const SUBS_KEY = 'mySubscriptions';
// { fetchedAt, items: [{ id, title, appid }] } from the account's own list.
export let mySubs = GM_getValue(SUBS_KEY, null);
let savedIds = new Set(mySubs?.items.map(({ id }) => id));
const UPDATES_KEY = 'subscriptionUpdateTimes';
// Last seen time_updated per subscribed item, for the What Changed check.
const updateTimes = GM_getValue(UPDATES_KEY, {});
const SNAPSHOTS_KEY = 'subscriptionSnapshots';
// name -> { at, items } snapshots of the subscribed list.
export const snapshots = GM_getValue(SNAPSHOTS_KEY, {});

function saveSubscriptions(subs) {
	mySubs = subs;
	savedIds = new Set(subs.items.map(({ id }) => id));
	GM_setValue(SUBS_KEY, mySubs);
	hooks.applyFilter();
}

export function replaceSubscriptions(items) {
	saveSubscriptions({ fetchedAt: Date.now(), items });
}

export function addSubscriptions(items) {
	saveSubscriptions({ ...mySubs, items: [...mySubs.items, ...items] });
}

export function removeSubscription(id) {
	if (savedIds.has(id)) saveSubscriptions({ ...mySubs, items: mySubs.items.filter((item) => item.id !== id) });
}

export function isSavedSubscription(id) {
	return savedIds.has(id);
}

// The items whose details are loaded; the others are gone from the Workshop.
export function availableSubscriptions() {
	return mySubs.items.filter((item) => itemSummaries.get(item.id));
}

export function vanishedSubscriptions() {
	return mySubs.items.filter((item) => !itemSummaries.get(item.id));
}

export function markVersionsSeen(items) {
	for (const { id } of items) updateTimes[id] = itemSummaries.get(id).time_updated;
	GM_setValue(UPDATES_KEY, updateTimes);
}

// The items updated since they were marked as seen. Those without a baseline,
// such as new subscriptions, start from their current version; null when that
// is all of them, as there was nothing to compare with.
export function checkForUpdates(items) {
	const fresh = items.filter(({ id }) => updateTimes[id] === undefined);
	if (fresh.length > 0) markVersionsSeen(fresh);
	if (fresh.length === items.length) return null;
	return items.filter(({ id }) => itemSummaries.get(id).time_updated > updateTimes[id]);
}

export function saveSnapshot(name) {
	snapshots[name] = { at: Date.now(), items: mySubs.items };
	GM_setValue(SNAPSHOTS_KEY, snapshots);
}

export function deleteSnapshot(name) {
	delete snapshots[name];
	GM_setValue(SNAPSHOTS_KEY, snapshots);
}

// What was subscribed since the snapshot, and what is missing from it now.
export function compareWithSnapshot({ items }) {
	const current = new Set(mySubs.items.map(({ id }) => id));
	const before = new Set(items.map(({ id }) => id));
	return {
		added: mySubs.items.filter(({ id }) => !before.has(id)),
		missing: items.filter(({ id }) => !current.has(id)),
	};
}
