// Steam's CSP blocks page fetches to GitHub. All matching happens locally.
export function publicDataset(url, parse) {
	let data;
	return () => {
		data ??= new Promise((resolve, reject) => {
			const failed = () => reject(new Error('Public database request failed'));
			GM_xmlhttpRequest({
				method: 'GET',
				url,
				anonymous: true,
				timeout: 15000,
				onload: ({ status, responseText }) => {
					if (status >= 200 && status < 300) resolve(responseText);
					else failed();
				},
				onerror: failed,
				onabort: failed,
				ontimeout: failed,
			});
		})
			.then(parse)
			.catch((error) => {
				data = undefined;
				throw error;
			});
		return data;
	};
}
