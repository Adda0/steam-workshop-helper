import {
	activePackageMatches,
	activeProfile,
	matchActivePackages,
	parseActiveList,
	setActiveProfile,
} from './active-profile.js';
import { loadSteamWorkshopDatabase } from './collection-readiness.js';
import { makeDialog, makeDialogButton, setText } from './dom.js';

let profileDialog = null;
let profileText = null;
let profileFile = null;
let profileStatus = null;

function summary(profile, matches) {
	if (!profile) return 'No active mod list imported.';
	return (
		`${profile.packageIds.length} package IDs; ${profile.workshopIds.length} explicit Workshop references. ` +
		`${matches.size} unique package-ID ${matches.size === 1 ? 'match' : 'matches'} in the Steam Workshop database.`
	);
}

async function importProfile() {
	const text = profileText.value.trim() || (await profileFile.files[0]?.text());
	if (!text) {
		setText(
			profileStatus,
			'Nothing to import; the previous list was kept. Paste a list or choose a local file first.',
		);
		return;
	}
	const parsed = parseActiveList(text);
	if (parsed.packageIds.size === 0 && parsed.workshopIds.size === 0) {
		setText(profileStatus, 'No package IDs or Workshop references found; the previous list was kept.');
		return;
	}
	const button = profileDialog.querySelector('#hide-subscribed-active-profile-import');
	button.disabled = true;
	setText(profileStatus, 'Loading the Steam Workshop database for package-ID matching…');
	try {
		setActiveProfile({ at: Date.now(), packageIds: [...parsed.packageIds], workshopIds: [...parsed.workshopIds] });
		const matches = matchActivePackages(await loadSteamWorkshopDatabase());
		setText(profileStatus, summary(activeProfile, matches));
	} catch (error) {
		console.error('[HideSubscribed] loading the Steam Workshop database failed:', error);
		setText(
			profileStatus,
			'The list was imported, but package-ID lookup failed; explicit Workshop references are available.',
		);
	} finally {
		button.disabled = false;
	}
}

export function openActiveProfile() {
	profileText.value = '';
	profileFile.value = '';
	setText(profileStatus, summary(activeProfile, activePackageMatches));
	profileDialog.showModal();
	profileText.focus();
}

export function createActiveProfileDialog() {
	profileDialog = makeDialog('active-profile', 'Import Active List', 'Close').dialog;
	const body = document.createElement('div');
	body.className = 'swh-dialog-body';
	profileText = document.createElement('textarea');
	profileText.id = 'hide-subscribed-active-profile-text';
	profileText.rows = 10;
	profileText.style.width = '100%';
	profileFile = document.createElement('input');
	profileFile.id = 'hide-subscribed-active-profile-file';
	profileFile.type = 'file';
	profileFile.addEventListener('change', async () => {
		try {
			profileText.value = await profileFile.files[0]?.text();
		} catch {
			setText(profileStatus, 'Reading the selected file failed; the previous list was kept.');
		}
	});
	const controls = document.createElement('div');
	controls.className = 'swh-dialog-row';
	controls.append(
		makeDialogButton('active-profile-import', 'Import Active List', importProfile),
		makeDialogButton('active-profile-clear', 'Clear Imported List', () => {
			setActiveProfile(null);
			matchActivePackages(null);
			profileText.value = '';
			profileFile.value = '';
			setText(profileStatus, summary(null, new Set()));
		}),
	);
	profileStatus = document.createElement('div');
	profileStatus.id = 'hide-subscribed-active-profile-status';
	body.append(profileText, profileFile, controls, profileStatus);
	profileDialog.append(body);
	return profileDialog;
}
