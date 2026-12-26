import { fetchSummaries, itemSummaries } from './details.js';
import { makeDialog, makeDialogButton, setControlDisabled, setControlLabel, setText } from './dom.js';
import { listedItems } from './listing.js';
import { RIMWORLD_APP_ID } from './replacements.js';
import { ITEM_URL_PREFIX } from './steam.js';

const WORKSHOP_ID = /^[1-9]\d*$/;
const RIMSTACK_DIRECTIONS = 'RimStack: Downloads → Add mods; paste one Workshop URL per line.';
const RIMSORT_DIRECTIONS = 'RimSort: Mod Downloader → Add Mods by Workshop ID; paste one Workshop ID per line.';

let managerDialog = null;
let managerBody = null;
let managerItems = [];
let managerOptions = {};
let managerGeneration = 0;

function sourceItems(items) {
	return Array.isArray(items) ? items : [];
}

function itemAppId(item) {
	return String(item?.appid ?? itemSummaries.get(String(item?.id ?? ''))?.consumer_app_id ?? '');
}

function knownRimWorldItems(items) {
	const seen = new Set();
	const selected = [];
	const skipped = [];
	for (const item of items) {
		const id = String(item?.id ?? '');
		if (seen.has(id)) continue;
		seen.add(id);
		if (!WORKSHOP_ID.test(id)) {
			skipped.push(`${id || '(missing ID)'} — invalid Workshop ID`);
		} else if (itemAppId(item) === RIMWORLD_APP_ID) selected.push({ id, title: item.title || id });
		else if (itemAppId(item)) skipped.push(`${item.title || id} (${id}) — app ${itemAppId(item)}, not RimWorld`);
		else skipped.push(`${item.title || id} (${id}) — game could not be confirmed`);
	}
	return { selected, skipped };
}

async function confirmRimWorldItems(items, status) {
	const unknown = [];
	const seen = new Set();
	for (const item of items) {
		const id = String(item?.id ?? '');
		if (WORKSHOP_ID.test(id) && !itemAppId(item) && !itemSummaries.has(id) && !seen.has(id)) {
			seen.add(id);
			unknown.push(item);
		}
	}
	if (unknown.length > 0) {
		setText(status, `Checking the game of ${unknown.length} item${unknown.length === 1 ? '' : 's'}…`);
		await fetchSummaries(unknown, (text) => setText(status, text));
	}
	return knownRimWorldItems(items);
}

function textBlock(text, id = '') {
	const block = document.createElement('div');
	if (id) block.id = `hide-subscribed-manager-export-${id}`;
	block.textContent = text;
	return block;
}

function selectedItems(requirements) {
	const direct = knownRimWorldItems(managerItems);
	const additions = requirements.checked
		? knownRimWorldItems(managerOptions.requirements)
		: { selected: [], skipped: [] };
	const selected = knownRimWorldItems(
		[...direct.selected, ...additions.selected].map((item) => ({ ...item, appid: RIMWORLD_APP_ID })),
	);
	return { selected: selected.selected, skipped: [...direct.skipped, ...additions.skipped] };
}

export function managerExportText(items, manager = 'rimstack') {
	return items.map(({ id }) => (manager === 'rimsort' ? id : `${ITEM_URL_PREFIX}${id}`)).join('\n');
}

function renderManagerExport(body, items, options) {
	const requirementsLabel = document.createElement('label');
	const requirements = document.createElement('input');
	requirements.id = 'hide-subscribed-manager-export-requirements';
	requirements.type = 'checkbox';
	requirements.checked = false;
	requirementsLabel.append(
		requirements,
		` Add ${options.requirements.length} direct Workshop requirement${options.requirements.length === 1 ? '' : 's'} (optional; unchecked by default).`,
	);
	const notes = [
		'Only deduplicated RimWorld Workshop items are exported, in their current order. Requirements are direct additions, not replacements.',
	];
	if (options.dlcCount)
		notes.push(`${options.dlcCount} DLC requirement(s) are not Workshop items and are not included.`);
	if (options.conflictCount)
		notes.push(`${options.conflictCount} known conflict(s) are not resolved or changed by this export.`);
	const notesBox = textBlock(notes.join(' '), 'notes');

	const managerLabel = document.createElement('label');
	managerLabel.textContent = 'Manager format ';
	const manager = document.createElement('select');
	manager.id = 'hide-subscribed-manager-export-manager';
	manager.append(new Option('RimStack — Workshop URLs', 'rimstack'), new Option('RimSort — Workshop IDs', 'rimsort'));
	managerLabel.append(manager);
	const directions = textBlock('', 'directions');
	const count = textBlock('', 'count');
	const skips = textBlock('', 'skips');
	const status = textBlock('', 'status');
	status.setAttribute('role', 'status');
	status.setAttribute('aria-live', 'polite');
	const copy = makeDialogButton('manager-export-copy', '', async () => {
		const { selected } = selectedItems(requirements);
		setControlDisabled(copy, true);
		try {
			await navigator.clipboard.writeText(managerExportText(selected, manager.value));
			setText(
				status,
				`Copied ${selected.length} RimWorld Workshop item${selected.length === 1 ? '' : 's'}. ${directions.textContent}`,
			);
		} catch (error) {
			console.error('[HideSubscribed] copying the manager export failed:', error);
			setText(
				status,
				`Copy failed. Allow clipboard access and try again. Nothing was selected or changed in the manager. ${directions.textContent}`,
			);
		} finally {
			setControlDisabled(copy, false);
		}
	});
	setControlLabel(copy, 'Copy the selected RimWorld items in the chosen manager format');

	const update = () => {
		const { selected, skipped } = selectedItems(requirements);
		setText(directions, manager.value === 'rimsort' ? RIMSORT_DIRECTIONS : RIMSTACK_DIRECTIONS);
		setText(copy, `Copy ${selected.length} RimWorld Items`);
		setControlDisabled(copy, selected.length === 0);
		setText(count, `${selected.length} unique RimWorld Workshop item${selected.length === 1 ? '' : 's'} selected.`);
		setText(skips, skipped.length > 0 ? `Skipped ${skipped.length}: ${skipped.join('; ')}.` : 'No items skipped.');
		setText(status, directions.textContent);
	};
	requirements.addEventListener('change', update);
	manager.addEventListener('change', update);
	body.replaceChildren(notesBox, requirementsLabel, managerLabel, directions, count, skips, copy, status);
	update();
}
export async function openManagerExport(
	items = listedItems,
	{ requirements = [], dlcCount = 0, conflictCount = 0 } = {},
) {
	const generation = ++managerGeneration;
	managerOptions = { requirements: sourceItems(requirements), dlcCount, conflictCount };
	managerItems = [];
	const status = textBlock('Checking RimWorld Workshop items…', 'status');
	managerBody.replaceChildren(status);
	managerDialog.showModal();
	try {
		await confirmRimWorldItems([...sourceItems(items), ...managerOptions.requirements], status);
		if (generation !== managerGeneration) return;
		managerItems = sourceItems(items).map((item) => ({ ...item, appid: itemAppId(item) }));
		managerOptions.requirements = managerOptions.requirements.map((item) => ({ ...item, appid: itemAppId(item) }));
		renderManagerExport(managerBody, managerItems, managerOptions);
	} catch (error) {
		if (generation !== managerGeneration) return;
		console.error('[HideSubscribed] checking manager export items failed:', error);
		const retry = makeDialogButton('manager-export-retry', 'Retry', () => {
			void openManagerExport(items, { requirements, dlcCount, conflictCount });
		});
		managerBody.replaceChildren(
			textBlock(
				'Steam could not confirm every item’s game. Nothing was copied; retry, or export only items whose RimWorld app ID is already known.',
				'status',
			),
			retry,
		);
	}
}

export function createManagerExportDialog() {
	managerDialog = makeDialog('manager-export', 'Export to Mod Manager', 'Close the manager export').dialog;
	managerBody = document.createElement('div');
	managerBody.className = 'swh-dialog-body';
	managerDialog.append(managerBody);
	managerDialog.addEventListener('close', () => {
		++managerGeneration;
	});
	return managerDialog;
}
