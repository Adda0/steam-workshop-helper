import { COMPARE_MAX, compareSelection, toggleCompare } from './compare.js';
import { setControlDisabled, setControlLabel } from './dom.js';
import { icon } from './icons.js';
import { itemNotes, openNoteEditor } from './item-notes.js';
import { notInterested, setNotInterested } from './not-interested.js';
import { openCardPreview } from './preview.js';

// Small buttons in the card's corner, revealed on hover or keyboard focus.
// The click must not reach the card's own link.
function cardAction(name, iconName, title, onClick) {
	const control = document.createElement('button');
	control.type = 'button';
	control.className = 'swh-card-action';
	control.dataset.action = name;
	control.append(icon(iconName));
	setControlLabel(control, title);
	control.addEventListener('click', (event) => {
		event.preventDefault();
		event.stopPropagation();
		onClick();
	});
	return control;
}

export function updateCardActions(card, item) {
	if (!item.id) return;
	let actions = card.querySelector(':scope > .swh-card-actions');
	if (!actions) {
		// Cards of collected pages live in a frame: use that frame's styles.
		if (card.ownerDocument.defaultView.getComputedStyle(card).position === 'static')
			card.style.position = 'relative';
		actions = document.createElement('div');
		actions.className = 'swh-card-actions';
		actions.append(
			cardAction('note', 'note', 'Add a private note or tags to this item', () => openNoteEditor(actions.item)),
			cardAction('compare', 'compare', 'Compare this item with up to two others', () =>
				toggleCompare(actions.item),
			),
			cardAction('preview', 'eye', 'Preview this item here, without starting a review', () =>
				openCardPreview(actions.item),
			),
			cardAction('reject', 'reject', 'Not interested: hide this item everywhere until you restore it', () =>
				setNotInterested(actions.item, !notInterested.has(actions.item.id)),
			),
		);
		card.append(actions);
	}
	// Current item without a DOM write: React can reuse a card for another item.
	actions.item = item;
	setControlDisabled(actions.querySelector('[data-action="reject"]'), item.subscribed);
	const compare = actions.querySelector('[data-action="compare"]');
	const selected = compareSelection.has(item.id);
	compare.classList.toggle('swh-active', selected);
	setControlLabel(
		compare,
		selected ? 'Remove this item from the comparison' : 'Compare this item with up to two others',
	);
	setControlDisabled(compare, !selected && compareSelection.size >= COMPARE_MAX);
	actions.querySelector('[data-action="note"]').classList.toggle('swh-active', itemNotes.has(item.id));
}
