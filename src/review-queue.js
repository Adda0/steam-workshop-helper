import { isItem, isRecord } from './checks.js';
import { hooks, scheduleApplyFilter } from './hooks.js';
import { syncNotInterested } from './not-interested.js';
import { IS_DETAILS_PAGE } from './page.js';

// Items to go through one at a time: { items: [{ id, title }], position }, or
// null. Those with `cleanup: true` are subscriptions to keep or drop. Stored, so the preview, the full-page tab and later visits share it.
const REVIEW_KEY = 'reviewQueue';
export let review = GM_getValue(REVIEW_KEY, null);

export function saveReview(value) {
	review = value;
	GM_setValue(REVIEW_KEY, review);
	refreshReview();
}

// Another tab may have moved on, finished or replaced the review.
export function syncReview() {
	review = GM_getValue(REVIEW_KEY, null);
	syncNotInterested();
	refreshReview();
}

// A review that is already going on here stays.
function restoreReview({ items, position }) {
	syncReview();
	if (review || !Array.isArray(items) || !items.every(isItem)) return 0;
	if (!Number.isInteger(position) || position < 0 || position > items.length) return 0;
	saveReview({ items: toReviewItems(items), position });
	return 1;
}

export const reviewBackup = { accepts: isRecord, read: () => GM_getValue(REVIEW_KEY, null), restore: restoreReview };

export function toReviewItems(items) {
	return items.map(({ id, title, cleanup }) => (cleanup === true ? { id, title, cleanup } : { id, title }));
}

// Items the review already went past count as queued: they are decided.
export function unqueuedItems(items) {
	const queued = new Set(review?.items.map((item) => item.id));
	return items.filter((item) => !queued.has(item.id));
}

// The page itself says where the review is, so the browser's Back button
// works: "next" always means the item after the one shown.
export function reviewIndex() {
	if (!review || !IS_DETAILS_PAGE) return -1;
	const id = new URLSearchParams(location.search).get('id');
	return review.items.findIndex((item) => item.id === id);
}

// The queue after the item at index: done with it, or postponed to the end.
export function queueAfter(index, postpone) {
	const items = [...review.items];
	if (postpone) items.push(...items.splice(index, 1));
	return { items, position: postpone ? index : index + 1 };
}

function refreshReview() {
	hooks.updateReviewButtons();
	scheduleApplyFilter();
	hooks.updatePreview();
}
