import { useMemo, useSyncExternalStore } from 'react';

// The equalizer's and the compressor's saved presets, each a list under one localStorage key. The
// equalizer is drawn twice (the player's menu and Settings), so a write starts from what is stored
// now, never from what one copy read when it opened, and every copy hears it.

type PresetStorage = Pick<Storage, 'getItem' | 'setItem'>;

const listeners = new Set<() => void>();

export const subscribePresets = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const parsePresets = <T>(raw: null | string): Record<string, T> => {
    try {
        return JSON.parse(raw || '{}') ?? {};
    } catch {
        return {};
    }
};

const write = <T>(key: string, presets: Record<string, T>, storage: PresetStorage) => {
    storage.setItem(key, JSON.stringify(presets));
    listeners.forEach((listener) => listener());
};

export const savePreset = <T>(
    key: string,
    name: string,
    preset: T,
    storage: PresetStorage = localStorage,
) => write(key, { ...parsePresets<T>(storage.getItem(key)), [name]: preset }, storage);

export const deletePreset = (key: string, name: string, storage: PresetStorage = localStorage) => {
    const presets = parsePresets(storage.getItem(key));
    delete presets[name];
    write(key, presets, storage);
};

export const useCustomPresets = <T>(key: string): Record<string, T> => {
    const raw = useSyncExternalStore(subscribePresets, () => localStorage.getItem(key));
    return useMemo(() => parsePresets<T>(raw), [raw]);
};
