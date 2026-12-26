import { bulkSummary, changeInBulk } from './bulk-run.js';
import { lastBulk, saveUndoRest } from './bulk-subscribe.js';
import { fetchSummaries, itemSummaries } from './details.js';
import { makeDialog, makeDialogButton, setText } from './dom.js';
import { itemLink, makeItemList } from './item-list.js';
import { forgetSubscription, isKnownSubscribed, markItemSubscribed } from './listing.js';
import { pageAppId } from './page.js';
import { replacementLinks, replacementSourceLink } from './replacement-suggestions.js';
import { loadReplacements, RIMWORLD_APP_ID } from './replacements.js';
import { startReview } from './review.js';
import { fetchChangelog, requestSubscribe, requestUnsubscribe, steamSessionId } from './steam-requests.js';
import { loadMySubscriptions } from './subscription-loader.js';
import {
	addSubscriptions,
	availableSubscriptions,
	checkForUpdates,
	cleanupItems,
	compareWithSnapshot,
	deleteSnapshot,
	freeSnapshotName,
	markVersionsSeen,
	mySubs,
	readSnapshots,
	replaceSubscriptions,
	savedIds,
	saveSnapshot,
	vanishedSubscriptions,
} from './subscription-store.js';

let subsDialog = null;
let subsBody = null;

const NOT_LOADED = 'Load your subscriptions from Steam first.';
const NO_SESSION = 'Steam session not found; reload the page.';

// The sections report into the status line at the top of the dialog.
function renderSubscriptions(status = '') {
	// Closed while something was loading; opening it renders it again.
	if (!subsDialog.open) return;
	const statusText = document.createElement('div');
	const report = (text) => setText(statusText, text);
	report(status);
	subsBody.replaceChildren(
		...loadSection(report),
		statusText,
		...(lastBulk?.items.length > 0 ? [undoSection(report)] : []),
		...updatesSection(report),
		...vanishedSection(report),
		...replacementsSection(report),
		...cleanupSection(report),
		...snapshotsSection(report),
		...(mySubs ? listSection() : []),
	);
}

function loadSection(report) {
	const summary = document.createElement('div');
	const loaded = Boolean(mySubs?.fetchedAt);
	summary.textContent = loaded
		? `${mySubs.items.length} subscribed items, loaded ${new Date(mySubs.fetchedAt).toLocaleString()} and kept up to date since.`
		: `Your subscribed items have not been loaded yet; ${mySubs?.items.length ?? 0} are known so far.`;
	const refresh = makeDialogButton('subs-refresh', loaded ? 'Reload From Steam' : 'Load From Steam', async () => {
		refresh.disabled = true;
		try {
			const before = savedIds;
			replaceSubscriptions(await loadMySubscriptions(report), before);
			renderSubscriptions();
		} catch (error) {
			console.error('[HideSubscribed] loading subscriptions failed:', error);
			report(error.message.includes('Log into') ? error.message : `Loading failed: ${error.message}`);
			refresh.disabled = false;
		}
	});
	return [summary, refresh];
}

function undoSection(report) {
	const section = document.createElement('div');
	const label = document.createElement('span');
	label.textContent = `Last bulk subscribe: ${lastBulk.items.length} items at ${new Date(lastBulk.at).toLocaleString()}. `;
	const undo = makeDialogButton('subs-undo-bulk', 'Undo Bulk Subscribe', async () => {
		const sessionid = steamSessionId();
		if (!sessionid) {
			report(NO_SESSION);
			return;
		}
		undo.disabled = true;
		const bulk = lastBulk;
		const { items } = bulk;
		const result = await changeInBulk(items, (item) => requestUnsubscribe(item, sessionid), {
			onProgress: (position) => report(`Unsubscribing ${position}/${items.length}…`),
			onChanged: forgetSubscription,
		});
		const rest = [...result.failed, ...result.left];
		saveUndoRest(bulk, rest);
		renderSubscriptions(bulkSummary('Undone', result) + (rest.length > 0 ? ' Undo again to retry.' : ''));
	});
	section.append(label, undo);
	return section;
}

// A button that lists its findings, one row per item, in the box below it.
// They need the details of every subscribed item.
function checkSection(name, label, failure, report, listFindings) {
	const box = document.createElement('div');
	const check = makeDialogButton(name, label, async () => {
		if (!mySubs?.fetchedAt) {
			report(NOT_LOADED);
			return;
		}
		check.disabled = true;
		box.replaceChildren();
		try {
			await fetchSummaries(mySubs.items, report);
			listFindings(box);
		} catch (error) {
			console.error(`[HideSubscribed] ${label} failed:`, error);
			report(failure);
		} finally {
			check.disabled = false;
		}
	});
	return [check, box];
}

function updatesSection(report) {
	const failure = 'Checking for updates failed; try again.';
	return checkSection('subs-check-updates', 'What Changed?', failure, report, (box) => {
		const available = availableSubscriptions();
		const updated = checkForUpdates(available);
		if (!updated) {
			report(`Baseline saved for ${available.length} items; check again after mods update.`);
			return;
		}
		if (updated.length === 0) {
			report('No updates since the last check.');
			return;
		}
		report(`${updated.length} items updated since the last check.`);
		const markSeen = makeDialogButton('subs-mark-seen', 'Mark All Seen', () => {
			markVersionsSeen(available);
			box.replaceChildren();
			report('All current versions marked as seen.');
		});
		box.append(makeItemList(updated, updatedRow).box, markSeen);
	});
}

function updatedRow(item) {
	const { title, time_updated: updated } = itemSummaries.get(item.id);
	const logBox = document.createElement('div');
	const logButton = makeDialogButton(null, 'Changelog', async () => {
		logButton.disabled = true;
		try {
			const entries = await fetchChangelog(item.id);
			logBox.textContent = entries.length > 0 ? entries.join('\n\n') : 'No changelog entries.';
		} catch (error) {
			console.error(`[HideSubscribed] loading the changelog of ${item.id} failed:`, error);
			logBox.textContent = 'Changelog failed to load.';
		}
	});
	const text = `${title || item.title} — updated ${new Date(updated * 1000).toLocaleDateString()}`;
	return listRow(itemLink(item.id, text), logButton, logBox);
}

function vanishedSection(report) {
	const failure = 'Checking for vanished mods failed; try again.';
	return checkSection('subs-find-vanished', 'Find Vanished Mods', failure, report, (box) => {
		const { gone, unanswered } = vanishedSubscriptions();
		const rest = unanswered.length > 0 ? ` Steam gave no details for ${unanswered.length} more; try again.` : '';
		if (gone.length === 0) {
			report(rest ? `No vanished items found.${rest}` : 'Every subscribed item is still on the Workshop.');
			return;
		}
		report(`${gone.length} subscribed items are gone from the Workshop.${rest}`);
		box.append(makeItemList(gone, vanishedRow).box);
	});
}

function replacementsSection(report) {
	const box = document.createElement('div');
	box.className = 'swh-replacement';
	const check = makeDialogButton('subs-find-replacements', 'Find Replacements', async () => {
		if (!mySubs?.fetchedAt) {
			report(NOT_LOADED);
			return;
		}
		check.disabled = true;
		box.replaceChildren();
		report('Loading the RimWorld replacement database…');
		try {
			const index = await loadReplacements();
			if (!box.isConnected) return;
			const matches = mySubs.items.filter(
				(item) => index.has(item.id) && (!item.appid || String(item.appid) === RIMWORLD_APP_ID),
			);
			if (matches.length === 0) {
				report('No known replacements for your RimWorld subscriptions.');
				return;
			}
			report(
				`${matches.length} RimWorld ${matches.length === 1 ? 'subscription has' : 'subscriptions have'} known replacements.`,
			);
			box.append(
				replacementSourceLink(),
				makeItemList(matches, (item) => replacementRow(item, index.get(item.id), report)).box,
			);
		} catch (error) {
			console.error('[HideSubscribed] loading replacements failed:', error);
			report('Loading the replacement database failed; try again.');
		} finally {
			check.disabled = false;
		}
	});
	return [check, box];
}

function cleanupSection(report) {
	const failure = 'Fetching the update times failed; try again.';
	const [start, box] = checkSection('subs-cleanup', 'Clean Up One by One', failure, report, () => {
		// Closed while the details were loading.
		if (!subsDialog.open) return;
		const items = cleanupItems(pageAppId());
		if (items.length === 0) {
			report('None of your subscriptions belong to the game of this page.');
			return;
		}
		subsDialog.close();
		startReview(items);
	});
	start.title =
		'Review your subscriptions to the game of this page, least recently updated first: keep or unsubscribe from each';
	return [start, box];
}

// Replacements subscribed to on this page. Steam confirmed them, unlike the saved
// list, which may be out of date.
const confirmedReplacements = new Set();

// Subscribes to the new mod first, so that a failure never leaves you with
// neither. A retry goes on where it failed.
async function replaceSubscription(item, replacement) {
	const sessionid = steamSessionId();
	const { id } = replacement;
	if (!confirmedReplacements.has(id) || !isKnownSubscribed(id)) {
		await requestSubscribe(replacement, sessionid);
		confirmedReplacements.add(id);
		markItemSubscribed(replacement);
		addSubscriptions([replacement]);
	}
	await requestUnsubscribe({ ...item, appid: RIMWORLD_APP_ID }, sessionid);
	forgetSubscription(item);
}

function replacementRow(item, matches, report) {
	const row = document.createElement('div');
	const title = item.title || item.id;
	const buttons = [];
	const makeReplaceButton = (match) => {
		const replacement = { id: match.id, title: match.title || match.id, appid: RIMWORLD_APP_ID };
		const button = makeDialogButton(null, 'Replace', async () => {
			for (const other of buttons) other.disabled = true;
			report(`Replacing “${title}”…`);
			try {
				await replaceSubscription(item, replacement);
				const newLink = itemLink(replacement.id, replacement.title);
				row.replaceChildren(itemLink(item.id, title), ' — replaced by ', newLink, ' ✓');
				report(`Replaced “${title}” by “${replacement.title}”.`);
			} catch (error) {
				console.error(`[HideSubscribed] replacing ${item.id} by ${replacement.id} failed:`, error);
				report(
					confirmedReplacements.has(replacement.id)
						? `Subscribed to “${replacement.title}”, but unsubscribing from “${title}” failed: ${error.message}.`
						: `Subscribing to “${replacement.title}” failed, so “${title}” stays: ${error.message}.`,
				);
				button.textContent = 'Failed, Retry';
				for (const other of buttons) other.disabled = false;
			}
		});
		button.title =
			'Subscribe to this mod, then unsubscribe from the old one. Its required items are not subscribed to';
		buttons.push(button);
		return button;
	};
	row.append(itemLink(item.id, title), replacementLinks(matches, makeReplaceButton));
	return row;
}

function vanishedRow(item) {
	const label = document.createElement('span');
	// The Web API no longer returns these; the cached list kept the title.
	label.textContent = `${item.title} (${item.id}) — removed or hidden `;
	return subscribedRow(item, label, `${item.title} — Unsubscribed ✓`);
}

function snapshotsSection(report) {
	const box = document.createElement('div');
	const nameInput = document.createElement('input');
	nameInput.id = 'hide-subscribed-snapshot-name';
	nameInput.placeholder = 'Snapshot name…';
	const save = makeDialogButton('subs-save-snapshot', 'Save Snapshot', () => {
		if (!mySubs?.fetchedAt) {
			report(NOT_LOADED);
			return;
		}
		const name = nameInput.value.trim() || freeSnapshotName();
		saveSnapshot(name);
		renderSubscriptions(`Saved “${name}” with ${mySubs.items.length} items.`);
	});
	box.append(...Object.entries(readSnapshots()).map(([name, snapshot]) => snapshotRow(name, snapshot, report)));
	return [nameInput, save, box];
}

function snapshotRow(name, snapshot, report) {
	const label = document.createElement('span');
	label.textContent = `${name}: ${snapshot.items.length} items, ${new Date(snapshot.at).toLocaleDateString()} `;
	const compareBox = document.createElement('div');
	const compare = makeDialogButton(null, 'Compare', () => {
		if (!mySubs?.fetchedAt) {
			report(NOT_LOADED);
			return;
		}
		const { added, missing } = compareWithSnapshot(snapshot);
		const titles = (items) => items.map((item) => item.title).join(', ');
		compareBox.textContent =
			`Since “${name}”: ${added.length} new, ${missing.length} gone.\n` +
			(added.length > 0 ? `New: ${titles(added)}\n` : '') +
			(missing.length > 0 ? `Gone: ${titles(missing)}` : '');
	});
	const restore = makeDialogButton(null, 'Restore Missing', () => restoreSnapshot(snapshot, restore, report));
	const exportButton = makeDialogButton(null, 'Export', async () => {
		try {
			await navigator.clipboard.writeText(JSON.stringify({ name, ...snapshot }, null, 2));
			exportButton.textContent = 'Copied';
		} catch (error) {
			console.error('[HideSubscribed] exporting a snapshot failed:', error);
			exportButton.textContent = 'Copy failed';
		}
	});
	const remove = makeDialogButton(null, 'Delete', () => {
		deleteSnapshot(name);
		renderSubscriptions(`Deleted “${name}”.`);
	});
	return listRow(label, compare, restore, exportButton, remove, compareBox);
}

async function restoreSnapshot(snapshot, button, report) {
	if (!mySubs?.fetchedAt) {
		report(NOT_LOADED);
		return;
	}
	const sessionid = steamSessionId();
	if (!sessionid) {
		report(NO_SESSION);
		return;
	}
	const { missing } = compareWithSnapshot(snapshot);
	if (missing.length === 0) {
		report('Nothing to restore; the snapshot is fully subscribed.');
		return;
	}
	button.disabled = true;
	const result = await changeInBulk(missing, (item) => requestSubscribe(item, sessionid), {
		onProgress: (position) => report(`Restoring ${position}/${missing.length}…`),
		onChanged: () => {},
	});
	addSubscriptions(result.changed);
	renderSubscriptions(bulkSummary('Restored', result));
}

function listSection() {
	const filter = document.createElement('input');
	filter.id = 'hide-subscribed-subs-filter';
	filter.placeholder = 'Filter by title…';
	const list = makeItemList(mySubs.items, (item) =>
		subscribedRow(item, itemLink(item.id, item.title), 'Unsubscribed ✓'),
	);
	filter.addEventListener('input', () => list.show(filter.value));
	return [filter, list.box];
}

function subscribedRow(item, label, doneText) {
	const unsubscribe = makeDialogButton(null, 'Unsubscribe', async () => {
		unsubscribe.disabled = true;
		try {
			await requestUnsubscribe(item, steamSessionId());
			forgetSubscription(item);
			row.replaceChildren(doneText);
		} catch (error) {
			console.error(`[HideSubscribed] unsubscribing from ${item.id} failed:`, error);
			unsubscribe.disabled = false;
			unsubscribe.textContent = 'Failed, Retry';
		}
	});
	const row = listRow(label, unsubscribe);
	return row;
}

function listRow(...parts) {
	const row = document.createElement('div');
	row.className = 'swh-list-row';
	row.append(...parts);
	return row;
}

export function openSubscriptions() {
	subsDialog.showModal();
	renderSubscriptions();
}

export function createSubscriptionsDialog() {
	subsDialog = makeDialog('subscriptions-list', 'My Subscriptions', 'Close subscriptions').dialog;
	subsBody = document.createElement('div');
	subsBody.className = 'swh-dialog-body';
	subsDialog.append(subsBody);
	// The event comes late: the dialog may be open again by then.
	subsDialog.addEventListener('close', () => {
		if (!subsDialog.open) subsBody.replaceChildren();
	});
	return subsDialog;
}
