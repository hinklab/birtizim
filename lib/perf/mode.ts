'use client'

// Ko'rinish rejimi (shu kompyuter uchun): "yengil" (oddiy oq panellar) yoki "shisha" (xiralashtirish).
// 2026-11-27 dan standart — YENGIL (HOLAT.md T1): xiralashtirish har aylantirishda qayta chiziladi va kuchli
// kompyuterda ham taxtani qotirardi. Shishani foydalanuvchi o'zi Profil → Bu kompyuter'da yoqadi.
//  • pf-perf — foydalanuvchi tanlovi: 'glass' bo'lsagina shisha; qolgan har qanday qiymat (yo'q, 'lite', eski 'auto') — yengil
// Sahifa chizilishidan oldin app/layout.tsx dagi skript ham shu kalitni o'qiydi (miltillash bo'lmasin).

export type PerfPref = 'glass' | 'lite'
const PREF = 'pf-perf'

const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* ignore */ } }

export const getPerfPref = (): PerfPref => (read(PREF) === 'glass' ? 'glass' : 'lite')

export function shouldBeLite(pref = getPerfPref()) {
  return pref !== 'glass'
}

export function applyPerf() {
  document.documentElement.classList.toggle('lite-glass', shouldBeLite())
}

export function setPerfPref(pref: PerfPref) {
  write(PREF, pref === 'glass' ? 'glass' : null)
  // Eski avtomatik aniqlash kaliti endi ishlatilmaydi
  write('pf-perf-auto', null)
  applyPerf()
}

/** Videokarta nomi (WebGL orqali). "SwiftShader", "Basic Render", "llvmpipe" — videokarta ishlatilmayapti (drayver yo'q) */
export function gpuName(): string {
  try {
    const c = document.createElement('canvas')
    const gl = (c.getContext('webgl') || c.getContext('experimental-webgl')) as WebGLRenderingContext | null
    if (!gl) return 'WebGL yöq'
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return String(name || 'nomaʼlum')
  } catch {
    return 'nomaʼlum'
  }
}
export const softwareGpu = (name: string) => /swiftshader|basic render|llvmpipe|software|webgl yöq/i.test(name)
