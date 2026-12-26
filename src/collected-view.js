import { sortCards } from './cards.js';
import {
	collectPages,
	collectedPages,
	collectStatusText,
	firstLoadedPage,
	lastLoadedPage,
	setScrollTarget,
} from './collect.js';
import { makeDialogButton, setControlDisabled, setText } from './dom.js';
import { itemLink } from './item-list.js';
import { unwatchSeen } from './seen.js';

let view;
const cards = new Map();

function createView() {
	const section = document.createElement('section');
	section.className = 'swh-collected-pages';
	section.setAttribute('aria-label', 'Workshop page loading');
	const grid = document.createElement('div');
	grid.className = 'swh-collected-grid';
	const footer = document.createElement('div');
	footer.className = 'swh-page-footer';
	const status = document.createElement('span');
	status.id = 'hide-subscribed-page-status';
	status.setAttribute('role', 'status');
	const button = makeDialogButton('page-more', '', collectPages);
	footer.append(status, button);
	section.append(grid, footer);
	return { section, grid, footer, status, button };
}

export function mountCollectedView(lastCard) {
	if (!lastCard) return;
	const grid = lastCard.parentElement;
	const display = window.getComputedStyle(grid).display;
	view ??= createView();
	// A sibling of Steam's results grid would become another sidebar.
	if (display === 'grid' || display === 'inline-grid') {
		if (grid.lastElementChild !== view.section) grid.append(view.section);
	} else {
		const anchor = grid === document.body ? lastCard : grid;
		if (anchor.nextElementSibling !== view.section) anchor.after(view.section);
	}
	setScrollTarget(view.footer);
}

export function isInCollectedView(node) {
	return Boolean(view?.section.contains(node));
}

function clearCards() {
	for (const card of cards.values()) unwatchSeen(card);
	cards.clear();
	view.grid.replaceChildren();
}

export function clearCollectedView() {
	if (!view) return;
	setScrollTarget(null);
	clearCards();
	view.section.remove();
	view = null;
}

export function updateCollectedCard(item, duplicate) {
	if (!view) return null;
	let card = cards.get(item.id);
	if (duplicate) {
		if (card) {
			unwatchSeen(card);
			card.remove();
			cards.delete(item.id);
		}
		return null;
	}
	if (!card) {
		card = document.createElement('article');
		card.className = 'swh-collected-card';
		card.dataset.itemId = item.id;
		const link = itemLink(item.id, item.title || `Workshop item ${item.id}`);
		link.removeAttribute('target');
		if (item.thumbnail) {
			const image = document.createElement('img');
			image.alt = '';
			image.loading = 'lazy';
			image.src = item.thumbnail;
			link.prepend(image);
		}
		const badge = document.createElement('div');
		badge.className = 'swh-collected-subscribed';
		badge.textContent = 'Subscribed';
		card.append(link, badge);
		cards.set(item.id, card);
		view.grid.append(card);
	}
	card.querySelector('.swh-collected-subscribed').hidden = !item.subscribed;
	return card;
}

export function restoreCollectedOrder(items) {
	sortCards(items, cards);
}

export function updateCollectedFooter(label, disabled, matches) {
	if (!view) return;
	if (!collectedPages && cards.size) clearCards();
	const first = firstLoadedPage();
	const pageLabel = collectedPages ? `Pages ${first}–${lastLoadedPage()}` : `Page ${first}`;
	const notice = collectStatusText();
	setText(
		view.status,
		`${pageLabel} loaded · ${matches} matching ${matches === 1 ? 'item' : 'items'}${notice ? ` · ${notice}` : ''}`,
	);
	setText(view.button, label);
	setControlDisabled(view.button, disabled);
}
