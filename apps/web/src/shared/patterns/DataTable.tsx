import {
  flexRender,
  type ColumnVisibilityState,
  type RowData,
} from '@tanstack/react-table';
import {
  getCoreRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Columns3,
  Rows3,
  Search,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import { EmptyState } from './EmptyState';

export type DataTableColumn<TData extends RowData> = LegacyColumnDef<TData, unknown> & {
  sortKey?: string;
  align?: 'left' | 'right';
};

const DENSITY_STORAGE_KEY = 'adpilot.table_density';

export function DataTable<TData extends RowData>({
  columns,
  data,
  isLoading = false,
  emptyTitle = 'No rows found',
  emptyDescription = 'Adjust your search or filters to see matching records.',
  onRowClick,
  sort,
  order,
  onSortChange,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search…',
  hasMore = false,
  onLoadMore,
  isLoadingMore = false,
  toolbarExtra,
  enableRowSelection = false,
  getRowId,
  selectedRowIds,
  onSelectionChange,
}: {
  columns: DataTableColumn<TData>[];
  data: TData[];
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: TData) => void;
  sort?: string;
  order?: 'asc' | 'desc';
  onSortChange?: (sortKey: string, nextOrder: 'asc' | 'desc') => void;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  hasMore?: boolean;
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
  toolbarExtra?: React.ReactNode;
  enableRowSelection?: boolean;
  getRowId?: (row: TData, index: number) => string;
  selectedRowIds?: Set<string>;
  onSelectionChange?: (nextSelected: Set<string>) => void;
}): React.ReactElement {
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>({});
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    if (window.localStorage.getItem(DENSITY_STORAGE_KEY) === 'compact') {
      setCompact(true);
    }
  }, []);

  const toggleDensity = () => {
    setCompact((prev) => {
      const next = !prev;
      window.localStorage.setItem(DENSITY_STORAGE_KEY, next ? 'compact' : 'comfortable');
      return next;
    });
  };

  const table = useLegacyTable<TData>({
    data,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });

  const selectionEnabled =
    enableRowSelection && Boolean(getRowId) && Boolean(selectedRowIds) && Boolean(onSelectionChange);

  const visibleRowIds = selectionEnabled && getRowId
    ? data.map((row, idx) => getRowId(row, idx))
    : [];
  const allVisibleSelected =
    selectionEnabled &&
    visibleRowIds.length > 0 &&
    visibleRowIds.every((id) => selectedRowIds?.has(id));

  const toggleAllVisible = () => {
    if (!selectionEnabled || !onSelectionChange || !selectedRowIds) return;
    const next = new Set(selectedRowIds);
    if (allVisibleSelected) {
      for (const id of visibleRowIds) next.delete(id);
    } else {
      for (const id of visibleRowIds) next.add(id);
    }
    onSelectionChange(next);
  };

  const toggleOne = (rowId: string) => {
    if (!selectionEnabled || !onSelectionChange || !selectedRowIds) return;
    const next = new Set(selectedRowIds);
    if (next.has(rowId)) {
      next.delete(rowId);
    } else {
      next.add(rowId);
    }
    onSelectionChange(next);
  };

  const handleSortClick = (sortKey: string) => {
    if (!onSortChange) {
      return;
    }
    const nextOrder = sort === sortKey && order === 'desc' ? 'asc' : 'desc';
    onSortChange(sortKey, nextOrder);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {onSearchChange && (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                data-table-search="true"
                value={searchValue ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-8 pl-8 text-xs"
              />
            </div>
          )}
          {toolbarExtra}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleDensity}
            className="h-8 px-2.5 text-xs"
            title="Toggle row density"
          >
            <Rows3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{compact ? 'Compact' : 'Comfortable'}</span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs">
                <Columns3 className="h-3.5 w-3.5" />
                <span>Columns</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Toggle columns</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {table
                .getAllColumns()
                .filter((col) => col.getCanHide())
                .map((col) => (
                  <DropdownMenuCheckboxItem
                    key={col.id}
                    checked={col.getIsVisible()}
                    onCheckedChange={(checked) => col.toggleVisibility(Boolean(checked))}
                  >
                    {typeof col.columnDef.header === 'string' ? col.columnDef.header : col.id}
                  </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {isLoading ? (
        <div className="overflow-hidden rounded-lg border border-border">
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-10 w-full" />
            ))}
          </div>
        </div>
      ) : data.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-transparent">
                  {selectionEnabled && (
                    <TableHead className="w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible rows"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        className="h-3.5 w-3.5 rounded border-input accent-primary"
                      />
                    </TableHead>
                  )}
                  {headerGroup.headers.map((header) => {
                    const colDef = header.column.columnDef as DataTableColumn<TData>;
                    const alignRight = colDef.align === 'right';
                    const sortKey = colDef.sortKey;
                    const isSorted = sortKey !== undefined && sort === sortKey;

                    return (
                      <TableHead
                        key={header.id}
                        className={cn(alignRight && 'text-right')}
                      >
                        {header.isPlaceholder ? null : sortKey && onSortChange ? (
                          <button
                            type="button"
                            onClick={() => handleSortClick(sortKey)}
                            className={cn(
                              'inline-flex items-center gap-1 hover:text-foreground',
                              alignRight && 'ml-auto flex-row-reverse',
                            )}
                          >
                            <span>
                              {flexRender(header.column.columnDef.header, header.getContext())}
                            </span>
                            {isSorted ? (
                              order === 'asc' ? (
                                <ArrowUp className="h-3 w-3 text-primary" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-primary" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-40" />
                            )}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>

            <TableBody>
              {table.getRowModel().rows.map((row, idx) => {
                const rowId = selectionEnabled && getRowId ? getRowId(row.original, idx) : row.id;
                const isSelected = selectionEnabled && selectedRowIds ? selectedRowIds.has(rowId) : false;

                return (
                  <TableRow
                    key={rowId}
                    data-state={isSelected ? 'selected' : undefined}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    className={cn(onRowClick && 'cursor-pointer')}
                  >
                    {selectionEnabled && (
                      <TableCell
                        className={cn('w-10', compact ? 'py-1.5' : 'py-2.5')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select row ${rowId}`}
                          checked={isSelected}
                          onChange={() => toggleOne(rowId)}
                          className="h-3.5 w-3.5 rounded border-input accent-primary"
                        />
                      </TableCell>
                    )}
                    {row.getVisibleCells().map((cell) => {
                      const colDef = cell.column.columnDef as DataTableColumn<TData>;
                      return (
                        <TableCell
                          key={cell.id}
                          className={cn(
                            compact ? 'py-1.5 text-xs' : 'py-2.5 text-sm',
                            colDef.align === 'right' && 'text-right tabular-nums',
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {hasMore && onLoadMore && (
        <div className="flex justify-center pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onLoadMore}
            disabled={isLoadingMore}
          >
            {isLoadingMore ? 'Loading more…' : 'Load more'}
          </Button>
        </div>
      )}
    </div>
  );
}
