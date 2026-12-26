import { ItemRefusedError, SteamBlockedError } from './steam-requests.js';

// Failures that say nothing about the item, such as a lost connection or a login
// page instead of an answer. After this many in a row, the rest would fail too.
export const FAILURES_IN_ROW = 5;

// Awaits `change` for one item after the other, and calls `onProgress` before
// each and `onChanged` after each success. Stops early when Steam blocks further
// requests, or once `isAbandoned`. `left` was not tried; `error` stopped the run.
export async function changeInBulk(items, change, { onProgress, onChanged, isAbandoned = () => false }) {
	const changed = [];
	const failed = [];
	let failuresInRow = 0;
	let position = 0;
	let stoppedBy = null;
	// No items.entries(): Prototype.js on old pages replaces it.
	for (const item of items) {
		onProgress(++position);
		try {
			await change(item);
			failuresInRow = 0;
			changed.push(item);
			if (!isAbandoned()) onChanged(item);
		} catch (error) {
			console.error(`[HideSubscribed] changing the subscription to ${item.id} failed:`, error);
			failed.push(item);
			failuresInRow = error instanceof ItemRefusedError ? 0 : failuresInRow + 1;
			if (error instanceof SteamBlockedError || failuresInRow === FAILURES_IN_ROW) stoppedBy = error;
		}
		if (stoppedBy || isAbandoned()) break;
	}
	return { changed, failed, left: items.slice(position), error: stoppedBy };
}

export function bulkSummary(verb, { changed, failed, left, error }) {
	return (
		`${verb} ${changed.length}${failed.length > 0 ? `, ${failed.length} failed` : ''}.` +
		(error && left.length > 0 ? ` Stopped with ${left.length} left: ${error.message}.` : '')
	);
}
