import { createBackup } from './backup.js';
import { downloadJson } from './dom.js';
import { hooks } from './hooks.js';
import { BACKUP_KEEP, BACKUP_PERIODS, settings } from './settings.js';
import { deleteFile, listFiles, readServer, uploadFile } from './webdav.js';

// { file, server }, each { savedAt, triedAt, error, cleanupError }: how the last
// automatic backup went. Read from storage each time, as another tab may have made one.
const STATE_KEY = 'autoBackupState';
const DAY_MS = 24 * 60 * 60 * 1000;
// After a failure, or when the page was left during an upload.
const RETRY_MS = 10 * 60 * 1000;
export const backupState = (target) => GM_getValue(STATE_KEY, {})[target] ?? {};

export function saveBackupState(target, changes) {
	const state = { ...backupState(target), ...changes };
	GM_setValue(STATE_KEY, { ...GM_getValue(STATE_KEY, {}), [target]: state });
}

export function isBackupDue(period, { savedAt = 0, triedAt = 0 }, now) {
	const { days } = BACKUP_PERIODS[period];
	return days > 0 && now - savedAt >= days * DAY_MS && now - triedAt >= RETRY_MS;
}

// A server out of reach for a moment is not worth a warning: only once the
// backup is a day late.
export function isBackupFailing(period, { savedAt = 0, error }, now) {
	const { days } = BACKUP_PERIODS[period];
	return Boolean(error) && days > 0 && now - savedAt >= (days + 1) * DAY_MS;
}

export function downloadBackup() {
	const backup = createBackup();
	downloadJson(`steam-workshop-helper-${backup.savedAt.slice(0, 10)}.json`, backup);
}

const uploadName = (savedAt) => `steam-workshop-helper-${savedAt.slice(0, 19).replaceAll(':', '-')}.json`;

// When the upload of that name was made, or null for any other file.
export function uploadTime(name) {
	const match = /^steam-workshop-helper-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)\.json$/.exec(name);
	return match && Date.parse(`${match[1]}T${match[2]}:${match[3]}:${match[4]}Z`);
}

// The backups on the server, newest first.
export async function listUploads() {
	const files = await listFiles(readServer());
	return files
		.map((file) => ({ ...file, at: uploadTime(file.name) }))
		.filter(({ at }) => at)
		.sort((a, b) => b.at - a.at);
}

// What to delete of `uploads`, newest first. Nothing unless the server lists the
// new one among them.
export function outdatedUploads(uploads, keep, uploaded) {
	if (!uploads.some(({ name }) => name === uploaded)) return [];
	return uploads.slice(BACKUP_KEEP[keep].count).filter(({ name }) => name !== uploaded);
}

async function deleteOldUploads(uploaded) {
	let cleanupError = '';
	try {
		if (settings.autoBackupKeep !== 'all') {
			for (const { name } of outdatedUploads(await listUploads(), settings.autoBackupKeep, uploaded))
				await deleteFile(readServer(), name);
		}
	} catch (error) {
		console.error('[HideSubscribed] deleting old uploads failed:', error);
		cleanupError = error.message;
	}
	saveBackupState('server', { cleanupError });
}

// Every upload is a new file, so that a browser that lost its data, or a second
// one, never replaces a good backup.
export async function uploadBackup() {
	saveBackupState('server', { triedAt: Date.now() });
	const backup = createBackup();
	const name = uploadName(backup.savedAt);
	try {
		await uploadFile(readServer(), name, JSON.stringify(backup, null, 2));
		saveBackupState('server', { savedAt: Date.now(), error: '' });
		await deleteOldUploads(name);
	} catch (error) {
		console.error('[HideSubscribed] uploading a backup failed:', error);
		saveBackupState('server', { error: error.message });
	}
	hooks.updateBackup();
}

// Runs on every page and whenever its tab is shown. Hidden tabs wait: opening
// all listed items would otherwise start a backup in each.
export function runAutoBackups() {
	if (document.hidden) return;
	if (isBackupDue(settings.autoBackupFile, backupState('file'), Date.now())) {
		saveBackupState('file', { savedAt: Date.now() });
		downloadBackup();
	}
	if (readServer() && isBackupDue(settings.autoBackupServer, backupState('server'), Date.now())) void uploadBackup();
}
