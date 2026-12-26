import { bbLink } from './bbcode.js';
import {
	addListedToCompare,
	changeCompareSort,
	COMPARE_COLUMNS,
	comparedItems,
	compareSelection,
	compareSort,
	compareValue,
	clearCompare,
	detailsPageItem,
	moveCompared,
	toggleCompare,
} from './compare.js';
import { openManagerExport } from './manager-export.js';
import { fetchDetails } from './details.js';
import { makeDialog, makeDialogButton, setControlDisabled, setControlLabel } from './dom.js';
import { icon } from './icons.js';
import { listedItems } from './listing.js';
import { ITEM_URL_PREFIX } from './steam.js';

let compareDialog = null;
let compareBody = null;
let addAll = null;
let clear = null;
// The row being dragged. Rendering would replace it, so it waits for the drop.
let draggedRow = null;

// One row per item, one column per fact; details arrive in batches. The
// buttons above the table manage the set.
function toolbar() {
	const row = document.createElement('div');
	row.className = 'swh-dialog-row';
	addAll = makeDialogButton('compare-add-all', 'Add All Listed', () => {
		addListedToCompare(listedItems);
		openCompare();
	});
	const managerExport = makeDialogButton('compare-manager-export', 'Export to Mod Manager', () => {
		void openManagerExport(comparedItems());
	});
	clear = makeDialogButton('compare-clear', 'Clear', () => {
		clearCompare();
		renderCompare();
	});
	row.append(addAll, managerExport, clear);
	return row;
}

function renderCompare(progress = '') {
	if (draggedRow) return;
	setControlDisabled(addAll, listedItems.length === 0);
	setControlDisabled(clear, compareSelection.size === 0);
	const focusKey = compareBody.contains(document.activeElement) ? document.activeElement.dataset.key : null;
	const table = document.createElement('table');
	table.className = 'swh-compare-table';
	const head = document.createElement('thead');
	const headRow = document.createElement('tr');
	headRow.append(...Object.keys(COMPARE_COLUMNS).map(columnHeader));
	head.append(headRow);
	const rows = document.createElement('tbody');
	rows.append(...comparedItems().map(itemRow));
	rows.addEventListener('dragover', dragOver);
	// A swap puts another row under the pointer: without this, dropping right
	// after it is refused.
	rows.addEventListener('dragenter', dragOver);
	rows.addEventListener('drop', (event) => event.preventDefault());
	table.append(head, rows);
	compareBody.replaceChildren(table, progress);
	if (focusKey) compareBody.querySelector(`[data-key="${focusKey}"]`)?.focus();
}

// Adds the current item of a single-item page to the comparison and opens it.
export function addDetailsItemToCompare() {
	const item = detailsPageItem();
	if (item && !compareSelection.has(item.id)) {
		compareSelection.set(item.id, item);
		openCompare();
	}
	return item;
}

function columnHeader(column) {
	const { label } = COMPARE_COLUMNS[column];
	const cell = document.createElement('th');
	cell.scope = 'col';
	const sort = document.createElement('button');
	sort.type = 'button';
	sort.dataset.key = `sort-${column}`;
	sort.textContent = label;
	sort.title = 'Sort by this; click again to reverse, once more for your own order';
	if (compareSort?.column === column) {
		cell.setAttribute('aria-sort', compareSort.descending ? 'descending' : 'ascending');
		sort.textContent += compareSort.descending ? ' ▼' : ' ▲';
	}
	sort.addEventListener('click', () => {
		changeCompareSort(column);
		renderCompare();
	});
	cell.append(sort);
	return cell;
}

function itemRow(item) {
	const row = document.createElement('tr');
	const title = compareValue('title', item);
	const link = bbLink(ITEM_URL_PREFIX + item.id);
	link.textContent = title;
	const remove = makeDialogButton('', '✕', () => {
		toggleCompare(item);
		renderCompare();
	});
	setControlLabel(remove, `Remove ${title} from the comparison`);
	const name = document.createElement('div');
	name.append(moveHandle(row, item, title), link, remove);
	const nameCell = document.createElement('th');
	nameCell.scope = 'row';
	nameCell.append(name);
	row.append(nameCell);
	for (const [column, { format }] of Object.entries(COMPARE_COLUMNS)) {
		if (column === 'title') continue;
		const value = compareValue(column, item);
		const cell = document.createElement('td');
		cell.textContent = value === null ? '?' : format(value);
		row.append(cell);
	}
	return row;
}

// Not a <button>: Firefox does not let those be dragged.
function moveHandle(row, item, title) {
	const handle = document.createElement('span');
	handle.className = 'swh-compare-handle';
	handle.setAttribute('role', 'button');
	handle.tabIndex = 0;
	handle.draggable = true;
	handle.dataset.key = `move-${item.id}`;
	handle.append(icon('grip'));
	setControlLabel(handle, `Move ${title}: drag it, or press the up and down arrow keys`);
	handle.addEventListener('keydown', (event) => {
		const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
		if (!step) return;
		event.preventDefault();
		moveCompared(item.id, row.sectionRowIndex + step);
		renderCompare();
	});
	handle.addEventListener('dragstart', (event) => {
		draggedRow = row;
		row.classList.add('swh-dragged');
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', title);
		event.dataTransfer.setDragImage(row, 0, 0);
	});
	handle.addEventListener('dragend', (event) => {
		draggedRow = null;
		// 'none' when dropped elsewhere or cancelled with Escape.
		if (event.dataTransfer.dropEffect !== 'none') moveCompared(item.id, row.sectionRowIndex);
		renderCompare();
	});
	return handle;
}

// Shows the dragged row where it would land.
function dragOver(event) {
	if (!draggedRow) return;
	event.preventDefault();
	event.dataTransfer.dropEffect = 'move';
	const row = event.target.closest('tr');
	if (!row || row === draggedRow) return;
	const { top, height } = row.getBoundingClientRect();
	if (event.clientY > top + height / 2) row.after(draggedRow);
	else row.before(draggedRow);
}

export async function openCompare() {
	renderCompare();
	compareDialog.showModal();
	try {
		await fetchDetails([...compareSelection.values()], renderCompare);
	} catch (error) {
		console.error('[HideSubscribed] fetching comparison details failed:', error);
	}
	renderCompare();
}

export function createCompareDialog() {
	compareDialog = makeDialog('compare-items', 'Compare Items', 'Close the comparison').dialog;
	compareBody = document.createElement('div');
	compareBody.className = 'swh-dialog-body';
	compareDialog.append(toolbar(), compareBody);
	return compareDialog;
}
