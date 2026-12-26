import { isId } from './checks.js';
import { hooks } from './hooks.js';

// Items hidden everywhere until restored: ID -> title, oldest first.
const NOT_INTERESTED_KEY = 'notInterested';
export let notInterested = new Map(GM_getValue(NOT_INTERESTED_KEY, []));

// Subscribing to an item outweighs an earlier "not interested".
export function isRejected(item) {
	return !item.subscribed && notInterested.has(item.id);
}

// Another tab may have changed the list.
export function syncNotInterested() {
	notInterested = new Map(GM_getValue(NOT_INTERESTED_KEY, []));
}

export function setNotInterested({ id, title }, rejected) {
	syncNotInterested();
	if (rejected) notInterested.set(id, title);
	else notInterested.delete(id);
	GM_setValue(NOT_INTERESTED_KEY, [...notInterested]);
	hooks.applyFilter();
	hooks.updatePreview();
}

function restoreNotInterested(saved) {
	const valid = saved.filter((entry) => Array.isArray(entry) && isId(entry[0]) && typeof entry[1] === 'string');
	syncNotInterested();
	for (const [id, title] of valid) notInterested.set(id, title);
	GM_setValue(NOT_INTERESTED_KEY, [...notInterested]);
	hooks.applyFilter();
	return valid.length;
}

export const notInterestedBackup = {
	accepts: Array.isArray,
	read: () => GM_getValue(NOT_INTERESTED_KEY, []),
	restore: restoreNotInterested,
};

export const notInterestedSync = {
	keys: [NOT_INTERESTED_KEY],
	read: () => GM_getValue(NOT_INTERESTED_KEY, []),
	isValid: (id, title) => isId(id) && typeof title === 'string',
	apply(changes) {
		syncNotInterested();
		for (const [id, title] of changes) {
			if (title === undefined) notInterested.delete(id);
			else notInterested.set(id, title);
		}
		GM_setValue(NOT_INTERESTED_KEY, [...notInterested]);
		hooks.applyFilter();
		hooks.updatePreview();
	},
};
