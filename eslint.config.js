export default [
	{
		files: ['**/*.user.js'],
		languageOptions: {
			ecmaVersion: 'latest',
			sourceType: 'script',
			globals: {
				window: 'readonly',
				document: 'readonly',
				console: 'readonly',
				location: 'readonly',
				MutationObserver: 'readonly',
				requestAnimationFrame: 'readonly',
				getComputedStyle: 'readonly',
				navigator: 'readonly',
				setTimeout: 'readonly',
				clearTimeout: 'readonly',
				URL: 'readonly',
				Option: 'readonly',
				URLSearchParams: 'readonly',
				GM_getValue: 'readonly',
				GM_setValue: 'readonly',
			},
		},
		rules: {
			'no-undef': 'error',
			'no-unused-vars': 'warn',
			'no-unreachable': 'error',
			'no-dupe-keys': 'error',
			'no-redeclare': 'error',
			'no-constant-condition': 'error',
		},
	},
];
