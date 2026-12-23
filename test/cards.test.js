import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findCards, isNeutralBadge, sortCards } from '../src/cards.js';

// Just the tree findCards climbs: parents, plus the links in document order.
function makePage() {
	const links = [];
	const body = { parentElement: null };
	return {
		doc: { body, querySelectorAll: () => links },
		box: (parentElement = body) => ({ parentElement }),
		link: (parentElement, id) =>
			links.push({ parentElement, getAttribute: () => `/sharedfiles/filedetails/?id=${id}` }),
	};
}

test('findCards returns the largest box that covers a single item', () => {
	const { doc, box, link } = makePage();
	const grid = box();
	const cards = [box(grid), box(grid)];
	link(box(cards[0]), 1);
	link(cards[0], 1);
	link(box(cards[1]), 2);
	assert.deepEqual(findCards(doc), cards);
});

test('findCards never returns a lone item, whose box would be the whole page', () => {
	const { doc, box, link } = makePage();
	const wrapper = box(box());
	link(wrapper, 1);
	link(wrapper, 1);
	assert.deepEqual(findCards(doc), []);
});

test('isNeutralBadge accepts only opaque dark greys', () => {
	assert.equal(isNeutralBadge('rgb(51, 51, 51)'), true);
	assert.equal(isNeutralBadge('rgba(51, 51, 51, 0.8)'), true);
	assert.equal(isNeutralBadge('rgb(92, 126, 16)'), false, 'the green "accepted" badge');
	assert.equal(isNeutralBadge('rgb(200, 200, 200)'), false);
	assert.equal(isNeutralBadge('rgba(0, 0, 0, 0)'), false);
	assert.equal(isNeutralBadge(''), false);
});

test('sortCards leaves containers that are already in order untouched', () => {
	const moved = [];
	const grid = { children: [], appendChild: (card) => moved.push(card) };
	const [a, b] = [{ parentElement: grid }, { parentElement: grid }];
	grid.children.push(a, b);
	const cards = new Map([
		['a', a],
		['b', b],
	]);
	sortCards([{ id: 'a' }, { id: 'collected' }, { id: 'b' }], cards);
	assert.deepEqual(moved, []);
	sortCards([{ id: 'b' }, { id: 'a' }], cards);
	assert.deepEqual(moved, [b, a]);
});
