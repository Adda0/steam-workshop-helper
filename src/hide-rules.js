import { itemDetails } from './details.js';
import { makeDialog, makeDialogButton } from './dom.js';
import { hooks } from './hooks.js';

// Permanent hiding rules: title keywords need no data, description
// keywords and authors come from the Web API details.
const HIDE_RULES_KEY = 'hideRules';
export let hideRules = GM_getValue(HIDE_RULES_KEY, []);
let hideRulesDialog = null;
let hideRulesList = null;

export function matchesHideRule(item) {
	if (hideRules.length === 0) return false;
	const d = itemDetails.get(item.id);
	const title = (d?.title || item.title || '').toLowerCase();
	return hideRules.some((rule) => {
		if (rule.type === 'keyword') return title.includes(rule.value);
		if (!d) return false;
		if (rule.type === 'description') return (d.description || '').toLowerCase().includes(rule.value);
		if (rule.type === 'author') return String(d.creator) === rule.value;
		return false;
	});
}

export function addHideRule(rule) {
	if (hideRules.some((other) => other.type === rule.type && other.value === rule.value)) return;
	hideRules = [...hideRules, rule];
	GM_setValue(HIDE_RULES_KEY, hideRules);
	hooks.applyFilter();
	if (hideRulesDialog?.open) renderHideRules();
}

function removeHideRule(index) {
	hideRules = hideRules.filter((_, other) => other !== index);
	GM_setValue(HIDE_RULES_KEY, hideRules);
	hooks.applyFilter();
	renderHideRules();
}

function renderHideRules() {
	const rows = hideRules.map((rule, index) => {
		const row = document.createElement('div');
		row.className = 'swh-list-row';
		const text = document.createElement('span');
		text.textContent = rule.label;
		row.append(
			text,
			makeDialogButton('', 'Remove', () => removeHideRule(index)),
		);
		return row;
	});
	hideRulesList.replaceChildren(...rows);
	if (rows.length === 0) hideRulesList.textContent = 'No rules. Add one above, or use Hide Author in a preview.';
}

export function openHideRules() {
	renderHideRules();
	hideRulesDialog.showModal();
}

export function createHideRulesDialog() {
	hideRulesDialog = makeDialog('hide-rules-list', 'Hide Rules', 'Close the rules').dialog;
	const ruleValue = document.createElement('input');
	ruleValue.id = 'hide-subscribed-rule-value';
	ruleValue.className = 'swh-note-input';
	ruleValue.placeholder = 'keyword, or the author’s Steam ID';
	const ruleType = document.createElement('select');
	ruleType.id = 'hide-subscribed-rule-type';
	for (const [value, label] of [
		['keyword', 'Title keyword'],
		['description', 'Description keyword'],
		['author', 'Author Steam ID'],
	])
		ruleType.add(new Option(label, value));
	const ruleAdd = makeDialogButton('rule-add', 'Add Rule', () => {
		const value = ruleValue.value.trim();
		if (!value) return;
		const label = `${ruleType.selectedOptions[0].textContent}: ${value}`;
		addHideRule({
			type: ruleType.value,
			value: ruleType.value === 'author' ? value : value.toLowerCase(),
			label,
		});
		ruleValue.value = '';
	});
	const ruleForm = document.createElement('div');
	ruleForm.className = 'swh-dialog-row';
	ruleForm.append(ruleValue, ruleType, ruleAdd);
	hideRulesList = document.createElement('div');
	hideRulesList.className = 'swh-dialog-body';
	hideRulesDialog.append(ruleForm, hideRulesList);
	return hideRulesDialog;
}
