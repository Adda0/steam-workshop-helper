import { activeProfileSync } from './active-profile.js';
import { randomId } from './backup-browser.js';
import { isRecord } from './checks.js';
import { hideRulesSync } from './hide-rules.js';
import { hooks } from './hooks.js';
import { notesSync } from './item-notes.js';
import { mergeEntries, samePrints, withPrints } from './merge.js';
import { notInterestedSync } from './not-interested.js';
import { reviewSync } from './review-queue.js';
import { seenSync } from './seen.js';
import { readSettings, settingsSync } from './settings.js';
import { snapshotsSync, updateTimesSync } from './subscription-store.js';
import { trackedCollectionsSync } from './tracked-collections.js';
import { versionsSync } from './versions.js';
import { readServer, readVersion, writeVersion } from './webdav.js';

const SYNC_FILE = 'steam-workshop-helper-sync.json';
const FORMAT = 'steam-workshop-helper-sync';
const VERSION = 1;

// Each part has the storage `keys` it lives in, `read` for its [key, value]
// entries, `isValid(key, value)` for those of others, and `apply(changes)`, a
// Map with undefined for deleted entries. `merge` and `copyKey`: see merge.js.
const PARTS = {
	settings: settingsSync,
	gameVersions: versionsSync,
	notes: notesSync,
	hideRules: hideRulesSync,
	notInterested: notInterestedSync,
	seen: seenSync,
	trackedCollections: trackedCollectionsSync,
	snapshots: snapshotsSync,
	updateTimes: updateTimesSync,
	activeProfile: activeProfileSync,
	review: reviewSync,
};

// { syncedAt, triedAt, error }
const STATE_KEY = 'syncState';
// What this browser and the server agreed on last: { stamp, id, folder, etag,
// parts: { name: { key: fingerprint } } }. It tells a deleted entry from one
// the other side never had. `id` is the file's: another file starts anew.
const BASE_KEY = 'syncBase';

const CHECK_MS = 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const CHANGE_DELAY_MS = 3000;
const ATTEMPTS = 4;

export const syncState = () => GM_getValue(STATE_KEY, {});
export const isSyncOn = () => readSettings().syncEnabled && readServer() !== null;

export function resetSyncState() {
	GM_setValue(STATE_KEY, {});
}

export const isSyncFailing = ({ syncedAt = 0, error }, now) => Boolean(error) && now - syncedAt >= DAY_MS;

export const syncDelay = ({ syncedAt = 0, triedAt = 0, error }, now) =>
	Math.max(0, (error ? triedAt + RETRY_MS : syncedAt + CHECK_MS) - now);

const readBase = () => GM_getValue(BASE_KEY, null);
const printsOf = (base, name) => new Map(Object.entries(base?.parts[name] ?? {}));
const readPart = (part) => withPrints(part.read().filter(([key, value]) => part.isValid(key, value)));

const hasLocalChanges = (base) =>
	Object.entries(PARTS).some(([name, part]) => !samePrints(readPart(part), printsOf(base, name)));

const isEntry = (entry) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string';

function parseSyncFile(text) {
	const damaged = () => new Error('the sync file on the server is damaged; delete it there to start again');
	let file;
	try {
		file = JSON.parse(text);
	} catch {
		throw damaged();
	}
	if (file?.format !== FORMAT || typeof file.id !== 'string' || !isRecord(file.parts)) throw damaged();
	if (file.version !== VERSION) throw new Error('another browser has a newer version of this script; update it here');
	for (const name of Object.keys(PARTS)) {
		const entries = file.parts[name] ?? [];
		if (!Array.isArray(entries) || !entries.every(isEntry)) throw damaged();
	}
	return file;
}

function mergePart(part, base, entries) {
	// From another version of the script: passed on, but not used here.
	const foreign = new Map(entries.filter(([key, value]) => !part.isValid(key, value)));
	const theirs = withPrints(entries.filter(([key]) => !foreign.has(key)));
	const mine = readPart(part);
	for (const key of foreign.keys()) mine.delete(key);
	const merged = mergeEntries(part, base, mine, theirs);
	const mergedPrints = new Map([...merged].map(([key, { print }]) => [key, print]));
	return { part, foreign, mine, merged, mergedPrints, changed: !samePrints(theirs, mergedPrints) };
}

function applyMerged({ part, foreign, mine, merged }) {
	const now = readPart(part);
	const changes = new Map();
	for (const key of new Set([...merged.keys(), ...mine.keys()])) {
		const before = mine.get(key)?.print;
		const after = merged.get(key);
		// What changed here during the upload is left for the next sync.
		if (foreign.has(key) || after?.print === before || now.get(key)?.print !== before) continue;
		changes.set(key, after?.value);
	}
	if (changes.size > 0) part.apply(changes);
}

// Returns false if another browser or tab synced meanwhile.
async function trySync(server) {
	const base = readBase();
	const etag = base?.folder === server.folder && !hasLocalChanges(base) ? base.etag : '';
	const file = await readVersion(server, SYNC_FILE, etag);
	if (file.unchanged) return true;
	if (readBase()?.stamp !== base?.stamp) return false;

	const remote = file.text === null ? null : parseSyncFile(file.text);
	const known = remote && remote.id === base?.id ? base : null;
	const results = Object.entries(PARTS).map(([name, part]) => [
		name,
		mergePart(part, printsOf(known, name), remote?.parts[name] ?? []),
	]);
	const id = remote?.id ?? randomId();
	let newEtag = file.etag;
	if (!remote || results.some(([, { changed }]) => changed)) {
		const parts = { ...remote?.parts };
		for (const [name, { foreign, merged }] of results)
			parts[name] = [...foreign, ...[...merged].map(([key, { value }]) => [key, value])];
		const text = JSON.stringify({ format: FORMAT, version: VERSION, id, parts });
		newEtag = await writeVersion(server, SYNC_FILE, text, { etag: file.etag, isNew: !remote });
		if (newEtag === null) return false;
	}
	// Only now: a change that did not reach the server is still found next time.
	for (const [, result] of results) applyMerged(result);
	GM_setValue(BASE_KEY, {
		stamp: randomId(),
		id,
		folder: server.folder,
		etag: newEtag,
		parts: Object.fromEntries(results.map(([name, { mergedPrints }]) => [name, Object.fromEntries(mergedPrints)])),
	});
	return true;
}

async function runSync() {
	GM_setValue(STATE_KEY, { ...syncState(), triedAt: Date.now() });
	try {
		let done = false;
		for (let i = 0; i < ATTEMPTS && !done; i++) done = await trySync(readServer());
		if (!done) throw new Error('other browsers keep changing the sync file');
		GM_setValue(STATE_KEY, { syncedAt: Date.now(), error: '' });
	} catch (error) {
		console.error('[HideSubscribed] syncing failed:', error);
		GM_setValue(STATE_KEY, { ...syncState(), error: error.message });
	}
	hooks.updateBackup();
}

let running = null;
let checkTimer = null;
let changeTimer = null;

export function syncNow() {
	clearTimeout(changeTimer);
	changeTimer = null;
	running ??= runSync().finally(() => (running = null));
	return running;
}

function syncChanges() {
	changeTimer = null;
	if (running) queueChanges();
	else if (isSyncOn() && hasLocalChanges(readBase())) void syncNow();
}

function queueChanges() {
	clearTimeout(changeTimer);
	changeTimer = setTimeout(syncChanges, CHANGE_DELAY_MS);
}

// Hidden tabs wait: opening all listed items would otherwise sync in each.
function scheduleCheck() {
	clearTimeout(checkTimer);
	if (document.hidden || !isSyncOn()) return;
	checkTimer = setTimeout(
		() => {
			if (!document.hidden && isSyncOn()) void syncNow();
		},
		syncDelay(syncState(), Date.now()),
	);
}

// Syncs when a page opens or its tab is shown again, shortly after a change,
// and right away when the tab is left with a change waiting.
export function startSync() {
	for (const key of Object.values(PARTS).flatMap(({ keys }) => keys))
		GM_addValueChangeListener(key, (_key, _old, _new, fromOtherTab) => {
			if (!fromOtherTab) queueChanges();
		});
	document.addEventListener('visibilitychange', () => {
		if (!document.hidden) scheduleCheck();
		else if (changeTimer !== null) {
			clearTimeout(changeTimer);
			syncChanges();
		}
	});
	scheduleCheck();
}
