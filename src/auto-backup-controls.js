import { backupState, listUploads, runAutoBackups, saveBackupState, uploadBackup } from './auto-backup.js';
import { readBrowser, saveBrowserName } from './backup-browser.js';
import { makeDialogButton, setText } from './dom.js';
import { makeItemList } from './item-list.js';
import { BACKUP_KEEP, BACKUP_PERIODS, saveSetting, settings } from './settings.js';
import { resetSyncState } from './sync.js';
import { downloadFile, readServer, saveServer } from './webdav.js';

let fileStatus = null;
let serverStatus = null;
let serverFields = null;
let uploadsBox = null;

export function updateAutoBackup() {
	const { savedAt } = backupState('file');
	setText(fileStatus, savedAt ? `Last saved ${new Date(savedAt).toLocaleString()}.` : '');
	setText(serverStatus, serverText());
}

function serverText() {
	const repeats = settings.autoBackupServer !== 'off';
	if (!readServer()) return repeats ? 'Nothing is uploaded yet: enter a folder on your server.' : '';
	const { savedAt, error, cleanupError } = backupState('server');
	const last = savedAt ? `Last uploaded ${new Date(savedAt).toLocaleString()}.` : '';
	if (error) return `The last upload failed: ${error}. ${last}`;
	if (cleanupError) return `${last} Deleting old uploads failed: ${cleanupError}.`;
	return last && !repeats ? `${last} Choose above how often to repeat it.` : last;
}

// Empty when the dialog opens again: a saved password is never shown.
export function fillServerFields() {
	uploadsBox.replaceChildren();
	const server = readServer();
	const { address, user, password, browser } = serverFields;
	browser.value = readBrowser().name;
	address.value = server?.folder ?? '';
	user.value = server?.user ?? '';
	password.value = '';
	password.placeholder = server?.password ? 'Saved; leave empty to keep it' : 'App password';
}

// Returns whether there is a server to talk to now.
export function saveFields() {
	const before = readServer();
	const { address, user, password } = serverFields;
	const problem = saveServer({
		address: address.value.trim(),
		user: user.value.trim(),
		password: password.value,
	});
	if (problem) {
		setText(serverStatus, problem);
		return false;
	}
	saveBrowserName(serverFields.browser.value.trim());
	fillServerFields();
	const server = readServer();
	// What was uploaded elsewhere does not count here.
	if (server?.folder !== before?.folder || server?.user !== before?.user) {
		saveBackupState('server', { savedAt: 0, error: '', cleanupError: '' });
		resetSyncState();
	}
	if (!server) setText(serverStatus, 'No server is saved.');
	return Boolean(server);
}

async function saveAndUpload(button) {
	if (!saveFields()) return;
	button.disabled = true;
	setText(serverStatus, 'Uploading…');
	await uploadBackup();
	button.disabled = false;
}

async function showUploads(button, applyBackup) {
	if (!saveFields()) return;
	button.disabled = true;
	setText(serverStatus, 'Looking for backups…');
	try {
		const uploads = await listUploads();
		setText(
			serverStatus,
			uploads.length > 0 ? 'Backups on the server, newest first:' : 'There are no backups in this folder.',
		);
		const items = uploads.map((upload) => ({ ...upload, id: upload.name, title: '' }));
		uploadsBox.replaceChildren(makeItemList(items, (upload) => uploadRow(upload, applyBackup)).box);
	} catch (error) {
		console.error('[HideSubscribed] listing the uploaded backups failed:', error);
		setText(serverStatus, `Listing the backups failed: ${error.message}.`);
	} finally {
		button.disabled = false;
	}
}

function uploadRow({ name, at, size, browser, browserId }, applyBackup) {
	const label = document.createElement('span');
	const source = browserId === readBrowser().id ? `${browser} (this browser)` : browser || 'unknown browser';
	const kilobytes = size > 0 ? `, ${Math.ceil(size / 1000)} kB` : '';
	label.textContent = `${new Date(at).toLocaleString()} — ${source}${kilobytes}`;
	const restore = makeDialogButton(null, 'Restore', async () => {
		restore.disabled = true;
		try {
			const text = await downloadFile(readServer(), name);
			applyBackup(parseJson(text));
		} catch (error) {
			console.error(`[HideSubscribed] restoring ${name} failed:`, error);
			setText(serverStatus, `Restoring failed: ${error.message}.`);
		} finally {
			restore.disabled = false;
		}
	});
	const row = document.createElement('div');
	row.className = 'swh-list-row';
	row.append(label, restore);
	return row;
}

// Null for a damaged file, which is then refused like any other wrong one.
function parseJson(text) {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

function makeField(name, type, placeholder, autocomplete) {
	const field = document.createElement('input');
	field.id = `hide-subscribed-backup-${name}`;
	field.type = type;
	field.placeholder = placeholder;
	field.setAttribute('aria-label', placeholder);
	field.autocomplete = autocomplete;
	return field;
}

function settingSelect(setting, text, options) {
	const label = document.createElement('label');
	const select = document.createElement('select');
	select.id = `hide-subscribed-${setting}`;
	for (const [value, { label: name }] of Object.entries(options)) select.append(new Option(name, value));
	select.value = settings[setting];
	select.addEventListener('change', () => {
		saveSetting(setting, select.value);
		runAutoBackups();
		updateAutoBackup();
	});
	label.append(text, select);
	return label;
}

// `applyBackup` restores the content of a backup file and tells how it went.
export function createAutoBackupControls(applyBackup) {
	const heading = document.createElement('strong');
	heading.textContent = 'Automatic Backup';
	const explanation = document.createElement('div');
	explanation.textContent = 'Made when you visit a Workshop page and the last one is old enough.';
	fileStatus = document.createElement('span');
	const fileRow = document.createElement('div');
	fileRow.className = 'swh-backup-row';
	fileRow.append(settingSelect('autoBackupFile', 'Save a file to your downloads: ', BACKUP_PERIODS), fileStatus);
	serverFields = {
		address: makeField('address', 'url', 'https://cloud.example/remote.php/dav/files/USER/backup/', 'off'),
		user: makeField('user', 'text', 'User name', 'off'),
		// Keeps the browser from filling in the Steam password.
		password: makeField('password', 'password', 'App password', 'new-password'),
		browser: makeField('browser', 'text', 'Name of this browser', 'off'),
	};
	serverFields.browser.title = 'Tells the uploads of this browser from those of others in the same folder';
	serverFields.address.setAttribute('aria-label', 'Address of the WebDAV folder');
	const upload = makeDialogButton('backup-upload', 'Save & Upload Now', () => saveAndUpload(upload));
	const restore = makeDialogButton('backup-from-server', 'Restore From Server', () =>
		showUploads(restore, applyBackup),
	);
	uploadsBox = document.createElement('div');
	uploadsBox.id = 'hide-subscribed-backup-uploads';
	const serverRow = document.createElement('div');
	serverRow.className = 'swh-backup-row';
	serverRow.append(serverFields.address, serverFields.user, serverFields.password, upload, restore);
	const browserLabel = document.createElement('label');
	browserLabel.append('This browser: ', serverFields.browser);
	const serverHint = document.createElement('div');
	serverHint.textContent =
		'The folder has to exist. Every upload is a new file. Older ones than you keep are deleted after the next upload. ' +
		'Several browsers and computers can share the folder: each names its uploads and deletes only its own. ' +
		'Use an app password, not your main one: the userscript manager stores it unencrypted. ' +
		'To forget the server, save an empty address.';
	const periodRow = document.createElement('div');
	periodRow.className = 'swh-backup-row';
	periodRow.append(
		settingSelect('autoBackupServer', 'Upload to a WebDAV server, such as Nextcloud: ', BACKUP_PERIODS),
		settingSelect('autoBackupKeep', 'Keep: ', BACKUP_KEEP),
		browserLabel,
	);
	serverStatus = document.createElement('div');
	serverStatus.id = 'hide-subscribed-backup-server-status';
	serverStatus.setAttribute('role', 'status');
	const section = document.createElement('div');
	section.id = 'hide-subscribed-auto-backup';
	section.append(heading, explanation, fileRow, periodRow, serverRow, serverStatus, uploadsBox, serverHint);
	return section;
}
