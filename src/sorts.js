import { itemDetails } from './details.js';

// Ratios of items with almost no subscribers are noise, so they sort last.
const RATIO_MIN_SUBSCRIBERS = 100;
// Sorting by title uses the cards' own titles; every other sort needs the Web
// API details. Keys return null for items without details, which sort last.
export const SORTS = {
	page: { label: 'Page Order' },
	updated: { label: 'Recently Updated', key: (d) => (d ? d.time_updated : null) },
	updatedAsc: { label: 'Least Recently Updated', key: (d) => (d ? d.time_updated : null), asc: true },
	subscriptions: { label: 'Most Subscribed', key: (d) => (d ? d.subscriptions : null) },
	subscriptionsAsc: { label: 'Least Subscribed', key: (d) => (d ? d.subscriptions : null), asc: true },
	kept: {
		label: 'Share Kept',
		key: (d) =>
			d && d.lifetime_subscriptions > 0 && d.subscriptions >= RATIO_MIN_SUBSCRIBERS
				? d.subscriptions / d.lifetime_subscriptions
				: null,
	},
	favPerSub: {
		label: 'Favourites per Subscriber',
		key: (d) => (d && d.subscriptions >= RATIO_MIN_SUBSCRIBERS ? d.favorited / d.subscriptions : null),
	},
	// Surfaces new mods that "most subscribed" buries.
	subsPerDay: {
		label: 'Subscribers per Day',
		key: (d) =>
			d && d.time_created ? d.subscriptions / Math.max(1, (Date.now() / 1000 - d.time_created) / 86400) : null,
	},
	size: { label: 'Largest Files', key: (d) => (d ? Number(d.file_size) : null) },
	sizeAsc: { label: 'Smallest Files', key: (d) => (d ? Number(d.file_size) : null), asc: true },
	title: { label: 'Title A–Z', text: true },
};

// Items without the sort's data stay behind the others, in either direction.
export function sortComparator(sortOrder) {
	const { text, key, asc } = SORTS[sortOrder];
	if (text) return (a, b) => (a.title || '').localeCompare(b.title || '');
	if (!key) return () => 0;
	return (a, b) => {
		const av = key(itemDetails.get(a.id));
		const bv = key(itemDetails.get(b.id));
		if (av === null || bv === null) return av === bv ? 0 : av === null ? 1 : -1;
		return asc ? av - bv : bv - av;
	};
}
