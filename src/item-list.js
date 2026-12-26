import { bbLink } from './bbcode.js';
import { makeDialogButton, setText } from './dom.js';
import { ITEM_URL_PREFIX } from './steam.js';

export const ROWS_STEP = 100;

// For lists in dialogs. A plain link would make the filter pass take the row
// for one of the page's items.
export function itemLink(id, text) {
	const link = bbLink(ITEM_URL_PREFIX + id);
	link.textContent = text;
	return link;
}

export function matchingTitles(items, query) {
	const wanted = query.trim().toLowerCase();
	return wanted ? items.filter(({ title }) => title.toLowerCase().includes(wanted)) : items;
}

// Builds rows only as they are asked for: thousands of them slow down the
// whole page. A row built once is kept, and with it what its buttons did.
export function makeItemList(items, makeRow) {
	const rows = new Map();
	const box = document.createElement('div');
	let matches = [];
	let shown = 0;
	const more = makeDialogButton(null, '', () => showMore());

	function rowOf(item) {
		if (!rows.has(item.id)) rows.set(item.id, makeRow(item));
		return rows.get(item.id);
	}

	function showMore() {
		const next = matches.slice(shown, shown + ROWS_STEP);
		more.before(...next.map(rowOf));
		shown += next.length;
		setText(more, `Show More (${matches.length - shown} Left)`);
		more.style.display = shown < matches.length ? '' : 'none';
	}

	function show(query) {
		matches = matchingTitles(items, query);
		shown = 0;
		box.replaceChildren(more);
		showMore();
	}

	show('');
	return { box, show };
}
