import { makeDialogButton, setText } from './dom.js';
import { saveSetting, settings } from './settings.js';
import { syncNow, syncState } from './sync.js';
import { readServer } from './webdav.js';

let syncStatus = null;
let syncButton = null;

export function updateSync() {
	syncButton.hidden = !settings.syncEnabled;
	setText(syncStatus, settings.syncEnabled ? statusText() : '');
}

function statusText() {
	if (!readServer()) return 'Nothing is synced yet: enter the folder on your server above.';
	const { syncedAt, error } = syncState();
	const last = syncedAt ? `Last synced ${new Date(syncedAt).toLocaleString()}.` : '';
	return error ? `The last sync failed: ${error}. ${last}` : last;
}

async function sync() {
	syncButton.disabled = true;
	setText(syncStatus, 'Syncing...');
	await syncNow();
	syncButton.disabled = false;
}

// `saveServer` saves what is entered for the server and returns whether there is one.
export function createSyncControls(saveServer) {
	const heading = document.createElement('strong');
	heading.textContent = 'Sync';
	const label = document.createElement('label');
	const checkbox = document.createElement('input');
	checkbox.type = 'checkbox';
	checkbox.id = 'hide-subscribed-sync';
	checkbox.checked = settings.syncEnabled;
	checkbox.addEventListener('change', () => {
		if (checkbox.checked && !saveServer()) checkbox.checked = false;
		saveSetting('syncEnabled', checkbox.checked);
		updateSync();
		if (checkbox.checked) void sync();
	});
	label.append(checkbox, ' Sync with my other browsers through this folder');
	syncButton = makeDialogButton('sync-now', 'Sync Now', () => saveServer() && sync());
	const row = document.createElement('div');
	row.className = 'swh-backup-row';
	row.append(label, syncButton);
	syncStatus = document.createElement('div');
	syncStatus.id = 'hide-subscribed-sync-status';
	syncStatus.setAttribute('role', 'status');
	const hint = document.createElement('div');
	hint.textContent =
		'Turn it on in every browser, with the same folder. Changes and deletions then reach the others when they ' +
		'open or return to a Workshop page; settings apply from the next page on. The panel, the backup choices and ' +
		'the subscribed list stay separate.';
	const section = document.createElement('div');
	section.id = 'hide-subscribed-sync-section';
	section.append(heading, row, syncStatus, hint);
	return section;
}
