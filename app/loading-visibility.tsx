'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'

const operationsPaths = new Set([
  '/admin/company-accounts',
  '/admin/now/finance/company-accounts',
  '/admin/now-operations/agent',
  '/admin/now-operations/zone',
  '/admin/now-operations/rider',
])

export default function LoadingVisibility({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  if (pathname && operationsPaths.has(pathname.replace(/\/$/, ''))) return null
  return <>{children}</>
}
