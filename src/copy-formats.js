import { DETAILS_COLUMNS, detailsRow } from './details.js';
import { ITEM_URL_PREFIX } from './steam.js';

const lines = (strings) => strings.map((s) => s + '\n').join('');
// Tab-separated, so a paste into a spreadsheet splits into columns.
const titled = (value, item, withTitles) => (withTitles && item.title ? `${value}\t${item.title}` : value);
// `noun` names what the copy button copies; `titles` marks the one-per-line
// formats that can carry a title. steamcmd lines need the item's app ID;
// items whose app is unknown are left out (copyListedItems says so).
export const COPY_FORMATS = {
	ids: {
		label: 'IDs',
		noun: 'IDs',
		titles: true,
		text: (items, withTitles) => lines(items.map((item) => titled(item.id, item, withTitles))),
	},
	idsComma: { label: 'IDs, comma', noun: 'IDs', text: (items) => items.map((item) => item.id).join(',') },
	idsSemicolon: {
		label: 'IDs, semicolon',
		noun: 'IDs',
		text: (items) => items.map((item) => item.id).join(';'),
	},
	urls: {
		label: 'URLs',
		noun: 'URLs',
		titles: true,
		text: (items, withTitles) => lines(items.map((item) => titled(ITEM_URL_PREFIX + item.id, item, withTitles))),
	},
	steamcmd: {
		label: 'steamcmd',
		noun: 'Commands',
		skips: (item) => !item.appid,
		text: (items) =>
			lines(items.filter((item) => item.appid).map((item) => `workshop_download_item ${item.appid} ${item.id}`)),
	},
	csv: {
		label: 'CSV (details)',
		noun: 'CSV Rows',
		details: true,
		text: (items) =>
			lines([
				DETAILS_COLUMNS.join(','),
				...items.map((item) => {
					const row = detailsRow(item);
					return DETAILS_COLUMNS.map((column) => `"${String(row[column]).replaceAll('"', '""')}"`).join(',');
				}),
			]),
	},
	json: {
		label: 'JSON (details)',
		noun: 'JSON Items',
		details: true,
		text: (items) => JSON.stringify(items.map(detailsRow), null, 2) + '\n',
	},
};
