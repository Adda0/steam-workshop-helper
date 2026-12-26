import { itemId } from './cards.js';
import { isId } from './checks.js';
import { hooks, scheduleApplyFilter } from './hooks.js';
import { saveSetting, settings } from './settings.js';

// Seen items fade, or leave the list entirely in only-new mode. An item
// counts as seen after a second at least half on screen, or once opened.
// The stored list is capped, dropping the oldest IDs first.
const SEEN_KEY = 'seenItems';
const SEEN_CAP = 5000;
export let seenIds = new Set(GM_getValue(SEEN_KEY, []));
let seenObserver = null;
const seenTimers = new Map();
// Marked here since the last save.
const unsavedSeen = new Set();
let seenSaveTimer = null;

// Adds to the stored list instead of replacing it: another tab may have added
// its own items, or cleared the list.
function saveSeen(older = []) {
	clearTimeout(seenSaveTimer);
	const all = new Set([...older, ...GM_getValue(SEEN_KEY, []), ...unsavedSeen]);
	seenIds = new Set([...all].slice(-SEEN_CAP));
	unsavedSeen.clear();
	GM_setValue(SEEN_KEY, [...seenIds]);
}

function saveUnsaved() {
	if (unsavedSeen.size > 0) saveSeen();
}

export function markSeen(id) {
	if (!id || seenIds.has(id)) return;
	seenIds.add(id);
	unsavedSeen.add(id);
	clearTimeout(seenSaveTimer);
	seenSaveTimer = setTimeout(() => saveSeen(), 2000);
	scheduleApplyFilter();
}

export function watchSeen(card, item) {
	if (!item.id) return;
	card.seenItemId = item.id;
	if (settings.seenMode === 'off' || seenIds.has(item.id)) return;
	seenObserver?.observe(card);
}

export function unwatchSeen(card) {
	seenObserver?.unobserve(card);
	clearTimeout(seenTimers.get(card));
	seenTimers.delete(card);
}

export function changeSeenMode(value) {
	saveSetting('seenMode', value);
	hooks.applyFilter();
}

export function clearSeen() {
	clearTimeout(seenSaveTimer);
	unsavedSeen.clear();
	seenIds = new Set();
	GM_setValue(SEEN_KEY, []);
	hooks.applyFilter();
}

function restoreSeen(saved) {
	const valid = saved.filter(isId);
	saveSeen(valid);
	hooks.applyFilter();
	return valid.length;
}

export const seenBackup = { accepts: Array.isArray, read: () => GM_getValue(SEEN_KEY, []), restore: restoreSeen };

export const seenSync = {
	keys: [SEEN_KEY],
	read: () => GM_getValue(SEEN_KEY, []).map((id) => [id, true]),
	isValid: (id, value) => isId(id) && value === true,
	apply(changes) {
		const stored = new Set(GM_getValue(SEEN_KEY, []));
		for (const [id, seen] of changes) {
			if (seen) stored.add(id);
			else stored.delete(id);
		}
		const kept = [...stored].slice(-SEEN_CAP);
		GM_setValue(SEEN_KEY, kept);
		seenIds = new Set([...kept, ...unsavedSeen]);
		hooks.applyFilter();
	},
};

export function startSeenTracking() {
	seenObserver = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const card = entry.target;
				clearTimeout(seenTimers.get(card));
				seenTimers.delete(card);
				if (!entry.isIntersecting || settings.seenMode === 'off') continue;
				seenTimers.set(
					card,
					setTimeout(() => {
						seenTimers.delete(card);
						seenObserver.unobserve(card);
						markSeen(card.seenItemId);
					}, 1000),
				);
			}
		},
		{ threshold: [0.5] },
	);
	const openLink = (event) => {
		const link = event.target.closest?.('a[href*="/sharedfiles/filedetails/"]');
		if (!link) return;
		markSeen(itemId(link));
		// The page may be gone before the timer runs.
		saveUnsaved();
	};
	document.addEventListener('click', openLink, true);
	document.addEventListener('auxclick', (event) => event.button === 1 && openLink(event), true);
	window.addEventListener('pagehide', saveUnsaved);
}
