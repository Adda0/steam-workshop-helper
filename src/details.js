import { ITEM_URL_PREFIX } from './steam.js';

// ISteamRemoteStorage/GetPublishedFileDetails needs no API key and allows
// CORS from steamcommunity.com. Unavailable items stay null (blank fields).
const DETAILS_API_URL = 'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/';
export const DETAILS_BATCH = 100;
export const DETAILS_COLUMNS = [
	'id',
	'appid',
	'title',
	'updated',
	'size_bytes',
	'subscriptions',
	'favorites',
	'tags',
	'url',
];
export const itemDetails = new Map();

export function detailsRow(item) {
	const d = itemDetails.get(item.id);
	return {
		id: item.id,
		appid: d ? d.consumer_app_id : (item.appid ?? ''),
		title: d ? d.title : (item.title ?? ''),
		updated: d ? new Date(d.time_updated * 1000).toISOString() : '',
		size_bytes: d ? Number(d.file_size) : '',
		subscriptions: d ? d.subscriptions : '',
		favorites: d ? d.favorited : '',
		tags: d ? d.tags.map((tag) => tag.tag).join(',') : '',
		url: ITEM_URL_PREFIX + item.id,
	};
}

export async function fetchDetails(items, report) {
	const missing = items.filter((item) => !itemDetails.has(item.id));
	for (let start = 0; start < missing.length; start += DETAILS_BATCH) {
		const batch = missing.slice(start, start + DETAILS_BATCH);
		const body = new URLSearchParams({ itemcount: String(batch.length) });
		batch.forEach((item, index) => body.set(`publishedfileids[${index}]`, item.id));
		const response = await fetch(DETAILS_API_URL, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body,
		});
		if (!response.ok) throw new Error(`Steam Web API answered HTTP ${response.status}`);
		const { response: data } = await response.json();
		for (const item of batch) itemDetails.set(item.id, null);
		for (const d of data.publishedfiledetails) {
			if (d.result === 1) itemDetails.set(d.publishedfileid, d);
		}
		report(`Fetching Details ${Math.min(start + batch.length, missing.length)}/${missing.length}`);
	}
}
