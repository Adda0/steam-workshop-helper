import { bbLink } from './bbcode.js';
import { makeDialog, makeItemButton } from './dom.js';
import { itemLink } from './item-list.js';
import { loadReplacements, REPLACEMENTS_SOURCE } from './replacements.js';

export function replacementSourceLink() {
	const source = bbLink(REPLACEMENTS_SOURCE);
	source.textContent = 'Source: Mlie’s Use This Instead';
	return source;
}

// `makeAction` returns what follows a suggestion's link.
export function replacementLinks(matches, makeAction = () => '') {
	const links = document.createElement('ul');
	links.className = 'swh-replacement-links';
	for (const match of matches) {
		const { id, title, versions } = match;
		const row = document.createElement('li');
		row.append(itemLink(id, title || id));
		row.append(
			versions.size ? ` — RimWorld ${[...versions].join(', ')}` : ' — RimWorld versions unknown',
			makeAction(match),
		);
		links.append(row);
	}
	return links;
}

function showMatches(id, isCurrent, show) {
	if (!id) return;
	loadReplacements()
		.then((index) => {
			const matches = index.get(id);
			if (matches && isCurrent()) show(matches);
		})
		.catch((error) => console.error('[HideSubscribed] loading replacements failed:', error));
}

export function updatePreviewReplacements(box, id) {
	if (box.dataset.item === id) return;
	box.dataset.item = id;
	box.hidden = true;
	box.replaceChildren();
	showMatches(
		id,
		() => box.dataset.item === id,
		(matches) => {
			const heading = document.createElement('strong');
			heading.textContent = matches.length === 1 ? 'Replacement available' : 'Replacements available';
			box.replaceChildren(heading, replacementLinks(matches), replacementSourceLink());
			box.hidden = false;
		},
	);
}

let itemId = '';
let itemButton;
let itemDialog;
let itemBody;

export function createItemReplacements() {
	itemDialog = makeDialog('item-replacement-list', 'Suggested Replacements', 'Close replacements').dialog;
	itemBody = document.createElement('div');
	itemBody.className = 'swh-dialog-body swh-replacement';
	itemDialog.append(itemBody);
	itemButton = makeItemButton('item-replacements', 'replace', 'Replacements', () => itemDialog.showModal());
	itemButton.hidden = true;
	return [itemButton, itemDialog];
}

export function updateItemReplacements(id) {
	if (id === itemId) return;
	itemId = id;
	itemButton.hidden = true;
	if (itemDialog.open) itemDialog.close();
	showMatches(
		id,
		() => itemId === id,
		(matches) => {
			itemBody.replaceChildren(replacementLinks(matches), replacementSourceLink());
			itemButton.hidden = false;
		},
	);
}
