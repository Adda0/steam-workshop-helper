import { activeProfileBackup } from './active-profile.js';
import { hideRulesBackup } from './hide-rules.js';
import { notesBackup } from './item-notes.js';
import { notInterestedBackup } from './not-interested.js';
import { reviewBackup } from './review-queue.js';
import { seenBackup } from './seen.js';
import { settingsBackup } from './settings.js';
import { snapshotsBackup, updateTimesBackup } from './subscription-store.js';
import { trackedCollectionsBackup } from './tracked-collections.js';
import { versionsBackup } from './versions.js';

const FORMAT = 'steam-workshop-helper-backup';
const VERSION = 1;

// Everything that cannot be loaded again. The subscribed list is Steam's, and
// an outdated copy would hide items you are not subscribed to.
//
// A part's `read` returns what is stored; `restore` merges what `accepts`
// passes into it, skips invalid entries and returns the number of valid ones.
const PARTS = [
	['settings', 'settings', settingsBackup],
	['gameVersions', 'game versions', versionsBackup],
	['notes', 'notes', notesBackup],
	['hideRules', 'hide rules', hideRulesBackup],
	['notInterested', 'not interested', notInterestedBackup],
	['seen', 'seen items', seenBackup],
	['trackedCollections', 'tracked collections', trackedCollectionsBackup],
	['snapshots', 'subscription snapshots', snapshotsBackup],
	['updateTimes', 'What Changed baseline', updateTimesBackup],
	['activeProfile', 'active mod list', activeProfileBackup],
	['review', 'unfinished review', reviewBackup],
];

export function createBackup() {
	const parts = PARTS.map(([name, , part]) => [name, part.read()]);
	return { format: FORMAT, version: VERSION, savedAt: new Date().toISOString(), ...Object.fromEntries(parts) };
}

// Returns what was restored, as [label, count] pairs; null for other files.
export function restoreBackup(data) {
	if (data?.format !== FORMAT || data.version !== VERSION) return null;
	return PARTS.filter(([name, , part]) => part.accepts(data[name]))
		.map(([name, label, part]) => [label, part.restore(data[name])])
		.filter(([, count]) => count > 0);
}
