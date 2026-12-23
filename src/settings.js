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
export const SEEN_MODES = { off: { label: 'Ignore Seen' }, fade: { label: 'Fade Seen' }, new: { label: 'Only New' } };

// Positions are distances from the edges the panel is closest to.
export const bottomCorner = (side) => ({ side, x: 20, edge: 'bottom', y: 20 });

// The user's remembered choices. A stored value that is not one of `options`
// (from another version of the script) falls back to the default.
const SETTINGS = {
	// The key predates the dim and only modes.
	filterEnabled: { key: 'hideSubscribedItems', fallback: false },
	filterMode: { key: 'filterMode', fallback: 'hide', options: Object.keys(FILTER_MODES) },
	panelMode: { key: 'panelMode', fallback: 'wide', options: ['wide', 'collapsed', 'rail'] },
	panelPosition: { key: 'panelPosition', fallback: bottomCorner('left') },
	// For collections and single items, whose main column is on the left.
	detailsPanelPosition: { key: 'detailsPanelPosition', fallback: bottomCorner('right') },
	copyFormat: { key: 'copyFormat', fallback: 'ids', options: Object.keys(COPY_FORMATS) },
	copyTitles: { key: 'copyTitles', fallback: false },
	collectCount: { key: 'collectPageCount', fallback: 5 },
	sortOrder: { key: 'sortOrder', fallback: 'page', options: Object.keys(SORTS) },
	ageFilter: { key: 'ageFilter', fallback: 'any', options: Object.keys(AGE_FILTERS) },
	versionMode: { key: 'versionMode', fallback: 'hide', options: Object.keys(VERSION_MODES) },
	cardInfo: { key: 'cardInfo', fallback: false },
	seenMode: { key: 'seenMode', fallback: 'off', options: Object.keys(SEEN_MODES) },
	endlessReview: { key: 'reviewEndless', fallback: false },
};

export function readSettings() {
	const values = {};
	for (const [name, { key, fallback, options }] of Object.entries(SETTINGS)) {
		const value = GM_getValue(key, fallback);
		values[name] = !options || options.includes(value) ? value : fallback;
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
