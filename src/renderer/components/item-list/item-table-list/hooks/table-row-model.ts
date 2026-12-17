import type { TableGroupHeader } from '/@/renderer/components/item-list/item-table-list/item-table-list';

/** The rows the table renders: [column header?] + (group header + its items)* + any remaining items. Headers are null. */
export const buildRowModel = (
    data: unknown[],
    enableHeader: boolean,
    groups?: Pick<TableGroupHeader, 'itemCount'>[],
): (null | unknown)[] => {
    const result: (null | unknown)[] = enableHeader ? [null] : [];

    if (!groups || groups.length === 0) {
        result.push(...data);
        return result;
    }

    let dataIndex = 0;
    for (const group of groups) {
        // Group header row
        result.push(null);

        // Group items
        const end = Math.min(data.length, dataIndex + group.itemCount);
        for (; dataIndex < end; dataIndex++) {
            result.push(data[dataIndex]);
        }
    }

    // If groups don't account for all items, append the remainder.
    for (; dataIndex < data.length; dataIndex++) {
        result.push(data[dataIndex]);
    }

    return result;
};
