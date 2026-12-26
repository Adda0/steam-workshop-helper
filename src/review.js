import { detailsPageItem } from './compare.js';
import { lastLoadedPage, loadPageItems } from './collect.js';
import { makeDialog, makeDialogButton } from './dom.js';
import { openManagerExport } from './manager-export.js';
import { hooks } from './hooks.js';
import { isKnownSubscribed } from './listing.js';
import { notInterested, setNotInterested } from './not-interested.js';
import { listingKey, pageAppId } from './page.js';
import {
	queueAfter,
	review,
	reviewIndex,
	saveReview,
	syncReview,
	toReviewItems,
	unqueuedItems,
} from './review-queue.js';
import { saveSetting, settings } from './settings.js';
import { ITEM_URL_PREFIX } from './steam.js';

// Asks what to do with an unfinished review before starting another.
let reviewChoice = null;
let reviewChoiceText = null;
let reviewResumeChoice = null;
let reviewAddChoice = null;
let reviewSummaryDialog = null;
let reviewSummaryBody = null;
let lastFinishedReview = null;
let endlessCheckbox = null;

// The items of the review the prompt is about.
let offeredItems = [];

export function startReview(items) {
	if (items.length === 0) return;
	offeredItems = toReviewItems(items);
	syncReview();
	if (!review) {
		replaceReview();
		return;
	}
	const left = review.items.length - review.position;
	reviewChoiceText.textContent = `${left} of ${review.items.length} items are left in your last review.`;
	const added = unqueuedItems(offeredItems).length;
	reviewAddChoice.textContent = `Add ${added} New`;
	reviewAddChoice.disabled = added === 0;
	reviewChoice.showModal();
	reviewResumeChoice.focus();
}

function replaceReview() {
	saveReview({ items: offeredItems, position: 0 });
	hooks.openPreview();
}

function extendReview() {
	syncReview();
	const items = [...(review?.items ?? []), ...unqueuedItems(offeredItems)];
	saveReview({ items, position: review?.position ?? 0 });
	hooks.openPreview();
}

export function resumeReview() {
	syncReview();
	if (review) hooks.openPreview();
}

// Such a review has nothing to do with the list on the page.
const isCleanup = (items) => items.every((item) => item.cleanup);

// Moves on from the item at index: done with it, or postponed to the end.
export function leaveItem(index, postpone = false) {
	const { items, position } = queueAfter(index, postpone);
	if (position < items.length) {
		saveReview({ items, position });
		return;
	}
	if (settings.endlessReview && !isCleanup(items)) {
		// The queue is exhausted; the preview shows a loading note until
		// extendReviewEndless appends the next page or gives up.
		saveReview({ items, position });
		void extendReviewEndless(items);
		return;
	}
	saveReview(null);
	showReviewSummary(items);
}

let endlessKey;
let endlessPage = 0;

// Endless mode: keep appending freshly loaded pages to the finished queue.
// A few empty or fully known pages in a row mean there is nothing left.
async function extendReviewEndless(items) {
	const appid = pageAppId();
	const key = listingKey();
	if (key !== endlessKey) {
		endlessKey = key;
		endlessPage = 0;
	}
	let page = Math.max(lastLoadedPage(), endlessPage);
	const queued = new Set(items.map((item) => item.id));
	for (let tries = 0; tries < 5; tries++) {
		page++;
		let loaded;
		try {
			loaded = await loadPageItems(page, appid);
		} catch (error) {
			console.error('[HideSubscribed] endless review failed to load a page:', error);
			break;
		}
		if (loaded === null || loaded.length === 0) break;
		if (key !== listingKey()) return;
		endlessPage = page;
		const fresh = loaded.filter((item) => !queued.has(item.id) && !notInterested.has(item.id));
		if (fresh.length === 0) continue;
		saveReview({ items: [...items, ...toReviewItems(fresh)], position: items.length });
		return;
	}
	saveReview(null);
	showReviewSummary(items);
}

function showReviewSummary(items) {
	lastFinishedReview = items;
	const unsubscribed = items.filter((item) => item.cleanup && !isKnownSubscribed(item.id));
	const rejected = items.filter((item) => !item.cleanup && notInterested.has(item.id));
	const kept = items.filter((item) => !unsubscribed.includes(item) && !rejected.includes(item));
	const counts = [`${kept.length} kept`];
	if (items.some((item) => item.cleanup)) counts.push(`${unsubscribed.length} unsubscribed`);
	if (!isCleanup(items)) counts.push(`${rejected.length} marked not interested`);
	reviewSummaryBody.replaceChildren();
	const text = document.createElement('div');
	text.textContent = `Reviewed ${items.length} items: ${counts.join(', ')}.`;
	const copy = makeDialogButton('review-summary-copy', 'Copy Kept List', async () => {
		try {
			await navigator.clipboard.writeText(kept.map((item) => `${item.id} ${item.title}`).join('\n'));
			copy.textContent = 'Copied';
		} catch (error) {
			console.error('[HideSubscribed] copying the kept list failed:', error);
			copy.textContent = 'Copy failed';
		}
	});
	const managerExport = makeDialogButton('review-summary-manager-export', 'Export Kept to Mod Manager', () => {
		void openManagerExport(kept);
	});
	const undo = makeDialogButton('review-summary-undo', 'Undo Last Step', () => {
		reviewSummaryDialog.close();
		saveReview({ items: lastFinishedReview, position: lastFinishedReview.length - 1 });
		hooks.openPreview();
	});
	const keepGoing = makeDialogButton('review-summary-endless', 'Keep Going: Load Next Pages', () => {
		saveSetting('endlessReview', true);
		if (endlessCheckbox) endlessCheckbox.checked = true;
		reviewSummaryDialog.close();
		saveReview({ items: lastFinishedReview, position: lastFinishedReview.length });
		void extendReviewEndless(lastFinishedReview);
		hooks.openPreview();
	});
	reviewSummaryBody.append(text, copy, managerExport, undo, ...(isCleanup(items) ? [] : [keepGoing]));
	reviewSummaryDialog.showModal();
}

export function leavePage(postpone = false) {
	syncReview();
	const index = reviewIndex();
	if (index < 0) return;
	leaveItem(index, postpone);
	if (review) location.assign(ITEM_URL_PREFIX + review.items[review.position].id);
}
// Returns whether the item is rejected now, i.e. whether to move on.
export function toggleNotInterested(index) {
	const item = review.items[index];
	const rejected = !notInterested.has(item.id);
	setNotInterested(item, rejected);
	return rejected;
}

export function rejectPage() {
	syncReview();
	const index = reviewIndex();
	if (index >= 0) {
		if (toggleNotInterested(index)) leavePage();
		return;
	}
	const item = detailsPageItem();
	if (item) setNotInterested(item, !notInterested.has(item.id));
}

export function createReviewSummary() {
	reviewSummaryDialog = makeDialog('review-summary', 'Review Finished', 'Close the summary').dialog;
	reviewSummaryBody = document.createElement('div');
	reviewSummaryBody.className = 'swh-dialog-body';
	reviewSummaryDialog.append(reviewSummaryBody);
	return reviewSummaryDialog;
}

export function createReviewChoice() {
	reviewChoice = makeDialog('review-choice', 'Unfinished Review', 'Cancel').dialog;
	reviewChoiceText = document.createElement('div');
	const makeChoice = (name, text, title, onClick) => {
		const choice = makeDialogButton(`review-choice-${name}`, text, () => {
			reviewChoice.close();
			onClick();
		});
		choice.title = title;
		return choice;
	};
	reviewResumeChoice = makeChoice('resume', 'Resume', 'Continue where you left it', resumeReview);
	reviewAddChoice = makeChoice(
		'add',
		'',
		'Add the new items it does not have yet to its end, and continue where you left it',
		extendReview,
	);
	const replace = makeChoice(
		'replace',
		'Start Over',
		'Forget it and review the new items instead; decisions already made stay',
		replaceReview,
	);
	const actions = document.createElement('div');
	actions.className = 'swh-dialog-row';
	actions.append(reviewResumeChoice, reviewAddChoice, replace);
	const endlessLabel = document.createElement('label');
	endlessCheckbox = document.createElement('input');
	endlessCheckbox.type = 'checkbox';
	endlessCheckbox.checked = settings.endlessReview;
	endlessCheckbox.addEventListener('change', () => {
		saveSetting('endlessReview', endlessCheckbox.checked);
	});
	endlessLabel.append(endlessCheckbox, ' Endless: load the next pages when the queue runs out');
	reviewChoice.append(reviewChoiceText, actions, endlessLabel);
	return reviewChoice;
}
