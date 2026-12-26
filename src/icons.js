const ICON_PATHS = {
	filter: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>',
	settings:
		'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
	open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/>',
	review: '<rect x="3" y="5" width="12" height="14" rx="1"/><path d="M18 7v10M21 9v6"/>',
	eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
	compare: '<rect x="3" y="4" width="7" height="16" rx="1"/><rect x="14" y="4" width="7" height="16" rx="1"/>',
	grip: '<path d="M9 5v.01M15 5v.01M9 12v.01M15 12v.01M9 19v.01M15 19v.01" stroke-width="3"/>',
	note: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="m13 6 3 3"/>',
	hide: '<path d="m3 3 18 18M10.5 10.5a3 3 0 0 0 4 4M6.2 6.2C3.6 8 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4M12 5c6.5 0 10 7 10 7s-.8 1.7-2.3 3.3"/>',
	resume: '<path d="m7 4 12 8-12 8z"/>',
	previous: '<path d="m15 5-7 7 7 7"/>',
	next: '<path d="m9 5 7 7-7 7"/>',
	finish: '<path d="m5 12 5 5 9-10"/>',
	stop: '<path d="m6 6 12 12M18 6 6 18"/>',
	reject: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
	unreject:
		'<circle cx="12" cy="12" r="7.5"/><path d="m6.7 6.7 10.6 10.6"/><path d="M22 2 2 22" stroke-width="2.6"/>',
	later: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
	subscribe: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M9 8h6M12 5v6"/>',
	subscribed: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="m9 9 2 2 4-4"/>',
	copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
	sort: '<path d="M8 5v14m0 0-4-4m4 4 4-4M16 19V5m0 0-4 4m4-4 4 4"/>',
	pages: '<rect x="7" y="5" width="13" height="16" rx="1"/><path d="M4 18V3h10M11 10h5M11 14h5"/>',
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
