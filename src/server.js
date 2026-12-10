require('dotenv').config();
const path = require('path');
const express = require('express');
const { PrismaClient } = require('@prisma/client');
const { verifyInitData, isAdmin } = require('./auth');
const { bot, notifyAdmins } = require('./bot');

const prisma = new PrismaClient();
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---------- Ochiq API (mijozlar) ----------

app.get('/api/categories', async (req, res) => {
  res.json(await prisma.category.findMany({ orderBy: { name: 'asc' } }));
});

// GET /api/products?category=1&q=olma&sort=price_asc&discount=1
app.get('/api/products', async (req, res) => {
  const { category, q, sort, discount } = req.query;
  const where = { active: true };
  if (category) where.categoryId = Number(category);
  if (q) where.name = { contains: String(q), mode: 'insensitive' };
  if (discount === '1') where.discountPercent = { gt: 0 };
  const orderBy =
    sort === 'price_asc' ? { price: 'asc' } :
    sort === 'price_desc' ? { price: 'desc' } :
    { id: 'desc' };
  res.json(await prisma.product.findMany({ where, orderBy, include: { category: true } }));
});

// Buyurtma yaratish. Narx serverda qayta hisoblanadi (mijoz narxini o'zgartira olmaydi).
app.post('/api/orders', async (req, res) => {
  const user = verifyInitData(req.body.initData);
  if (!user) return res.status(401).json({ error: 'Telegram autentifikatsiya xato' });

  const { name, phone, address, comment, paymentType, items } = req.body;
  if (!name || !phone || !address || !['CASH', 'CARD'].includes(paymentType)) {
    return res.status(400).json({ error: 'Ma\'lumotlar to\'liq emas' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Savat bo\'sh' });
  }

  const products = await prisma.product.findMany({
    where: { id: { in: items.map((i) => Number(i.productId)) }, active: true },
  });
  const orderItems = [];
  let total = 0;
  for (const it of items) {
    const p = products.find((x) => x.id === Number(it.productId));
    const qty = Math.max(1, Math.min(99, Number(it.qty) || 1));
    if (!p) return res.status(400).json({ error: 'Mahsulot topilmadi' });
    if (p.stock < qty) return res.status(400).json({ error: `${p.name}: qoldiq yetarli emas` });
    orderItems.push({ productId: p.id, qty, price: p.price });
    total += p.price * qty;
  }

  // Telefon orqali mijozni aniqlash (takroriy ro'yxatdan o'tmasin)
  const cleanPhone = String(phone).replace(/\s+/g, '');
  const customer = await prisma.customer.upsert({
    where: { phone: cleanPhone },
    update: { name, address, telegramId: BigInt(user.id) },
    create: { phone: cleanPhone, name, address, telegramId: BigInt(user.id) },
  });

  const count = await prisma.order.count();
  const number = `OV-${String(count + 1).padStart(6, '0')}`;

  const order = await prisma.$transaction(async (tx) => {
    for (const it of orderItems) {
      await tx.product.update({ where: { id: it.productId }, data: { stock: { decrement: it.qty } } });
    }
    return tx.order.create({
      data: {
        number,
        customerId: customer.id,
        paymentType,
        address,
        comment: comment || null,
        total,
        items: { create: orderItems },
      },
    });
  });

  notifyAdmins(`🆕 Yangi buyurtma ${order.number}\nMijoz: ${name}\nTel: ${cleanPhone}\nJami: ${total} so'm`);
  res.json({ number: order.number, total });
});

// ---------- Admin API (faqat ADMIN_TELEGRAM_IDS) ----------

function requireAdmin(req, res, next) {
  const user = verifyInitData(req.headers['x-init-data']);
  if (!user || !isAdmin(user.id)) return res.status(403).json({ error: 'Ruxsat yo\'q' });
  next();
}

app.get('/api/admin/orders', requireAdmin, async (req, res) => {
  const { status, from, to } = req.query;
  const where = {};
  if (status) where.status = String(status);
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }
  const orders = await prisma.order.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: { customer: true, items: { include: { product: true } } },
  });
  res.json(orders);
});

app.patch('/api/admin/orders/:id', requireAdmin, async (req, res) => {
  const allowed = ['NEW', 'ACCEPTED', 'PREPARING', 'DELIVERING', 'DELIVERED', 'CANCELLED'];
  const { status } = req.body;
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Noto\'g\'ri holat' });
  const order = await prisma.order.update({ where: { id: Number(req.params.id) }, data: { status } });
  res.json(order);
});

app.get('/api/admin/customers', requireAdmin, async (req, res) => {
  const q = req.query.q ? String(req.query.q) : null;
  const customers = await prisma.customer.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }] } : {},
    include: { orders: { select: { total: true, createdAt: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(customers);
});

// Mahsulot narxi/chegirma/qoldiq o'zgarishi. Mijoz ilovasi keyingi so'rovda yangi narxni ko'radi.
app.patch('/api/admin/products/:id', requireAdmin, async (req, res) => {
  const { price, discountPercent, stock, active, name, unit, categoryId } = req.body;
  const data = {};
  if (price !== undefined) data.price = Number(price);
  if (discountPercent !== undefined) data.discountPercent = Number(discountPercent);
  if (stock !== undefined) data.stock = Number(stock);
  if (active !== undefined) data.active = Boolean(active);
  if (name !== undefined) data.name = String(name);
  if (unit !== undefined) data.unit = String(unit);
  if (categoryId !== undefined) data.categoryId = Number(categoryId);
  const product = await prisma.product.update({ where: { id: Number(req.params.id) }, data });
  res.json(product);
});

app.post('/api/admin/products', requireAdmin, async (req, res) => {
  const p = req.body;
  const product = await prisma.product.create({
    data: {
      name: String(p.name),
      unit: String(p.unit),
      price: Number(p.price),
      oldPrice: p.oldPrice ? Number(p.oldPrice) : null,
      discountPercent: Number(p.discountPercent || 0),
      stock: Number(p.stock || 0),
      imageUrl: p.imageUrl || null,
      categoryId: Number(p.categoryId),
    },
  });
  res.json(product);
});

app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
  // O'chirish o'rniga sotuvdan vaqtincha olish
  const product = await prisma.product.update({
    where: { id: Number(req.params.id) },
    data: { active: false },
  });
  res.json(product);
});

app.get('/api/admin/stats', requireAdmin, async (req, res) => {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekAgo = new Date(now - 7 * 86400000);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const sum = async (from) => {
    const r = await prisma.order.aggregate({
      where: { createdAt: { gte: from }, status: { not: 'CANCELLED' } },
      _sum: { total: true },
    });
    return r._sum.total || 0;
  };
  res.json({
    today: await sum(startOfDay),
    week: await sum(weekAgo),
    month: await sum(monthStart),
    ordersCount: await prisma.order.count(),
    lowStock: await prisma.product.findMany({ where: { stock: { lte: 5 }, active: true }, take: 20 }),
  });
});

// ---------- Ishga tushirish ----------

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Server ishlamoqda: ${port}`));
if (process.env.BOT_TOKEN) {
  bot.start({
    onStart: (me) => console.log(`Bot ishga tushdi: @${me.username}`),
  }).catch((e) => console.error('Bot ishga tushmadi:', e.message));
}
