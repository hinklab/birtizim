import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf8');
const url = env.match(/NEXT_PUBLIC_SUPABASE_URL=([^\r\n]+)/)?.[1];
const key = env.match(/SUPABASE_SERVICE_ROLE_KEY=([^\r\n]+)/)?.[1] || env.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=([^\r\n]+)/)?.[1];

const supabase = createClient(url, key);

async function check() {
  const { data: orders } = await supabase
    .from('orders')
    .select('id, order_number, description, quantity, order_name')
    .order('created_at', { ascending: false });

  for (const o of orders || []) {
    const m = (o.description || '').match(/Miqdor:\s*(\d+)\s*ta/i);
    const descQty = m ? parseInt(m[1], 10) : null;
    if (descQty && descQty !== o.quantity) {
      const { data: items } = await supabase.from('order_items').select('*').eq('order_id', o.id);
      if (items && items.length === 1 && items[0].quantity !== descQty) {
        console.log(`Fixing ${o.order_number}: qty ${o.quantity} -> ${descQty}`);
        await supabase.from('order_items').update({ quantity: descQty }).eq('id', items[0].id);
        await supabase.from('orders').update({ quantity: descQty }).eq('id', o.id);
      }
    }
  }
  console.log('Quantities verified.');
}

check();
