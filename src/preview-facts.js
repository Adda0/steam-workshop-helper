import { ago, conflictHint } from './card-info.js';
import { itemNotes } from './item-notes.js';
import { FULL_NUMBER } from './number-formats.js';
import { trackedTitles } from './tracked-collections.js';

const date = (seconds) => new Date(seconds * 1000).toLocaleDateString();

// The numbers the preview shows: { label, value, title?, url? }. `facts` come
// from the item's page and are null until, or unless, it loads.
export function previewFacts(details, facts) {
	const { subscriptions, lifetime_subscriptions: lifetime } = details;
	const list = [
		{ label: 'Updated', value: ago(details.time_updated), title: date(details.time_updated) },
		{ label: 'Posted', value: ago(details.time_created), title: date(details.time_created) },
		{ label: 'Subscribers', value: FULL_NUMBER.format(subscriptions) },
	];
	if (lifetime > 0)
		list.push({
			label: 'Kept',
			value: `${Math.min(100, Math.floor((subscriptions / lifetime) * 100))}%`,
			title: `${FULL_NUMBER.format(subscriptions)} current of ${FULL_NUMBER.format(lifetime)} lifetime subscribers`,
		});
	list.push(
		{ label: 'Favourites', value: FULL_NUMBER.format(details.favorited) },
		{ label: 'Views', value: FULL_NUMBER.format(details.views) },
		{ label: 'Size', value: `${(Number(details.file_size) / 1e6).toFixed(1)} MB` },
	);
	if (!facts) return list;
	if (facts.stars > 0)
		list.push({ label: facts.ratings || 'Rating', value: '★'.repeat(facts.stars) + '☆'.repeat(5 - facts.stars) });
	if (facts.comments) list.push({ label: 'Comments', value: facts.comments });
	if (facts.changes) list.push({ label: 'Change Notes', value: facts.changes });
	if (facts.authors.length > 0)
		list.push({
			label: facts.authors.length === 1 ? 'Author' : 'Authors',
			value: facts.authors.join(', '),
			title: 'Open this author’s Workshop items',
			url: `https://steamcommunity.com/profiles/${details.creator}/myworkshopfiles/?appid=${details.consumer_app_id}`,
		});
	return list;
}

// What the script itself knows about an item.
export function previewHints(id, details) {
	const hints = [];
	const saved = itemNotes.get(id);
	if (saved) {
		const text = [saved.note, ...(saved.tags ?? []).map((tag) => `#${tag}`)].filter(Boolean).join(' ');
		hints.push(`Your note: ${text}`);
	}
	const collections = trackedTitles(id);
	if (collections.length > 0) hints.push(`In tracked collections: ${collections.join(', ')}`);
	const conflict = conflictHint(details?.description);
	if (conflict) hints.push(`Possible conflict: “${conflict}”`);
	return hints;
}

// `state` is that of the last request: see previewSubscribes. In a cleanup,
// unsubscribing is the decision that moves on.
export function subscribeButton(subscribed, state, missingCount, cleanup = false) {
	if (subscribed)
		return {
			text: { removing: 'Unsubscribing…', removeFailed: 'Unsubscribe Failed, Retry' }[state] || 'Unsubscribe',
			title: `You are subscribed to this item: unsubscribe from it and ${cleanup ? 'move on' : 'stay on it'}; its required items stay subscribed (S)`,
		};
	const then = cleanup ? 'stay on it' : 'move on';
	const kept = missingCount === 1 ? 'required item stays' : `${missingCount} required items stay`;
	return {
		text: { busy: 'Subscribing…', failed: 'Subscribe Failed, Retry' }[state] || 'Subscribe',
		title:
			missingCount === 0
				? `Subscribe to this item, without its required items, and ${then} (S)`
				: `Subscribe to this item alone; its ${kept} unsubscribed, and ${then} (S)`,
	};
}
