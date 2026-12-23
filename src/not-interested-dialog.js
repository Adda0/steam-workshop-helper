import { bbLink } from './bbcode.js';
import { makeDialog, makeDialogButton } from './dom.js';
import { notInterested, setNotInterested } from './not-interested.js';
import { syncReview } from './review-queue.js';
import { ITEM_URL_PREFIX } from './steam.js';

let notInterestedDialog = null;
let notInterestedList = null;

// Restored items stay in the open list, so a wrong click can be taken back.
export function openNotInterested() {
	syncReview();
	const rows = [...notInterested].reverse().map(([id, title]) => {
		const row = document.createElement('div');
		row.className = 'swh-list-row';
		const link = bbLink(ITEM_URL_PREFIX + id);
		link.textContent = title || id;
		const toggle = makeDialogButton('', 'Restore', () => {
			const rejected = !notInterested.has(id);
			setNotInterested({ id, title }, rejected);
			toggle.textContent = rejected ? 'Restore' : 'Hide Again';
		});
		row.append(link, toggle);
		return row;
	});
	notInterestedList.replaceChildren(...rows);
	notInterestedDialog.showModal();
}

export function createNotInterestedDialog() {
	notInterestedDialog = makeDialog('not-interested-list', 'Not Interested', 'Close the list').dialog;
	notInterestedList = document.createElement('div');
	notInterestedList.className = 'swh-dialog-body';
	notInterestedDialog.append(notInterestedList);
	return notInterestedDialog;
}
