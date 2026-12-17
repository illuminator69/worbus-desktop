import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * I-085 fix M7:  node --test src/renderer/components/item-list/helpers/touched.harness.ts
 *
 * Behavioural: a pointerdown from a mouse never sets `data-touched`; a finger or a pen does. The document is a
 * stand-in that records the listener `touched.ts` installs.
 */

class FakeElement {
    attrs = new Map<string, string>();
    scope?: FakeElement;
    constructor(scope?: FakeElement) {
        this.scope = scope;
    }
    closest(selector: string) {
        return selector === '[data-touch-scope]' ? (this.scope ?? null) : null;
    }
    getAttribute(name: string) {
        return name === 'data-touch-scope' ? 'scope' : null;
    }
    hasAttribute(name: string) {
        return this.attrs.has(name);
    }
    removeAttribute(name: string) {
        this.attrs.delete(name);
    }
    setAttribute(name: string, value: string) {
        this.attrs.set(name, value);
    }
}

const handlers: Record<string, (event: unknown) => void> = {};
Object.assign(globalThis, {
    document: {
        addEventListener: (type: string, fn: (event: unknown) => void) => {
            handlers[type] = fn;
        },
        querySelectorAll: () => [],
    },
    Element: FakeElement,
    requestAnimationFrame: () => 0,
});

const touched = await import('./touched.ts');

const press = (pointerType: string, scope: FakeElement) =>
    handlers.pointerdown({ pointerType, target: new FakeElement(scope) });

test('a_mouse_pointerdown_never_sets_data_touched', () => {
    const scope = new FakeElement();
    press('mouse', scope);
    assert.equal(scope.hasAttribute('data-touched'), false);
    assert.equal(touched.getTouchedKey(), null);
    press('', scope);
    assert.equal(scope.hasAttribute('data-touched'), false);
});

test('a_finger_or_a_pen_pointerdown_sets_it_and_the_next_press_moves_it', () => {
    const first = new FakeElement();
    press('touch', first);
    assert.equal(first.hasAttribute('data-touched'), true);
    const second = new FakeElement();
    press('pen', second);
    assert.equal(second.hasAttribute('data-touched'), true);
    // a mouse press leaves the finger's reveal where it was
    press('mouse', new FakeElement());
    assert.equal(second.hasAttribute('data-touched'), true);
});
