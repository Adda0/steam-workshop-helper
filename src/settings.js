import { isRecord } from './checks.js';
import { COPY_FORMATS } from './copy-formats.js';
import { SORTS } from './sorts.js';

// `button` is the toggle's label while the filter is off.
export const FILTER_MODES = {
	hide: { label: 'Hide', button: 'Hide Subscribed Items' },
	dim: { label: 'Dim', button: 'Dim Subscribed Items' },
	only: { label: 'Only subscribed', button: 'Show Only Subscribed' },
};

export const AGE_FILTERS = {
	any: { label: 'Any Update Date', days: 0 },
	days30: { label: 'Updated ≤30 Days', days: 30 },
	months6: { label: 'Updated ≤6 Months', days: 183 },
	year: { label: 'Updated ≤1 Year', days: 365 },
};
export const VERSION_MODES = {
	hide: { label: 'Hide Others' },
	dim: { label: 'Dim Others' },
	badge: { label: 'Badge Others' },
};
export const BACKUP_PERIODS = {
	off: { label: 'Never', days: 0 },
	day: { label: 'Every Day', days: 1 },
	week: { label: 'Every Week', days: 7 },
	month: { label: 'Every Month', days: 30 },
};
export const BACKUP_KEEP = {
	all: { label: 'All Uploads', count: Infinity },
	last5: { label: 'Newest 5', count: 5 },
	last10: { label: 'Newest 10', count: 10 },
	last30: { label: 'Newest 30', count: 30 },
};
export const SEEN_MODES = { off: { label: 'Ignore Seen' }, fade: { label: 'Fade Seen' }, new: { label: 'Only New' } };

// Positions are distances from the edges the panel is closest to.
export const bottomCorner = (side) => ({ side, x: 20, edge: 'bottom', y: 20 });

const isPosition = (value) =>
	isRecord(value) &&
	['left', 'right'].includes(value.side) &&
	['top', 'bottom'].includes(value.edge) &&
	[value.x, value.y].every(Number.isFinite);
export const isCollectCount = (value) => Number.isInteger(value) && value >= 1 && value <= 50;

// The user's remembered choices. A stored value that is not one of `options`,
// not `valid` or, without either, not of the fallback's type (from another
// version of the script or a backup) falls back to the default. Those that are
// `perBrowser` are not synced: they depend on the screen or the computer.
const SETTINGS = {
	// The key predates the dim and only modes.
	filterEnabled: { key: 'hideSubscribedItems', fallback: false },
	filterMode: { key: 'filterMode', fallback: 'hide', options: Object.keys(FILTER_MODES) },
	panelMode: { key: 'panelMode', fallback: 'wide', options: ['wide', 'collapsed', 'rail'], perBrowser: true },
	panelPosition: { key: 'panelPosition', fallback: bottomCorner('left'), valid: isPosition, perBrowser: true },
	// For collections and single items, whose main column is on the left.
	detailsPanelPosition: {
		key: 'detailsPanelPosition',
		fallback: bottomCorner('right'),
		valid: isPosition,
		perBrowser: true,
	},
	copyFormat: { key: 'copyFormat', fallback: 'ids', options: Object.keys(COPY_FORMATS) },
	copyTitles: { key: 'copyTitles', fallback: false },
	collectCount: { key: 'collectPageCount', fallback: 5, valid: isCollectCount },
	loadOnScroll: { key: 'loadOnScroll', fallback: false },
	sortOrder: { key: 'sortOrder', fallback: 'page', options: Object.keys(SORTS) },
	ageFilter: { key: 'ageFilter', fallback: 'any', options: Object.keys(AGE_FILTERS) },
	versionMode: { key: 'versionMode', fallback: 'hide', options: Object.keys(VERSION_MODES) },
	cardInfo: { key: 'cardInfo', fallback: false },
	seenMode: { key: 'seenMode', fallback: 'off', options: Object.keys(SEEN_MODES) },
	endlessReview: { key: 'reviewEndless', fallback: false },
	autoBackupFile: { key: 'autoBackupFile', fallback: 'off', options: Object.keys(BACKUP_PERIODS), perBrowser: true },
	autoBackupServer: {
		key: 'autoBackupServer',
		fallback: 'off',
		options: Object.keys(BACKUP_PERIODS),
		perBrowser: true,
	},
	autoBackupKeep: { key: 'autoBackupKeep', fallback: 'all', options: Object.keys(BACKUP_KEEP), perBrowser: true },
	syncEnabled: { key: 'syncEnabled', fallback: false, perBrowser: true },
	pasteSkipSubscribed: { key: 'pasteSkipSubscribed', fallback: true },
};

function isValid({ fallback, options, valid = (value) => typeof value === typeof fallback }, value) {
	return options ? options.includes(value) : valid(value);
}

export function readSettings() {
	const values = {};
	for (const [name, setting] of Object.entries(SETTINGS)) {
		const value = GM_getValue(setting.key, setting.fallback);
		values[name] = isValid(setting, value) ? value : setting.fallback;
	}
	// Before the rail existed, only whether the panel is collapsed was stored.
	if (GM_getValue(SETTINGS.panelMode.key, null) === null && GM_getValue('panelCollapsed', false))
		values.panelMode = 'collapsed';
	return values;
}

export const settings = readSettings();

export function saveSetting(name, value) {
	settings[name] = value;
	GM_setValue(SETTINGS[name].key, value);
}

function restoreSettings(saved) {
	const names = Object.keys(SETTINGS).filter((name) => isValid(SETTINGS[name], saved[name]));
	for (const name of names) saveSetting(name, saved[name]);
	return names.length;
}

export const settingsBackup = { accepts: isRecord, read: readSettings, restore: restoreSettings };

const syncedNames = Object.keys(SETTINGS).filter((name) => !SETTINGS[name].perBrowser);
export const settingsSync = {
	keys: syncedNames.map((name) => SETTINGS[name].key),
	read() {
		const values = readSettings();
		return syncedNames.map((name) => [name, values[name]]);
	},
	isValid: (name, value) => syncedNames.includes(name) && isValid(SETTINGS[name], value),
	// Only stored, for the next page: this one keeps showing its own.
	apply(changes) {
		for (const [name, value] of changes) if (value !== undefined) GM_setValue(SETTINGS[name].key, value);
	},
};
