import { bbLink } from './bbcode.js';
import { makeDialog, makeDialogButton, makeItemButton } from './dom.js';
import {
	loadMultiplayerReports,
	loadVersionReports,
	MULTIPLAYER_SOURCE,
	VERSION_REPORT_SOURCE,
} from './rimworld-evidence.js';

function reportSection(id, label, url, load, describe) {
	const section = document.createElement('div');
	const source = bbLink(url);
	source.textContent = label;
	const result = document.createElement('div');
	const retry = makeDialogButton(null, 'Retry', update);
	section.append(source, result, retry);
	update();
	return section;

	async function update() {
		retry.hidden = true;
		result.textContent = 'Loading report…';
		try {
			result.textContent = describe((await load()).get(id));
		} catch (error) {
			console.error(`[HideSubscribed] loading ${label} failed:`, error);
			result.textContent = 'Report could not be loaded.';
			retry.hidden = false;
		}
	}
}

function makeReports() {
	const body = document.createElement('div');
	body.className = 'swh-compatibility';
	let shownId = '';
	return {
		body,
		show(id) {
			if (id === shownId) return;
			shownId = id;
			if (!id) {
				body.replaceChildren();
				return;
			}
			body.replaceChildren(
				reportSection(id, 'Mlie’s No Version Warning', VERSION_REPORT_SOURCE, loadVersionReports, (versions) =>
					versions?.length
						? `Reported working on RimWorld ${versions.join(', ')}.`
						: 'No version report for this item.',
				),
				reportSection(id, 'Rimworld Multiplayer', MULTIPLAYER_SOURCE, loadMultiplayerReports, (report) =>
					report
						? [report.status, report.context].filter(Boolean).join(' — ')
						: 'Multiplayer compatibility unknown.',
				),
			);
		},
	};
}

export function createPreviewCompatibility() {
	const control = document.createElement('details');
	control.id = 'hide-subscribed-preview-compatibility';
	control.hidden = true;
	const summary = document.createElement('summary');
	summary.textContent = 'Compatibility Reports';
	const reports = makeReports();
	control.append(summary, reports.body);
	let itemId = '';
	control.addEventListener('toggle', () => {
		if (control.open) reports.show(itemId);
	});
	return {
		control,
		update(id) {
			if (id === itemId) return;
			itemId = id;
			control.hidden = !id;
			if (control.open) reports.show(id);
		},
	};
}

let fullItemId = '';
let fullButton;
let fullDialog;

export function createItemCompatibility() {
	const reports = makeReports();
	reports.body.classList.add('swh-dialog-body');
	fullDialog = makeDialog(
		'item-compatibility-reports',
		'Compatibility Reports',
		'Close compatibility reports',
	).dialog;
	fullDialog.append(reports.body);
	fullButton = makeItemButton('item-compatibility', 'report', 'Mod Reports', () => {
		reports.show(fullItemId);
		fullDialog.showModal();
	});
	fullButton.hidden = true;
	return [fullButton, fullDialog];
}

export function updateItemCompatibility(id) {
	if (id === fullItemId) return;
	fullItemId = id;
	fullButton.hidden = !id;
	if (fullDialog.open) fullDialog.close();
}
