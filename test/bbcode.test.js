import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { bbLink, renderBBCode } from '../src/bbcode.js';
import { useFakeDocument } from './dom-stub.js';

let restoreDocument;
afterEach(() => restoreDocument?.());

test('renderBBCode creates elements and leaves unknown tags as text', () => {
	restoreDocument = useFakeDocument();
	const root = renderBBCode('Before [b]bold[/b] [Hotfix]');
	const bold = root.children[1];
	assert.equal(bold.tagName, 'B');
	assert.equal(bold.textContent, 'bold');
	assert.equal(root.textContent, 'Before bold [Hotfix]');
});

test('renderBBCode keeps code contents literal', () => {
	restoreDocument = useFakeDocument();
	const root = renderBBCode('[code][b]not bold[/b][/code]');
	assert.equal(root.children.length, 1);
	assert.equal(root.children[0].tagName, 'PRE');
	assert.equal(root.children[0].textContent, '[b]not bold[/b]');
});

test('bbLink accepts HTTP links and rejects script URLs', () => {
	restoreDocument = useFakeDocument();
	const link = bbLink(' https://example.com/path ');
	assert.equal(link.tagName, 'A');
	assert.equal(link.href, 'https://example.com/path');
	assert.equal(link.target, '_blank');
	assert.equal(link.rel, 'noopener noreferrer');
	assert.equal(link.className, 'bb_link');
	assert.equal(bbLink('javascript:alert(1)').tagName, 'SPAN');
});

test('renderBBCode renders safe URL tags and rejects unsafe ones', () => {
	restoreDocument = useFakeDocument();
	const root = renderBBCode('[url=https://example.com]safe[/url][url]javascript:alert(1)[/url]');
	assert.equal(root.children[0].tagName, 'A');
	assert.equal(root.children[0].textContent, 'safe');
	assert.equal(root.children[1].tagName, 'SPAN');
});
