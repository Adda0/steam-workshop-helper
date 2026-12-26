import { isId, isItem, isRecord } from './checks.js';
import { goneIds, itemSummaries } from './details.js';
import { hooks } from './hooks.js';
import { recordSync } from './sync-record.js';

const SUBS_KEY = 'mySubscriptions';
// { fetchedAt, items: [{ id, title, appid }] } from the account's own list, plus
// what was subscribed to or seen marked since. fetchedAt is null while the list
// holds only the latter.
export let mySubs = GM_getValue(SUBS_KEY, null);
export let savedIds = new Set(mySubs?.items.map(({ id }) => id));
// The next two are read from storage each time: another tab may have changed
// them.
const UPDATES_KEY = 'subscriptionUpdateTimes';
// Last seen time_updated per subscribed item, for the What Changed check.
const readUpdateTimes = () => GM_getValue(UPDATES_KEY, {});
const SNAPSHOTS_KEY = 'subscriptionSnapshots';
// name -> { at, items } snapshots of the subscribed list.
export const readSnapshots = () => GM_getValue(SNAPSHOTS_KEY, {});

// Items whose mark was noticed on this page.
const noticedIds = new Set();

function useSubscriptions(subs) {
	mySubs = subs;
	savedIds = new Set(subs?.items.map(({ id }) => id));
}

// Before every change: another tab may have changed the list too.
function syncSubscriptions() {
	useSubscriptions(GM_getValue(SUBS_KEY, null));
}

function saveSubscriptions(subs) {
	useSubscriptions(subs);
	GM_setValue(SUBS_KEY, mySubs);
	hooks.updateReviewButtons();
}

// Returns whether any item was new.
function appendSubscriptions(items) {
	syncSubscriptions();
	const added = items.filter(({ id }) => !savedIds.has(id));
	if (added.length === 0) return false;
	saveSubscriptions({
		fetchedAt: mySubs?.fetchedAt ?? null,
		items: [
			...(mySubs?.items ?? []),
			...added.map(({ id, title, appid }) => ({ id, title: title || id, appid: String(appid ?? '') })),
		],
	});
	return true;
}

// Loading takes minutes, so what was added since it started, when the list held
// `before`, is kept.
export function replaceSubscriptions(items, before = savedIds) {
	syncSubscriptions();
	const loaded = new Set(items.map(({ id }) => id));
	const added = (mySubs?.items ?? []).filter(({ id }) => !before.has(id) && !loaded.has(id));
	saveSubscriptions({ fetchedAt: Date.now(), items: [...items, ...added] });
	hooks.applyFilter();
}

export function addSubscriptions(items) {
	if (appendSubscriptions(items)) hooks.applyFilter();
}

// Saves items Steam marks as subscribed. A mark counts once per page load: it
// can outlive unsubscribing, and must not bring the item back then. Runs in the
// filter pass, so it does not start another one.
export function noticeSubscriptions(items) {
	const fresh = items.filter(({ id }) => !noticedIds.has(id));
	for (const { id } of fresh) noticedIds.add(id);
	const unsaved = fresh.filter(({ id }) => !savedIds.has(id));
	if (unsaved.length > 0) appendSubscriptions(unsaved);
}

export function removeSubscription(id) {
	syncSubscriptions();
	if (!savedIds.has(id)) return;
	saveSubscriptions({ ...mySubs, items: mySubs.items.filter((item) => item.id !== id) });
	hooks.applyFilter();
}

export function isSavedSubscription(id) {
	return savedIds.has(id);
}

// The items whose details are loaded.
export function availableSubscriptions() {
	return mySubs.items.filter((item) => itemSummaries.get(item.id));
}

// For a review of what to keep: least recently updated first, of one game if
// `appid` is known.
export function cleanupItems(appid) {
	const updated = ({ id }) => itemSummaries.get(id).time_updated;
	return availableSubscriptions()
		.filter(({ id }) => !appid || String(itemSummaries.get(id).consumer_app_id) === appid)
		.sort((a, b) => updated(a) - updated(b))
		.map(({ id, title }) => ({ id, title, cleanup: true }));
}

// The others: gone from the Workshop, or left unanswered by Steam.
export function vanishedSubscriptions() {
	const missing = mySubs.items.filter((item) => !itemSummaries.get(item.id));
	return {
		gone: missing.filter(({ id }) => goneIds.has(id)),
		unanswered: missing.filter(({ id }) => !goneIds.has(id)),
	};
}

export function markVersionsSeen(items) {
	const updateTimes = readUpdateTimes();
	for (const { id } of items) updateTimes[id] = itemSummaries.get(id).time_updated;
	GM_setValue(UPDATES_KEY, updateTimes);
}

// The items updated since they were marked as seen. Those without a baseline,
// such as new subscriptions, start from their current version; null when that
// is all of them, as there was nothing to compare with.
export function checkForUpdates(items) {
	const updateTimes = readUpdateTimes();
	const fresh = items.filter(({ id }) => updateTimes[id] === undefined);
	if (fresh.length > 0) markVersionsSeen(fresh);
	if (fresh.length === items.length) return null;
	return items.filter(({ id }) => itemSummaries.get(id).time_updated > updateTimes[id]);
}

// Counting alone would name an existing snapshot again after deleting another.
export function freeSnapshotName() {
	const snapshots = readSnapshots();
	let number = Object.keys(snapshots).length + 1;
	while (Object.hasOwn(snapshots, `Snapshot ${number}`)) number++;
	return `Snapshot ${number}`;
}

export function saveSnapshot(name) {
	GM_setValue(SNAPSHOTS_KEY, { ...readSnapshots(), [name]: { at: Date.now(), items: mySubs.items } });
}

export function deleteSnapshot(name) {
	const snapshots = readSnapshots();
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

// Stores the valid entries of a backup besides those `read` returns.
function restoreEntries(key, read, saved, valid) {
	const entries = Object.entries(saved).filter(valid);
	GM_setValue(key, { ...read(), ...Object.fromEntries(entries) });
	return entries.length;
}

const isSnapshot = ([, value]) =>
	isRecord(value) && Number.isFinite(value.at) && Array.isArray(value.items) && value.items.every(isItem);

export const snapshotsBackup = {
	accepts: isRecord,
	read: readSnapshots,
	restore: (saved) => restoreEntries(SNAPSHOTS_KEY, readSnapshots, saved, isSnapshot),
};

export const updateTimesBackup = {
	accepts: isRecord,
	read: readUpdateTimes,
	restore: (saved) =>
		restoreEntries(UPDATES_KEY, readUpdateTimes, saved, ([id, time]) => isId(id) && Number.isFinite(time)),
};

export const snapshotsSync = recordSync(SNAPSHOTS_KEY, {
	isValid: (name, value) => isSnapshot([name, value]),
	// Two browsers may both have made a "Snapshot 1".
	copyKey(name, taken) {
		let number = 2;
		while (taken(`${name} (${number})`)) number++;
		return `${name} (${number})`;
	},
});
export const updateTimesSync = recordSync(UPDATES_KEY, {
	isValid: (id, time) => isId(id) && Number.isFinite(time),
	merge: Math.max,
});
