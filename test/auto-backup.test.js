import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { beforeEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { isBackupDue, isBackupFailing, outdatedUploads, parseUploadName } from '../src/auto-backup.js';
import { defaultBrowserName, fileNamePart, readBrowser, saveBrowserName } from '../src/backup-browser.js';
import { createBackup } from '../src/backup.js';
import { folderAddress, readServer, saveServer, uploadFile } from '../src/webdav.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 15);
const account = { address: 'https://cloud.example/dav/backup', user: 'me', password: 'secret' };

beforeEach(() => stored.clear());

test('a backup is due once its period has passed, and never when off', () => {
	assert.equal(isBackupDue('off', {}, NOW), false);
	assert.equal(isBackupDue('week', {}, NOW), true, 'the first one');
	assert.equal(isBackupDue('week', { savedAt: NOW - 7 * DAY + 1 }, NOW), false);
	assert.equal(isBackupDue('week', { savedAt: NOW - 7 * DAY }, NOW), true);
	assert.equal(isBackupDue('day', { savedAt: NOW - 7 * DAY + 1 }, NOW), true);
});

test('a failed upload is tried again after a while, and reported once it is a day late', () => {
	const minutes = (count) => NOW - count * 60 * 1000;
	assert.equal(isBackupDue('day', { triedAt: minutes(9) }, NOW), false);
	assert.equal(isBackupDue('day', { triedAt: minutes(10) }, NOW), true);
	assert.equal(isBackupFailing('day', { savedAt: NOW - 1.5 * DAY, error: 'x' }, NOW), false);
	assert.equal(isBackupFailing('day', { savedAt: NOW - 2 * DAY, error: 'x' }, NOW), true);
	assert.equal(isBackupFailing('day', { error: 'x' }, NOW), true, 'it never worked');
	assert.equal(isBackupFailing('off', { error: 'x' }, NOW), false);
	assert.equal(isBackupFailing('day', { savedAt: NOW - 9 * DAY, error: '' }, NOW), false, 'just not visited');
});

test('only encrypted folder addresses are accepted, without what is not part of them', () => {
	assert.equal(folderAddress('https://a.example/dav/my files'), 'https://a.example/dav/my%20files/');
	assert.equal(folderAddress('https://u:p@a.example/dav//?x#y'), 'https://a.example/dav/');
	for (const text of ['http://a.example/dav/', 'a.example/dav', 'davs://a.example/', ''])
		assert.equal(folderAddress(text), null, text);
});

test('a saved password stays with its server and account', () => {
	assert.equal(saveServer(account), '');
	assert.equal(saveServer({ ...account, address: 'https://cloud.example/other/', password: '' }), '');
	assert.deepEqual(readServer(), { folder: 'https://cloud.example/other/', user: 'me', password: 'secret' });
	const kept = readServer();
	for (const change of [{ address: 'https://evil.example/' }, { user: 'you' }, { address: 'http://cloud.example/' }])
		assert.notEqual(saveServer({ ...account, ...change, password: '' }), '');
	assert.deepEqual(readServer(), kept);
	saveServer({ address: '', user: '', password: '' });
	assert.equal(readServer(), null);
});

test('only files named like an upload are taken for one', () => {
	const at = Date.UTC(2026, 0, 2, 8, 30, 5);
	const prefix = 'steam-workshop-helper-2026-01-02T08-30-05';
	assert.deepEqual(parseUploadName(`${prefix}-my-laptop-0a1b2c3d.json`), {
		at,
		browser: 'my-laptop',
		browserId: '0a1b2c3d',
	});
	assert.deepEqual(parseUploadName(`${prefix}.json`), { at, browser: '', browserId: '' }, 'an early one');
	for (const name of ['steam-workshop-helper-2026-01-02.json', `x-${prefix}.json`, `${prefix}-copy.json`, ''])
		assert.equal(parseUploadName(name), null, name);
});

test('old uploads are deleted only beyond those kept, and only once the new one is listed', () => {
	const uploads = ['g', 'f', 'e', 'd', 'c', 'b', 'a'].map((name) => ({ name, browserId: '1' }));
	const outdated = (...args) => outdatedUploads(uploads, ...args).map(({ name }) => name);
	assert.deepEqual(outdated('last5', 'g'), ['b', 'a']);
	assert.deepEqual(outdated('last10', 'g'), []);
	assert.deepEqual(outdated('all', 'g'), []);
	assert.deepEqual(outdated('last5', 'x'), [], 'the new one is missing');
	assert.deepEqual(outdated('last5', 'a'), ['b'], 'the new one stays, even with a wrong clock');
});

test('a browser neither deletes nor counts the uploads of others', () => {
	const uploads = Array.from({ length: 21 }, (_, index) => ({
		name: `${index}`,
		browserId: ['1', '2', ''][index % 3],
	}));
	const names = outdatedUploads(uploads, 'last5', '0').map(({ name }) => name);
	assert.deepEqual(names, ['15', '18']);
});

test('a browser keeps its ID when renamed, and gets a name that fits a file name', () => {
	const { id } = readBrowser();
	assert.match(id, /^[0-9a-f]{8}$/);
	saveBrowserName('Notebook');
	assert.deepEqual(readBrowser(), { id, name: 'Notebook' });
	assert.equal(fileNamePart('Můj notebook / Firefox!'), 'muj-notebook-firefox');
	assert.equal(fileNamePart('电脑'), 'browser');
	const firefox = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0';
	assert.equal(defaultBrowserName(firefox), 'Firefox on Linux');
	const edge =
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0';
	assert.equal(defaultBrowserName(edge), 'Edge on Windows');
});

test('a backup never holds the server, its password or the ID of the browser', () => {
	saveServer(account);
	const text = JSON.stringify(createBackup());
	assert.doesNotMatch(text, /secret|cloud\.example/);
	assert.equal(text.includes(readBrowser().id), false);
});

test('an upload counts only when the server says it stored the file', async (t) => {
	let request;
	let respond;
	globalThis.GM_xmlhttpRequest = (details) => {
		request = details;
		respond(details);
	};
	t.after(() => delete globalThis.GM_xmlhttpRequest);
	const server = { folder: 'https://cloud.example/', user: 'jiří', password: 'heslo:ž' };
	const answer = (status) => {
		respond = ({ onload }) => onload({ status });
		return uploadFile(server, 'a.json', '{}');
	};
	await answer(201);
	assert.deepEqual([request.method, request.url, request.data], ['PUT', 'https://cloud.example/a.json', '{}']);
	assert.equal(request.anonymous, true, 'without the cookies of a Nextcloud login');
	const [scheme, credentials] = request.headers.Authorization.split(' ');
	assert.deepEqual([scheme, Buffer.from(credentials, 'base64').toString()], ['Basic', 'jiří:heslo:ž']);
	await answer(204);
	await assert.rejects(answer(200), /HTTP 200/, 'a login page');
	await assert.rejects(answer(401), /refused the user name or password/);
	await assert.rejects(answer(409), /folder does not exist/);
	respond = ({ ontimeout }) => ontimeout();
	await assert.rejects(uploadFile(server, 'a.json', '{}'), /did not answer/);
});
