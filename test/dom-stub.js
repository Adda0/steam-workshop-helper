// Minimal browser-DOM test double: the modules own parsing/rendering logic,
// while this supplies only the DOM objects they manipulate.
export class FakeElement {
	constructor(tagName) {
		this.tagName = tagName.toUpperCase();
		this.children = [];
		this.ownText = '';
	}

	append(...nodes) {
		this.children.push(...nodes);
	}

	set textContent(value) {
		this.ownText = String(value);
		this.children = [];
	}

	get textContent() {
		return (
			this.ownText + this.children.map((node) => (typeof node === 'string' ? node : node.textContent)).join('')
		);
	}
}

export function useFakeDocument() {
	const previous = globalThis.document;
	globalThis.document = { createElement: (tagName) => new FakeElement(tagName) };
	return () => {
		if (previous === undefined) delete globalThis.document;
		else globalThis.document = previous;
	};
}
