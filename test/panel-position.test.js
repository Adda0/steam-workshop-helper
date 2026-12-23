import assert from 'node:assert/strict';
import { test } from 'node:test';
import './userscript-stub.js';
import { nearestEdges, visibleDistance } from '../src/panel-position.js';

const view = { width: 1000, height: 800 };

test('a dropped panel is kept at its distance from the nearest edges', () => {
	assert.deepEqual(nearestEdges({ left: 30, top: 10, width: 200, height: 300 }, view), {
		side: 'left',
		x: 30,
		edge: 'top',
		y: 10,
	});
	assert.deepEqual(nearestEdges({ left: 760, top: 450, width: 200, height: 300 }, view), {
		side: 'right',
		x: 40,
		edge: 'bottom',
		y: 50,
	});
});

test('a panel dragged past an edge stops at it', () => {
	assert.deepEqual(nearestEdges({ left: 900, top: -50, width: 200, height: 300 }, view), {
		side: 'right',
		x: 0,
		edge: 'top',
		y: 0,
	});
});

test('a panel that outgrows its place moves only as far as needed to stay visible', () => {
	assert.equal(visibleDistance(300, 200, 800), 300);
	assert.equal(visibleDistance(300, 700, 800), 100);
	assert.equal(visibleDistance(300, 900, 800), 0);
});
