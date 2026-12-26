import { createAutoBackupControls, fillServerFields, saveFields, updateAutoBackup } from './auto-backup-controls.js';
import { downloadBackup } from './auto-backup.js';
import { restoreBackup } from './backup.js';
import { makeDialog, makeDialogButton, pickJsonFile, setText } from './dom.js';
import { createSyncControls, updateSync } from './sync-controls.js';

let backupDialog = null;
let backupStatus = null;
let reloadButton = null;

const EXPLANATION =
	'A backup holds your settings, notes, hide rules, not-interested and seen items, tracked collections, ' +
	'subscription snapshots, What Changed baseline, imported mod list and unfinished review. ' +
	'Restoring adds it to what is stored here; where both have an entry, the backup’s is used. ' +
	'Your subscribed list is not included: load it from Steam.';

function showStatus(text, restored = false) {
	setText(backupStatus, text);
	reloadButton.hidden = !restored;
	// The button may be far down, below a list of uploads.
	backupStatus.scrollIntoView({ block: 'nearest' });
}

function saveBackup() {
	downloadBackup();
	showStatus('Backup saved to your downloads.');
}

function applyBackup(data) {
	const restored = restoreBackup(data);
	if (!restored) {
		showStatus('This is not a Steam Workshop Helper backup; nothing was changed.');
		return;
	}
	if (restored.length === 0) {
		showStatus('The backup holds nothing to restore; nothing was changed.');
		return;
	}
	const counts = restored.map(([label, count]) => `${label}: ${count}`).join(', ');
	showStatus(`Restored ${counts}. Reload open Workshop pages to use the restored settings.`, true);
}

export function openBackup() {
	showStatus('');
	fillServerFields();
	updateAutoBackup();
	updateSync();
	backupDialog.showModal();
}

export function createBackupDialog() {
	backupDialog = makeDialog('backup-dialog', 'Back Up & Restore', 'Close the backup').dialog;
	const body = document.createElement('div');
	body.className = 'swh-dialog-body';
	const explanation = document.createElement('div');
	explanation.textContent = EXPLANATION;
	backupStatus = document.createElement('div');
	backupStatus.id = 'hide-subscribed-backup-status';
	backupStatus.setAttribute('role', 'status');
	body.append(explanation, backupStatus, createAutoBackupControls(applyBackup), createSyncControls(saveFields));
	const actions = document.createElement('div');
	actions.className = 'swh-dialog-row';
	reloadButton = makeDialogButton('backup-reload', 'Reload Page', () => location.reload());
	actions.append(
		makeDialogButton('backup-save', 'Save Backup', saveBackup),
		makeDialogButton('backup-restore', 'Restore Backup', async () => applyBackup(await pickJsonFile())),
		reloadButton,
	);
	backupDialog.append(body, actions);
	return backupDialog;
}
