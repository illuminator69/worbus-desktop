import type { TableGroupHeader } from '/@/renderer/components/item-list/item-table-list/item-table-list';

import { useMemo } from 'react';

import { buildRowModel } from '/@/renderer/components/item-list/item-table-list/hooks/table-row-model';

export const useTableRowModel = ({
    data,
    enableHeader,
    groups,
}: {
    data: unknown[];
    enableHeader: boolean;
    groups?: TableGroupHeader[];
}) => {
    const dataWithGroups = useMemo(
        () => buildRowModel(data, enableHeader, groups),
        [data, enableHeader, groups],
    );

    const groupHeaderRowCount = useMemo(() => {
        if (!groups || groups.length === 0) return 0;
        return groups.length;
    }, [groups]);

    return useMemo(
        () => ({
            dataWithGroups,
            groupHeaderRowCount,
        }),
        [dataWithGroups, groupHeaderRowCount],
    );
};
