import assert from 'node:assert/strict';
import test from 'node:test';

import { createPageBoxes, escapePressed, pageBoxKey } from './page-boxes.ts';

/**
 * Which in-page box is open, for which album or artist.
 *
 *     node --test src/renderer/features/page-box/page-boxes.harness.ts
 */

const A1 = pageBoxKey('albumMatch', 'a1');
const A2 = pageBoxKey('albumMatch', 'a2');

const opener = (isConnected = true) => {
    const seen = { focused: 0 };
    return { button: { focus: () => void (seen.focused += 1), isConnected }, seen };
};

test('a_box_opens_for_its_own_key_only', () => {
    const boxes = createPageBoxes();
    assert.equal(boxes.isOpen(A1), false);
    boxes.open(A1);
    assert.equal(boxes.isOpen(A1), true);
    assert.equal(boxes.isOpen(A2), false);
    // The same id under another kind is another box.
    assert.equal(boxes.isOpen(pageBoxKey('getArtist', 'a1')), false);
});

test('an_ask_is_taken_once_and_asked_again_on_a_second_open', () => {
    const boxes = createPageBoxes();
    assert.equal(boxes.takeAsk(A1), null);
    boxes.open(A1);
    const first = boxes.askCount(A1);
    assert.equal(boxes.takeAsk(A1), 'focus');
    assert.equal(boxes.takeAsk(A1), null);
    // Already open: asked again all the same, so it scrolls into view and takes focus again.
    boxes.open(A1);
    assert.notEqual(boxes.askCount(A1), first);
    assert.equal(boxes.takeAsk(A1), 'focus');
    assert.equal(boxes.takeAsk(A1), null);
    // Closed and opened: a new ask, never the count it had before.
    const second = boxes.askCount(A1);
    boxes.close(A1);
    assert.equal(boxes.takeAsk(A1), null);
    boxes.open(A1);
    assert.notEqual(boxes.askCount(A1), second);
});

test('a_moved_box_is_open_under_the_new_key_and_scrolls_without_taking_focus', () => {
    const boxes = createPageBoxes();
    boxes.open(A1);
    assert.equal(boxes.takeAsk(A1), 'focus');
    const before = boxes.askCount(A1);
    boxes.move(A1, A2);
    assert.equal(boxes.isOpen(A1), false);
    assert.equal(boxes.isOpen(A2), true);
    assert.notEqual(boxes.askCount(A2), before);
    assert.equal(boxes.takeAsk(A1), null);
    assert.equal(boxes.takeAsk(A2), 'scroll');
    assert.equal(boxes.takeAsk(A2), null);
});

test('a_box_with_two_views_shows_the_one_asked_for_last_and_keeps_it_when_moved', () => {
    const boxes = createPageBoxes();
    assert.equal(boxes.viewOf(A1), '');
    boxes.open(A1, null, 'match');
    boxes.open(A1, null, 'cover');
    assert.equal(boxes.viewOf(A1), 'cover');
    boxes.move(A1, A2);
    assert.equal(boxes.viewOf(A1), '');
    assert.equal(boxes.viewOf(A2), 'cover');
    boxes.close(A2);
    assert.equal(boxes.viewOf(A2), '');
});

test('moving_a_closed_box_opens_nothing', () => {
    const boxes = createPageBoxes();
    boxes.move(A1, A2);
    assert.equal(boxes.isOpen(A1), false);
    assert.equal(boxes.isOpen(A2), false);
});

test('closing_gives_focus_back_to_an_opener_still_on_the_page', () => {
    const boxes = createPageBoxes();
    const here = opener();
    boxes.open(A1, here.button);
    boxes.close(A1);
    assert.equal(here.seen.focused, 1);
    // Closed already: nothing more.
    boxes.close(A1);
    assert.equal(here.seen.focused, 1);

    const gone = opener(false);
    boxes.open(A1, gone.button);
    boxes.close(A1);
    assert.equal(gone.seen.focused, 0);

    // Closed by something other than the user's own close: focus stays where it is.
    const other = opener();
    boxes.open(A1, other.button);
    boxes.close(A1, false);
    assert.equal(other.seen.focused, 0);
});

test('the_opener_travels_with_a_moved_box', () => {
    const boxes = createPageBoxes();
    const here = opener();
    boxes.open(A1, here.button);
    boxes.move(A1, A2);
    assert.equal(here.seen.focused, 0);
    boxes.close(A2);
    assert.equal(here.seen.focused, 1);
});

test('a_listener_hears_each_change_until_it_leaves', () => {
    const boxes = createPageBoxes();
    let heard = 0;
    const leave = boxes.subscribe(() => void (heard += 1));
    boxes.open(A1);
    assert.equal(heard, 1);
    boxes.open(A1);
    assert.equal(heard, 2);
    boxes.move(A1, A2);
    assert.equal(heard, 3);
    boxes.close(A2);
    assert.equal(heard, 4);
    leave();
    boxes.open(A1);
    assert.equal(heard, 4);
});

test('escape_closes_a_box_but_not_while_a_word_is_being_composed (M4)', () => {
    const press = (key: string, isComposing: boolean) =>
        escapePressed({ key, nativeEvent: { isComposing } });
    assert.equal(press('Escape', false), true);
    // An input method's own Escape cancels its word: the box and the search stay.
    assert.equal(press('Escape', true), false);
    assert.equal(press('Enter', false), false);
});
