import { COPY_FORMATS } from './copy-formats.js';
import { fetchDetails } from './details.js';
import { listedItems } from './listing.js';
import { ui } from './panel-parts.js';
import { updateCollectButtons, updateCopyButton, updateRailButtons } from './panel-updates.js';
import { isCollectCount, saveSetting, settings } from './settings.js';
import { ITEM_URL_PREFIX } from './steam.js';

export function changeCollectCount(value) {
	const count = Math.round(Number(value));
	if (isCollectCount(count)) saveSetting('collectCount', count);
	if (ui.collectCountInput) ui.collectCountInput.value = settings.collectCount;
	if (ui.railCollectInput) ui.railCollectInput.value = settings.collectCount;
	updateCollectButtons();
}

export function openListedItems() {
	if (listedItems.length === 0) return;
	// Synchronous loop inside the click handler, so the browser's popup
	// blocker sees every window.open as part of the same user gesture.
	for (const { id } of listedItems) window.open(ITEM_URL_PREFIX + id, '_blank');
}

export async function copyListedItems() {
	if (listedItems.length === 0) return;
	const format = COPY_FORMATS[settings.copyFormat];
	const skipped = format.skips ? listedItems.filter(format.skips).length : 0;
	const count = listedItems.length - skipped;
	try {
		if (format.details) {
			ui.copyButton.disabled = true;
			ui.copyButton.textContent = 'Fetching Details…';
			updateRailButtons();
			await fetchDetails(listedItems, (text) => {
				ui.copyButton.textContent = text;
				updateRailButtons();
			});
		}
		await navigator.clipboard.writeText(format.text(listedItems, settings.copyTitles));
		// Skipped: steamcmd lines for items whose app ID the page did not show.
		ui.copyButton.textContent = `Copied ${count} ${format.noun}` + (skipped ? `, ${skipped} Skipped` : '');
		updateRailButtons();
	} catch (error) {
		console.error('[HideSubscribed] copying to the clipboard failed:', error);
		ui.copyButton.textContent = 'Copy Failed';
		updateRailButtons();
	} finally {
		ui.copyButton.disabled = false;
		updateRailButtons();
	}
	setTimeout(updateCopyButton, skipped ? 4000 : 1500);
}
