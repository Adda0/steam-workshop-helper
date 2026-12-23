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

export function saveTrackedCollections() {
	GM_setValue(TRACKED_COLLECTIONS_KEY, trackedCollections);
	trackedIndex = null;
}
