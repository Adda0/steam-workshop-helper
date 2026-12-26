const COLLECTION_API_URL = 'https://api.steampowered.com/ISteamRemoteStorage/GetCollectionDetails/v1/';

// Children of filetype 2 are nested collections; expand them a few levels.
export async function fetchCollectionIds(id, depth = 0) {
	const body = new URLSearchParams({ collectioncount: '1', 'publishedfileids[0]': id });
	const response = await fetch(COLLECTION_API_URL, { method: 'POST', body });
	if (!response.ok) throw new Error(`GetCollectionDetails answered HTTP ${response.status}`);
	const data = await response.json();
	const children = data.response?.collectiondetails?.[0]?.children ?? [];
	const ids = [];
	for (const child of children) {
		if (child.filetype === 2 && depth < 3)
			ids.push(...(await fetchCollectionIds(child.publishedfileid, depth + 1)));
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
	for (const script of document.scripts) {
		const match = /\bg_sessionID\s*=\s*"([0-9a-f]+)"/.exec(script.textContent);
		if (match) return match[1];
	}
	return null;
}

// `includeDependencies` is Steam's own recursion: it subscribes to the item
// and to everything it requires, however deep.
export async function requestSubscribe(item, sessionid, includeDependencies = false) {
	if (!item.appid) throw new Error('item has no app ID');
	if (!sessionid) throw new Error('Steam session not found');
	const response = await fetch('https://steamcommunity.com/sharedfiles/subscribe', {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			id: item.id,
			appid: item.appid,
			include_dependencies: String(includeDependencies),
			sessionid,
		}),
	});
	if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
	const data = await response.json();
	if (Number(data.success) !== 1) throw new Error(`Steam answered success ${data.success}`);
}

export async function requestUnsubscribe(item, sessionid) {
	if (!item.appid) throw new Error('item has no app ID');
	if (!sessionid) throw new Error('Steam session not found');
	const response = await fetch('https://steamcommunity.com/sharedfiles/unsubscribe', {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ id: item.id, appid: item.appid, sessionid }),
	});
	if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
	const data = await response.json();
	if (Number(data.success) !== 1) throw new Error(`Steam answered success ${data.success}`);
}
