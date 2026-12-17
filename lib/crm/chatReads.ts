import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'

// «Javob shart emas» belgilari (crm_chat_reads, 11_crm_chat_reads.sql). Kalit: 'lead:<id>' yoki 'tg:<chat id>'.
// Jadval hali bazaga qo'yilmagan bo'lsa — null: chat avvalgidek ishlaydi, tugma ko'rinmaydi.

export type ChatReads = Map<string, string>

export async function loadChatReads(): Promise<ChatReads | null> {
  const { data, error } = await selectAll<any>((a, b) => serviceClient().from('crm_chat_reads').select('key, read_at').order('key').range(a, b))
  if (error) return null
  return new Map(((data || []) as { key: string; read_at: string }[]).map((r) => [r.key, r.read_at]))
}

/** Suhbat «javob shart emas» deb belgilandi (hozirgi vaqt). Xato bo'lsa — matn */
export async function markChatRead(key: string, by: string | null): Promise<string | null> {
  const { error } = await serviceClient().from('crm_chat_reads')
    .upsert({ key, read_at: new Date().toISOString(), read_by: by }, { onConflict: 'company_id,key' })
  if (!error) return null
  return error.code === '42P01' || /does not exist|schema cache/i.test(error.message) ? 'Belgilar jadvali hali bazaga qöyilmagan' : error.message
}
