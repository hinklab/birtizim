import { describe, expect, it } from 'vitest'
import { isWarehousePosition } from '@/lib/wms/role'

// Omborchi — lavozim nomi bo'yicha (lib/wms/role.ts)
describe('isWarehousePosition', () => {
  it("«Ombor…» bilan boshlanadigan lavozim — omborchi", () => {
    for (const n of ['Omborchi', 'omborçi', ' Ombor mudiri ', 'OMBOR']) expect(isWarehousePosition(n)).toBe(true)
  })
  it('boshqa lavozimlar — yo‘q', () => {
    for (const n of ['Bosmachi', 'Call center', 'Bosh omborchi emas', '', null, undefined]) expect(isWarehousePosition(n)).toBe(false)
  })
})

import { modulesForRole, navForModule } from '@/lib/modules'

describe('omborchi menyusi', () => {
  it('faqat Ombor va Xodimlar (Darsliklar) bo‘limi ko‘rinadi', () => {
    expect(modulesForRole('warehouse').map((m) => m.id)).toEqual(['wms', 'hr'])
    expect(navForModule('wms', 'warehouse').map((i) => i.href)).toEqual(['/wms'])
    expect(navForModule('hr', 'warehouse').map((i) => i.href)).toEqual(['/darslik'])
  })
  it('oddiy ishchi Omborni ko‘rmaydi', () => {
    expect(modulesForRole('worker').map((m) => m.id)).not.toContain('wms')
  })
})
