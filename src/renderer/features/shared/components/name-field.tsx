import { type KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './name-field.module.css';

import { afterMotion } from '/@/renderer/features/motion/after-motion';
import { escapePressed } from '/@/renderer/features/page-box/page-boxes';
import { Button } from '/@/shared/components/button/button';
import { TextInput } from '/@/shared/components/text-input/text-input';

/**
 * A name typed in the page, where a window used to ask for it: the cursor is in it with the name
 * selected, Enter saves, Escape cancels.
 */
export const NameField = ({
    allowEmpty = false,
    busy = false,
    initial,
    label,
    locked = false,
    onCancel,
    onSubmit,
}: {
    allowEmpty?: boolean;
    busy?: boolean;
    initial: string;
    label: string;
    /** The name can no longer change; saving can still be asked for. */
    locked?: boolean;
    onCancel: () => void;
    onSubmit: (name: string) => void;
}): ReactNode => {
    const { t } = useTranslation();
    const [value, setValue] = useState(initial);
    const input = useRef<HTMLInputElement>(null);
    // After the menu that asked for it has closed and given focus back to its button.
    useEffect(() => {
        const el = input.current;
        if (!el) return undefined;
        return afterMotion(el, () => {
            el.focus({ preventScroll: true });
            el.select();
        });
    }, []);
    const blocked = busy || (!allowEmpty && value.trim() === '');
    const submit = () => {
        if (!blocked) onSubmit(value.trim());
    };
    const onKeyDown = (event: KeyboardEvent) => {
        if (escapePressed(event)) {
            event.stopPropagation();
            onCancel();
        } else if (event.key === 'Enter' && event.target === input.current) {
            event.stopPropagation();
            // Focus may move to the row's button at once, and the same key press would press it too.
            event.preventDefault();
            if (!event.nativeEvent.isComposing) submit();
        }
    };
    return (
        <div className={styles.line} data-name-field="" onKeyDown={onKeyDown}>
            <TextInput
                aria-label={label}
                className={styles.field}
                disabled={busy || locked}
                onChange={(event) => setValue(event.currentTarget.value)}
                ref={input}
                size="sm"
                value={value}
            />
            <Button disabled={blocked} loading={busy} onClick={submit} size="sm" variant="filled">
                {t('common.save')}
            </Button>
            <Button disabled={busy} onClick={onCancel} size="sm" variant="subtle">
                {t('common.cancel')}
            </Button>
        </div>
    );
};
