import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMultiplayerReports, parseVersionReports } from '../src/rimworld-evidence.js';

const workshop = (name, id) => `[${name}](https://steamcommunity.com/sharedfiles/filedetails/?id=${id})`;

const worksTable = `| Mod | Tested | Mod version | RimWorld tested | Multiplayer tested |
| --- | --- | --- | --- | --- |`;
const issuesTable = `| Mod | Status | Tested | Mod version | Known issue |
| --- | --- | --- | --- | --- |`;

test('collects distinct version headings for the exact linked Workshop ID', () => {
	const reports = parseVersionReports(
		`# Currently covered mods
- ${workshop('Unsectioned', '100')}
## 1.7
- ${workshop('[CM] Ideology DLC Texture Upscale', '2603637629')}
- ${workshop('Unofficial 1.2+ port', '9007199254740993')}
- [Bad link](https://example.test/sharedfiles/filedetails/?id=101)
- [Not an ID](https://steamcommunity.com/sharedfiles/filedetails/?id=102abc)
## 1.6
- ${workshop('[CM] Ideology DLC Texture Upscale', '2603637629')}
- ${workshop('[CM] Ideology DLC Texture Upscale', '103')}
- ${workshop('[CM] Ideology DLC Texture Upscale', '2603637629')}
## 1.5 (untested)
- ${workshop('Not a heading for an exact game version', '104')}
## 1.4.0
- ${workshop('Build number is not a game-version heading', '105')}`.replaceAll('\n', '\r\n'),
	);
	assert.deepEqual(
		[...reports],
		[
			['2603637629', ['1.7', '1.6']],
			['9007199254740993', ['1.7']],
			['103', ['1.6']],
		],
	);
});

test('keeps test date, build and mod version when present and does not invent missing details', () => {
	const reports = parseMultiplayerReports(`# RimWorld Multiplayer Mod Compatibility
## Works in testing
${worksTable}
| ${workshop('&#91;NL&#93; Custom Portraits', '1569605867')} | Dec&nbsp;3,&nbsp;2026 | — | 1.7.5028 rev893 | 0.54 |
| ${workshop('Toggleable Overlays', '3261316725')} | — | — | — | — |
| ${workshop('Only mod version known', '201')} | | 2.5.0 |`);
	assert.deepEqual(
		[...reports],
		[
			[
				'1569605867',
				{
					status: 'Works in testing',
					context: 'Tested Dec 3, 2026 · RimWorld 1.7.5028 rev893 · Multiplayer 0.54',
				},
			],
			['3261316725', { status: 'Works in testing', context: '' }],
			['201', { status: 'Works in testing', context: 'Mod version 2.5.0' }],
		],
	);
});

test('preserves known-issue statuses, issue text and linked add-on names as display text', () => {
	const reports = parseMultiplayerReports(String.raw`## Mods with known issues
${issuesTable}
| ${workshop('Hospitality (Continued)', '3509486825')} | Partial | Dec&nbsp;2,&nbsp;2026 | — | Guest tab toggles need the [Hospitality add-on](mods/HospitalityMultiplayer). |
| ${workshop('Names \\| with pipes', '301')} | Broken | Nov&nbsp;17,&nbsp;2026 | 2.0 | A \| B<br>C &#124; D. |
| ${workshop('&#91;LTS&#93;Systems', '2812826451')} | Broken upstream | Dec&nbsp;1,&nbsp;2026 | — | Ships a RimWorld 1.5 file that crashes on RimWorld 1.7. |
| ${workshop('Only a status recorded', '302')} | Partial |
| ${workshop('Unknown status', '303')} | Untested | — | — | — |
| ${workshop('Missing status', '304')} | — | Dec&nbsp;3,&nbsp;2026 | 2.0 | — |
| Unlinked mod with [reference](https://steamcommunity.com/sharedfiles/filedetails/?id=305) | Partial | — | — | — |
| Unlinked mod | Partial | — | — | See ${workshop('another mod', '306')}. |`);
	assert.deepEqual(
		[...reports],
		[
			[
				'3509486825',
				{ status: 'Partial', context: 'Tested Dec 2, 2026 · Guest tab toggles need the Hospitality add-on.' },
			],
			['301', { status: 'Broken', context: 'Tested Nov 17, 2026 · Mod version 2.0 · A | B C | D.' }],
			[
				'2812826451',
				{
					status: 'Broken upstream',
					context: 'Tested Dec 1, 2026 · Ships a RimWorld 1.5 file that crashes on RimWorld 1.7.',
				},
			],
			['302', { status: 'Partial', context: '' }],
		],
	);
});

test('distinguishes Community-clean links from tested, provisional and unmatched entries', () => {
	const reports = parseMultiplayerReports(`# RimWorld Multiplayer Mod Compatibility
## Works in testing
| Mod | Result | What players may see | Tested |
| --- | --- | --- | --- |
| ${workshop('Wrong table', '401')} | Provisional: no problem found | — | Dec&nbsp;11,&nbsp;2026 |

## Provisional results from the December 10-11 test push
| Mod | Result | What players may see | Tested |
| --- | --- | --- | --- |
| ${workshop('sbz Fridge', '3486264784')} | Provisional: no problem found | Late joiner, rejoin and save untested. | Dec&nbsp;11,&nbsp;2026 |
| ${workshop('Also in Community-clean', '3723643637')} | Provisional: no problem found | — | Dec&nbsp;11,&nbsp;2026 |

## Community-clean
<details>
<summary>Show all community-clean mods</summary>

- ${workshop('"Guillotine" Heavy Anti-Tank Rifle', '3723643637')}
- \`46hhhh.killerbot.gtekv2arsenal.zh\`
- [Source only](https://github.com/example/project)

</details>

## More information
- ${workshop('Outside the Community-clean section', '402')}`);
	assert.deepEqual(
		[...reports],
		[
			[
				'3723643637',
				{
					status: 'Community-clean',
					context: 'Ran cleanly in repeated multiplayer sessions; full compatibility testing still pending.',
				},
			],
		],
	);
});
