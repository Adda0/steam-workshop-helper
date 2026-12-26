import { fetchDetails, itemDetails } from './details.js';
import { hooks } from './hooks.js';
import { knownItems } from './listing.js';
import { saveSetting } from './settings.js';
import { knownVersions, saveVersion } from './versions.js';

export const FIND_VERSIONS = 'find';
let detailsPending = null;
// Set after a failed fetch, so passes do not retry it in a loop.
let detailsFailed = false;

// Fetch details for every known item, then re-apply. Sorting and the age
// filter are only as good as full data.
async function fetchViewDetails() {
	try {
		await fetchDetails(knownItems, hooks.setDetailsStatus);
		hooks.setDetailsStatus('');
	} catch (error) {
		console.error('[HideSubscribed] fetching details failed:', error);
		detailsFailed = true;
		hooks.setDetailsStatus('Details Fetch Failed');
	}
}

function loadViewDetails() {
	detailsPending = fetchViewDetails().finally(() => {
		detailsPending = null;
		hooks.applyFilter();
	});
	return detailsPending;
}

export function loadMissingDetails() {
	if (!detailsPending && !detailsFailed && knownItems.some((item) => !itemDetails.has(item.id)))
		return loadViewDetails();
	return detailsPending;
}

export function allowDetailsRetry() {
	detailsFailed = false;
}

export function viewDetailsChanged() {
	allowDetailsRetry();
	hooks.applyFilter();
}

async function findVersions() {
	if (detailsPending) return;
	detailsFailed = false;
	await loadViewDetails();
	if (detailsFailed) return;
	hooks.setDetailsStatus(
		knownVersions.length > 0 ? `${knownVersions.length} Versions Found` : 'No Version Tags Found',
	);
}

export function changeVersion(value) {
	if (value === FIND_VERSIONS) {
		hooks.updateVersionSelects();
		findVersions();
		return;
	}
	saveVersion(value);
	if (!detailsPending) hooks.setDetailsStatus('');
	viewDetailsChanged();
}

export function changeVersionMode(value) {
	saveSetting('versionMode', value);
	viewDetailsChanged();
}

export function changeCardInfo(enabled) {
	saveSetting('cardInfo', enabled);
	viewDetailsChanged();
}
