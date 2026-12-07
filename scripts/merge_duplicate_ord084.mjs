import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf8');
const url = env.match(/NEXT_PUBLIC_SUPABASE_URL=([^\r\n]+)/)?.[1];
const key = env.match(/SUPABASE_SERVICE_ROLE_KEY=([^\r\n]+)/)?.[1] || env.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=([^\r\n]+)/)?.[1];

const supabase = createClient(url, key);

async function mergeDuplicate() {
  const { data: ord83 } = await supabase.from('orders').select('*').eq('order_number', 'ORD-083').single();
  const { data: ord84 } = await supabase.from('orders').select('*').eq('order_number', 'ORD-084').single();

  if (!ord83) {
    console.log('ORD-083 not found');
    return;
  }

  console.log('Found ORD-083:', ord83.id);
  if (ord84) {
    console.log('Found duplicate ORD-084:', ord84.id);
  }

  // Define the 7 books for this order
  const all7Books = [
    { name: 'Keynote (2E) 1 Student Book', quantity: 9 },
    { name: 'Keynote 1. Workbook With Key 2018', quantity: 9 },
    { name: 'Keynote (2E) 1 Teachers Book', quantity: 1 },
    { name: 'Keynote (Second Edition) 2 Student Book', quantity: 7 },
    { name: 'Keynote (Second Edition) 2 Teachers Book', quantity: 1 },
    { name: 'Keynote (Second Edition) 2 AnswerKey', quantity: 1 },
    { name: 'Supporting Text For The Story Goes Here', quantity: 3 }
  ];

  const totalCopies = all7Books.reduce((s, it) => s + it.quantity, 0); // 31

  // 1. Update ORD-083 with the final data from card 11153
  await supabase.from('orders').update({
    quantity: totalCopies,
    order_name: '7 ta kitob',
    description: "Format: A4 | Miqdor: 31 ta | Muqova: Ba'zilarida ichida bor, yo'qlariga boshqalariga qarab muqova qivorish kerak | Izoh: risoda berishsin",
    source_message_id: 11153,
    updated_at: new Date().toISOString()
  }).eq('id', ord83.id);

  // 2. Re-populate order_items for ORD-083
  await supabase.from('order_items').delete().eq('order_id', ord83.id);
  await supabase.from('order_items').insert(
    all7Books.map(b => ({
      order_id: ord83.id,
      name: b.name,
      quantity: b.quantity,
      unit_price: 0,
      total_price: 0
    }))
  );

  // 3. Link message 11153 to ORD-083
  await supabase.from('telegram_messages')
    .update({ linked_order_id: ord83.id, import_status: 'imported' })
    .eq('message_id', 11153);

  // 4. If duplicate ORD-084 exists, delete it cleanly
  if (ord84) {
    await supabase.from('order_stage_history').delete().eq('order_id', ord84.id);
    await supabase.from('telegram_event_log').delete().eq('order_id', ord84.id);
    await supabase.from('order_items').delete().eq('order_id', ord84.id);
    await supabase.from('orders').delete().eq('id', ord84.id);
    console.log('✅ Duplicate ORD-084 deleted');
  }

  console.log(`✅ ORD-083 unified with ${all7Books.length} books, total quantity ${totalCopies}`);
}

mergeDuplicate().catch(console.error);
