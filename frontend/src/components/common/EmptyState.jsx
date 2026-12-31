import Loader from './Loader'
import Button from './Button'
export default function State({ query, empty, children }) {
  if (query.isError)
    return (
      <div className="stack error" role="alert">
        {query.error.message}
        <Button onClick={() => query.refetch()}>Try again</Button>
      </div>
    )
  if (!query.data) return <Loader />
  if (empty && query.data.length === 0) return <div className="empty">{empty}</div>
  return children
}
