import { createSlice } from '@reduxjs/toolkit'
const slice = createSlice({
  name: 'auth',
  initialState: { user: null, checking: true },
  reducers: {
    signedOut: () => ({ user: null, checking: false, explicit: true }),
    session: (_, a) => ({ checking: false, user: a.payload }),
  },
})
export const { session, signedOut } = slice.actions
export default slice.reducer
