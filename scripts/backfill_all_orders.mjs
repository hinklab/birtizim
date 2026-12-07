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
  if (!text || typeof text !== 'string') return null;
  const fileMatch = text.match(/([a-zA-Z0-9_\u0400-\u04FF\s\-\.\'\’\‘\ʻ\ʼ\+\(\)\[\]\,]+\.(?:pdf|cdr|ai|psd))/i);
  if (!fileMatch) return null;
  let raw = fileMatch[1];
  raw = raw.split(/\.(?:pdf|cdr|ai|psd)/i)[0];
  raw = raw.replace(/[_\s]\d{8}[_\s]\d{6}[_\s]\d{3,4}$/, '');
  raw = raw.replace(/^\d+[\s\-_]+\d+\s*[-_]?\s*/, '');
  raw = raw.replace(/^\d+\s*-\s*/, '');
  raw = raw.replace(/[‘’ʻʼ]/g, "'");
  raw = raw.replace(/[_]/g, ' ');
  raw = raw.replace(/\s*\(\d+\)$/, '');
  raw = raw.replace(/[,]?\s*\d+\s*(?:p|pages|bet|sahifa)\b/gi, '');
  raw = raw.replace(/^\d+\s*(?:ta|dona)?\s*(?:A[3-5]|B[4-6])?\s*(?:\([^)]+\))?\s*/i, '');
  raw = raw.replace(/^(?:A[3-5]|B[4-6])\s*(?:\([^)]+\))?\s*/i, '');
  raw = raw.replace(/\b\d+\s*-\s*qism\s*(?:uchun)?\s*(?:\([^)]+\))?/gi, ' ');
  raw = raw.replace(/\(\d+\s*-\s*\d+\)/g, ' ');
  raw = raw.replace(/\b(?:PrintReady|Final|pechat|muqova|ichi|cover|inner|new|NEW|glyans|matte|mativiy|samokleyka|prujina)\b/gi, ' ');
  raw = raw.replace(/\b(?:A[3-5]|B[4-6])\b/gi, ' ');
  raw = raw.replace(/\b(?:to'?g'?[a-z]*langan|o'?zgargan|tayyor|tasdiq(?:latish)?|namuna)\b/gi, ' ');
  raw = raw.replace(/\s*-\s*/g, ' - ');
  raw = raw.replace(/\s+/g, ' ').trim();
  raw = raw.replace(/^[-–—\s,]+|[-–—\s,]+$/g, '').trim();

  if (/^[A-Z0-9\s\-]+$/.test(raw)) {
  } else {
    raw = raw.split(' ').map(w => {
      if (w.length <= 1) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }

  if (/^[\d\s\-\+]+$/.test(raw)) return null;
  if (/BUYURTMA/i.test(raw) || /Parametrlari/i.test(raw) || raw.startsWith('#')) return null;
  if (raw.length < 2) return null;
  return raw;
}

function parseQuantity(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  const m = trimmed.match(/^(\d+)\s*(?:ta|dona)?$/i);
  if (m) return parseInt(m[1], 10);
  const m2 = trimmed.match(/^(\d+)\s*(?:ta|dona)\b/i);
  if (m2) return parseInt(m2[1], 10);
  return null;
}

function extractEmbeddedQuantity(text) {
  if (!text || typeof text !== 'string') return null;
  const m = text.match(/^(\d+)\s*(?:ta|dona)\b/i);
  if (m) return parseInt(m[1], 10);
  const m2 = text.match(/\b(\d+)\s*(?:ta|dona)\b/i);
  if (m2) return parseInt(m2[1], 10);
  return null;
}

async function extractBatchOrderItems(order) {
  if (!order) return [];
  const items = [];

  if (order.source_chat_id && order.source_message_id) {
    const { data: prevMsgs } = await supabase
      .from('telegram_messages')
      .select('message_id, text, sent_at')
      .eq('chat_id', Number(order.source_chat_id))
      .eq('topic', 'pdf')
      .lt('message_id', Number(order.source_message_id))
      .order('message_id', { ascending: false })
      .limit(30);

    if (prevMsgs && prevMsgs.length > 0) {
      const { data: cardMsg } = await supabase
        .from('telegram_messages')
        .select('message_id, text, sent_at')
        .eq('chat_id', Number(order.source_chat_id))
        .eq('message_id', Number(order.source_message_id))
        .single();

      const cardSentAt = cardMsg?.sent_at ? new Date(cardMsg.sent_at).getTime() : Date.now();
      const currentCardNo = order.telegram_card_no ? String(order.telegram_card_no).trim().toUpperCase() : null;

      const batchCandidates = [];
      for (const m of prevMsgs) {
        const mSentAt = m.sent_at ? new Date(m.sent_at).getTime() : 0;
        const minutesDiff = (cardSentAt - mSentAt) / (1000 * 60);

        if (minutesDiff > 60) break;

        const isCard = m.text && (m.text.includes('BUYURTMA') || m.text.includes('Kitob parametrlari'));
        if (isCard) {
          if (!currentCardNo || !m.text.toUpperCase().includes(currentCardNo)) {
            break;
          }
          if (minutesDiff > 20) {
            break;
          }
        }

        batchCandidates.push(m);
      }

      batchCandidates.sort((a, b) => Number(a.message_id) - Number(b.message_id));

      for (let i = 0; i < batchCandidates.length; i++) {
        const msg = batchCandidates[i];
        if (msg.text && (msg.text.includes('BUYURTMA') || msg.text.includes('Kitob parametrlari'))) continue;

        const bookName = cleanFileNameToBookName(msg.text);
        if (bookName) {
          let qty = extractEmbeddedQuantity(msg.text) || 1;
          const nextMsg = batchCandidates[i + 1];
          if (nextMsg && nextMsg.message_id !== Number(order.source_message_id)) {
            const parsedQty = parseQuantity(nextMsg.text);
            if (parsedQty !== null) {
              qty = parsedQty;
            }
          }
          items.push({ name: bookName, quantity: qty });
        }
      }

      if (items.length > 0) return items;
    }
  }

  // Linked msgs
  if (order.id) {
    const { data: linkedMsgs } = await supabase
      .from('telegram_messages')
      .select('text')
      .eq('linked_order_id', order.id);

    for (const lm of (linkedMsgs || [])) {
      const book = cleanFileNameToBookName(lm.text);
      if (book) {
        items.push({ name: book, quantity: extractEmbeddedQuantity(lm.text) || 1 });
      }
    }
  }

  return items;
}

async function backfillOrder(order) {
  // If order already has multiple items in order_items and is ORD-083, don't overwrite if not needed
  const batchItems = await extractBatchOrderItems(order);

  let finalItems = [];
  let resolvedName = order.order_name;
  let totalQty = order.quantity || 1;

  if (batchItems.length > 0) {
    totalQty = batchItems.reduce((s, it) => s + (it.quantity || 1), 0);
    resolvedName = batchItems.length > 1 ? `${batchItems.length} xil kitob` : batchItems[0].name;
    finalItems = batchItems;
  } else if (order.order_name && order.order_name.includes('+')) {
    const parts = order.order_name.split('+').map(p => cleanFileNameToBookName(p) || p.trim()).filter(Boolean);
    if (parts.length > 1) {
      totalQty = Number(order.quantity) || parts.length;
      const perQty = Math.max(1, Math.floor(totalQty / parts.length));
      finalItems = parts.map((name, i) => ({
        name,
        quantity: (i === parts.length - 1) ? (totalQty - perQty * (parts.length - 1)) : perQty
      }));
      resolvedName = `${parts.length} xil kitob`;
    }
  }

  // Single book fallback
  if (finalItems.length === 0) {
    const rawName = order.order_name ? String(order.order_name).trim() : null;
    const cleanName = cleanFileNameToBookName(rawName) || rawName || 'Noma\'lum kitob';
    finalItems = [{ name: cleanName, quantity: totalQty }];
    resolvedName = cleanName;
  }

  // Delete existing order_items for this order
  await supabase.from('order_items').delete().eq('order_id', order.id);

  // Insert into order_items
  const { data: inserted } = await supabase
    .from('order_items')
    .insert(
      finalItems.map(it => ({
        order_id: order.id,
        name: it.name,
        quantity: it.quantity,
        unit_price: 0,
        total_price: 0
      }))
    )
    .select('id, name, quantity');

  // Update order record
  await supabase
    .from('orders')
    .update({
      order_name: resolvedName,
      quantity: totalQty,
      updated_at: new Date().toISOString()
    })
    .eq('id', order.id);

  console.log(`[${order.order_number}] Updated: "${resolvedName}" | Total: ${totalQty} ta | Items: ${finalItems.length}`);
  finalItems.forEach((it, i) => console.log(`   ${i + 1}. ${it.name} (${it.quantity} ta)`));
}

async function runAll() {
  console.log('Starting backfill for all orders...');
  const { data: orders } = await supabase
    .from('orders')
    .select('id, order_number, telegram_card_no, order_name, quantity, stage, source_chat_id, source_message_id, hashtags')
    .order('created_at', { ascending: false });

  console.log(`Found ${orders?.length || 0} orders to process.`);

  for (const o of (orders || [])) {
    try {
      await backfillOrder(o);
    } catch (err) {
      console.error(`Error processing order ${o.order_number}:`, err);
    }
  }

  console.log('\nAll orders successfully backfilled!');
}

runAll();
