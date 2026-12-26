import { backupState, runAutoBackups, saveBackupState, uploadBackup } from './auto-backup.js';
import { makeDialogButton, setText } from './dom.js';
import { BACKUP_PERIODS, saveSetting, settings } from './settings.js';
import { readServer, saveServer } from './webdav.js';

let fileStatus = null;
let serverStatus = null;
let serverFields = null;

export function updateAutoBackup() {
	const { savedAt } = backupState('file');
	setText(fileStatus, savedAt ? `Last saved ${new Date(savedAt).toLocaleString()}.` : '');
	setText(serverStatus, serverText());
}

function serverText() {
	const repeats = settings.autoBackupServer !== 'off';
	if (!readServer()) return repeats ? 'Nothing is uploaded yet: enter a folder on your server.' : '';
	const { savedAt, error } = backupState('server');
	const last = savedAt ? `Last uploaded ${new Date(savedAt).toLocaleString()}.` : '';
	if (error) return `The last upload failed: ${error}. ${last}`;
	return last && !repeats ? `${last} Choose above how often to repeat it.` : last;
}

// Empty when the dialog opens again: a saved password is never shown.
export function fillServerFields() {
	const server = readServer();
	const { address, user, password } = serverFields;
	address.value = server?.folder ?? '';
	user.value = server?.user ?? '';
	password.value = '';
	password.placeholder = server?.password ? 'Saved; leave empty to keep it' : 'App password';
}

async function saveAndUpload(button) {
	const { address, user, password } = serverFields;
	const problem = saveServer({
		address: address.value.trim(),
		user: user.value.trim(),
		password: password.value,
	});
	if (problem) {
		setText(serverStatus, problem);
		return;
	}
	fillServerFields();
	saveBackupState('server', { savedAt: 0, error: '' });
	if (!readServer()) {
		setText(serverStatus, 'No server is saved.');
		return;
	}
	button.disabled = true;
	setText(serverStatus, 'Uploading…');
	await uploadBackup();
	button.disabled = false;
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
	serverFields = {
		address: makeField('address', 'url', 'https://cloud.example/remote.php/dav/files/USER/backup/', 'off'),
		user: makeField('user', 'text', 'User name', 'off'),
		// Keeps the browser from filling in the Steam password.
		password: makeField('password', 'password', 'App password', 'new-password'),
	};
	serverFields.address.setAttribute('aria-label', 'Address of the WebDAV folder');
	const upload = makeDialogButton('backup-upload', 'Save & Upload Now', () => saveAndUpload(upload));
	const serverRow = document.createElement('div');
	serverRow.className = 'swh-backup-row';
	serverRow.append(...Object.values(serverFields), upload);
	const serverHint = document.createElement('div');
	serverHint.textContent =
		'The folder has to exist. Every upload is a new file; old ones are never replaced or deleted. ' +
		'Use an app password, not your main one: the userscript manager stores it unencrypted. ' +
		'To forget the server, save an empty address.';
	const periodRow = document.createElement('div');
	periodRow.className = 'swh-backup-row';
	periodRow.append(periodSelect('autoBackupServer', 'Upload to a WebDAV server, such as Nextcloud: '));
	serverStatus = document.createElement('div');
	serverStatus.id = 'hide-subscribed-backup-server-status';
	serverStatus.setAttribute('role', 'status');
	const section = document.createElement('div');
	section.id = 'hide-subscribed-auto-backup';
	section.append(heading, explanation, fileRow, periodRow, serverRow, serverStatus, serverHint);
	return section;
}
