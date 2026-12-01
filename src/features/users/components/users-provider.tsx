import React, { useRef, useState } from 'react'
import { getApi, type ApiClient } from '@/api'
import useDialogState from '@/hooks/use-dialog-state'
import { type User } from '../data/schema'

type UsersDialogType = 'view' | 'status'

type UsersContextType = {
  api: ApiClient
  open: UsersDialogType | null
  setOpen: (str: UsersDialogType | null) => void
  /** List-row snapshot: names the target and seeds the sheet; never the source of truth. */
  currentRow: User | null
  setCurrentRow: React.Dispatch<React.SetStateAction<User | null>>
  /** Where the detail sheet puts focus when it opens (`null` = Radix default). */
  sheetFocus: 'roles' | null
  /** Opens the detail sheet for a list row. */
  openView: (user: User, focus?: 'roles' | null) => void
  /** The control that opened the sheet with `focus: 'roles'`; focus returns there on close. */
  openerRef: React.RefObject<HTMLElement | null>
}

const UsersContext = React.createContext<UsersContextType | null>(null)

type UsersProviderProps = {
  children: React.ReactNode
  /** Injected in tests; production uses the shared client. */
  api?: ApiClient
}

export function UsersProvider({ children, api }: UsersProviderProps) {
  const [open, setOpen] = useDialogState<UsersDialogType>(null)
  const [currentRow, setCurrentRow] = useState<User | null>(null)
  const [sheetFocus, setSheetFocus] = useState<'roles' | null>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const openView = (user: User, focus: 'roles' | null = null) => {
    openerRef.current = focus ? (document.activeElement as HTMLElement) : null
    setCurrentRow(user)
    setSheetFocus(focus)
    setOpen('view')
  }

  return (
    <UsersContext
      value={{
        api: api ?? getApi(),
        open,
        setOpen,
        currentRow,
        setCurrentRow,
        sheetFocus,
        openView,
        openerRef,
      }}
    >
      {children}
    </UsersContext>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useUsers = () => {
  const usersContext = React.useContext(UsersContext)

  if (!usersContext) {
    throw new Error('useUsers has to be used within <UsersContext>')
  }

  return usersContext
}
