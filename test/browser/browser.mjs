// Runs a userscript bundle on the pages of steam-fixture.mjs in headless
// Chromium, over the DevTools protocol. No request leaves the machine.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { NOW, steamFixture } from './steam-fixture.mjs';

const BUNDLE = fileURLToPath(new URL('../../steam-workshop-helper.user.js', import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The userscript manager's API over `seed`, kept across pages, and a log of
// what the script does. A file picker gets `file`.
const shim = (seed, file) => `
	Date.now = () => ${NOW};
	window.__gm = JSON.parse(sessionStorage.getItem('gm') || 'null') ?? ${JSON.stringify(seed)};
	window.__log = [];
	const log = (...entry) => __log.push(entry);
	window.GM_getValue = (key, fallback) => (Object.hasOwn(__gm, key) ? structuredClone(__gm[key]) : fallback);
	const listeners = {};
	window.GM_addValueChangeListener = (key, listener) => { listeners[key] = listener; };
	window.GM_setValue = (key, value) => {
		const old = JSON.stringify(__gm[key]);
		__gm[key] = JSON.parse(JSON.stringify(value));
		if (old !== JSON.stringify(value)) listeners[key]?.(key, old, value, false);
		log('gm', key, JSON.stringify(value));
		sessionStorage.setItem('gm', JSON.stringify(__gm));
	};
	window.open = (...args) => log('open', ...args);
	Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => log('clip', text) } });
	const realFetch = window.fetch;
	window.GM_xmlhttpRequest = ({ url, method = 'GET', headers, data, onload, onerror }) => {
		log('gmxhr', url, method);
		realFetch(url, { method, headers, body: data }).then(async (r) => onload({ status: r.status, responseHeaders: [...r.headers].map((h) => h.join(': ')).join('\\r\\n'), responseText: await r.text() })).catch(onerror);
	};
	window.fetch = (url, options) => {
		log('fetch', String(url), options?.method ?? 'GET', String(options?.body ?? ''), options?.credentials ?? '');
		return realFetch(url, options);
	};
	console.error = (...args) => log('error', ...args.map(String));
	window.addEventListener('error', (event) => log('UNCAUGHT', event.message));
	window.addEventListener('unhandledrejection', (event) => log('UNHANDLED', String(event.reason)));
	const realClick = HTMLElement.prototype.click;
	HTMLInputElement.prototype.click = function () {
		if (this.type !== 'file') return realClick.call(this);
		const files = new DataTransfer();
		files.items.add(new File([${JSON.stringify(file)}], 'file.json'));
		this.files = files.files;
		this.dispatchEvent(new Event('change'));
	};
	HTMLAnchorElement.prototype.click = function () {
		if (!this.download) return realClick.call(this);
		log('download', this.download);
		realFetch(this.href).then(async (r) => { window.__downloaded = await r.text(); });
	};
`;

const SNAPSHOT = `(() => ({
	html: document.body.outerHTML,
	inputs: [...document.querySelectorAll('input,select,textarea')].map((e) => [
		e.id,
		e.type === 'checkbox' ? e.checked : e.value,
	]),
	log: window.__log.splice(0),
	active: document.activeElement?.id ?? '',
	gm: window.__gm,
	cardItems: [...document.querySelectorAll('.swh-card-actions')].map((a) => JSON.stringify(a.item)),
}))()`;

export async function startBrowser() {
	const profile = mkdtempSync(join(tmpdir(), 'swh-chromium-'));
	const chromium = spawn(
		'chromium',
		[
			'--headless=new',
			'--remote-debugging-port=0',
			`--user-data-dir=${profile}`,
			'--no-first-run',
			'--disable-background-networking',
			// CI forbids the user namespaces it needs; only our own pages run here.
			'--no-sandbox',
			'about:blank',
		],
		{ stdio: ['ignore', 'ignore', 'pipe'] },
	);
	const exited = new Promise((resolve) => chromium.once('close', resolve));
	const address = await new Promise((resolve, reject) => {
		chromium.once('error', reject);
		chromium.once('close', (code) => reject(new Error(`chromium exited with ${code}`)));
		createInterface({ input: chromium.stderr }).on('line', (line) => {
			const match = /DevTools listening on (ws:\S+)/.exec(line);
			if (match) resolve(match[1]);
		});
	});
	const socket = new WebSocket(address);
	await new Promise((resolve, reject) => {
		socket.onopen = resolve;
		socket.onerror = reject;
	});

	let lastId = 0;
	const pending = new Map();
	const listeners = new Set();
	socket.onmessage = ({ data }) => {
		const message = JSON.parse(data);
		if (!message.id) {
			for (const listener of listeners) listener(message);
			return;
		}
		const { resolve, reject } = pending.get(message.id);
		pending.delete(message.id);
		if (message.error) reject(new Error(JSON.stringify(message.error)));
		else resolve(message.result);
	};
	const send = (method, params = {}, sessionId) =>
		new Promise((resolve, reject) => {
			pending.set(++lastId, { resolve, reject });
			socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
		});
	const close = async () => {
		socket.close();
		chromium.kill();
		await exited;
		rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	};
	return { send, listeners, close };
}

// Opens `url` with the bundle running on it. `answer(request, url)` may answer
// a request instead of the fixture. Every page has storage of its own.
export async function openPage(browser, url, { bundle = BUNDLE, seed = {}, file = '', answer = () => null } = {}) {
	const { browserContextId } = await browser.send('Target.createBrowserContext');
	const { targetId } = await browser.send('Target.createTarget', {
		url: 'about:blank',
		browserContextId,
		width: 1280,
		height: 900,
	});
	const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
	const send = (method, params) => browser.send(method, params, sessionId);
	const respond = steamFixture();
	let inflight = 0;
	const onEvent = async (message) => {
		if (message.sessionId !== sessionId || message.method !== 'Fetch.requestPaused') return;
		const { requestId, request, resourceType } = message.params;
		const address = new URL(request.url);
		// Requests of a userscript manager have no preflight, so tests do not see it.
		const reply =
			request.method === 'OPTIONS'
				? { type: 'text/plain', body: '' }
				: (answer(request, address) ?? respond(request, address));
		const isFetch = ['Fetch', 'XHR'].includes(resourceType);
		if (isFetch) {
			inflight++;
			await sleep(request.method === 'POST' ? 60 : 140);
		}
		await send('Fetch.fulfillRequest', {
			requestId,
			responseCode: reply.status ?? 200,
			responseHeaders: [
				{ name: 'content-type', value: reply.type },
				{ name: 'access-control-allow-origin', value: '*' },
				{ name: 'access-control-allow-methods', value: 'PUT, PROPFIND, DELETE' },
				{
					name: 'access-control-allow-headers',
					value: 'authorization, cache-control, content-type, depth, if-match, if-none-match',
				},
				{ name: 'access-control-expose-headers', value: 'etag' },
				...(reply.etag ? [{ name: 'etag', value: reply.etag }] : []),
			],
			body: Buffer.from(reply.body).toString('base64'),
		}).catch(() => {}); // The page moved on.
		if (isFetch) inflight--;
	};
	browser.listeners.add(onEvent);
	await send('Page.enable');
	await send('Runtime.enable');
	await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
	const script = JSON.stringify(readFileSync(bundle, 'utf8') + '\n//# sourceURL=bundle.js');
	await send('Page.addScriptToEvaluateOnNewDocument', {
		source: `if (window.top === window) {
			${shim(seed, file)}
			document.addEventListener('DOMContentLoaded', () => (0, eval)(${script}));
		}`,
	});

	const evaluate = async (expression) => {
		const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
		const { exceptionDetails: error } = result;
		if (error) throw new Error(error.exception?.description ?? error.text);
		return result.result.value;
	};
	// Until the page and its requests hold still.
	const settle = async () => {
		let last = '';
		let quiet = 0;
		for (let i = 0; i < 80 && quiet < 3; i++) {
			await sleep(50);
			const now = await evaluate(
				`document.getElementById('hide-subscribed-container') ? document.body.outerHTML : String(Math.random())`,
			).catch(() => `navigating ${i}`);
			quiet = now === last && inflight === 0 ? quiet + 1 : 0;
			last = now;
		}
	};
	// Runs a step of scenarios.mjs: [label, code].
	const step = async ([, code]) => {
		await evaluate(`(async () => { ${code.startsWith('new Promise') ? 'await ' : ''}${code} })()`).catch(
			(error) => {
				if (!/context was destroyed|navigated/.test(error.message)) throw error;
			},
		);
		await settle();
	};
	const close = async () => {
		browser.listeners.delete(onEvent);
		await browser.send('Target.disposeBrowserContext', { browserContextId });
	};
	await send('Page.navigate', { url });
	await settle();
	return { evaluate, step, snapshot: () => evaluate(SNAPSHOT), close };
}

// Runs a scenario. Returns a [label, snapshot] pair after every step, and the
// problems: steps that could not run, and errors nothing handled.
export async function runScenario(browser, [, url, seed, steps], options) {
	const page = await openPage(browser, url, { ...options, seed, file: NOTES_FILE });
	const snapshots = [['initial', await page.snapshot()]];
	const problems = [];
	for (const step of steps) {
		const [label] = step;
		await page.step(step).catch((error) => problems.push(`${label}: ${error.message.split('\n')[0]}`));
		snapshots.push([label, await page.snapshot()]);
	}
	await page.close();
	for (const [label, { log }] of snapshots) {
		for (const [kind, text] of log)
			if (/^(UNCAUGHT|UNHANDLED)$/.test(kind)) problems.push(`${label}: ${kind} ${text}`);
	}
	return { snapshots, problems };
}

const NOTES_FILE = JSON.stringify({
	version: 1,
	notes: { 1000003: { note: 'imported', tags: ['t', 4] }, 7: { note: 3 } },
});
