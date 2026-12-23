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

// Crawls the account's subscribed-items pages. Requires a Steam login;
// anonymous requests are redirected to the login page.
export async function loadMySubscriptions(report) {
	const items = [];
	const seen = new Set();
	for (let page = 1; page <= 100; page++) {
		report(`Loading subscribed items, page ${page}…`);
		const response = await fetch(
			`https://steamcommunity.com/my/myworkshopfiles/?browsefilter=mysubscriptions&p=${page}`,
			{
				credentials: 'same-origin',
			},
		);
		if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
		if (response.url && new URL(response.url).pathname.startsWith('/login'))
			throw new Error('Log into Steam in this browser first.');
		const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
		const cards = doc.querySelectorAll('.workshopItem, .workshopItemSubscription');
		let added = 0;
		for (const card of cards) {
			const link = card.querySelector('a.ugc[data-publishedfileid]');
			const id = link?.dataset.publishedfileid;
			if (!id || seen.has(id)) continue;
			seen.add(id);
			items.push({
				id,
				title: card.querySelector('.workshopItemTitle')?.textContent.trim() || id,
				appid: link.dataset.appid || '',
			});
			added++;
		}
		if (added === 0) break;
	}
	return items;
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
