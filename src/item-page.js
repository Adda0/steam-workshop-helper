import { ITEM_SUBSCRIBE_SELECTOR } from './page.js';

// Steam links an item's required items as /workshop/filedetails/?id=, so it
// needs a looser pattern than the card selector.
const ANY_ITEM_ID_RE = /\/(?:sharedfiles|workshop)\/filedetails\/\?id=(\d+)/;

// Steam renders the required-items box itself, marking every entry with
// whether you are subscribed to it. Those class names are not hashed.
export function parseItemPage(html) {
	const page = new DOMParser().parseFromString(html, 'text/html');
	const required = [];
	for (const link of page.querySelectorAll('#RequiredItems a[href]')) {
		const match = ANY_ITEM_ID_RE.exec(link.getAttribute('href'));
		const title = link.textContent.trim().replace(/\s+/g, ' ');
		if (match && title) required.push({ id: match[1], title, subscribed: link.dataset.subscribed === '1' });
	}
	const button = page.querySelector(ITEM_SUBSCRIBE_SELECTOR);
	// Null when the page has no button to tell.
	const subscribed = button && button.classList.contains('toggled');
	return { subscribed, required, shots: parseScreenshots(html) };
}

// Steam lists an item's screenshots in a page script rather than in its
// markup, and the Web API gives only the one preview image.
export function parseScreenshots(html) {
	const block = /rgFullScreenshotURLs\s*=\s*\[([\s\S]*?)\]/.exec(html);
	const shots = [];
	if (!block) return shots;
	for (const match of block[1].matchAll(/'url'\s*:\s*'(https:[^']+)'/g)) {
		// Steam's URLs already carry an imw=5000 query: the thumbnail and
		// preview sizes are chosen here, so only the base URL is kept.
		const url = match[1].split('?')[0];
		if (!shots.includes(url)) shots.push(url);
	}
	return shots;
}
