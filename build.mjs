import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

const metadata = readFileSync(new URL('./src/userscript-meta.txt', import.meta.url), 'utf8');
const entry = fileURLToPath(new URL('./src/main.js', import.meta.url));
const output = fileURLToPath(new URL('./steam-workshop-helper.user.js', import.meta.url));

execFileSync(
	'esbuild',
	[
		entry,
		'--bundle',
		'--format=iife',
		'--target=es2022',
		'--charset=utf8',
		`--banner:js=${metadata}`,
		`--outfile=${output}`,
	],
	{ stdio: 'inherit' },
);
