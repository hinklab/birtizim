-- Ishlab chiqarish taxtasi: admin qo'shgan erkin ustun (lib/mes/boardLayout.ts, custom).
-- Buyurtma shunday ustunga qo'yilsa — "<ustun kaliti>@<o'sha paytdagi bosqich>" yoziladi. Bosqich o'zgarsa yozuv
-- o'z-o'zidan kuchini yo'qotadi (karta bosqichining o'z ustuniga qaytadi), shuning uchun bosqich mantig'iga tegilmaydi.

alter table public.orders add column if not exists board_column text;
comment on column public.orders.board_column is 'Taxtadagi erkin ustun: "<ustun>@<bosqich>" (bo''sh — bosqichning o''z ustuni)';

select count(*) as buyurtmalar, count(board_column) as erkin_ustunda from public.orders;
