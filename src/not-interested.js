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
