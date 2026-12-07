import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf8');
const url = env.match(/NEXT_PUBLIC_SUPABASE_URL=([^\r\n]+)/)?.[1];
const key = env.match(/SUPABASE_SERVICE_ROLE_KEY=([^\r\n]+)/)?.[1] || env.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=([^\r\n]+)/)?.[1];

if (!url || !key) {
  console.error('Supabase credentials missing');
  process.exit(1);
}

const supabase = createClient(url, key);

function cleanFileNameToBookName(text) {
  if (!text || typeof text !== 'string') return null
  const fileMatch = text.match(/([a-zA-Z0-9_\u0400-\u04FF\s\-\.\'\’\‘\ʻ\ʼ\+\(\)\[\]\,]+\.(?:pdf|cdr|ai|psd))/i)
  if (!fileMatch) return null
  let raw = fileMatch[1]
  raw = raw.replace(/\.(pdf|cdr|ai|psd)$/i, '')
  raw = raw.replace(/^\d+[\s\-_]+\d+\s*[-_]?\s*/, '')
  raw = raw.replace(/^\d+\s*-\s*/, '')
  raw = raw.replace(/[‘’ʻʼ]/g, "'")
  raw = raw.replace(/[_]/g, ' ')
  raw = raw.replace(/\s*\(\d+\)$/, '')
  raw = raw.replace(/[,]?\s*\d+\s*(?:p|pages|bet|sahifa)\b/gi, '')
  raw = raw.replace(/^\d+\s*(?:ta|dona)?\s*(?:A[3-5]|B[4-6])?\s*(?:\([^)]+\))?\s*/i, '')
  raw = raw.replace(/^(?:A[3-5]|B[4-6])\s*(?:\([^)]+\))?\s*/i, '')
  raw = raw.replace(/\b\d+\s*-\s*qism\s*(?:uchun)?\s*(?:\([^)]+\))?/gi, ' ')
  raw = raw.replace(/\(\d+\s*-\s*\d+\)/g, ' ')
  raw = raw.replace(/\b(?:PrintReady|Final|pechat|muqova|ichi|cover|inner|new|NEW|glyans|matte|mativiy|samokleyka|prujina)\b/gi, ' ')
  raw = raw.replace(/\b(?:A[3-5]|B[4-6])\b/gi, ' ')
  raw = raw.replace(/\b(?:to'?g'?[a-z]*langan|o'?zgargan|tayyor|tasdiq(?:latish)?|namuna)\b/gi, ' ')
  raw = raw.replace(/\s*-\s*/g, ' - ')
  raw = raw.replace(/\s+/g, ' ').trim()
  raw = raw.replace(/^[-–—\s,]+|[-–—\s,]+$/g, '').trim()

  if (/^[A-Z0-9\s\-]+$/.test(raw)) {
  } else {
    raw = raw.split(' ').map(w => {
      if (w.length <= 1) return w
      return w.charAt(0).toUpperCase() + w.slice(1)
    }).join(' ')
  }

  if (/^[\d\s\-\+]+$/.test(raw)) return null
  if (/BUYURTMA/i.test(raw) || /Parametrlari/i.test(raw) || raw.startsWith('#')) return null
  if (raw.length < 2) return null
  return raw
}

function parseQuantity(text) {
  if (!text || typeof text !== 'string') return null
  const trimmed = text.trim()
  const m = trimmed.match(/^(\d+)\s*(?:ta|dona)?$/i)
  if (m) return parseInt(m[1], 10)
  const m2 = trimmed.match(/^(\d+)\s*(?:ta|dona)\b/i)
  if (m2) return parseInt(m2[1], 10)
  return null
}

function extractEmbeddedQuantity(text) {
  if (!text || typeof text !== 'string') return null
  const m = text.match(/^(\d+)\s*(?:ta|dona)\b/i)
  if (m) return parseInt(m[1], 10)
  const m2 = text.match(/\b(\d+)\s*(?:ta|dona)\b/i)
  if (m2) return parseInt(m2[1], 10)
  return null
}

async function backfillOrder(order) {
  console.log(`Processing order ${order.order_number} (ID: ${order.id})...`);
  let items = [];

  if (order.source_chat_id && order.source_message_id) {
    const { data: prevCards } = await supabase
      .from('telegram_messages')
      .select('message_id, text')
      .eq('chat_id', Number(order.source_chat_id))
      .eq('topic', 'pdf')
      .lt('message_id', Number(order.source_message_id))
      .order('message_id', { ascending: false })
      .limit(30);

    const prevCard = prevCards?.find(m => m.text && (m.text.includes('BUYURTMA') || m.text.includes('Kitob parametrlari')));
    const minId = prevCard ? Number(prevCard.message_id) + 1 : Number(order.source_message_id) - 25;

    const { data: batchMsgs } = await supabase
      .from('telegram_messages')
      .select('message_id, text')
      .eq('chat_id', Number(order.source_chat_id))
      .eq('topic', 'pdf')
      .gte('message_id', minId)
      .lte('message_id', Number(order.source_message_id))
      .order('message_id', { ascending: true });

    const msgsList = batchMsgs || [];
    for (let i = 0; i < msgsList.length; i++) {
      const msg = msgsList[i];
      if (msg.message_id === Number(order.source_message_id)) break;

      const bookName = cleanFileNameToBookName(msg.text);
      if (bookName) {
        let qty = extractEmbeddedQuantity(msg.text) || 1;
        const nextMsg = msgsList[i + 1];
        if (nextMsg && nextMsg.message_id !== Number(order.source_message_id)) {
          const parsedQty = parseQuantity(nextMsg.text);
          if (parsedQty !== null) {
            qty = parsedQty;
          }
        }
        items.push({ name: bookName, quantity: qty });
      }
    }
  }

  if (items.length > 0) {
    const totalQty = items.reduce((s, it) => s + it.quantity, 0);
    const resolvedName = items.length > 1 ? `${items.length} ta kitob` : items[0].name;

    // Delete existing items
    await supabase.from('order_items').delete().eq('order_id', order.id);

    // Insert items
    await supabase.from('order_items').insert(
      items.map(it => ({
        order_id: order.id,
        name: it.name,
        quantity: it.quantity,
        unit_price: 0,
        total_price: 0
      }))
    );

    // Update order
    await supabase.from('orders').update({
      order_name: resolvedName,
      quantity: totalQty,
      updated_at: new Date().toISOString()
    }).eq('id', order.id);

    console.log(`✅ Order ${order.order_number} successfully updated: name="${resolvedName}", quantity=${totalQty}, items=${items.length}`);
    items.forEach((it, idx) => console.log(`   ${idx + 1}. ${it.name} (${it.quantity} ta)`));
  } else {
    console.log(`ℹ️ No files found in batch for ${order.order_number}`);
  }
}

async function main() {
  const { data: ord } = await supabase.from('orders').select('*').eq('order_number', 'ORD-083').single();
  if (ord) {
    await backfillOrder(ord);
  }
}

main().catch(console.error);
