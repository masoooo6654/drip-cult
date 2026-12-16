
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');
const production = process.env.NODE_ENV === 'production';
const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } }) : null;
if (production && !pool) throw new Error('DATABASE_URL is required in production.');
if (production && (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12)) throw new Error('Set ADMIN_USERNAME and ADMIN_PASSWORD (12+ characters) in hosting environment.');
const PUBLIC_DIR = path.join(__dirname, 'public');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const starter = {
  products: [
    {id:'p1', name:'Oversized Essential Tee', category:'Men', price:28000, stock:18, size:'S, M, L, XL', color:'Black', image:'', description:'Premium heavyweight cotton with a relaxed fit.', active:true},
    {id:'p2', name:'Cult Signature Hoodie', category:'Men', price:65000, stock:9, size:'M, L, XL', color:'Burgundy', image:'', description:'Soft fleece hoodie with a clean signature finish.', active:true},
    {id:'p3', name:'Minimal Street Jacket', category:'Women', price:78000, stock:6, size:'S, M, L', color:'Black', image:'', description:'A refined streetwear layer for everyday styling.', active:true},
    {id:'p4', name:'Classic Logo Cap', category:'Accessories', price:22000, stock:24, size:'One size', color:'Black', image:'', description:'Everyday cap with an understated logo detail.', active:true}
  ],
  orders: [],
  expenses: [],
  settings: {storeName:'DRIP CULT', currency:'IQD', adminUser:process.env.ADMIN_USERNAME || 'admin', adminPassword:process.env.ADMIN_PASSWORD || 'dripcult2026'},
  theme: {bg:'#f5f2ec', panel:'#ffffff', accent:'#b9a58a', accent2:'#252525', text:'#171717', muted:'#77736d'}
};
function loadLocalDB() {
  if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify(starter, null, 2));
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { fs.writeFileSync(DB_FILE, JSON.stringify(starter, null, 2)); return structuredClone(starter); }
}
let db = null;
let saveQueue = Promise.resolve();
async function initDB() {
  if (pool) {
    await pool.query(`CREATE TABLE IF NOT EXISTS drip_cult_store (id INTEGER PRIMARY KEY CHECK (id=1), payload JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    const result = await pool.query('SELECT payload FROM drip_cult_store WHERE id=1');
    if (result.rows.length) db = result.rows[0].payload;
    else {
      db = structuredClone(starter);
      db.settings.adminUser = process.env.ADMIN_USERNAME;
      db.settings.adminPassword = hashPassword(process.env.ADMIN_PASSWORD);
      await pool.query('INSERT INTO drip_cult_store (id,payload) VALUES (1,$1::jsonb) ON CONFLICT (id) DO NOTHING', [JSON.stringify(db)]);
    }
  } else {
    db = loadLocalDB();
  }
  if (!db.settings) db.settings = {...starter.settings};
  if (!db.theme) db.theme = {...starter.theme};
}
function save() {
  const snapshot = JSON.stringify(db);
  if (pool) {
    saveQueue = saveQueue.then(() => pool.query('INSERT INTO drip_cult_store (id,payload,updated_at) VALUES (1,$1::jsonb,NOW()) ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload, updated_at=NOW()', [snapshot]));
  } else {
    saveQueue = saveQueue.then(() => fs.promises.writeFile(DB_FILE, JSON.stringify(db, null, 2)));
  }
  return saveQueue;
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  if (typeof stored === 'string' && stored.startsWith('scrypt:')) {
    const [,salt,expected] = stored.split(':');
    const actual = crypto.scryptSync(String(password), salt, 64);
    return crypto.timingSafeEqual(actual, Buffer.from(expected, 'hex'));
  }
  return !production && String(password) === String(stored);
}
const sessions = new Set();
const loginAttempts = new Map();
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp'};
function send(res, code, data, type='application/json; charset=utf-8') {
  res.writeHead(code, {'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'self' 'unsafe-inline' data: https:; img-src 'self' data: https:; connect-src 'self' https:; frame-ancestors 'none'"});
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}
function readBody(req) {
  return new Promise((resolve,reject)=>{
    let raw=''; req.on('data',c=>{raw+=c; if(raw.length>2e6) reject(new Error('Payload too large'));});
    req.on('end',()=>{try{resolve(raw ? JSON.parse(raw) : {});}catch{reject(new Error('Invalid JSON'));}});
  });
}
function isAdmin(req) { return sessions.has((req.headers.authorization || '').replace('Bearer ','').trim()); }
function requireAdmin(req,res) { if(!isAdmin(req)){send(res,401,{error:'Unauthorized'});return false;} return true; }
function totals() {
  const revenue = db.orders.filter(o=>o.status==='Completed').reduce((s,o)=>s+Number(o.total||0),0);
  const pending = db.orders.filter(o=>o.status==='Pending').length;
  const expenses = db.expenses.reduce((s,e)=>s+Number(e.amount||0),0);
  const stockValue = db.products.reduce((s,p)=>s+Number(p.price||0)*Number(p.stock||0),0);
  return {revenue, pending, expenses, profit:revenue-expenses, stockValue, orders:db.orders.length, products:db.products.length};
}
const app = http.createServer(async (req,res)=>{
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method==='OPTIONS') { res.writeHead(204,{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'}); return res.end(); }
  try {
    if (url.pathname==='/api/login' && req.method==='POST') {
      const b=await readBody(req);
      const ip=req.socket.remoteAddress || 'unknown'; const now=Date.now(); const attempts=loginAttempts.get(ip) || {count:0,until:now+900000}; if(now>attempts.until){attempts.count=0;attempts.until=now+900000;} if(attempts.count>=8)return send(res,429,{error:'محاولات كثيرة. حاول بعد 15 دقيقة.'});
      if(b.username===db.settings.adminUser && verifyPassword(b.password,db.settings.adminPassword)) { loginAttempts.delete(ip);
        const token=crypto.randomBytes(32).toString('hex'); sessions.add(token); return send(res,200,{token});
      }
      attempts.count++; loginAttempts.set(ip,attempts); return send(res,401,{error:'اسم المستخدم أو كلمة المرور غير صحيحة'});
    }
    if (url.pathname==='/api/theme' && req.method==='GET') return send(res,200,db.theme || starter.theme);
    if (url.pathname==='/api/products' && req.method==='GET') return send(res,200,db.products.filter(p=>p.active!==false));
    if (url.pathname==='/api/order' && req.method==='POST') {
      const b=await readBody(req);
      if(!b.customer || !b.phone || !b.address || !Array.isArray(b.items) || !b.items.length) return send(res,400,{error:'أكمل معلومات الطلب'});
      let total=0, lines=[];
      for(const item of b.items) {
        const p=db.products.find(x=>x.id===item.id && x.active!==false);
        const qty=Math.max(1,Math.min(20,Number(item.qty)||1));
        if(!p || p.stock<qty) return send(res,400,{error:`الكمية غير متوفرة: ${p ? p.name : 'منتج غير موجود'}`});
        total += p.price*qty; lines.push({id:p.id,name:p.name,price:p.price,qty,size:item.size||'',color:item.color||p.color});
      }
      const order={id:'DC-'+Date.now().toString().slice(-8), customer:b.customer, phone:b.phone, address:b.address, note:b.note||'', items:lines,total,status:'Pending',createdAt:new Date().toISOString()};
      for(const line of lines) db.products.find(p=>p.id===line.id).stock-=line.qty;
      db.orders.unshift(order); await save(); return send(res,201,{order});
    }
    if (url.pathname.startsWith('/api/')) {
      if(!requireAdmin(req,res)) return;
      if(url.pathname==='/api/dashboard' && req.method==='GET') return send(res,200,{stats:totals(),orders:db.orders.slice(0,8),products:db.products,expenses:db.expenses,theme:db.theme || starter.theme});
      if(url.pathname==='/api/theme' && req.method==='PUT') {
        const b=await readBody(req), allowed=['bg','panel','accent','accent2','text','muted'];
        if(!db.theme) db.theme={...starter.theme};
        for(const k of allowed) if(typeof b[k]==='string' && /^#[0-9a-fA-F]{6}$/.test(b[k])) db.theme[k]=b[k];
        await save(); return send(res,200,db.theme);
      }
      if(url.pathname==='/api/products' && req.method==='POST') {
        const b=await readBody(req); if(!b.name || !(Number(b.price)>0)) return send(res,400,{error:'اسم المنتج والسعر مطلوبان'});
        const p={id:'p'+Date.now(),name:String(b.name),category:b.category||'Men',price:Number(b.price),stock:Math.max(0,Number(b.stock)||0),size:b.size||'One size',color:b.color||'Black',image:b.image||'',description:b.description||'',active:true};
        db.products.unshift(p); await save(); return send(res,201,p);
      }
      const productMatch=url.pathname.match(/^\/api\/products\/([^/]+)$/);
      if(productMatch && ['PUT','DELETE'].includes(req.method)) {
        const idx=db.products.findIndex(p=>p.id===productMatch[1]); if(idx<0)return send(res,404,{error:'Product not found'});
        if(req.method==='DELETE'){db.products.splice(idx,1);await save();return send(res,200,{ok:true});}
        const b=await readBody(req); const p=db.products[idx];
        for(const k of ['name','category','size','color','image','description']) if(b[k]!==undefined)p[k]=String(b[k]);
        if(b.price!==undefined)p.price=Math.max(0,Number(b.price)||0);
        if(b.stock!==undefined)p.stock=Math.max(0,Number(b.stock)||0);
        await save();return send(res,200,p);
      }
      if(url.pathname==='/api/orders' && req.method==='GET') return send(res,200,db.orders);
      const orderMatch=url.pathname.match(/^\/api\/orders\/([^/]+)$/);
      if(orderMatch && req.method==='PUT') {
        const b=await readBody(req), o=db.orders.find(x=>x.id===orderMatch[1]); if(!o)return send(res,404,{error:'Order not found'});
        if(['Pending','Processing','Completed','Cancelled'].includes(b.status)) {
          if(o.status!=='Cancelled' && b.status==='Cancelled') for(const line of o.items) {const p=db.products.find(x=>x.id===line.id);if(p)p.stock+=line.qty;}
          if(o.status==='Cancelled' && b.status!=='Cancelled') for(const line of o.items) {const p=db.products.find(x=>x.id===line.id);if(p)p.stock=Math.max(0,p.stock-line.qty);}
          o.status=b.status;
        }
        await save();return send(res,200,o);
      }
      if(url.pathname==='/api/expenses' && req.method==='POST') {
        const b=await readBody(req); if(!b.title || !(Number(b.amount)>0))return send(res,400,{error:'أدخل وصف ومبلغ صحيح'});
        const e={id:'e'+Date.now(),title:String(b.title),amount:Number(b.amount),date:b.date||new Date().toISOString().slice(0,10)};
        db.expenses.unshift(e);await save();return send(res,201,e);
      }
      if(url.pathname==='/api/expenses' && req.method==='GET') return send(res,200,db.expenses);
      if(url.pathname==='/api/expenses' && req.method==='DELETE') {const id=url.searchParams.get('id');db.expenses=db.expenses.filter(e=>e.id!==id);await save();return send(res,200,{ok:true});}
      if(url.pathname==='/api/settings' && req.method==='PUT') {
        const b=await readBody(req);
        if(b.adminUser)db.settings.adminUser=String(b.adminUser);
        if(b.adminPassword && b.adminPassword.length>=12)db.settings.adminPassword=hashPassword(String(b.adminPassword)); else if(b.adminPassword) return send(res,400,{error:'كلمة المرور يجب أن تكون 12 حرفاً على الأقل'});
        await save();return send(res,200,{ok:true});
      }
      if(url.pathname==='/api/logout' && req.method==='POST'){sessions.delete((req.headers.authorization||'').replace('Bearer ','').trim());return send(res,200,{ok:true});}
      return send(res,404,{error:'Not found'});
    }
    let file=url.pathname==='/'?path.join(PUBLIC_DIR,'index.html'):path.join(PUBLIC_DIR,path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
    if(!file.startsWith(PUBLIC_DIR)) return send(res,403,'Forbidden','text/plain');
    fs.readFile(file,(err,data)=>{if(err)return send(res,404,'Not found','text/plain');send(res,200,data,mime[path.extname(file)]||'application/octet-stream');});
  } catch(e) { send(res,500,{error:e.message||'Server error'}); }
});
initDB().then(() => app.listen(PORT, '0.0.0.0', () => console.log(`DRIP CULT is running on port ${PORT}`))).catch(err => { console.error('Database startup failed:', err); process.exit(1); });
