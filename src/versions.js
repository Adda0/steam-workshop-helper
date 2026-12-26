import { isId, isRecord } from './checks.js';
import { itemDetails } from './details.js';
import { recordSync } from './sync-record.js';

// Steam has no version field: games that care use tags such as "1.7" or
// "Build 42". A bare number needs a prefix, it could mean anything.
const VERSION_TAG_RE = /^(?:(?:build|version|v)\s*\d+(?:\.\d+)*|\d+(?:\.\d+)+)$/i;
// Chosen version by app ID.
const VERSIONS_KEY = 'gameVersions';
// The listing's app, its chosen version ('' for any) and the versions its
// items are tagged with, newest first.
let listingApp = null;
export let version = '';
export let knownVersions = [];

export function itemVersions(details) {
	return (details.tags ?? [])
		.map(({ tag }) => tag)
		.filter((tag) => VERSION_TAG_RE.test(tag))
		.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
}

// Kept until the listing changes: in a list mixing apps the page's first card,
// and so pageAppId(), changes with the sort order.
export function selectListingApp(appid) {
	if (listingApp !== null || appid === null) return;
	listingApp = appid;
	version = GM_getValue(VERSIONS_KEY, {})[listingApp] ?? '';
}

export function forgetListingApp() {
	listingApp = null;
	version = '';
}

export function saveVersion(value) {
	version = value;
	// Read again: another tab may have stored another game's version.
	GM_setValue(VERSIONS_KEY, { ...GM_getValue(VERSIONS_KEY, {}), [listingApp]: version });
}

function restoreVersions(saved) {
	const valid = Object.entries(saved).filter(([appid, value]) => isId(appid) && typeof value === 'string');
	GM_setValue(VERSIONS_KEY, { ...GM_getValue(VERSIONS_KEY, {}), ...Object.fromEntries(valid) });
	return valid.length;
}

export const versionsBackup = {
	accepts: isRecord,
	read: () => GM_getValue(VERSIONS_KEY, {}),
	restore: restoreVersions,
};

export const versionsSync = recordSync(VERSIONS_KEY, {
	isValid: (appid, value) => isId(appid) && typeof value === 'string',
});

export function updateKnownVersions(items) {
	const ofListingApp = items.map((item) => itemDetails.get(item.id)).filter((d) => d && isOfListingApp(d));
	knownVersions = itemVersions({ tags: ofListingApp.flatMap((d) => d.tags ?? []) }).filter(
		(v, index, all) => v !== all[index - 1],
	);
}

function isOfListingApp(details) {
	return String(details.consumer_app_id) === listingApp;
}

// Lists mixing apps: the version is the listing app's, others are exempt.
export function matchesVersion(item) {
	if (!version) return true;
	const d = itemDetails.get(item.id);
	return Boolean(d) && (!isOfListingApp(d) || itemVersions(d).includes(version));
}
