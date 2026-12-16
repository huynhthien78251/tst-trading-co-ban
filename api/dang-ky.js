const dem = new Map();
const quaNhieu = (ip) => {
  const now = Date.now(), a = (dem.get(ip) || []).filter((t) => now - t < 600000);
  a.push(now); dem.set(ip, a);
  if (dem.size > 5000) dem.clear();
  return a.length > 8;
};
const chuanSdt = (s) => {
  let d = String(s || '').replace(/[\s.\-()]/g, '');
  d = d.replace(/^(\+84|0084|84(?=\d{9}$))/, '0');
  return /^0[35789]\d{8}$/.test(d) ? d : null;
};
const gon = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ loi: 'Chỉ nhận POST' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ loi: 'Dữ liệu không hợp lệ.' });
  if (b.website) return res.status(200).json({ ok: true });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'khong-ro';
  if (quaNhieu(ip)) return res.status(429).json({ loi: 'Bạn thử quá nhiều lần. Vui lòng đợi 10 phút.' });
  const sdt = chuanSdt(b.sdt), ten = gon(b.ten, 80), nguon = gon(b.nguon, 120), quan_tam = gon(b.quan_tam, 60);
  if (ten.length < 2) return res.status(400).json({ loi: 'Bạn nhập giúp họ tên.' });
  if (!sdt) return res.status(400).json({ loi: 'Số điện thoại chưa đúng. Ví dụ: 0912345678.' });
  if (b.dong_y !== true) return res.status(400).json({ loi: 'Bạn cần tick ô đồng ý để vào học.' });

  const { SUPABASE_URL, SUPABASE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = process.env;
  const viec = [];
  if (SUPABASE_URL && SUPABASE_KEY) {
    const h = { 'Content-Type': 'application/json', apikey: SUPABASE_KEY };
    if (SUPABASE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + SUPABASE_KEY;
    viec.push(['supabase', fetch(SUPABASE_URL.replace(/\/(rest\/v1\/?)?$/, '') + '/rest/v1/rpc/ghi_khach_hoc', {
      method: 'POST', headers: h, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ p_sdt: sdt, p_ten: ten, p_nguon: nguon, p_quan_tam: quan_tam }),
    })]);
  }
  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
    const gio = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    viec.push(['telegram', fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: `Khách vào học\nTên: ${ten}\nSĐT: ${sdt}\nQuan tâm: ${quan_tam || 'chưa chọn'}\nNguồn: ${nguon || 'trực tiếp'}\nLúc: ${gio}` }),
    })]);
  }
  if (!viec.length) { console.error('Chưa cài biến môi trường nào'); return res.status(503).json({ loi: 'Hệ thống đăng ký chưa sẵn sàng. Vui lòng nhắn Zalo 0849111869.' }); }
  let duoc = false;
  const kq = await Promise.allSettled(viec.map((v) => v[1]));
  kq.forEach((k, i) => {
    if (k.status === 'fulfilled' && k.value.ok) duoc = true;
    else console.error('Lỗi lưu', viec[i][0], k.status === 'fulfilled' ? k.value.status : k.reason && k.reason.name);
  });
  if (!duoc) return res.status(502).json({ loi: 'Chưa gửi được. Bạn thử lại hoặc nhắn Zalo 0849111869.' });
  return res.status(200).json({ ok: true });
};
