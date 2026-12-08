import type { KnowledgeEntry } from '@repo/shared';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/ui/data-table-column-header';
import type { DataTableFeatures } from '@/lib/data-table-features';
import { formatTimeAgo, LANGUAGE_LABELS } from '@/lib/format';
import { ActiveSwitch, EditKnowledgeEntryButton } from './knowledge-editors';

export const COLUMN_LABELS: Record<string, string> = {
  title: 'Title',
  language: 'Language',
  updatedAt: 'Last edited',
  isActive: 'Active',
};

const columnHelper = createColumnHelper<DataTableFeatures, KnowledgeEntry>();

export const columns = columnHelper.columns([
  columnHelper.accessor('title', {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Title" />
    ),
    cell: ({ row }) => (
      <span className="font-medium">{row.original.title}</span>
    ),
  }),
  columnHelper.accessor('language', {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Language" />
    ),
    cell: ({ row }) => LANGUAGE_LABELS[row.original.language],
  }),
  columnHelper.accessor('updatedAt', {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Last edited" />
    ),
    cell: ({ row }) => formatTimeAgo(row.original.updatedAt),
  }),
  columnHelper.accessor('isActive', {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Active" />
    ),
    cell: ({ row }) => <ActiveSwitch entry={row.original} />,
  }),
  columnHelper.display({
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => (
      <div className="text-right">
        <EditKnowledgeEntryButton entry={row.original} />
      </div>
    ),
  }),
]);
