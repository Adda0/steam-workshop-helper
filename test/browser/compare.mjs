// Compares two bundles over all scenarios (or those named), for refactors that
// must not change behaviour: node test/browser/compare.mjs old.js new.js [name...]
// It snapshots the page, its storage, requests and clipboard after every step.
import { runScenario, startBrowser } from './browser.mjs';
import { scenarios } from './scenarios.mjs';

const [oldBundle, newBundle, ...names] = process.argv.slice(2);
const chosen = scenarios.filter(([name]) => names.length === 0 || names.includes(name));

// Attribute order is not a difference.
const sortAttributes = (html) =>
	html.replace(
		/<([\w-]+)((?: [\w:-]+="[^"]*")+)>/g,
		(_, tag, attributes) =>
			`<${tag} ${attributes
				.match(/[\w:-]+="[^"]*"/g)
				.sort()
				.join(' ')}>`,
	);

const browser = await startBrowser();
const record = (bundle) => Promise.all(chosen.map((scenario) => runScenario(browser, scenario, { bundle })));
const before = await record(oldBundle);
const after = await record(newBundle);
await browser.close();

let steps = 0;
let differing = 0;
chosen.forEach(([name], scenario) => {
	before[scenario].snapshots.forEach(([label, old], index) => {
		steps++;
		const [, now] = after[scenario].snapshots[index];
		let same = true;
		for (const key of Object.keys(old)) {
			const [a, b] = [old[key], now[key]].map((v) => (key === 'html' ? sortAttributes(v) : JSON.stringify(v)));
			if (a === b) continue;
			let at = 0;
			while (a[at] === b[at]) at++;
			if (same && differing < 5) console.log(`${name}[${index}] ${label}`);
			if (differing < 5)
				console.log(
					`  ${key}\n   - ${a.slice(Math.max(0, at - 80), at + 120)}\n   + ${b.slice(Math.max(0, at - 80), at + 120)}`,
				);
			same = false;
		}
		if (!same) differing++;
	});
	for (const problem of after[scenario].problems) console.log(`${name} / ${problem}`);
});
console.log(`${steps} steps compared, ${differing} differ`);
process.exitCode = differing > 0 ? 1 : 0;
