/** Which input opened a context menu: a finger or a pen (`touch`) or a mouse or trackpad (`mouse`). */
export type MenuInput = 'mouse' | 'touch';

/**
 * Decided per gesture by the `pointerType` of the event that opened the menu. A pen counts as touch
 * for menus. An event with no pointer type (a keyboard-made click, a re-sent MouseEvent) says nothing:
 * `undefined`, and the caller keeps what it had (the mouse menu by default).
 */
export const menuInputFromPointerType = (
    pointerType: string | undefined,
): MenuInput | undefined => {
    if (pointerType === 'touch' || pointerType === 'pen') return 'touch';
    if (pointerType === 'mouse') return 'mouse';
    return undefined;
};

/**
 * The input of one opening of a menu, decided afresh each time: the event's own pointer type when it has one,
 * else what the opener handed the menu (ContextMenuController passes it, because its re-sent event has no
 * pointer type), else the mouse. A keyboard-made contextmenu (Menu key, Shift+F10) has no pointer type and
 * so is a mouse menu, whatever the previous opening was.
 */
export const menuInputForOpening = (
    pointerType: string | undefined,
    provided: MenuInput | undefined,
): MenuInput => menuInputFromPointerType(pointerType) ?? provided ?? 'mouse';
