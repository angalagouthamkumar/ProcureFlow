import Button from './Button'
export default function Pagination({ page, onPage }) {
  return (
    page && (
      <div className="between pager">
        <small>
          {page.total} records · Page {page.page} of {page.totalPages || 1}
        </small>
        <div className="row">
          <Button disabled={!page.hasPrevPage && page.page === 1} onClick={() => onPage(page.page - 1)}>
            Previous
          </Button>
          <Button disabled={!page.hasNextPage} onClick={() => onPage(page.page + 1)}>
            Next
          </Button>
        </div>
      </div>
    )
  )
}
