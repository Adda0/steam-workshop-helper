import { bbLink } from './bbcode.js';
import { fetchDetails, itemDetails } from './details.js';
import { makeDialog, makeDialogButton, setControlLabel } from './dom.js';
import { hooks } from './hooks.js';
import { FULL_NUMBER } from './number-formats.js';
import { ITEM_URL_PREFIX } from './steam.js';

// Up to three items picked on cards, session only: a comparison is a
// question about what is on the screen now, not a saved list.
export const COMPARE_MAX = 3;
export const compareSelection = new Map();
let compareDialog = null;
let compareBody = null;

export function toggleCompare(item) {
	if (compareSelection.has(item.id)) compareSelection.delete(item.id);
	else if (compareSelection.size < COMPARE_MAX) compareSelection.set(item.id, item);
	hooks.applyFilter();
	if (compareDialog?.open) renderCompare();
}

function compareRow(label, value) {
	return { label, value };
}

// One row per fact, one column per item; details arrive in one batch.
function renderCompare(progress = '') {
	const items = [...compareSelection.values()];
	const rows = [
		compareRow('Updated', (d) => (d ? new Date(d.time_updated * 1000).toLocaleDateString() : '?')),
		compareRow('Size', (d) => (d ? `${(Number(d.file_size) / 1e6).toFixed(1)} MB` : '?')),
		compareRow('Subscribers', (d) => (d ? FULL_NUMBER.format(d.subscriptions) : '?')),
		compareRow('Share kept', (d) =>
			d && d.lifetime_subscriptions > 0
				? `${Math.floor((d.subscriptions / d.lifetime_subscriptions) * 100)}%`
				: '?',
		),
		compareRow('Favourites', (d) => (d ? FULL_NUMBER.format(d.favorited) : '?')),
		compareRow('Subscribers/day', (d) =>
			d && d.time_created
				? Math.round(d.subscriptions / Math.max(1, (Date.now() / 1000 - d.time_created) / 86400)).toString()
				: '?',
		),
	];
	const table = document.createElement('table');
	table.className = 'swh-compare-table';
	const head = document.createElement('tr');
	head.append(document.createElement('th'));
	for (const item of items) {
		const th = document.createElement('th');
		const link = bbLink(ITEM_URL_PREFIX + item.id);
		const d = itemDetails.get(item.id);
		link.textContent = d?.title || item.title || item.id;
		const remove = makeDialogButton('', '✕', () => toggleCompare(item));
		setControlLabel(remove, `Remove ${d?.title || item.title || item.id} from the comparison`);
		th.append(link, ' ', remove);
		head.append(th);
	}
	table.append(head);
	for (const { label, value } of rows) {
		const tr = document.createElement('tr');
		const th = document.createElement('th');
		th.textContent = label;
		tr.append(th);
		for (const item of items) {
			const td = document.createElement('td');
			td.textContent = value(itemDetails.get(item.id));
			tr.append(td);
		}
		table.append(tr);
	}
	compareBody.replaceChildren(table);
	if (progress) compareBody.append(progress);
}

export async function openCompare() {
	compareDialog.showModal();
	try {
		await fetchDetails([...compareSelection.values()], renderCompare);
	} catch (error) {
		console.error('[HideSubscribed] fetching comparison details failed:', error);
	}
	renderCompare();
}

export function createCompareDialog() {
	compareDialog = makeDialog('compare', 'Compare Items', 'Close the comparison').dialog;
	compareBody = document.createElement('div');
	compareBody.className = 'swh-dialog-body';
	compareDialog.append(compareBody);
	return compareDialog;
}
