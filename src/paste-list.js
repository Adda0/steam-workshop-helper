import { makeDialog, makeDialogButton, setText } from './dom.js';
import { isKnownSubscribed } from './listing.js';
import { startReview } from './review.js';
import { saveSetting, settings } from './settings.js';
import { fetchCollectionIds } from './steam-requests.js';
import { mySubs } from './subscription-store.js';

let pasteDialog = null;
let pasteText = null;
let pasteCollection = null;
let pasteSkip = null;
let pasteSkipNote = null;
let pasteStatus = null;

export function openPasteList() {
	setText(pasteStatus, '');
	setText(pasteSkipNote, mySubs?.fetchedAt ? '' : ' (only those known so far: load them in Subscriptions first)');
	pasteDialog.showModal();
	pasteText.focus();
}

// Item IDs in any text, such as a list of URLs, each once.
export function findItemIds(text) {
	return [...new Set([...text.matchAll(/\d{5,}/g)].map(([id]) => id))];
}

async function startPastedReview() {
	const raw = pasteText.value.trim();
	if (!raw) return;
	let ids;
	if (pasteCollection.checked) {
		const [collectionId] = findItemIds(raw);
		if (!collectionId) {
			setText(pasteStatus, 'No collection ID found.');
			return;
		}
		setText(pasteStatus, 'Loading the collection…');
		try {
			ids = await fetchCollectionIds(collectionId);
		} catch (error) {
			console.error('[HideSubscribed] loading a pasted collection failed:', error);
			setText(pasteStatus, 'Loading the collection failed; try again.');
			return;
		}
	} else {
		ids = findItemIds(raw);
	}
	if (ids.length === 0) {
		setText(pasteStatus, 'No item IDs found.');
		return;
	}
	const wanted = pasteSkip.checked ? ids.filter((id) => !isKnownSubscribed(id)) : ids;
	if (wanted.length === 0) {
		setText(pasteStatus, `You are already subscribed to ${ids.length === 1 ? 'it' : `all ${ids.length} items`}.`);
		return;
	}
	pasteDialog.close();
	startReview(wanted.map((id) => ({ id, title: '' })));
}

export function createPasteDialog() {
	pasteDialog = makeDialog('paste-list', 'Review a List', 'Cancel').dialog;
	const body = document.createElement('div');
	body.className = 'swh-dialog-body';
	pasteText = document.createElement('textarea');
	pasteText.rows = 8;
	pasteText.placeholder = 'Workshop item IDs or URLs, one per line or mixed with other text';
	pasteText.style.width = '100%';
	const collectionLabel = document.createElement('label');
	pasteCollection = document.createElement('input');
	pasteCollection.type = 'checkbox';
	collectionLabel.append(pasteCollection, ' The input is a collection: review its items');
	const skipLabel = document.createElement('label');
	pasteSkip = document.createElement('input');
	pasteSkip.type = 'checkbox';
	pasteSkip.checked = settings.pasteSkipSubscribed;
	pasteSkip.addEventListener('change', () => saveSetting('pasteSkipSubscribed', pasteSkip.checked));
	pasteSkipNote = document.createElement('span');
	skipLabel.append(pasteSkip, ' Skip items you are subscribed to', pasteSkipNote);
	pasteStatus = document.createElement('div');
	const start = makeDialogButton('paste-start', 'Start Review', startPastedReview);
	body.append(pasteText, collectionLabel, skipLabel, start, pasteStatus);
	pasteDialog.append(body);
	return pasteDialog;
}
