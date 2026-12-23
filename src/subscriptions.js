import { lastBulk, saveLastBulk } from './bulk-subscribe.js';
import { fetchDetails, itemDetails } from './details.js';
import { makeDialog, makeDialogButton, setText } from './dom.js';
import { hooks } from './hooks.js';
import {
	fetchChangelog,
	loadMySubscriptions,
	requestSubscribe,
	requestUnsubscribe,
	steamSessionId,
} from './steam-requests.js';
import { ITEM_URL_PREFIX } from './steam.js';

let subsDialog = null;
let subsBody = null;
const SUBS_KEY = 'mySubscriptions';
// { fetchedAt, items: [{ id, title, appid }] } from the account's own list.
export let mySubs = GM_getValue(SUBS_KEY, null);
const UPDATES_KEY = 'subscriptionUpdateTimes';
// Last seen time_updated per subscribed item, for the What Changed check.
let updateTimes = GM_getValue(UPDATES_KEY, {});
const SNAPSHOTS_KEY = 'subscriptionSnapshots';
// name -> { at, items } snapshots of the subscribed list.
let snapshots = GM_getValue(SNAPSHOTS_KEY, {});

function saveMySubscriptions(items) {
	mySubs = { fetchedAt: Date.now(), items };
	GM_setValue(SUBS_KEY, mySubs);
	hooks.updateReviewButtons();
}

function renderSubscriptions(status = '') {
	subsBody.replaceChildren();
	const summary = document.createElement('div');
	summary.textContent = mySubs
		? `${mySubs.items.length} subscribed items, loaded ${new Date(mySubs.fetchedAt).toLocaleString()}.`
		: 'Your subscribed items have not been loaded yet.';
	const refresh = makeDialogButton('subs-refresh', mySubs ? 'Reload From Steam' : 'Load From Steam', async () => {
		refresh.disabled = true;
		try {
			const items = await loadMySubscriptions((text) => setText(statusText, text));
			saveMySubscriptions(items);
			renderSubscriptions();
		} catch (error) {
			console.error('[HideSubscribed] loading subscriptions failed:', error);
			setText(
				statusText,
				error.message.includes('Log into') ? error.message : `Loading failed: ${error.message}`,
			);
			refresh.disabled = false;
		}
	});
	const statusText = document.createElement('div');
	setText(statusText, status);
	subsBody.append(summary, refresh, statusText);
	if (lastBulk?.items.length > 0) {
		const undoRow = document.createElement('div');
		const undoLabel = document.createElement('span');
		undoLabel.textContent = `Last bulk subscribe: ${lastBulk.items.length} items at ${new Date(lastBulk.at).toLocaleString()}. `;
		const undoButton = makeDialogButton('subs-undo-bulk', 'Undo Bulk Subscribe', async () => {
			undoButton.disabled = true;
			const sessionid = steamSessionId();
			if (!sessionid) {
				setText(statusText, 'Steam session not found; reload the page.');
				undoButton.disabled = false;
				return;
			}
			const remaining = [];
			let undone = 0;
			for (let index = 0; index < lastBulk.items.length; index++) {
				const item = lastBulk.items[index];
				setText(statusText, `Unsubscribing ${index + 1}/${lastBulk.items.length}…`);
				try {
					await requestUnsubscribe(item, sessionid);
					undone++;
					if (mySubs) {
						mySubs = { ...mySubs, items: mySubs.items.filter((other) => other.id !== item.id) };
						GM_setValue(SUBS_KEY, mySubs);
					}
				} catch (error) {
					console.error(`[HideSubscribed] undoing the subscription to ${item.id} failed:`, error);
					remaining.push(item);
				}
			}
			saveLastBulk(remaining.length > 0 ? { ...lastBulk, items: remaining } : null);
			hooks.updateReviewButtons();
			renderSubscriptions(
				`Undone ${undone}` +
					(remaining.length > 0 ? `, ${remaining.length} failed; undo again to retry.` : '.'),
			);
		});
		undoRow.append(undoLabel, undoButton);
		subsBody.append(undoRow);
	}
	const updatesBox = document.createElement('div');
	const checkUpdates = makeDialogButton('subs-check-updates', 'What Changed?', async () => {
		if (!mySubs) {
			setText(statusText, 'Load your subscriptions from Steam first.');
			return;
		}
		checkUpdates.disabled = true;
		updatesBox.replaceChildren();
		try {
			await fetchDetails(mySubs.items, (text) => setText(statusText, text));
			const known = mySubs.items.filter((item) => itemDetails.get(item.id));
			const hasBaseline = known.some((item) => updateTimes[item.id] !== undefined);
			if (!hasBaseline) {
				for (const item of known) updateTimes[item.id] = itemDetails.get(item.id).time_updated;
				GM_setValue(UPDATES_KEY, updateTimes);
				setText(statusText, `Baseline saved for ${known.length} items; check again after mods update.`);
				return;
			}
			const changed = known.filter((item) => {
				const seen = updateTimes[item.id];
				return seen !== undefined && itemDetails.get(item.id).time_updated > seen;
			});
			if (changed.length === 0) {
				setText(statusText, 'No updates since the last check.');
				return;
			}
			setText(statusText, `${changed.length} items updated since the last check.`);
			for (const item of changed) {
				const details = itemDetails.get(item.id);
				const row = document.createElement('div');
				row.className = 'swh-list-row';
				const link = document.createElement('a');
				link.href = ITEM_URL_PREFIX + item.id;
				link.target = '_blank';
				link.textContent = `${details.title || item.title} — updated ${new Date(details.time_updated * 1000).toLocaleDateString()}`;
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
				row.append(link, logButton, logBox);
				updatesBox.append(row);
			}
			const markSeen = makeDialogButton('subs-mark-seen', 'Mark All Seen', () => {
				for (const item of known) updateTimes[item.id] = itemDetails.get(item.id).time_updated;
				GM_setValue(UPDATES_KEY, updateTimes);
				updatesBox.replaceChildren();
				setText(statusText, 'All current versions marked as seen.');
			});
			updatesBox.append(markSeen);
		} catch (error) {
			console.error('[HideSubscribed] checking for updates failed:', error);
			setText(statusText, 'Checking for updates failed; try again.');
		} finally {
			checkUpdates.disabled = false;
		}
	});
	subsBody.append(checkUpdates, updatesBox);
	const vanishedBox = document.createElement('div');
	const findVanished = makeDialogButton('subs-find-vanished', 'Find Vanished Mods', async () => {
		if (!mySubs) {
			setText(statusText, 'Load your subscriptions from Steam first.');
			return;
		}
		findVanished.disabled = true;
		vanishedBox.replaceChildren();
		try {
			await fetchDetails(mySubs.items, (text) => setText(statusText, text));
			const vanished = mySubs.items.filter((item) => !itemDetails.get(item.id));
			if (vanished.length === 0) {
				setText(statusText, 'Every subscribed item is still on the Workshop.');
				return;
			}
			setText(statusText, `${vanished.length} subscribed items are gone from the Workshop.`);
			for (const item of vanished) {
				const row = document.createElement('div');
				row.className = 'swh-list-row';
				const label = document.createElement('span');
				// The Web API no longer returns these; the cached list kept the title.
				label.textContent = `${item.title} (${item.id}) — removed or hidden `;
				const unsubscribe = makeDialogButton(null, 'Unsubscribe', async () => {
					unsubscribe.disabled = true;
					try {
						const sessionid = steamSessionId();
						if (!sessionid) throw new Error('Steam session not found; reload the page.');
						await requestUnsubscribe(item, sessionid);
						mySubs = { ...mySubs, items: mySubs.items.filter((other) => other.id !== item.id) };
						GM_setValue(SUBS_KEY, mySubs);
						hooks.updateReviewButtons();
						row.replaceChildren(`${item.title} — Unsubscribed ✓`);
					} catch (error) {
						console.error(`[HideSubscribed] unsubscribing from ${item.id} failed:`, error);
						unsubscribe.disabled = false;
						unsubscribe.textContent = 'Failed, Retry';
					}
				});
				row.append(label, unsubscribe);
				vanishedBox.append(row);
			}
		} catch (error) {
			console.error('[HideSubscribed] finding vanished mods failed:', error);
			setText(statusText, 'Checking for vanished mods failed; try again.');
		} finally {
			findVanished.disabled = false;
		}
	});
	subsBody.append(findVanished, vanishedBox);
	const snapshotBox = document.createElement('div');
	const snapshotName = document.createElement('input');
	snapshotName.id = 'hide-subscribed-snapshot-name';
	snapshotName.placeholder = 'Snapshot name…';
	const saveSnapshot = makeDialogButton('subs-save-snapshot', 'Save Snapshot', () => {
		if (!mySubs) {
			setText(statusText, 'Load your subscriptions from Steam first.');
			return;
		}
		const name = snapshotName.value.trim() || `Snapshot ${Object.keys(snapshots).length + 1}`;
		snapshots[name] = { at: Date.now(), items: mySubs.items };
		GM_setValue(SNAPSHOTS_KEY, snapshots);
		renderSubscriptions(`Saved “${name}” with ${mySubs.items.length} items.`);
	});
	subsBody.append(snapshotName, saveSnapshot, snapshotBox);
	for (const [name, snapshot] of Object.entries(snapshots)) {
		const row = document.createElement('div');
		row.className = 'swh-list-row';
		const label = document.createElement('span');
		label.textContent = `${name}: ${snapshot.items.length} items, ${new Date(snapshot.at).toLocaleDateString()} `;
		const compareBox = document.createElement('div');
		const compare = makeDialogButton(null, 'Compare', () => {
			if (!mySubs) {
				setText(statusText, 'Load your subscriptions from Steam first.');
				return;
			}
			const current = new Set(mySubs.items.map((item) => item.id));
			const inSnapshot = new Set(snapshot.items.map((item) => item.id));
			const added = mySubs.items.filter((item) => !inSnapshot.has(item.id));
			const removed = snapshot.items.filter((item) => !current.has(item.id));
			compareBox.textContent =
				`Since “${name}”: ${added.length} new, ${removed.length} gone.\n` +
				(added.length > 0 ? `New: ${added.map((item) => item.title).join(', ')}\n` : '') +
				(removed.length > 0 ? `Gone: ${removed.map((item) => item.title).join(', ')}` : '');
		});
		const restore = makeDialogButton(null, 'Restore Missing', async () => {
			if (!mySubs) {
				setText(statusText, 'Load your subscriptions from Steam first.');
				return;
			}
			const sessionid = steamSessionId();
			if (!sessionid) {
				setText(statusText, 'Steam session not found; reload the page.');
				return;
			}
			const current = new Set(mySubs.items.map((item) => item.id));
			const missing = snapshot.items.filter((item) => !current.has(item.id));
			if (missing.length === 0) {
				setText(statusText, 'Nothing to restore; the snapshot is fully subscribed.');
				return;
			}
			restore.disabled = true;
			let restored = 0;
			let failed = 0;
			for (let index = 0; index < missing.length; index++) {
				const item = missing[index];
				setText(statusText, `Restoring ${index + 1}/${missing.length}…`);
				try {
					await requestSubscribe(item, sessionid);
					mySubs = { ...mySubs, items: [...mySubs.items, item] };
					restored++;
				} catch (error) {
					console.error(`[HideSubscribed] restoring ${item.id} failed:`, error);
					failed++;
				}
			}
			GM_setValue(SUBS_KEY, mySubs);
			hooks.updateReviewButtons();
			renderSubscriptions(`Restored ${restored}` + (failed > 0 ? `, ${failed} failed.` : '.'));
		});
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
			delete snapshots[name];
			GM_setValue(SNAPSHOTS_KEY, snapshots);
			renderSubscriptions(`Deleted “${name}”.`);
		});
		row.append(label, compare, restore, exportButton, remove, compareBox);
		snapshotBox.append(row);
	}
	if (mySubs) {
		const filter = document.createElement('input');
		filter.id = 'hide-subscribed-subs-filter';
		filter.placeholder = 'Filter by title…';
		const list = document.createElement('div');
		const rows = [];
		for (const item of mySubs.items) {
			const row = document.createElement('div');
			row.className = 'swh-list-row';
			const link = document.createElement('a');
			link.href = ITEM_URL_PREFIX + item.id;
			link.target = '_blank';
			link.textContent = item.title;
			const unsubscribe = makeDialogButton(null, 'Unsubscribe', async () => {
				unsubscribe.disabled = true;
				try {
					const sessionid = steamSessionId();
					if (!sessionid) throw new Error('Steam session not found; reload the page.');
					await requestUnsubscribe(item, sessionid);
					mySubs = { ...mySubs, items: mySubs.items.filter((other) => other.id !== item.id) };
					GM_setValue(SUBS_KEY, mySubs);
					hooks.updateReviewButtons();
					row.replaceChildren('Unsubscribed ✓');
				} catch (error) {
					console.error(`[HideSubscribed] unsubscribing from ${item.id} failed:`, error);
					unsubscribe.disabled = false;
					unsubscribe.textContent = 'Failed, Retry';
				}
			});
			row.append(link, unsubscribe);
			rows.push({ row, title: item.title.toLowerCase() });
			list.append(row);
		}
		filter.addEventListener('input', () => {
			const query = filter.value.trim().toLowerCase();
			for (const { row, title } of rows) row.style.display = title.includes(query) ? '' : 'none';
		});
		subsBody.append(filter, list);
	}
}

export function openSubscriptions() {
	renderSubscriptions();
	subsDialog.showModal();
}

export function createSubscriptionsDialog() {
	subsDialog = makeDialog('subscriptions', 'My Subscriptions', 'Close subscriptions').dialog;
	subsBody = document.createElement('div');
	subsBody.className = 'swh-dialog-body';
	subsDialog.append(subsBody);
	return subsDialog;
}
