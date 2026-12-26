// The side panel shows only icons: give each action there one of its own.
const ICON_PATHS = {
	filter: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>',
	settings:
		'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
	open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/>',
	review: '<rect x="3" y="5" width="12" height="14" rx="1"/><path d="M18 7v10M21 9v6"/>',
	eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
	compare: '<rect x="3" y="4" width="7" height="16" rx="1"/><rect x="14" y="4" width="7" height="16" rx="1"/>',
	compareAdd: '<rect x="3" y="4" width="7" height="16" rx="1"/><path d="M14 12h8M18 8v8"/>',
	grip: '<path d="M9 5v.01M15 5v.01M9 12v.01M15 12v.01M9 19v.01M15 19v.01" stroke-width="3"/>',
	note: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="m13 6 3 3"/>',
	notes: '<rect x="6" y="3" width="14" height="18" rx="1"/><path d="M3 7h5M3 12h5M3 17h5M12 8h5M12 12h5"/>',
	hide: '<path d="m3 3 18 18M10.5 10.5a3 3 0 0 0 4 4M6.2 6.2C3.6 8 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4M12 5c6.5 0 10 7 10 7s-.8 1.7-2.3 3.3"/>',
	resume: '<path d="m7 4 12 8-12 8z"/>',
	previous: '<path d="m15 5-7 7 7 7"/>',
	next: '<path d="m9 5 7 7-7 7"/>',
	finish: '<path d="m5 12 5 5 9-10"/>',
	stop: '<path d="m6 6 12 12M18 6 6 18"/>',
	reject: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
	unreject:
		'<circle cx="12" cy="12" r="7.5"/><path d="m6.7 6.7 10.6 10.6"/><path d="M22 2 2 22" stroke-width="2.6"/>',
	rejectedList: '<circle cx="8" cy="8" r="5"/><path d="m4.5 4.5 7 7M16 6h6M16 11h6M3 17h19M3 21h19"/>',
	later: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
	subscribe: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M9 8h6M12 5v6"/>',
	subscribed: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="m9 9 2 2 4-4"/>',
	subscribeAll: '<path d="M4 7h10v14l-5-3-5 3z"/><path d="M8 3h11v14M9 10v5M6.5 12.5h5"/>',
	subscriptions: '<path d="M4 3h8v12l-4-3-4 3z"/><path d="M16 5h5M16 10h5M4 20h17"/>',
	copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
	format: '<path d="M9 4H8a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h1M15 4h1a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-1"/>',
	mod: '<path d="M4 8h4a2.5 2.5 0 1 1 5 0h4v4a2.5 2.5 0 1 1 0 5v4H4z"/>',
	import: '<path d="M12 3v11m0 0-4-4m4 4 4-4M4 15v5h16v-5"/>',
	paste: '<path d="M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h6"/>',
	collection: '<path d="M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
	replace: '<path d="M3 8h17m0 0-4-4m4 4-4 4M21 17H4m0 0 4-4m-4 4 4 4"/>',
	report: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
	sort: '<path d="M8 5v14m0 0-4-4m4 4 4-4M16 19V5m0 0-4 4m4-4 4 4"/>',
	pages: '<rect x="7" y="5" width="13" height="16" rx="1"/><path d="M4 18V3h10M11 10h5M11 14h5"/>',
	backup: '<path d="M4 4h13l3 3v13H4z"/><path d="M8 4v5h8V4M7 20v-7h10v7"/>',
	rail: '<rect x="3" y="3" width="5" height="18" rx="1"/><path d="M12 6h9M12 12h9M12 18h9"/>',
	move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
	wide: '<rect x="2" y="5" width="20" height="14" rx="1"/><path d="M6 9h12M6 13h8"/>',
	collapse: '<path d="m6 9 6 6 6-6"/>',
	expand: '<path d="m6 15 6-6 6 6"/>',
};

export function icon(name) {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('aria-hidden', 'true');
	svg.classList.add('swh-icon');
	svg.innerHTML = ICON_PATHS[name];
	return svg;
}
