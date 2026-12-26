import { icon } from './icons.js';

export function downloadJson(name, data) {
	const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Resolves to the parsed file, or null when cancelled or unreadable.
export function pickJsonFile() {
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.json,application/json';
		input.addEventListener('change', async () => {
			try {
				resolve(JSON.parse(await input.files[0].text()));
			} catch {
				resolve(null);
			}
		});
		input.click();
	});
}

export function makeDialogButton(name, text, onClick) {
	const control = document.createElement('button');
	control.type = 'button';
	if (name) control.id = `hide-subscribed-${name}`;
	control.className = 'swh-review-button';
	control.textContent = text;
	control.addEventListener('click', onClick);
	return control;
}

// For an item page: its icon in the side panel, its text in the other layouts.
export function makeItemButton(name, iconName, text, onClick) {
	const control = makeDialogButton(name, '', onClick);
	control.classList.add('swh-item-button');
	const label = document.createElement('span');
	label.textContent = text;
	control.append(icon(iconName), label);
	setControlLabel(control, text);
	return control;
}

export function makeDialog(name, heading, closeLabel) {
	const dialog = document.createElement('dialog');
	dialog.id = `hide-subscribed-${name}`;
	dialog.className = 'swh-dialog';
	// Keeps the panel's own tooltip from showing over the dialog.
	dialog.title = '';
	// A native dialog retargets backdrop clicks to itself; padding is still inside.
	dialog.addEventListener('click', (event) => {
		if (event.target !== dialog) return;
		const { left, right, top, bottom } = dialog.getBoundingClientRect();
		if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
			dialog.close();
	});
	const title = document.createElement('strong');
	title.id = `${dialog.id}-title`;
	title.className = 'swh-dialog-title';
	title.textContent = heading;
	dialog.setAttribute('aria-labelledby', title.id);
	const close = makeDialogButton(`${name}-close`, '', () => dialog.close());
	close.append(icon('stop'));
	setControlLabel(close, closeLabel);
	const row = document.createElement('div');
	row.className = 'swh-dialog-row';
	row.append(title, close);
	dialog.append(row);
	return { dialog, title };
}

// Called on every filter pass: writing only changes keeps it cheap.
export function setControlLabel(control, text) {
	if (control.title === text) return;
	control.title = text;
	control.setAttribute('aria-label', text);
}

export function setText(element, text) {
	if (element.textContent !== text) element.textContent = text;
}

export function setControlDisabled(control, disabled) {
	if (control.disabled !== disabled) control.disabled = disabled;
}

export function setTitle(element, title) {
	if (element.title !== title) element.title = title;
}
