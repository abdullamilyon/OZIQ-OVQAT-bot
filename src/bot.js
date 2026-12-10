const { Bot, InlineKeyboard } = require('grammy');

if (!process.env.BOT_TOKEN) {
  console.error('XATO: .env faylda BOT_TOKEN yo\'q');
}

const bot = new Bot(process.env.BOT_TOKEN || 'missing');

bot.command('start', async (ctx) => {
  const text = 'Xush kelibsiz! Oziq-ovqat buyurtma berish uchun tugmani bosing.';
  const url = process.env.WEBAPP_URL || '';
  if (url.startsWith('https://')) {
    const kb = new InlineKeyboard().webApp('🛒 Do\'konni ochish', url);
    await ctx.reply(text, { reply_markup: kb });
  } else {
    await ctx.reply(
      'Bot ishlayapti ✅\nLekin WEBAPP_URL (https://...) hali sozlanmagan. Do\'kon tugmasi keyinroq chiqadi.'
    );
  }
});

bot.catch((err) => console.error('Bot xatosi:', err.message));

// Yangi buyurtma haqida adminlarga xabar yuborish
async function notifyAdmins(text) {
  const ids = (process.env.ADMIN_TELEGRAM_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const id of ids) {
    try {
      await bot.api.sendMessage(id, text);
    } catch (e) {
      console.error('Adminga xabar yuborilmadi:', id, e.message);
    }
  }
}

module.exports = { bot, notifyAdmins };
