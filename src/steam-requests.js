const COLLECTION_API_URL = 'https://api.steampowered.com/ISteamRemoteStorage/GetCollectionDetails/v1/';

export function fetchCollectionIds(id, { strict = false } = {}) {
	return fetchCollectionChildren(id, strict, 0);
}

// Children of filetype 2 are nested collections; expand them a few levels.
async function fetchCollectionChildren(id, strict, depth) {
	const body = new URLSearchParams({ collectioncount: '1', 'publishedfileids[0]': id });
	const response = await fetch(COLLECTION_API_URL, { method: 'POST', body });
	if (!response.ok) throw new Error(`GetCollectionDetails answered HTTP ${response.status}`);
	const data = await response.json();
	const collection = data.response?.collectiondetails?.[0];
	if (strict && (collection?.result !== 1 || !Array.isArray(collection.children)))
		throw new Error('Steam did not return this collection');
	const ids = [];
	for (const child of collection?.children ?? []) {
		if (
			strict &&
			(typeof child?.publishedfileid !== 'string' ||
				!/^[1-9]\d*$/.test(child.publishedfileid) ||
				!Number.isInteger(child.filetype))
		)
			throw new Error('Steam returned an incomplete collection item');
		if (child.filetype === 2 && depth < 3)
			ids.push(...(await fetchCollectionChildren(child.publishedfileid, strict, depth + 1)));
		else if (strict && child.filetype === 2) throw new Error('Steam collection nesting limit reached');
		else ids.push(child.publishedfileid);
	}
	return [...new Set(ids)];
}

// The public changelog page works without a login; entries are newest first.
export async function fetchChangelog(id) {
	const response = await fetch(`https://steamcommunity.com/sharedfiles/filedetails/changelog/${id}`);
	if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
	const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
	return [...doc.querySelectorAll('.changeLogCtn')].slice(0, 3).map((entry) => {
		const date = entry.querySelector('.headline')?.textContent.trim() || '';
		const text = entry.querySelector('p')?.textContent.trim() || entry.textContent.trim();
		return `${date}\n${text}`;
	});
}

export function saysLoggedOut(script) {
	return /\bg_steamID\s*=\s*false\b/.test(script);
}

let loggedOut;
export function isLoggedOut() {
	// Logging in or out loads a new page, so the scripts need only one look.
	loggedOut ??= [...document.scripts].some((script) => saysLoggedOut(script.textContent));
	// React pages remove that script; their header has a sign-in link instead.
	return loggedOut || document.querySelector('header a[href^="/login/"]') !== null;
}

export function steamSessionId() {
	// React pages use the session cookie without exposing g_sessionID.
	const cookie = /(?:^|;\s*)sessionid=([a-z0-9]+)(?:;|$)/.exec(document.cookie);
	if (cookie) return cookie[1];
	for (const script of document.scripts) {
		const match = /\bg_sessionID\s*=\s*"([0-9a-f]+)"/.exec(script.textContent);
		if (match) return match[1];
	}
	return null;
}

// Steam refuses every further request, not only the one for this item.
export class SteamBlockedError extends Error {}
// Steam works, but refuses this item.
export class ItemRefusedError extends Error {}

// HTTP statuses, and Steam's EResult codes NotLoggedOn and RateLimitExceeded.
const LOGGED_OUT = [401, 21];
const RATE_LIMITED = [429, 84];

function checkBlocked(code) {
	if (LOGGED_OUT.includes(code)) throw new SteamBlockedError('log into Steam again, then retry');
	if (RATE_LIMITED.includes(code)) throw new SteamBlockedError('Steam limits your requests, retry later');
}

async function changeSubscription(action, item, sessionid, fields = {}) {
	if (!item.appid) throw new ItemRefusedError('item has no app ID');
	if (!sessionid) throw new SteamBlockedError('Steam session not found');
	const response = await fetch(`https://steamcommunity.com/sharedfiles/${action}`, {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ id: item.id, appid: item.appid, ...fields, sessionid }),
	});
	checkBlocked(response.status);
	if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
	const { success } = await response.json();
	checkBlocked(Number(success));
	if (Number(success) !== 1) throw new ItemRefusedError(`Steam answered success ${success}`);
}

// `includeDependencies` is Steam's own recursion: it subscribes to the item
// and to everything it requires, however deep.
export function requestSubscribe(item, sessionid, includeDependencies = false) {
	const fields = { include_dependencies: String(includeDependencies) };
	return changeSubscription('subscribe', item, sessionid, fields);
}

export function requestUnsubscribe(item, sessionid) {
	return changeSubscription('unsubscribe', item, sessionid);
}
