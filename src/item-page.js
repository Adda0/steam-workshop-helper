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
	const subscribed = Boolean(button?.classList.contains('toggled'));
	return { subscribed, required, shots: parseScreenshots(html), facts: parseFacts(page) };
}

// Shown as Steam words them, in the user's language; '' or 0 when absent.
function parseFacts(page) {
	const text = (selector) => page.querySelector(selector)?.textContent.trim() ?? '';
	const stars = /\/(\d)-star/.exec(page.querySelector('.fileRatingDetails img')?.getAttribute('src'));
	return {
		// The name's text node; the online state follows it.
		authors: [...page.querySelectorAll('.creatorsBlock .friendBlockContent')].map((block) =>
			block.firstChild.textContent.trim(),
		),
		stars: Number(stars?.[1] ?? 0),
		ratings: text('.numRatings'),
		comments: text('.sectionTab.comments .tabCount'),
		changes: /\d[\d.,]*/.exec(text('.detailsStatNumChangeNotes'))?.[0] ?? '',
	};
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
