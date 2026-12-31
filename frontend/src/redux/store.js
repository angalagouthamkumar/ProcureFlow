import { configureStore } from '@reduxjs/toolkit'
import { createApi } from '@reduxjs/toolkit/query/react'
import api from '../services/api'
import auth from './slices/authSlice'
export const resources = createApi({
  baseQuery: async ({ url, params }, ctx) => {
    try {
      return { data: await api.get(url, { params, signal: ctx.signal }) }
    } catch (e) {
      return { error: { status: e.status, message: e.message } }
    }
  },
  keepUnusedDataFor: 15,
  tagTypes: ['Records'],
  endpoints: (build) => ({ read: build.query({ query: (arg) => arg, providesTags: ['Records'] }) }),
})
export const store = configureStore({
  reducer: { auth, [resources.reducerPath]: resources.reducer },
  middleware: (g) => g().concat(resources.middleware),
  devTools: false,
})
export function useRead(url, params = {}, options = {}) {
  const result = resources.useReadQuery({ url, params }, { skip: !url, ...options })
  return { ...result, data: result.currentData?.data, page: result.currentData?.pagination }
}
export const refresh = () => store.dispatch(resources.util.invalidateTags(['Records']))
