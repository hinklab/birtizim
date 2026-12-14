// Chat tugmasi (CrmChatDock) va Yozişmalar paneli (Inbox) orasidagi umumiy kalitlar. Alohida faylda — tugma
// butun CRM kodini (Inbox → lidlar taxtasi → chat) har sahifaga tortmasin (2026-12-14, tezlik 1-bosqiç).

/** Panel holati (oçiq suhbat, filtrlar) saqlanadigan sessionStorage kaliti */
export const SAVE_KEY = 'crm-chat-dock'
/** «Lid / mijoz yozdi» bildirişnomasi bosilganda yuboriladigan hodisa: { leadId } yoki { tgId } */
export const CHAT_OPEN_EVENT = 'crm-chat-open'
