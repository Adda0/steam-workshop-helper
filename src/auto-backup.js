import { createBackup } from './backup.js';
import { downloadJson } from './dom.js';
import { BACKUP_PERIODS, settings } from './settings.js';

// { file: { savedAt } }: when the last automatic backup was made. Read from
// storage each time, as another tab may have made one.
const STATE_KEY = 'autoBackupState';
const DAY_MS = 24 * 60 * 60 * 1000;
export const backupState = (target) => GM_getValue(STATE_KEY, {})[target] ?? {};

function saveBackupState(target, changes) {
	const state = { ...backupState(target), ...changes };
	GM_setValue(STATE_KEY, { ...GM_getValue(STATE_KEY, {}), [target]: state });
}

export function isBackupDue(period, { savedAt = 0 }, now) {
	const { days } = BACKUP_PERIODS[period];
	return days > 0 && now - savedAt >= days * DAY_MS;
}

export function downloadBackup() {
	const backup = createBackup();
	downloadJson(`steam-workshop-helper-${backup.savedAt.slice(0, 10)}.json`, backup);
}

// Runs on every page and whenever its tab is shown. Hidden tabs wait: opening
// all listed items would otherwise start a backup in each.
export function runAutoBackups() {
	if (document.hidden) return;
	if (isBackupDue(settings.autoBackupFile, backupState('file'), Date.now())) {
		saveBackupState('file', { savedAt: Date.now() });
		downloadBackup();
	}
}
