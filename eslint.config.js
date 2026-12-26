// Scratch trees under .workspaces/ and .tmp/ are ignored user-wide; eslint
// does not read the global git ignore, so they are excluded here.
const ignores = { ignores: ['.workspaces/**', '.tmp/**'] };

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
	AbortController: 'readonly',
	Blob: 'readonly',
	TextEncoder: 'readonly',
	btoa: 'readonly',
	crypto: 'readonly',
	fetch: 'readonly',
	Response: 'readonly',
	caches: 'readonly',
	GM_addValueChangeListener: 'readonly',
	GM_getValue: 'readonly',
	GM_setValue: 'readonly',
	GM_xmlhttpRequest: 'readonly',
};
export default [
	ignores,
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
		files: ['build.mjs', 'test/**/*.js', 'test/**/*.mjs'],
		languageOptions: {
			ecmaVersion: 'latest',
			sourceType: 'module',
			globals: { URL: 'readonly', structuredClone: 'readonly' },
		},
		rules,
	},
	{
		files: ['test/browser/**'],
		languageOptions: {
			globals: {
				Buffer: 'readonly',
				console: 'readonly',
				process: 'readonly',
				setTimeout: 'readonly',
				URLSearchParams: 'readonly',
				WebSocket: 'readonly',
			},
		},
	},
];
