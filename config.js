/* Zara — настройки подключения к Supabase.
 * Заполнить два значения из Supabase → Project Settings → API (см. README-НАСТРОЙКА.md).
 * Здесь только ПУБЛИЧНЫЙ ключ (anon / publishable). Ключ service_role (sb_secret_…) сюда НЕ класть никогда:
 * приложение откажется с ним запускаться.
 * После правки этого файла поднимите версию кэша в sw.js (zara-app-v2 → zara-app-v3), чтобы телефоны взяли новый конфиг сразу.
 */
window.ZARA_CONFIG = {
  SUPABASE_URL: 'https://pxiklveiypxpqmrsuyhv.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB4aWtsdmVpeXB4cHFtcnN1eWh2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2OTA1MjksImV4cCI6MjExMTI2NjUyOX0.3yhZ24cPDAYt9JKpk9xzFU5mPjk5Xn72-CvNN6FVm6w',
  INVITE_DAYS: 30 // сколько дней действует ссылка-приглашение (1–90)
};
