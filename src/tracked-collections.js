import { isId, isRecord } from './checks.js';
import { hooks } from './hooks.js';
import { recordSync } from './sync-record.js';

const TRACKED_COLLECTIONS_KEY = 'trackedCollections';
// id -> { title, ids, savedAt }; ids include nested collections' items.
export let trackedCollections = GM_getValue(TRACKED_COLLECTIONS_KEY, {});
// Reverse index item id -> collection titles, rebuilt when tracking changes.
let trackedIndex = null;

export function trackedTitles(itemId) {
	if (!trackedIndex) {
		trackedIndex = new Map();
		for (const collection of Object.values(trackedCollections)) {
			for (const id of collection.ids) {
				if (!trackedIndex.has(id)) trackedIndex.set(id, []);
				trackedIndex.get(id).push(collection.title);
			}
		}
	}
	return trackedIndex.get(itemId) ?? [];
}

// Before every change: another tab may have changed them too.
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

export function trackCollection(id, title, ids) {
	syncTrackedCollections();
	trackedCollections[id] = { title, ids, savedAt: Date.now() };
	saveTrackedCollections();
}

export function untrackCollection(id) {
	syncTrackedCollections();
	delete trackedCollections[id];
	saveTrackedCollections();
}

function isTracked([id, collection]) {
	if (!isId(id) || !isRecord(collection)) return false;
	const { title, ids, savedAt } = collection;
	return typeof title === 'string' && Array.isArray(ids) && ids.every(isId) && Number.isFinite(savedAt);
}

function restoreTrackedCollections(saved) {
	const valid = Object.entries(saved).filter(isTracked);
	syncTrackedCollections();
	Object.assign(trackedCollections, Object.fromEntries(valid));
	saveTrackedCollections();
	return valid.length;
}

export const trackedCollectionsBackup = {
	accepts: isRecord,
	read: () => GM_getValue(TRACKED_COLLECTIONS_KEY, {}),
	restore: restoreTrackedCollections,
};

export const trackedCollectionsSync = recordSync(TRACKED_COLLECTIONS_KEY, {
	isValid: (id, collection) => isTracked([id, collection]),
	merge: (mine, theirs) => (mine.savedAt > theirs.savedAt ? mine : theirs),
	onApply() {
		syncTrackedCollections();
		trackingChanged();
	},
});
