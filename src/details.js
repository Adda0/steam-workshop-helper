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
// The few fields the subscriptions need. Whole details, descriptions included,
// take tens of megabytes for thousands of items.
export const itemSummaries = new Map();
// Items Steam says do not exist (removed or hidden). Others without details
// just got no usable answer, and are asked for again.
export const goneIds = new Set();
const RESULT_OK = 1;
const RESULT_NOT_FOUND = 9;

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

export function fetchDetails(items, report) {
	return fetchInto(itemDetails, (details) => details, items, report);
}

export function fetchSummaries(items, report) {
	const summary = ({ title, consumer_app_id, time_updated }) => ({ title, consumer_app_id, time_updated });
	return fetchInto(itemSummaries, summary, items, report);
}

async function fetchInto(cache, keep, items, report) {
	const missing = items.filter(({ id }) => {
		const known = cache.get(id);
		return known === undefined || (known === null && !goneIds.has(id));
	});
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
		const published = (await response.json()).response?.publishedfiledetails;
		if (!Array.isArray(published)) throw new Error('Steam Web API answered without details');
		for (const item of batch) cache.set(item.id, null);
		for (const d of published) {
			if (d.result === RESULT_OK) cache.set(d.publishedfileid, keep(d));
			else if (d.result === RESULT_NOT_FOUND) goneIds.add(d.publishedfileid);
		}
		report(`Fetching Details ${Math.min(start + batch.length, missing.length)}/${missing.length}`);
	}
}
