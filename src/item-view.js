import { itemDetails } from './details.js';
import { hideRules, matchesHideRule } from './hide-rules.js';
import { isRejected } from './not-interested.js';
import { seenIds } from './seen.js';
import { AGE_FILTERS, settings } from './settings.js';
import { SORTS } from './sorts.js';
import { matchesVersion, version } from './versions.js';

function keeps(subscribed) {
	return !settings.filterEnabled || (settings.filterMode === 'only') === subscribed;
}

export function needsDetails() {
	return (
		AGE_FILTERS[settings.ageFilter].days > 0 ||
		Boolean(SORTS[settings.sortOrder].key) ||
		version !== '' ||
		settings.cardInfo ||
		hideRules.some((rule) => rule.type !== 'keyword')
	);
}

// Items whose update date is unknown are hidden while an age filter is on.
function ageKeep(item) {
	const days = AGE_FILTERS[settings.ageFilter].days;
	if (!days) return true;
	const d = itemDetails.get(item.id);
	return Boolean(d) && d.time_updated * 1000 >= Date.now() - days * 86400000;
}

// What the filters do with an item: 'show', 'dim' or 'hide'. Only shown items
// count as "listed" for open, copy and subscribe. The age filter always hides.
export function itemView(item) {
	if (isRejected(item) || !ageKeep(item) || matchesHideRule(item)) return 'hide';
	if (settings.seenMode === 'new' && seenIds.has(item.id)) return 'hide';
	const views = [];
	if (!keeps(item.subscribed)) views.push(settings.filterMode === 'dim' ? 'dim' : 'hide');
	if (settings.versionMode !== 'badge' && !matchesVersion(item)) views.push(settings.versionMode);
	return views.includes('hide') ? 'hide' : (views[0] ?? 'show');
}
