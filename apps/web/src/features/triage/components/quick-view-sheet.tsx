import { Dialog as SheetPrimitive } from '@base-ui/react/dialog';
import { useRef } from 'react';
import { ReportDetails } from './report-details';

/**
 * A report's quick view in a sheet from the right, over the table or board.
 * Non-modal with no backdrop, so another row or card can be picked while it's
 * open; only its close button or Escape closes it.
 */
export function QuickViewSheet({
  reportId,
  onClose,
}: {
  reportId: string;
  onClose: () => void;
}) {
  const popupRef = useRef<HTMLDivElement>(null);

  return (
    <SheetPrimitive.Root
      open
      modal={false}
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetPrimitive.Portal>
        {/* No backdrop: it would block clicks on the rows behind the sheet. */}
        {/* Focuses the sheet itself, not whichever control loads first inside it. */}
        <SheetPrimitive.Popup
          ref={popupRef}
          initialFocus={popupRef}
          aria-label="Quick view"
          className="fixed inset-y-0 right-0 z-50 flex h-full w-3/5 flex-col border-l bg-popover text-sm outline-none text-popover-foreground shadow-lg transition duration-200 ease-in-out data-ending-style:translate-x-[2.5rem] data-ending-style:opacity-0 data-starting-style:translate-x-[2.5rem] data-starting-style:opacity-0"
        >
          <ReportDetails reportId={reportId} onClose={onClose} />
        </SheetPrimitive.Popup>
      </SheetPrimitive.Portal>
    </SheetPrimitive.Root>
  );
}
