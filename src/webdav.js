// The folder backups are uploaded to: { folder, user, password }, or null. It is
// never a part of a backup: that would spread the password.
const SERVER_KEY = 'backupServer';
export const readServer = () => GM_getValue(SERVER_KEY, null);

// The password goes with every request, so only encrypted addresses pass.
export function folderAddress(text) {
	if (!URL.canParse(text)) return null;
	const { protocol, origin, pathname } = new URL(text);
	return protocol === 'https:' ? origin + pathname.replace(/\/*$/, '/') : null;
}

// Without a password, the saved one stays, but is never sent to another server or
// account. No address removes the server. Returns what is wrong, or ''.
export function saveServer({ address, user, password }) {
	if (!address) {
		GM_setValue(SERVER_KEY, null);
		return '';
	}
	const folder = folderAddress(address);
	if (!folder) return 'Enter the full https:// address of a folder on the server.';
	const saved = readServer();
	const sameAccount = saved?.user === user && new URL(saved.folder).origin === new URL(folder).origin;
	if (!password && user && !sameAccount) return 'Enter the password for this server.';
	GM_setValue(SERVER_KEY, { folder, user, password: password || (sameAccount ? saved.password : '') });
	return '';
}

function basicAuth(user, password) {
	// btoa() takes only bytes.
	return `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${user}:${password}`)))}`;
}

function failureText(status) {
	if (status === 401 || status === 403) return 'the server refused the user name or password';
	if (status === 404 || status === 409) return 'the folder does not exist on the server';
	if (status === 507) return 'the server is out of space';
	return `the server answered HTTP ${status}`;
}

function send({ user, password }, method, url, { headers = {}, data } = {}) {
	return new Promise((resolve, reject) => {
		const failed = () => reject(new Error('the server did not answer'));
		GM_xmlhttpRequest({
			method,
			url,
			data,
			headers: { ...headers, ...(user ? { Authorization: basicAuth(user, password) } : {}) },
			// The cookies of a login to Nextcloud would override the password.
			anonymous: true,
			timeout: 60000,
			onload: resolve,
			onerror: failed,
			onabort: failed,
			ontimeout: failed,
		});
	});
}

export async function uploadFile(server, name, text) {
	const headers = { 'Content-Type': 'application/json' };
	const { status } = await send(server, 'PUT', server.folder + name, { headers, data: text });
	// Not any 2xx: a login page answers 200 and stores nothing.
	if (status !== 201 && status !== 204) throw new Error(failureText(status));
}

export async function downloadFile(server, name) {
	const { status, responseText } = await send(server, 'GET', server.folder + name);
	if (status === 404) throw new Error('the file is no longer on the server');
	if (status !== 200) throw new Error(failureText(status));
	return responseText;
}

export async function deleteFile(server, name) {
	const { status } = await send(server, 'DELETE', server.folder + name);
	// 404: another browser deleted it first.
	if (![200, 204, 404].includes(status)) throw new Error(failureText(status));
}

// The files in the folder, as { name, size }. Names stay URL-encoded.
export async function listFiles(server) {
	const { status, responseText } = await send(server, 'PROPFIND', server.folder, { headers: { Depth: '1' } });
	if (status === 200 || status === 405) throw new Error('this address is not a WebDAV folder');
	if (status !== 207) throw new Error(failureText(status));
	const doc = new DOMParser().parseFromString(responseText, 'application/xml');
	const read = (entry, tag) => entry.getElementsByTagNameNS('DAV:', tag)[0]?.textContent.trim() ?? '';
	return [...doc.getElementsByTagNameNS('DAV:', 'response')].map((entry) => ({
		name: read(entry, 'href').split('/').at(-1),
		size: Number(read(entry, 'getcontentlength')),
	}));
}
