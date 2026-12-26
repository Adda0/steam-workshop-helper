import { backupState, runAutoBackups } from './auto-backup.js';
import { setText } from './dom.js';
import { BACKUP_PERIODS, saveSetting, settings } from './settings.js';

let fileStatus = null;

export function updateAutoBackup() {
	const { savedAt } = backupState('file');
	setText(fileStatus, savedAt ? `Last saved ${new Date(savedAt).toLocaleString()}.` : '');
}

function periodSelect(setting, text) {
	const label = document.createElement('label');
	const select = document.createElement('select');
	select.id = `hide-subscribed-${setting}`;
	for (const [value, { label: name }] of Object.entries(BACKUP_PERIODS)) select.append(new Option(name, value));
	select.value = settings[setting];
	select.addEventListener('change', () => {
		saveSetting(setting, select.value);
		runAutoBackups();
		updateAutoBackup();
	});
	label.append(text, select);
	return label;
}

export function createAutoBackupControls() {
	const heading = document.createElement('strong');
	heading.textContent = 'Automatic Backup';
	const explanation = document.createElement('div');
	explanation.textContent = 'Made when you visit a Workshop page and the last one is old enough.';
	fileStatus = document.createElement('span');
	const fileRow = document.createElement('div');
	fileRow.className = 'swh-backup-row';
	fileRow.append(periodSelect('autoBackupFile', 'Save a file to your downloads: '), fileStatus);
	const section = document.createElement('div');
	section.id = 'hide-subscribed-auto-backup';
	section.append(heading, explanation, fileRow);
	return section;
}
