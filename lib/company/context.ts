'use client'

import { createContext, useContext } from 'react'
import { DEFAULT_COMPANY_CONFIG, type CompanyConfig } from '@/lib/company/config'

// Kompaniya sozlamasi (yoqilgan bo'limlar, menyu bandlari, qo'shimchalar) — layout serverda o'qiydi,
// dashboard-shell shu kontekstga qo'yadi; yon menyu va sahifalar shundan oladi.
export const CompanyConfigContext = createContext<CompanyConfig>(DEFAULT_COMPANY_CONFIG)
export const useCompanyConfig = () => useContext(CompanyConfigContext)
