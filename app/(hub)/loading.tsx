// Bosh ekran (bölimlar) yuklanayotganda — bosilgan zahoti şu skelet çiqadi (2026-12-12).
// Oldin bosh sahifada yuklanish ekrani yöq edi: «Barça bölimlar» yoki logotip bosilgaç ekran server javobigaça qotib turar,
// odam yana 2–3 marta bosardi. Endi Next bu skeletni oldindan yuklab qöyadi (prefetch) va darhol körsatadi.
export default function HubLoading() {
  return (
    <div className="hub min-h-screen min-h-[100dvh] flex flex-col bg-[#E4E4E2] text-[#373435]" role="status" aria-label="Yuklanmoqda">
      <header className="flex items-center justify-between gap-4 bg-white px-4 sm:px-8 h-16 flex-shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/birtizim-logo.svg" alt="1tizim" className="hub-logo h-6 sm:h-7 w-auto" />
        <span className="h-8 w-8 sm:w-40 rounded-full hub-skel bg-[#F0F0EF]" aria-hidden="true" />
      </header>
      <main className="flex flex-1 flex-col">
        <ul className="hub-grid grid gap-px pt-px grid-cols-2 lg:grid-cols-3 max-sm:flex-1" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="flex">
              <div className="hub-skel-card flex flex-1 flex-col justify-between gap-6 sm:gap-10 bg-white p-4 sm:p-8 lg:p-10">
                <span className="block h-10 sm:h-14 w-16 sm:w-24 rounded-md hub-skel bg-[#F0F0EF]" />
                <span className="block space-y-2">
                  <span className="block h-6 sm:h-7 w-28 sm:w-40 rounded-md hub-skel bg-[#F0F0EF]" />
                  <span className="block h-4 w-full max-w-[16rem] rounded hub-skel bg-[#F5F5F4]" />
                </span>
              </div>
            </li>
          ))}
        </ul>
      </main>
    </div>
  )
}
