import { useState, useEffect } from 'react'
import { Search } from 'lucide-react'
export default function SearchBar({ initial, onSearch, label }) {
  const [v, set] = useState(initial),
    [last, track] = useState(initial)
  if (last !== initial) {
    track(initial)
    set(initial)
  }
  useEffect(() => {
    if (v === initial) return
    const timer = setTimeout(() => onSearch(v), 320)
    return () => clearTimeout(timer)
  }, [v, initial, onSearch])
  return (
    <label className="search">
      <Search size={17} />
      <input
        type="search"
        aria-label={'Search ' + label}
        placeholder={'Search ' + label.toLowerCase()}
        value={v}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}
