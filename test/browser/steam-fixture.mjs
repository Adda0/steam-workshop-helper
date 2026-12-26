// The Steam pages and answers the browser tests run on: browse items 1000001 to
// 1000006, of which 1000002 is subscribed, 1000003 only "accepted", and 1000006
// gone from the Workshop.
export const NOW = Date.UTC(2026, 0, 15, 12);
const sec = (days) => Math.floor(NOW / 1000) - days * 86400;
export const HOST = 'https://steamcommunity.com';
export const itemUrl = (id) => `${HOST}/sharedfiles/filedetails/?id=${id}`;

const page = (body) =>
	`<!doctype html><html><head><title>Steam Workshop::Fixture</title><script>var g_sessionID = "deadbeef123";</script></head><body>${body}<div id=other></div></body></html>`;
const badge = (color) =>
	`<div class="x9"><div class="b1" style="background-color:${color}"><svg class="SVGIcon_Button SVGIcon_Check"></svg></div></div>`;
const browseCard = (id, extra = '', src = '') =>
	`<div class="c1"><a href="${itemUrl(id)}"><img alt="Mod ${id}" ${src}></a><div><a href="${itemUrl(id)}">Mod  ${id % 7}-${id}</a></div>${extra}</div>`;
const browse = (p) => {
	const base = 1000000 + (Math.min(p, 3) - 1) * 10;
	return page(
		`<div id="grid">${[1, 2, 3, 4, 5, 6].map((n) => browseCard(base + n, n === 2 ? badge('#333333') : n === 3 ? badge('#5c7e10') : '')).join('')}</div>`,
	);
};
const collection = page(
	`<div class="workshopItemTitle">My Collection</div><div data-appid="294100"></div><div class="list">${[1, 2, 3, 99]
		.map(
			(n) =>
				`<div class="collectionItem"><a href="${itemUrl(1000000 + n)}"><img alt=""></a><div class="collectionItemDetails"><a href="${itemUrl(1000000 + n)}"><div class="workshopItemTitle">Coll ${n}</div></a><div class="workshopItemShortDesc">desc <a class="bb_link" href="${itemUrl(5)}">x</a></div></div><a class="general_btn subscribe${n === 1 ? ' toggled' : ''}"></a></div>`,
		)
		.join('')}</div>`,
);
const legacy = page(
	`<div class="grid">${[1, 2, 3]
		.map(
			(n) =>
				`<div class="workshopItem" data-appid="${n === 3 ? 440 : 294100}"><a class="ugc" data-appid="${n === 3 ? 440 : 294100}" href="${itemUrl(1000000 + n)}">Legacy ${n}</a><div class="user_action_history_icon subscribed" style="display:${n === 2 ? 'block' : 'none'}"></div></div>`,
		)
		.join('')}</div>`,
);
const single = page(
	`<div data-appid="294100"></div><a id="SubscribeItemBtn" class="btn" onclick="this.classList.toggle('toggled')">Sub</a>
	<div id="RequiredItems"><a href="${HOST}/workshop/filedetails/?id=1000005" data-subscribed="0">Needed Mod</a><a href="${HOST}/workshop/filedetails/?id=1000002" data-subscribed="1">Have Mod</a></div>
	<script>var rgFullScreenshotURLs = [ {'previewid':'1','url':'https://images.example/a.jpg?imw=5000'}, {'previewid':'2','url':'https://images.example/b.jpg?imw=5000'} ];</script>`,
);
const details = (id) => {
	const n = Number(id) % 100;
	if (n === 6 || n === 99) return { publishedfileid: id, result: 9 };
	return {
		publishedfileid: id,
		result: 1,
		title: `API Mod ${id}`,
		consumer_app_id: n === 5 ? 440 : 294100,
		creator: String(76561190000000000n + BigInt(n % 3)),
		time_updated: sec(n * 40 - 30),
		time_created: sec(n * 60),
		file_size: String(n * 1234567),
		subscriptions: n === 4 ? 1 : n * 150,
		lifetime_subscriptions: n * 400,
		favorited: 100 - n,
		banned: n === 3 ? 1 : 0,
		ban_reason: '',
		preview_url: `https://images.example/p${id}.jpg`,
		description:
			n === 1 ? 'Nice. This is incompatible with X! [b]bold[/b]' : `Text ${n} [url=https://example.com]l[/url]`,
		tags: [{ tag: 'Mod' }, ...['1.4', '1.5', '1.6'].slice(0, n % 4).map((tag) => ({ tag }))],
	};
};
export const json = (data) => ({ type: 'application/json', body: JSON.stringify(data) });
const html = (body) => ({ type: 'text/html; charset=utf-8', body });

export function pagedBrowse(items, { tall = false, sidebar = false } = {}) {
	const cards = items.map(([id, subscribed]) =>
		browseCard(id, subscribed ? badge('#333333') : '', 'src="/fixture-thumbnail.svg"'),
	);
	const results = sidebar
		? `<div style="display:flex;gap:12px">
			<aside style="flex:0 0 220px">Workshop filters</aside>
			<div id="grid" style="flex:1;display:grid;grid-template-columns:repeat(4,1fr)">${cards.join('')}</div>
		</div>`
		: `<div id="grid">${cards.join('')}</div>`;
	return html(
		page(
			`${tall ? '<div style="height:1600px"></div>' : ''}${results}` +
				'<nav id="fixture-pager"><a href="?appid=294100&p=2">2</a></nav>',
		),
	);
}

const publicData = (path) => {
	if (path.endsWith('replacements.json'))
		return json({
			rules: [{ oldWorkshopId: '1000001', newWorkshopId: '1000005', newName: 'Newer Mod', newVersions: ['1.6'] }],
		});
	if (path.endsWith('steamDB.json'))
		return json({ database: { 1000001: { packageId: 'mod.one' }, 1000002: { packageId: 'mod.two' } } });
	if (path.endsWith('communityRules.json')) return json({ rules: {} });
	return { type: 'text/plain', body: '' };
};

// Answers one page's requests. Every other change of the subscription to item
// 1000004 fails.
export function steamFixture() {
	let changes = 0;
	return (request, url) => {
		const post = new URLSearchParams(request.postData ?? '');
		const p = url.pathname;
		if (p.includes('GetPublishedFileDetails')) {
			const ids = [...post].filter(([k]) => k.startsWith('publishedfileids')).map(([, v]) => v);
			return json({ response: { publishedfiledetails: ids.map(details) } });
		}
		if (p.includes('GetCollectionDetails')) {
			const id = post.get('publishedfileids[0]');
			const children =
				id === '9000001'
					? [{ publishedfileid: '1000013', filetype: 0 }]
					: [
							{ publishedfileid: '1000001', filetype: 0 },
							{ publishedfileid: '1000004', filetype: 0 },
							{ publishedfileid: '9000001', filetype: 2 },
						];
			return json({ response: { collectiondetails: [{ result: 1, children }] } });
		}
		if (p === '/sharedfiles/subscribe' || p === '/sharedfiles/unsubscribe')
			return json({ success: post.get('id') === '1000004' && changes++ % 2 === 0 ? 2 : 1 });
		if (p.startsWith('/my/myworkshopfiles')) {
			const n = Number(url.searchParams.get('p'));
			const ids = n === 1 ? [1000001, 1000002, 1000006] : n === 2 ? [1000006, 1000004] : [];
			return html(
				page(
					ids
						.map(
							(id) =>
								`<div class="workshopItemSubscription " id="Subscription${id}"><div class="workshopItemSubscriptionDetails"><a href="${itemUrl(id)}"><div class="workshopItemTitle">Sub ${id}</div></a></div><span onclick="UnsubscribeItem( '${id}', '294100' );"></span></div>`,
						)
						.join(''),
				),
			);
		}
		if (p.includes('/changelog/'))
			return html(page('<div class="changeLogCtn"><div class="headline">Update: 1 Jan</div><p>Fixed</p></div>'));
		if (p.startsWith('/workshop/browse')) return html(browse(Number(url.searchParams.get('p')) || 1));
		if (p.includes('myworkshopfiles')) return html(legacy);
		if (p.includes('filedetails')) {
			const id = url.searchParams.get('id');
			if (id === '1000004') return { status: 500, type: 'text/html', body: 'x' };
			return html(id === '9000000' ? collection : single);
		}
		if (url.host === 'raw.githubusercontent.com') return publicData(p);
		return { type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' };
	};
}
