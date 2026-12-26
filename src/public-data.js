// Kept in the browser's cache and not in script storage, which userscript
// managers load into every page. The name changes with what `trim` keeps.
const CACHE_NAME = 'steam-workshop-helper-data-1';
const SAVED_AT = 'x-saved-at';
const FRESH_MS = 24 * 60 * 60 * 1000;

// Steam's CSP blocks page fetches to GitHub. All matching happens locally.
function download(url, timeout) {
	return new Promise((resolve, reject) => {
		const failed = () => reject(new Error('Public database request failed'));
		GM_xmlhttpRequest({
			method: 'GET',
			url,
			anonymous: true,
			timeout,
			onload: ({ status, responseText }) => {
				if (status >= 200 && status < 300) resolve(responseText);
				else failed();
			},
			onerror: failed,
			onabort: failed,
			ontimeout: failed,
		});
	});
}

// Without a usable cache, as in some private windows, each page downloads anew.
async function readCache(url) {
	try {
		const response = await (await caches.open(CACHE_NAME)).match(url);
		return response ? { savedAt: Number(response.headers.get(SAVED_AT)), text: await response.text() } : null;
	} catch {
		return null;
	}
}

async function writeCache(url, text) {
	try {
		const response = new Response(text, { headers: { [SAVED_AT]: String(Date.now()) } });
		await (await caches.open(CACHE_NAME)).put(url, response);
	} catch (error) {
		console.error('[HideSubscribed] caching a public database failed:', error);
	}
}

async function loadCached(url, trim) {
	const cached = await readCache(url);
	if (cached && Date.now() - cached.savedAt < FRESH_MS) return cached.text;
	try {
		const text = trim(await download(url, 120000));
		await writeCache(url, text);
		return text;
	} catch (error) {
		// An outdated copy beats none.
		if (cached) return cached.text;
		throw error;
	}
}

// Loads a public file once per page, on the first call. With `trim`, for large
// files, what it returns of the text is also cached for a day across pages.
export function publicDataset(url, parse, trim = null) {
	let data;
	return () => {
		data ??= (trim ? loadCached(url, trim) : download(url, 15000)).then(parse).catch((error) => {
			data = undefined;
			throw error;
		});
		return data;
	};
}
