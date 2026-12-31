import { useState, useEffect } from 'react'
export default function useDebounce(value) {
  const [result, set] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => set(value), 300)
    return () => clearTimeout(t)
  }, [value])
  return result
}
