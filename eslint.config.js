const rules = {
	'no-undef': 'error',
	'no-unused-vars': 'warn',
	'no-unreachable': 'error',
	'no-dupe-keys': 'error',
	'no-redeclare': 'error',
	'no-constant-condition': 'error',
};

const browserGlobals = {
	window: 'readonly',
	document: 'readonly',
	console: 'readonly',
	location: 'readonly',
	MutationObserver: 'readonly',
	ResizeObserver: 'readonly',
	IntersectionObserver: 'readonly',
	requestAnimationFrame: 'readonly',
	getComputedStyle: 'readonly',
	navigator: 'readonly',
	setTimeout: 'readonly',
	clearTimeout: 'readonly',
	DOMParser: 'readonly',
	URL: 'readonly',
	Option: 'readonly',
	URLSearchParams: 'readonly',
	Blob: 'readonly',
	fetch: 'readonly',
	GM_getValue: 'readonly',
	GM_setValue: 'readonly',
};

export default [
	{
		files: ['**/*.user.js'],
		languageOptions: {
			ecmaVersion: 'latest',
			sourceType: 'script',
			globals: browserGlobals,
		},
		rules,
	},
	{
		files: ['src/**/*.js'],
		languageOptions: {
			ecmaVersion: 'latest',
			sourceType: 'module',
			globals: browserGlobals,
		},
		rules,
	},
	{
		files: ['build.mjs', 'test/**/*.js'],
		languageOptions: {
			ecmaVersion: 'latest',
			sourceType: 'module',
			globals: { URL: 'readonly', structuredClone: 'readonly' },
		},
		rules,
	},
];
