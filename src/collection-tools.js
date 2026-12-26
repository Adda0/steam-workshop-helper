import { ITEM_LINK_SELECTOR, itemId } from './cards.js';
import { renderCollectionReadiness } from './collection-readiness-view.js';
import { loadCommunityRules, loadSteamWorkshopDatabase } from './collection-readiness.js';
import { fetchDetails, goneIds, itemDetails } from './details.js';
import { makeDialog, makeDialogButton, setText } from './dom.js';
import { itemLink } from './item-list.js';
import { knownItems } from './listing.js';
import { IS_DETAILS_PAGE, ITEM_SUBSCRIBE_SELECTOR, pageAppId } from './page.js';
import { RIMWORLD_APP_ID } from './replacements.js';
import { fetchCollectionIds } from './steam-requests.js';
import { trackCollection, trackedCollections, untrackCollection } from './tracked-collections.js';

let collectionDialog = null;
let collectionBody = null;

const STALE_DAYS = 365;

export function openCollection() {
	const missing = knownItems.filter((item) => !item.subscribed);
	const summary = document.createElement('div');
	summary.textContent = `You have ${knownItems.length - missing.length} of ${knownItems.length} items in this collection.`;
	collectionBody.replaceChildren(
		summary,
		...resultSection('collection-size', 'Compute Missing Size', (box) => setText(box, missingSizeText(missing))),
		...resultSection('collection-health', 'Check Health', renderHealth),
		...readinessSection(),
		...trackingSection(),
	);
	collectionDialog.showModal();
}

function readinessSection() {
	const id = new URLSearchParams(location.search).get('id');
	if (
		!IS_DETAILS_PAGE ||
		!/^[1-9]\d*$/.test(id ?? '') ||
		pageAppId() !== RIMWORLD_APP_ID ||
		document.querySelector(ITEM_SUBSCRIBE_SELECTOR) ||
		!document.querySelector('.collectionChildren, .collectionItem:not(#RequiredItems *)')
	)
		return [];

	const box = document.createElement('div');
	box.id = 'hide-subscribed-collection-readiness-results';
	box.setAttribute('aria-live', 'polite');
	const check = makeDialogButton('collection-readiness', 'Check Collection', async () => {
		check.disabled = true;
		setText(box, 'Loading RimSort databases and collection items…');
		try {
			const [collection, steam, community] = await Promise.allSettled([
				fetchCollectionIds(id, { strict: true }),
				loadSteamWorkshopDatabase(),
				loadCommunityRules(),
			]);
			const complete = collection.status === 'fulfilled';
			const ids = complete
				? collection.value
				: Array.from(document.querySelectorAll(`.collectionItem ${ITEM_LINK_SELECTOR}`), itemId);
			renderCollectionReadiness(box, ids, {
				database: steam.status === 'fulfilled' ? steam.value : null,
				rules: community.status === 'fulfilled' ? community.value : null,
				titles: new Map(knownItems.map((item) => [item.id, item.title])),
				complete,
			});
		} finally {
			check.disabled = false;
		}
	});
	return [check, box];
}

// A button whose result, computed from the items' details, shows in the box
// below it.
function resultSection(name, label, renderResult) {
	const box = document.createElement('div');
	const check = makeDialogButton(name, label, async () => {
		check.disabled = true;
		try {
			await fetchDetails(knownItems, (text) => setText(box, text));
			renderResult(box);
		} catch (error) {
			console.error(`[HideSubscribed] ${label} failed:`, error);
			setText(box, 'Fetching the details failed; try again.');
		} finally {
			check.disabled = false;
		}
	});
	return [check, box];
}

// Downloaded mods can be compressed: this is the size on the Workshop.
export function missingSizeText(missing) {
	const bytes = missing.reduce((sum, item) => sum + Number(itemDetails.get(item.id)?.file_size || 0), 0);
	const unknown = missing.filter((item) => !itemDetails.get(item.id)).length;
	return (
		`The ${missing.length} items you do not have take about ${(bytes / 1e9).toFixed(2)} GB, an estimate; downloads may be compressed.` +
		(unknown > 0 ? ` ${unknown} of them are unavailable, so their size is unknown.` : '')
	);
}

// Items worth a look, by what is wrong with them, as { id, title, note }.
export function collectionHealth(items) {
	const removed = [];
	const banned = [];
	const stale = [];
	const unanswered = [];
	const cutoff = Date.now() / 1000 - STALE_DAYS * 86400;
	for (const { id, title } of items) {
		const d = itemDetails.get(id);
		if (!d) (goneIds.has(id) ? removed : unanswered).push({ id, title, note: '' });
		else if (d.banned === 1) banned.push({ id, title: d.title, note: d.ban_reason || 'banned' });
		else if (d.time_updated < cutoff) {
			const updated = new Date(d.time_updated * 1000).toLocaleDateString();
			stale.push({ id, title: d.title, note: `last updated ${updated}` });
		}
	}
	return { removed, banned, stale, unanswered };
}

function renderHealth(box) {
	const { removed, banned, stale, unanswered } = collectionHealth(knownItems);
	box.replaceChildren(
		...[
			['Removed from the Workshop', removed],
			['Banned', banned],
			['Not updated for over a year', stale],
			['No details from Steam, check again', unanswered],
		]
			.filter(([, entries]) => entries.length > 0)
			.map(([label, entries]) => healthList(label, entries)),
	);
	if (!box.hasChildNodes()) setText(box, 'Nothing removed, banned or untouched for over a year.');
}

function healthList(label, entries) {
	const section = document.createElement('div');
	const heading = document.createElement('strong');
	heading.textContent = `${label} (${entries.length})`;
	section.append(heading);
	for (const { id, title, note } of entries) {
		const link = itemLink(id, `${title || id}${note ? ` — ${note}` : ''}`);
		section.append(document.createElement('br'), link);
	}
	return section;
}

function trackingSection() {
	const id = new URLSearchParams(location.search).get('id');
	const list = document.createElement('div');
	const track = makeDialogButton('collection-track', 'Track This Collection', () => {
		const title =
			document.querySelector('.workshopItemTitle')?.textContent.trim() ||
			document.title.split('::')[0].trim() ||
			`Collection ${id}`;
		trackCollection(
			id,
			title,
			knownItems.map((item) => item.id),
		);
		renderTracked(list);
	});
	renderTracked(list);
	return [track, list];
}

function renderTracked(list) {
	list.replaceChildren(
		...Object.entries(trackedCollections).map(([id, collection]) => trackedRow(id, collection, list)),
	);
}

function trackedRow(id, { title, ids, savedAt }, list) {
	const row = document.createElement('div');
	const label = document.createElement('span');
	label.textContent = `${title} (${ids.length} items, saved ${new Date(savedAt).toLocaleDateString()}) `;
	const refresh = makeDialogButton(null, 'Refresh', async () => {
		refresh.disabled = true;
		try {
			trackCollection(id, title, await fetchCollectionIds(id));
			renderTracked(list);
		} catch (error) {
			console.error('[HideSubscribed] refreshing a tracked collection failed:', error);
			label.textContent = `${title}: refresh failed, kept the old list. `;
			refresh.disabled = false;
		}
	});
	const remove = makeDialogButton(null, 'Remove', () => {
		untrackCollection(id);
		renderTracked(list);
	});
	row.append(label, refresh, remove);
	return row;
}

export function createCollectionDialog() {
	collectionDialog = makeDialog('collection-tools', 'Collection Tools', 'Close the collection tools').dialog;
	collectionBody = document.createElement('div');
	collectionBody.className = 'swh-dialog-body';
	collectionDialog.append(collectionBody);
	return collectionDialog;
}
