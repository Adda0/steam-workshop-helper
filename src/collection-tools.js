import { fetchDetails, itemDetails } from './details.js';
import { makeDialog, makeDialogButton, setText } from './dom.js';
import { hooks } from './hooks.js';
import { knownItems } from './listing.js';
import { fetchCollectionIds } from './steam-requests.js';
import { saveTrackedCollections, trackedCollections } from './tracked-collections.js';

let collectionDialog = null;
let collectionBody = null;

export function openCollection() {
	collectionBody.replaceChildren();
	const items = knownItems;
	const missing = items.filter((item) => !item.subscribed);
	const summary = document.createElement('div');
	summary.textContent = `You have ${items.length - missing.length} of ${items.length} items in this collection.`;
	const sizeText = document.createElement('div');
	const sizeButton = makeDialogButton('collection-size', 'Compute Missing Size', async () => {
		sizeButton.disabled = true;
		try {
			await fetchDetails(knownItems, (text) => setText(sizeText, text));
			// Downloaded mods can be compressed: this is the size on the Workshop.
			const bytes = missing.reduce((sum, item) => sum + Number(itemDetails.get(item.id)?.file_size || 0), 0);
			const unknown = missing.filter((item) => !itemDetails.get(item.id)).length;
			setText(
				sizeText,
				`The ${missing.length} items you do not have take about ${(bytes / 1e9).toFixed(2)} GB, an estimate; downloads may be compressed.` +
					(unknown > 0 ? ` ${unknown} of them are unavailable, so their size is unknown.` : ''),
			);
		} catch (error) {
			console.error('[HideSubscribed] fetching collection details failed:', error);
			setText(sizeText, 'Fetching the details failed; try again.');
		} finally {
			sizeButton.disabled = false;
		}
	});
	const healthText = document.createElement('div');
	const healthButton = makeDialogButton('collection-health', 'Check Health', async () => {
		healthButton.disabled = true;
		try {
			await fetchDetails(knownItems, (text) => setText(healthText, text));
			const gone = [];
			const banned = [];
			const stale = [];
			const cutoff = Date.now() / 1000 - 365 * 86400;
			for (const item of knownItems) {
				const d = itemDetails.get(item.id);
				if (!d) gone.push([item.id, item.title, '']);
				else if (d.banned === 1) banned.push([item.id, d.title, d.ban_reason || 'banned']);
				else if (d.time_updated < cutoff)
					stale.push([
						item.id,
						d.title,
						`last updated ${new Date(d.time_updated * 1000).toLocaleDateString()}`,
					]);
			}
			healthText.replaceChildren();
			if (gone.length + banned.length + stale.length === 0) {
				setText(healthText, 'Nothing removed, banned or untouched for over a year.');
				return;
			}
			for (const [label, entries] of [
				['Removed from the Workshop', gone],
				['Banned', banned],
				['Not updated for over a year', stale],
			]) {
				if (entries.length === 0) continue;
				const heading = document.createElement('strong');
				heading.textContent = `${label} (${entries.length})`;
				const section = document.createElement('div');
				section.append(heading);
				for (const [id, title, extra] of entries) {
					const link = document.createElement('a');
					link.href = `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`;
					link.target = '_blank';
					link.textContent = `${title || id}${extra ? ` — ${extra}` : ''}`;
					section.append(document.createElement('br'), link);
				}
				healthText.append(section);
			}
		} catch (error) {
			console.error('[HideSubscribed] collection health check failed:', error);
			setText(healthText, 'Fetching the details failed; try again.');
		} finally {
			healthButton.disabled = false;
		}
	});
	collectionBody.append(summary, sizeButton, sizeText, healthButton, healthText);

	const collectionId = new URLSearchParams(location.search).get('id');
	const trackedList = document.createElement('div');
	function renderTracked() {
		trackedList.replaceChildren();
		for (const [id, collection] of Object.entries(trackedCollections)) {
			const row = document.createElement('div');
			const label = document.createElement('span');
			label.textContent = `${collection.title} (${collection.ids.length} items, saved ${new Date(collection.savedAt).toLocaleDateString()}) `;
			const refresh = makeDialogButton(null, 'Refresh', async () => {
				refresh.disabled = true;
				try {
					collection.ids = await fetchCollectionIds(id);
					collection.savedAt = Date.now();
					saveTrackedCollections();
					hooks.applyFilter();
				} catch (error) {
					console.error('[HideSubscribed] refreshing a tracked collection failed:', error);
					label.textContent = `${collection.title}: refresh failed, kept the old list. `;
				} finally {
					renderTracked();
				}
			});
			const remove = makeDialogButton(null, 'Remove', () => {
				delete trackedCollections[id];
				saveTrackedCollections();
				hooks.applyFilter();
				renderTracked();
			});
			row.append(label, refresh, remove);
			trackedList.append(row);
		}
	}
	const trackButton = makeDialogButton('collection-track', 'Track This Collection', () => {
		trackedCollections[collectionId] = {
			title:
				document.querySelector('.workshopItemTitle')?.textContent.trim() ||
				document.title.split('::')[0].trim() ||
				`Collection ${collectionId}`,
			ids: knownItems.map((item) => item.id),
			savedAt: Date.now(),
		};
		saveTrackedCollections();
		hooks.applyFilter();
		renderTracked();
	});
	renderTracked();
	collectionBody.append(trackButton, trackedList);
	collectionDialog.showModal();
}

export function createCollectionDialog() {
	collectionDialog = makeDialog('collection-tools', 'Collection Tools', 'Close the collection tools').dialog;
	collectionBody = document.createElement('div');
	collectionBody.className = 'swh-dialog-body';
	collectionDialog.append(collectionBody);
	return collectionDialog;
}
