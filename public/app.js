
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let products=[],cart=[],token=localStorage.getItem('dc_admin')||'',activeCat='All';
const money=n=>new Intl.NumberFormat('en-US').format(Number(n)||0)+' د.ع';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}
async function api(url,opts={}){const res=await fetch(url,{...opts,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(opts.headers||{})}});const d=await res.json().catch(()=>({}));if(!res.ok)throw Error(d.error||'حدث خطأ');return d}
async function loadProducts(){products=await api('/api/products');renderProducts()}
function renderProducts(){const list=products.filter(p=>activeCat==='All'||p.category===activeCat);$('#products').innerHTML=list.length?list.map(p=>`<article class="product-card"><div class="product-image">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" onerror="this.remove()">`:`<div class="product-placeholder">DC</div>`}</div><div class="product-info"><small>${esc(p.category.toUpperCase())} / ${esc(p.color||'')}</small><h3>${esc(p.name)}</h3><div class="product-bottom"><span class="price">${money(p.price)}</span><button class="add-btn" onclick="addCart('${p.id}')" ${p.stock<1?'disabled':''}>${p.stock<1?'نفد المخزون':'أضف للسلة +'}</button></div></div></article>`).join(''):'<div class="empty">لا توجد منتجات في هذا القسم حالياً.</div>'}
$$('.filter').forEach(b=>b.onclick=()=>{$$('.filter').forEach(x=>x.classList.remove('active'));b.classList.add('active');activeCat=b.dataset.cat;renderProducts()});
function addCart(id){const p=products.find(x=>x.id===id);if(!p)return;let item=cart.find(x=>x.id===id);if(item){if(item.qty>=p.stock)return toast('وصلت للكمية المتوفرة');item.qty++}else cart.push({id,qty:1});renderCart();toast('تمت الإضافة إلى السلة')}
function renderCart(){$('#cartCount').textContent=cart.reduce((s,x)=>s+x.qty,0);let total=0;$('#cartItems').innerHTML=cart.length?cart.map(x=>{const p=products.find(y=>y.id===x.id);if(!p)return '';total+=p.price*x.qty;return `<div class="cart-row"><div><b>${esc(p.name)}</b><small>${money(p.price)}</small></div><div class="qty"><button onclick="changeQty('${x.id}',-1)">−</button>${x.qty}<button onclick="changeQty('${x.id}',1)">+</button></div></div>`}).join(''):'<div class="empty">السلة فارغة حالياً</div>';$('#cartTotal').textContent=money(total)}
function changeQty(id,d){const x=cart.find(y=>y.id===id),p=products.find(y=>y.id===id);if(!x)return;x.qty+=d;if(x.qty<1)cart=cart.filter(y=>y.id!==id);if(p&&x.qty>p.stock)x.qty=p.stock;renderCart()}
$('#cartOpen').onclick=()=>$('#cartModal').classList.add('show');
$$('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).classList.remove('show'));
$('#checkoutBtn').onclick=()=>{if(!cart.length)return toast('السلة فارغة');$('#cartModal').classList.remove('show');$('#checkoutModal').classList.add('show')};
$('#checkoutForm').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));try{const r=await api('/api/order',{method:'POST',body:JSON.stringify({...f,items:cart})});cart=[];renderCart();$('#checkoutModal').classList.remove('show');e.target.reset();await loadProducts();toast('تم استلام طلبك: '+r.order.id)}catch(err){toast(err.message)}};
$('#adminOpen').onclick=()=>{$('#adminModal').classList.add('show');if(token)showDashboard().catch(()=>{token='';localStorage.removeItem('dc_admin')})};
$('#loginForm').onsubmit=async e=>{e.preventDefault();try{const r=await api('/api/login',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});token=r.token;localStorage.setItem('dc_admin',token);await showDashboard()}catch(err){toast(err.message)}};
async function showDashboard(){$('#loginPane').classList.add('hidden');$('#dashboardPane').classList.remove('hidden');await refreshDash()}
async function refreshDash(){const d=await api('/api/dashboard');const s=d.stats;$('#stats').innerHTML=[['إجمالي المبيعات',money(s.revenue)],['الطلبات المعلقة',s.pending],['صافي الربح التقريبي',money(s.profit)],['قيمة المخزون',money(s.stockValue)]].map(x=>`<div class="stat"><small>${x[0]}</small><b>${x[1]}</b></div>`).join('');$('#financeStats').innerHTML=[['المبيعات المكتملة',money(s.revenue)],['المصاريف',money(s.expenses)],['صافي الربح',money(s.profit)],['عدد الطلبات',s.orders]].map(x=>`<div class="stat"><small>${x[0]}</small><b>${x[1]}</b></div>`).join('');$('#recentOrders').innerHTML=tableOrders(d.orders.slice(0,6),false);$('#lowStock').innerHTML=d.products.filter(p=>p.stock<=5).map(p=>`<div class="cart-row"><span>${esc(p.name)}</span><b>${p.stock} متبقي</b></div>`).join('')||'<div class="empty">المخزون جيد حالياً</div>';$('#adminProducts').innerHTML=tableProducts(d.products);$('#allOrders').innerHTML=tableOrders(d.orders,true);$('#expensesList').innerHTML=d.expenses.map(x=>`<div class="cart-row"><span>${esc(x.title)}<small>${esc(x.date)}</small></span><b>${money(x.amount)}</b><button class="small-btn danger" onclick="deleteExpense('${x.id}')">حذف</button></div>`).join('')||'<div class="empty">لا توجد مصاريف مسجلة</div>'}
function tableOrders(rows,actions){if(!rows.length)return '<div class="empty">لا توجد طلبات بعد</div>';return `<table class="table"><thead><tr><th>رقم الطلب</th><th>الزبون</th><th>المبلغ</th><th>الحالة</th>${actions?'<th>تحديث</th>':''}</tr></thead><tbody>${rows.map(o=>`<tr><td>${esc(o.id)}</td><td>${esc(o.customer)}<br>${esc(o.phone)}</td><td>${money(o.total)}</td><td><span class="status ${o.status}">${o.status}</span></td>${actions?`<td><select onchange="updateOrder('${o.id}',this.value)"><option ${o.status==='Pending'?'selected':''}>Pending</option><option ${o.status==='Processing'?'selected':''}>Processing</option><option ${o.status==='Completed'?'selected':''}>Completed</option><option ${o.status==='Cancelled'?'selected':''}>Cancelled</option></select></td>`:''}</tr>`).join('')}</tbody></table>`}
function tableProducts(rows){return `<table class="table"><thead><tr><th>المنتج</th><th>السعر</th><th>المخزون</th><th>القسم</th><th>إجراء</th></tr></thead><tbody>${rows.map(p=>`<tr><td>${esc(p.name)}</td><td>${money(p.price)}</td><td>${p.stock}</td><td>${esc(p.category)}</td><td><div class="admin-actions"><button class="small-btn" onclick="editProduct('${p.id}')">تعديل</button><button class="small-btn danger" onclick="deleteProduct('${p.id}')">حذف</button></div></td></tr>`).join('')}</tbody></table>`}
$('#productForm').onsubmit=async e=>{e.preventDefault();try{await api('/api/products',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();await refreshDash();await loadProducts();toast('تمت إضافة المنتج')}catch(err){toast(err.message)}};
async function editProduct(id){const p=products.find(x=>x.id===id);if(!p)return;const name=prompt('اسم المنتج',p.name);if(name===null)return;const price=prompt('السعر بالدينار',p.price);if(price===null)return;const stock=prompt('الكمية بالمخزن',p.stock);if(stock===null)return;try{await api('/api/products/'+id,{method:'PUT',body:JSON.stringify({name,price,stock})});await refreshDash();await loadProducts();toast('تم تحديث المنتج')}catch(e){toast(e.message)}}
async function deleteProduct(id){if(!confirm('حذف هذا المنتج؟'))return;try{await api('/api/products/'+id,{method:'DELETE'});await refreshDash();await loadProducts();toast('تم حذف المنتج')}catch(e){toast(e.message)}}
async function updateOrder(id,status){try{await api('/api/orders/'+id,{method:'PUT',body:JSON.stringify({status})});await refreshDash();toast('تم تحديث حالة الطلب')}catch(e){toast(e.message)}}
$('#expenseForm').onsubmit=async e=>{e.preventDefault();try{await api('/api/expenses',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();await refreshDash();toast('تم تسجيل المصروف')}catch(err){toast(err.message)}};
async function deleteExpense(id){try{await api('/api/expenses?id='+id,{method:'DELETE'});await refreshDash()}catch(e){toast(e.message)}}
$('#settingsForm').onsubmit=async e=>{e.preventDefault();try{await api('/api/settings',{method:'PUT',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();toast('تم حفظ الإعدادات. استخدم بيانات الدخول الجديدة في المرة القادمة.')}catch(err){toast(err.message)}};
$('#logoutBtn').onclick=async()=>{try{await api('/api/logout',{method:'POST'})}catch{}token='';localStorage.removeItem('dc_admin');$('#dashboardPane').classList.add('hidden');$('#loginPane').classList.remove('hidden');toast('تم تسجيل الخروج')};
$$('.side-tab').forEach(b=>b.onclick=()=>{$$('.side-tab').forEach(x=>x.classList.remove('selected'));b.classList.add('selected');$$('.tab-panel').forEach(x=>x.classList.add('hidden'));$('#'+b.dataset.tab).classList.remove('hidden');$('#dashTitle').textContent=b.textContent});
loadProducts().catch(e=>{$('#products').innerHTML='<div class="empty">شغّل السيرفر حتى يظهر المتجر.</div>'});renderCart();


// DRIP CULT trilingual interface: Arabic, English, Kurdish (Sorani).
const translations = {
  en: {
    'المتجر':'Shop','قصتنا':'Our Story','تواصل':'Contact','السلة':'Cart','لوحة الإدارة ↗':'Admin Dashboard ↗',
    'NEW SEASON / 2026':'NEW SEASON / 2026','مو مجرد ملابس':'More than clothing','هذا أسلوب حياة.':'It is a lifestyle.',
    'اكتشف قطع مختارة بعناية، بتفاصيل بسيطة وحضور ما ينسى.':'Discover carefully selected pieces, refined details and an unforgettable presence.',
    'تسوّق المجموعة':'Shop the Collection','اكتشف المجموعة':'Discover the Collection','الكل':'All','رجالي':'Men','نسائي':'Women','إكسسوارات':'Accessories',
    'قصتنا':'Our Story','الستايل مو بالصوت العالي.':'Style is not about being loud.','الستايل بالتفاصيل.':'Style is in the details.',
    'تجمع بين البساطة، الجودة، والهوية. قطع مصممة حتى تعبر عنك بدون ما تحتاج تشرح.':'DRIP CULT brings together simplicity, quality and identity. Pieces that express who you are without saying a word.',
    'خلك أول من يعرف.':'Be the first to know.','للطلب والاستفسار تواصل ويانا مباشرة.':'For orders and enquiries, get in touch with us.','تواصل واتساب ↗':'Contact on WhatsApp ↗',
    'سلة التسوق':'Shopping Cart','المجموع':'Total','إكمال الطلب':'Checkout','معلومات التوصيل':'Delivery Information','الاسم الكامل':'Full Name',
    'رقم الهاتف':'Phone Number','العنوان بالتفصيل':'Full Address','ملاحظة (اختياري)':'Note (optional)','تأكيد الطلب — الدفع عند الاستلام':'Confirm Order — Cash on Delivery',
    'الدفع حالياً عند الاستلام.':'Payment is currently cash on delivery.','لوحة تحكم DRIP CULT':'DRIP CULT Admin Dashboard','اسم المستخدم':'Username','كلمة المرور':'Password',
    'تسجيل الدخول':'Log In','بيانات الدخول الافتراضية موجودة بملف README.':'Default login details are in the README file.',
    'نظرة عامة':'Overview','المنتجات والمخزون':'Products & Inventory','الطلبات':'Orders','المحاسبة والمصاريف':'Accounting & Expenses',
    'الإعدادات':'Settings','تسجيل خروج':'Log Out','STORE MANAGEMENT':'STORE MANAGEMENT','النظام يعمل':'System Online',
    'إجمالي المبيعات':'Total Sales','الطلبات المعلقة':'Pending Orders','صافي الربح التقريبي':'Estimated Net Profit','قيمة المخزون':'Inventory Value',
    'أحدث الطلبات':'Recent Orders','تنبيه المخزون':'Low Stock Alert','إضافة منتج جديد':'Add New Product','اسم المنتج':'Product Name',
    'القسم':'Category','السعر (د.ع)':'Price (IQD)','الكمية بالمخزن':'Stock Quantity','المقاسات':'Sizes','اللون':'Color',
    'رابط صورة المنتج':'Product Image URL','وصف المنتج':'Product Description','إضافة المنتج':'Add Product','كل المنتجات':'All Products',
    'إدارة الطلبات':'Manage Orders','المبيعات المكتملة':'Completed Sales','المصاريف':'Expenses','صافي الربح':'Net Profit',
    'عدد الطلبات':'Number of Orders','تسجيل مصروف جديد':'Add New Expense','وصف المصروف':'Expense Description','المبلغ (د.ع)':'Amount (IQD)',
    'حفظ المصروف':'Save Expense','سجل المصاريف':'Expense History','تغيير بيانات الدخول':'Change Login Details',
    'اسم المستخدم الجديد':'New Username','كلمة المرور الجديدة (8 أحرف على الأقل)':'New Password (at least 8 characters)',
    'حفظ الإعدادات':'Save Settings','ملاحظة: هذه النسخة تحفظ البيانات على جهاز/سيرفر التشغيل. قبل نشرها للزبائن على الإنترنت، يلزم تفعيل HTTPS وحماية أقوى ونسخ احتياطي منتظم.':'Note: This version stores data on the machine/server running it. Before going live, enable HTTPS, stronger security and regular backups.',
    'جاري تحميل المجموعة...':'Loading collection...','لا توجد منتجات في هذا القسم حالياً.':'No products in this category yet.',
    'السلة فارغة حالياً':'Your cart is empty.','نفد المخزون':'Out of stock','أضف للسلة +':'Add to Cart +',
    'الكمية غير متوفرة: ':'Quantity unavailable: ','أكمل معلومات الطلب':'Please complete the order details',
    'تم استلام طلبك: ':'Your order has been received: ','تمت الإضافة إلى السلة':'Added to cart',
    'وصلت للكمية المتوفرة':'Maximum available quantity reached','السلة فارغة':'Your cart is empty',
    'اسم المستخدم أو كلمة المرور غير صحيحة':'Incorrect username or password','تمت إضافة المنتج':'Product added',
    'تم تحديث المنتج':'Product updated','تم حذف المنتج':'Product deleted','تم تحديث حالة الطلب':'Order status updated',
    'تم تسجيل المصروف':'Expense saved','تم حفظ الإعدادات. استخدم بيانات الدخول الجديدة في المرة القادمة.':'Settings saved. Use your new login details next time.',
    'تم تسجيل الخروج':'Logged out','لا توجد طلبات بعد':'No orders yet','المخزون جيد حالياً':'Stock levels look good',
    'لا توجد مصاريف مسجلة':'No expenses recorded','حذف هذا المنتج؟':'Delete this product?','اسم المنتج':'Product name',
    'السعر بالدينار':'Price in IQD','الكمية بالمخزن':'Stock quantity','أدخل وصف ومبلغ صحيح':'Enter a valid description and amount',
    'أدخل كلمة المرور':'Enter password','اختر القسم':'Choose category'
  },
  ku: {
    'المتجر':'فرۆشگا','قصتنا':'چیرۆکی ئێمە','تواصل':'پەیوەندی','السلة':'سەبەتە','لوحة الإدارة ↗':'بەڕێوەبردن ↗',
    'مو مجرد ملابس':'تەنها جل و بەرگ نییە','هذا أسلوب حياة.':'ئەمە شێوازی ژیانە.','اكتشف قطع مختارة بعناية، بتفاصيل بسيطة وحضور ما ينسى.':'جل و بەرگی هەڵبژێردراو بە کوالێتی و وردەکاریی تایبەت ببینە.',
    'تسوّق المجموعة':'کۆمەڵەکە بکڕە','اكتشف المجموعة':'کۆمەڵەکە ببینە','الكل':'هەموو','رجالي':'پیاوان','نسائي':'ژنان','إكسسوارات':'ئەکسسوارات',
    'الستايل مو بالصوت العالي.':'ستایل بە دەنگی بەرز نییە.','الستايل بالتفاصيل.':'ستایل لە وردەکارییەکانە.','تجمع بين البساطة، الجودة، والهوية. قطع مصممة حتى تعبر عنك بدون ما تحتاج تشرح.':'DRIP CULT سادەیی و کوالێتی و ناسنامە کۆدەکاتەوە. جل و بەرگ بۆ دەربڕینی ستایلی تۆ.',
    'خلك أول من يعرف.':'یەکەم کەس بە کە ئاگادار دەبێت.','للطلب والاستفسار تواصل ويانا مباشرة.':'بۆ داواکاری و پرسیار ڕاستەوخۆ پەیوەندیمان پێوە بکە.','تواصل واتساب ↗':'پەیوەندی واتساپ ↗',
    'سلة التسوق':'سەبەتەی کڕین','المجموع':'کۆی گشتی','إكمال الطلب':'تەواوکردنی داواکاری','معلومات التوصيل':'زانیاری گەیاندن','الاسم الكامل':'ناوی تەواو',
    'رقم الهاتف':'ژمارەی مۆبایل','العنوان بالتفصيل':'ناونیشانی تەواو','ملاحظة (اختياري)':'تێبینی (ئارەزوومەندانە)','تأكيد الطلب — الدفع عند الاستلام':'پشتڕاستکردنەوەی داواکاری — پارەدان لە کاتی وەرگرتن',
    'الدفع حالياً عند الاستلام.':'لە ئێستادا پارەدان لە کاتی وەرگرتنە.','لوحة تحكم DRIP CULT':'بەڕێوەبردنی DRIP CULT','اسم المستخدم':'ناوی بەکارهێنەر','كلمة المرور':'وشەی نهێنی',
    'تسجيل الدخول':'چوونەژوورەوە','بيانات الدخول الافتراضية موجودة بملف README.':'زانیاری چوونەژوورەوەی بنەڕەتی لە README ـە.',
    'نظرة عامة':'پوختە','المنتجات والمخزون':'بەرهەم و کۆگا','الطلبات':'داواکارییەکان','المحاسبة والمصاريف':'ژمێریاری و خەرجییەکان',
    'الإعدادات':'ڕێکخستنەکان','تسجيل خروج':'چوونەدەرەوە','النظام يعمل':'سیستەم کار دەکات','إجمالي المبيعات':'کۆی فرۆشتن','الطلبات المعلقة':'داواکاریی چاوەڕوان','صافي الربح التقريبي':'قازانجی پاک','قيمة المخزون':'بەهای کۆگا',
    'أحدث الطلبات':'دوایین داواکارییەکان','تنبيه المخزون':'ئاگاداری کۆگا','إضافة منتج جديد':'زیادکردنی بەرهەمی نوێ','اسم المنتج':'ناوی بەرهەم',
    'القسم':'بەش','السعر (د.ع)':'نرخ (دینار)','الكمية بالمخزن':'بڕی کۆگا','المقاسات':'قەبارەکان','اللون':'ڕەنگ',
    'رابط صورة المنتج':'بەستەری وێنەی بەرهەم','وصف المنتج':'وەسفی بەرهەم','إضافة المنتج':'زیادکردنی بەرهەم','كل المنتجات':'هەموو بەرهەمەکان',
    'إدارة الطلبات':'بەڕێوەبردنی داواکارییەکان','المبيعات المكتملة':'فرۆشتنی تەواوبوو','المصاريف':'خەرجییەکان','صافي الربح':'قازانجی پاک',
    'عدد الطلبات':'ژمارەی داواکارییەکان','تسجيل مصروف جديد':'تۆمارکردنی خەرجی نوێ','وصف المصروف':'وەسفی خەرجی','المبلغ (د.ع)':'بڕ (دینار)',
    'حفظ المصروف':'پاشەکەوتکردنی خەرجی','سجل المصاريف':'تۆماری خەرجییەکان','تغيير بيانات الدخول':'گۆڕینی زانیاری چوونەژوورەوە',
    'اسم المستخدم الجديد':'ناوی بەکارهێنەری نوێ','كلمة المرور الجديدة (8 أحرف على الأقل)':'وشەی نهێنی نوێ (لانیکەم ٨ پیت)',
    'حفظ الإعدادات':'پاشەکەوتکردنی ڕێکخستنەکان','لا توجد منتجات في هذا القسم حالياً.':'لە ئێستادا بەرهەم لەم بەشەدا نییە.',
    'السلة فارغة حالياً':'سەبەتەکە بەتاڵە','نفد المخزون':'لە کۆگا نەماوە','أضف للسلة +':'زیادکردن بۆ سەبەتە +',
    'أكمل معلومات الطلب':'تکایە زانیاری داواکاری تەواو بکە','تمت الإضافة إلى السلة':'زیادکرا بۆ سەبەتە',
    'السلة فارغة':'سەبەتە بەتاڵە','اسم المستخدم أو كلمة المرور غير صحيحة':'ناوی بەکارهێنەر یان وشەی نهێنی هەڵەیە',
    'تمت إضافة المنتج':'بەرهەم زیادکرا','تم تحديث المنتج':'بەرهەم نوێکرایەوە','تم حذف المنتج':'بەرهەم سڕایەوە',
    'تم تحديث حالة الطلب':'دۆخی داواکاری نوێکرایەوە','تم تسجيل المصروف':'خەرجی تۆمارکرا','تم تسجيل الخروج':'چوویتە دەرەوە',
    'لا توجد طلبات بعد':'هێشتا داواکاری نییە','المخزون جيد حالياً':'دۆخی کۆگا باشە','لا توجد مصاريف مسجلة':'هیچ خەرجییەک تۆمار نەکراوە'
  }
};
let currentLang=localStorage.getItem('dc_lang')||'ar';
const originalTextNodes=new Map();
function applyLanguage(lang){
  currentLang=lang;localStorage.setItem('dc_lang',lang);
  document.documentElement.lang=lang;
  document.documentElement.dir=lang==='en'?'ltr':'rtl';
  document.body.dir=lang==='en'?'ltr':'rtl';
  $$('.lang-btn').forEach(b=>b.classList.toggle('active',b.dataset.lang===lang));
  const dict=translations[lang]||{};
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let node;
  while(node=walker.nextNode()){
    if(!originalTextNodes.has(node))originalTextNodes.set(node,node.nodeValue);
    let value=originalTextNodes.get(node);
    if(lang!=='ar'){
      const keys=Object.keys(dict).sort((a,b)=>b.length-a.length);
      for(const key of keys) value=value.split(key).join(dict[key]);
    }
    node.nodeValue=value;
  }
  $$('[placeholder]').forEach(el=>{
    if(!el.dataset.originalPlaceholder)el.dataset.originalPlaceholder=el.placeholder;
    el.placeholder=lang==='ar'?el.dataset.originalPlaceholder:(dict[el.dataset.originalPlaceholder]||el.dataset.originalPlaceholder);
  });
}
$$('.lang-btn').forEach(b=>b.addEventListener('click',()=>applyLanguage(b.dataset.lang)));
const languageObserver=new MutationObserver(()=>{if(currentLang!=='ar')applyLanguage(currentLang)});
languageObserver.observe(document.body,{childList:true,subtree:true});
applyLanguage(currentLang);


// Store-wide theme editor. Theme is saved on the server and applied to every visitor.
const defaultTheme={bg:'#0b090a',panel:'#151113',accent:'#7f1835',accent2:'#a52c4e',text:'#f6f1f2',muted:'#9a9094'};
function applyTheme(t){
  const theme={...defaultTheme,...(t||{})};
  const rootStyle=document.documentElement.style;
  rootStyle.setProperty('--bg',theme.bg);rootStyle.setProperty('--panel',theme.panel);
  rootStyle.setProperty('--wine',theme.accent);rootStyle.setProperty('--red',theme.accent2);
  rootStyle.setProperty('--silver',theme.text);rootStyle.setProperty('--muted',theme.muted);
  document.body.style.backgroundColor=theme.bg;document.body.style.color=theme.text;
  const preview=$('#themePreview');
  if(preview){preview.style.setProperty('--preview-bg',theme.bg);preview.style.setProperty('--preview-text',theme.text);preview.style.setProperty('--preview-accent',theme.accent)}
  const form=$('#themeForm');
  if(form)Object.entries(theme).forEach(([k,v])=>{if(form.elements[k])form.elements[k].value=v});
}
async function loadPublicTheme(){try{const t=await api('/api/theme');applyTheme(t)}catch{}}
function currentThemeFromForm(){const f=$('#themeForm');return Object.fromEntries(Object.keys(defaultTheme).map(k=>[k,f.elements[k].value]))}
$('#themeForm')?.addEventListener('input',()=>applyTheme(currentThemeFromForm()));
$('#themeForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  try{const saved=await api('/api/theme',{method:'PUT',body:JSON.stringify(currentThemeFromForm())});applyTheme(saved);toast('تم حفظ ألوان الموقع بنجاح')}
  catch(err){toast(err.message)}
});
$('#themeReset')?.addEventListener('click',()=>applyTheme(defaultTheme));
loadPublicTheme();
