// Who made an upload, so that several browsers and computers can share a folder:
// { id, name }. Never a part of a backup: restoring one elsewhere would make two
// browsers pass for one.
const BROWSER_KEY = 'backupBrowser';

export function defaultBrowserName(userAgent) {
	const find = (names) => names.find(([token]) => userAgent.includes(token))?.[1];
	const browser = find([
		['Firefox/', 'Firefox'],
		['Edg/', 'Edge'],
		['OPR/', 'Opera'],
		['Chrome/', 'Chrome'],
		['Safari/', 'Safari'],
	]);
	const system = find([
		['Android', 'Android'],
		['Windows', 'Windows'],
		['Mac OS', 'Mac'],
		['Linux', 'Linux'],
	]);
	return [browser ?? 'Browser', system].filter(Boolean).join(' on ');
}

export const randomId = () =>
	[...crypto.getRandomValues(new Uint8Array(4))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// The ID is random: names need not differ, and may change.
export function readBrowser() {
	const saved = GM_getValue(BROWSER_KEY, null);
	if (saved) return saved;
	const browser = { id: randomId(), name: defaultBrowserName(navigator.userAgent) };
	GM_setValue(BROWSER_KEY, browser);
	return browser;
}

export function saveBrowserName(name) {
	const { id } = readBrowser();
	GM_setValue(BROWSER_KEY, { id, name: name || defaultBrowserName(navigator.userAgent) });
}

// The name as a part of a file name: plain letters, digits and dashes.
export function fileNamePart(name) {
	const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	return (
		plain
			.replace(/[^a-z0-9]+/g, '-')
			.slice(0, 40)
			.replace(/^-|-$/g, '') || 'browser'
	);
}
