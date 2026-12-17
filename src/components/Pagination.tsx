type PaginationProps = { page: number; pageCount: number; pageSize: number; total: number; onPageChange: (page: number) => void };

export default function Pagination({ page, pageCount, pageSize, total, onPageChange }: PaginationProps) {
  if (total === 0) return null;

  const buttonClass =
    "rounded-lg border border-borders bg-foreground px-3 py-2 hover:border-accent focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <nav aria-label="Server pages" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-muted">
        Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex items-center gap-3">
        <button type="button" className={buttonClass} disabled={page === 1} onClick={() => onPageChange(page - 1)}>
          Previous
        </button>
        <span className="text-muted">
          Page {page} of {pageCount}
        </span>
        <button type="button" className={buttonClass} disabled={page === pageCount} onClick={() => onPageChange(page + 1)}>
          Next
        </button>
      </div>
    </nav>
  );
}
