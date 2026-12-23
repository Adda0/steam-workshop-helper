function webUrl(value) {
	try {
		const url = new URL(value.trim().split(/\s/)[0]);
		return /^https?:$/.test(url.protocol) ? url.href : null;
	} catch {
		return null;
	}
}

// The class keeps findCards() from taking links in a description for items.
export function bbLink(url) {
	const href = webUrl(url);
	if (!href) return document.createElement('span');
	const link = document.createElement('a');
	link.className = 'bb_link';
	link.href = href;
	link.target = '_blank';
	link.rel = 'noopener noreferrer';
	return link;
}

// Tags whose content is not BBCode.
const BB_RAW = {
	noparse: (text) => text,
	code: (text) => {
		const code = document.createElement('pre');
		code.textContent = text;
		return code;
	},
	img: (text) => {
		const src = webUrl(text);
		if (!src) return '';
		const image = document.createElement('img');
		image.loading = 'lazy';
		image.alt = '';
		image.src = src;
		return image;
	},
	previewyoutube: (text, value = '') => {
		const link = bbLink(`https://www.youtube.com/watch?v=${encodeURIComponent(value.split(';')[0])}`);
		link.textContent = 'YouTube video';
		return link;
	},
};
const BB_ELEMENTS = {
	h1: 'h3',
	h2: 'h4',
	h3: 'h5',
	b: 'b',
	i: 'i',
	u: 'u',
	strike: 's',
	spoiler: 'span',
	quote: 'blockquote',
	list: 'ul',
	olist: 'ol',
	'*': 'li',
	table: 'table',
	tr: 'tr',
	th: 'th',
	td: 'td',
	hr: 'hr',
	url: 'a',
};
const BB_INLINE = new Set(['b', 'i', 'u', 'strike', 'spoiler', 'url', 'noparse', 'img', 'previewyoutube']);

// Builds nodes rather than HTML, so a description cannot inject markup.
// Unknown tags stay as text: authors write things like "[Hotfix]".
export function renderBBCode(bbcode) {
	const source = bbcode.replaceAll('\r', '');
	const root = document.createElement('div');
	const open = [{ tag: '', element: root }];
	const add = (node) => open.at(-1).element.append(node);
	let from = 0;
	// Blocks break the line themselves; a newline next to one is not another.
	let afterBlock = false;
	const addText = (end) => {
		const text = source.slice(from, end);
		if (!text) return;
		add(afterBlock ? text.replace(/^\n/, '') : text);
		afterBlock = false;
	};
	const tagRe = /\[(\/?)([a-z0-9]+|\*)(?:=([^\]]*)|\s+\w+=[^\]]*)?\]/gi;
	for (let match; (match = tagRe.exec(source));) {
		const [, slash, name, value] = match;
		const tag = name.toLowerCase();
		const raw = Object.hasOwn(BB_RAW, tag);
		if (!raw && !Object.hasOwn(BB_ELEMENTS, tag)) continue;
		addText(match.index);
		from = tagRe.lastIndex;
		afterBlock = !BB_INLINE.has(tag);
		if (slash) {
			const depth = open.findLastIndex((entry) => entry.tag === tag);
			if (depth > 0) open.length = depth;
			continue;
		}
		if (raw) {
			const close = new RegExp(`\\[/${tag}\\]`, 'gi');
			close.lastIndex = from;
			const end = close.exec(source)?.index ?? source.length;
			add(BB_RAW[tag](source.slice(from, end), value));
			from = tagRe.lastIndex = close.lastIndex || source.length;
			continue;
		}
		if (tag === '*') {
			// Starting an item ends the one before it.
			const list = open.findLastIndex((entry) => entry.tag === 'list' || entry.tag === 'olist');
			if (list < 0) {
				add('• ');
				afterBlock = false;
				continue;
			}
			open.length = list + 1;
		}
		const element =
			tag === 'url'
				? bbLink(value ?? source.slice(from).split('[', 1)[0])
				: document.createElement(BB_ELEMENTS[tag]);
		if (tag === 'spoiler') element.className = 'swh-spoiler';
		add(element);
		if (tag !== 'hr') open.push({ tag, element });
	}
	addText(source.length);
	return root;
}
