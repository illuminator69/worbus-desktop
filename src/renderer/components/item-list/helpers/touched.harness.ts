import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * I-085 fix M7:  node --test src/renderer/components/item-list/helpers/touched.harness.ts
 *
 * Behavioural: a pointerdown from a mouse never sets `data-touched`; a finger or a pen does. The document is a
 * stand-in that records the listener `touched.ts` installs.
 */

const all: FakeElement[] = [];

class FakeElement {
    attrs = new Map<string, string>();
    id = 'r';
    row?: FakeElement;
    scope?: FakeElement;
    constructor(scope?: FakeElement, row?: FakeElement) {
        this.scope = scope;
        this.row = row;
        all.push(this);
    }
    closest(selector: string): FakeElement | null {
        if (selector === '[data-touch-scope]') return this.scope ?? null;
        if (selector === '[data-row-index]') return this.row ?? null;
        return null;
    }
    contains(other: FakeElement) {
        return other === this || other.scope === this;
    }
    getAttribute(name: string) {
        if (name === 'data-touch-scope') return 'scope-' + this.id;
        if (name === 'data-row-index') return 'row-' + this.id;
        return null;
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
        querySelectorAll: (selector: string) =>
            selector === '[data-touched]'
                ? all.filter((el) => el.hasAttribute('data-touched'))
                : [],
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
});

test('a_mouse_press_outside_the_owner_clears_it_and_never_sets_one', () => {
    const scope = new FakeElement();
    press('touch', scope);
    assert.equal(scope.hasAttribute('data-touched'), true);
    // a mouse press inside the owner leaves it
    press('mouse', scope);
    assert.equal(scope.hasAttribute('data-touched'), true);
    // a mouse press elsewhere ends it, and sets nothing
    const other = new FakeElement();
    other.id = 'other';
    press('mouse', other);
    assert.equal(scope.hasAttribute('data-touched'), false);
    assert.equal(other.hasAttribute('data-touched'), false);
    assert.equal(touched.getTouchedKey(), null);
});

test('a_row_inside_a_scope_is_the_owner_and_a_touch_beside_the_row_is_the_scopes', () => {
    const scope = new FakeElement();
    const row = new FakeElement();
    row.id = 'q1';
    const inRow = new FakeElement(scope, row);
    // the row lies inside the scope
    scope.contains = (other: FakeElement) => other === row || other === scope;
    handlers.pointerdown({ pointerType: 'touch', target: inRow });
    assert.equal(touched.getTouchedKey(), 'row-q1');
    assert.equal(scope.hasAttribute('data-touched'), false);
    handlers.pointerdown({ pointerType: 'touch', target: new FakeElement(scope) });
    assert.equal(touched.getTouchedKey(), 'scope-r');
    assert.equal(scope.hasAttribute('data-touched'), true);
});

// Owner's walk 2026-12-17: a card shows its overlay on a touch, and the press that showed it opens the card,
// not the control that appeared under the finger. The card asks which press made it the owner.
test('the_press_that_makes_the_owner_is_known_a_second_press_on_it_is_not', () => {
    const card = new FakeElement();
    card.id = 'card';
    const first = { pointerType: 'touch', target: new FakeElement(card) };
    handlers.pointerdown(first);
    assert.equal(touched.isOwnerMadeBy(first as unknown as Event), true);
    const second = { pointerType: 'touch', target: new FakeElement(card) };
    handlers.pointerdown(second);
    assert.equal(touched.isOwnerMadeBy(second as unknown as Event), false);
    assert.equal(touched.isOwnerMadeBy(first as unknown as Event), false);
});
