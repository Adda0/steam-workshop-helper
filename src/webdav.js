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

export function uploadFile({ folder, user, password }, name, text) {
	return new Promise((resolve, reject) => {
		const failed = () => reject(new Error('the server did not answer'));
		GM_xmlhttpRequest({
			method: 'PUT',
			url: folder + name,
			data: text,
			headers: {
				'Content-Type': 'application/json',
				...(user ? { Authorization: basicAuth(user, password) } : {}),
			},
			// The cookies of a login to Nextcloud would override the password.
			anonymous: true,
			timeout: 60000,
			// Not any 2xx: a login page answers 200 and stores nothing.
			onload: ({ status }) =>
				status === 201 || status === 204 ? resolve() : reject(new Error(failureText(status))),
			onerror: failed,
			onabort: failed,
			ontimeout: failed,
		});
	});
}
