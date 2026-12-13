import { getStore } from "@netlify/blobs";

// ============================================================
//  SETTINGS - ye values Netlify ki "Environment variables" me daalein
//  (Site configuration → Environment variables)
//
//  ADMIN_PASSWORD        → admin panel ka password
//  TWILIO_ACCOUNT_SID    → Twilio se (AC se shuru hota hai)
//  TWILIO_AUTH_TOKEN     → Twilio se
//  TWILIO_WHATSAPP_FROM  → +14155238886 (sandbox number)
//  OWNER_PHONE           → +918999453260 (owner ka WhatsApp number)
// ============================================================
const ENV = process.env;
const STATUSES = ["Pending", "Confirmed", "Completed", "Cancelled"];
const STORE_NAME = "arya-bookings";
const BOOKINGS_KEY = "bookings";

// ------------------------------------------------------------
//  HELPERS
// ------------------------------------------------------------
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const html = (body) =>
  new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });

function isAdmin(req) {
  return !!ENV.ADMIN_PASSWORD && req.headers.get("x-admin-password") === ENV.ADMIN_PASSWORD;
}

// Bookings Netlify Blobs (permanent storage) me save hoti hain
async function readBookings() {
  const store = getStore(STORE_NAME);
  const list = await store.get(BOOKINGS_KEY, { type: "json" });
  return list || [];
}

async function saveBookings(list) {
  const store = getStore(STORE_NAME);
  await store.setJSON(BOOKINGS_KEY, list);
}

// 10 digit number ko +91 format me badalna
function normalizePhone(phone) {
  const digits = String(phone).replace(/\D/g, "");
  if (digits.length === 10) return "+91" + digits;
  if (digits.length === 12 && digits.startsWith("91")) return "+" + digits;
  return null;
}

// ------------------------------------------------------------
//  WHATSAPP (Twilio REST API, koi extra package nahi)
// ------------------------------------------------------------
async function sendWhatsApp(to, body) {
  const sid = ENV.TWILIO_ACCOUNT_SID;
  const token = ENV.TWILIO_AUTH_TOKEN;
  const from = ENV.TWILIO_WHATSAPP_FROM;
  if (!sid || !token || !from) throw new Error("Twilio environment variables set nahi hain");
  if (!to) throw new Error("Receiver number set nahi hai (OWNER_PHONE check karein)");

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(sid + ":" + token).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      From: "whatsapp:" + from,
      To: "whatsapp:" + to,
      Body: body,
    }),
  });

  if (!res.ok) {
    throw new Error("Twilio error " + res.status + ": " + (await res.text()));
  }
}

function ownerMessage(b) {
  return `🚗 *Naya Booking - ARYA*
ID: ${b.id}
Naam: ${b.name}
Mobile: ${b.phone}
Car: ${b.car || "-"}
Date: ${b.date || "-"}
Pickup: ${b.location || "-"}`;
}

function customerMessage(b) {
  return `✅ *ARYA Car Rental - Booking Received*

Namaste ${b.name}!
Aapki booking request mil gayi hai.

Booking ID: ${b.id}
Car: ${b.car || "-"}
Date: ${b.date || "-"}
Pickup: ${b.location || "-"}

Hum jaldi hi aapse contact karenge.
Dhanyavaad! 🚗`;
}

// ------------------------------------------------------------
//  PAGES (website + admin panel)
// ------------------------------------------------------------
const CUSTOMER_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>ARYA Car Rental Portal</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap');
:root{--navy:#07131b;--cream:#f4efe3;--gold:#d7ad61;--gold2:#f0cf8a;--text:#17212a}
*{box-sizing:border-box;margin:0;padding:0}html{scroll-behavior:smooth}
body{font-family:Inter,sans-serif;background:var(--cream);color:var(--text)}
nav{height:72px;background:rgba(5,17,24,.98);display:flex;align-items:center;justify-content:space-between;padding:0 6%;position:sticky;top:0;z-index:20;border-bottom:1px solid #b9904e}
.logo{font-family:'Cormorant Garamond';font-size:32px;color:var(--gold2);font-weight:700;letter-spacing:4px;line-height:.75}.logo small{display:block;font:9px Inter;letter-spacing:4px;text-align:center;color:#ddd}
.navlinks{display:flex;gap:30px}.navlinks a{color:#eee;text-decoration:none;font-size:14px}.navlinks a:hover{color:var(--gold2)}
.creator{display:flex;align-items:center;gap:10px;color:#fff;font-size:11px}.avatar{width:42px;height:42px;border-radius:50%;border:2px solid var(--gold);background:#0a1820;color:var(--gold2);display:flex;align-items:center;justify-content:center;font:700 22px 'Cormorant Garamond';flex-shrink:0}
.hero{min-height:610px;background:linear-gradient(90deg,rgba(3,12,18,.92),rgba(3,12,18,.35)),url('https://images.unsplash.com/photo-1493238792000-8113da705763?auto=format&fit=crop&w=1800&q=85') center/cover;display:flex;align-items:center;padding:70px 7% 130px;color:white;position:relative}
.hero h1{font:700 clamp(55px,7vw,88px)/.85 'Cormorant Garamond';max-width:700px;color:#fff}.hero h1 span{color:var(--gold2)}.hero p{max-width:560px;margin:25px 0;font-size:17px;line-height:1.7;color:#eee}
.btn{border:0;background:var(--gold2);color:#111;padding:14px 24px;border-radius:8px;font-weight:700;cursor:pointer}.btn:hover{transform:translateY(-2px)}
.booking{position:absolute;bottom:-48px;left:7%;right:7%;background:#08151e;color:#fff;border:1px solid #3e4b53;border-radius:14px;padding:20px;display:grid;grid-template-columns:1fr 1fr 1fr 1fr auto;gap:12px;box-shadow:0 15px 40px #0004}.field{border:1px solid #42515a;border-radius:8px;padding:10px}.field label{display:block;color:#bda675;font-size:11px;margin-bottom:5px}.field input{background:none;border:0;color:#fff;width:100%;outline:0}
section{padding:110px 7% 70px}.heading{text-align:center;margin-bottom:38px}.heading small{letter-spacing:4px}.heading h2{font:700 55px 'Cormorant Garamond';margin:5px}.heading p{color:#69747a}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}.card{background:#07151e;color:#fff;border-radius:13px;overflow:hidden;box-shadow:0 8px 25px #0002;transition:.25s}.card:hover{transform:translateY(-6px)}.card img{width:100%;height:175px;object-fit:cover}.cardbody{padding:17px}.card h3{font:600 24px 'Cormorant Garamond';color:#fff}.card p{font-size:12px;color:#aeb7bb;margin:4px 0 15px}.price{display:flex;align-items:center;justify-content:space-between;color:var(--gold2);font-weight:700}.mini{padding:9px 13px;border:1px solid var(--gold);background:transparent;color:#fff;border-radius:6px;cursor:pointer}
.features{background:#08151e;color:#fff;display:grid;grid-template-columns:repeat(5,1fr);gap:20px;text-align:center;padding:35px 7%}.feature b{display:block;color:var(--gold2);margin-bottom:6px}.feature span{font-size:11px;color:#adb8bd}
.about{display:grid;grid-template-columns:1fr 1fr;gap:50px;align-items:center}.about h2{font:700 55px 'Cormorant Garamond'}.about p{line-height:1.8;color:#5f686e;margin:15px 0}
footer{background:#06121a;color:#ddd;padding:45px 7% 25px;display:flex;justify-content:space-between;gap:30px}.footlogo{font:700 32px 'Cormorant Garamond';color:var(--gold2)}footer p{font-size:12px;color:#9da8ad;margin-top:8px}
.modal{display:none;position:fixed;inset:0;background:#000b;z-index:50;align-items:center;justify-content:center;padding:20px}.modal.show{display:flex}.box{background:#f4efe3;width:min(430px,100%);padding:30px;border-radius:15px;position:relative}.box h2{font:700 38px 'Cormorant Garamond';margin-bottom:18px}.box input,.box select{width:100%;padding:13px;margin:7px 0;border:1px solid #bbb;border-radius:7px}.close{position:absolute;right:18px;top:14px;font-size:25px;cursor:pointer}
@media(max-width:900px){.grid{grid-template-columns:repeat(2,1fr)}.booking{grid-template-columns:1fr 1fr}.features{grid-template-columns:repeat(2,1fr)}.about{grid-template-columns:1fr}.navlinks{display:none}}
@media(max-width:550px){.grid{grid-template-columns:1fr}.hero{padding-left:5%;padding-right:5%}.booking{left:5%;right:5%}section{padding-left:5%;padding-right:5%}}
</style>
</head>
<body>
<nav>
<div class="logo">ARYA<small>CAR RENTAL PORTAL</small></div>
<div class="navlinks"><a href="#home">Home</a><a href="#cars">Cars</a><a href="#about">About</a><a href="#contact">Contact</a></div>
<div class="creator"><div class="avatar">A</div><span>Created by<br><b>Aryan</b></span></div>
</nav>

<header class="hero" id="home">
<div><small style="letter-spacing:5px;color:#e2c98f">DRIVE YOUR DREAMS</small>
<h1>Rent Premium<br><span>Indian Classic Cars</span></h1>
<p>Experience India's timeless automotive heritage, comfort and character. Choose from our handpicked Indian classic collection and hit the road in style.</p>
<button class="btn" onclick="openBook()">Book Your Ride →</button></div>
<div class="booking">
<div class="field"><label>Pick-up Location</label><input placeholder="Enter city or location"></div>
<div class="field"><label>Drop-off Location</label><input placeholder="Same as pick-up"></div>
<div class="field"><label>Pick-up Date</label><input type="date"></div>
<div class="field"><label>Drop-off Date</label><input type="date"></div>
<button class="btn" onclick="searchCars()">Search Cars →</button>
</div>
</header>

<section id="cars">
<div class="heading"><small>OUR CLASSIC COLLECTION</small><h2>Choose Your Indian Classic</h2><p>8 Indian Classic Cars — Timeless Legends, Ready For You</p></div>
<div class="grid">
<div class="card"><img src="https://www.hindustantimes.com/ht-img/img/2025/07/16/600x800/The_Classic_Ambassador_on_an_early_sunrise_1752666354944_1752666388937_1752666581322.jpg"><div class="cardbody"><h3>Hindustan Ambassador Classic</h3><p>India's Iconic King of Roads</p><div class="price">₹4,999/day <button class="mini" onclick="openBook('Hindustan Ambassador Classic')">Book</button></div></div></div>
<div class="card"><img src="https://www.motorbeam.com/wp-content/uploads/Premier-Padmini-1200x900.jpg"><div class="cardbody"><h3>Premier Padmini</h3><p>The Mumbai Classic</p><div class="price">₹3,999/day <button class="mini" onclick="openBook('Premier Padmini')">Book</button></div></div></div>
<div class="card"><img src="https://delen.s3.ap-southeast-1.amazonaws.com/Contessa_8c3bec0e02.jpg"><div class="cardbody"><h3>Hindustan Contessa Classic</h3><p>Indian Muscle Car Legend</p><div class="price">₹5,499/day <button class="mini" onclick="openBook('Hindustan Contessa Classic')">Book</button></div></div></div>
<div class="card"><img src="https://i.bstr.es/highmotor/2014/12/fiat-1100-delight-700x451.jpg"><div class="cardbody"><h3>Premier Fiat 1100</h3><p>Elegant Vintage Style</p><div class="price">₹4,499/day <button class="mini" onclick="openBook('Premier Fiat 1100')">Book</button></div></div></div>
<div class="card"><img src="https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=900&q=85"><div class="cardbody"><h3>Standard Herald</h3><p>British-Indian Retro Classic</p><div class="price">₹4,799/day <button class="mini" onclick="openBook('Standard Herald')">Book</button></div></div></div>
<div class="card"><img src="https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=900&q=85"><div class="cardbody"><h3>Maruti 800 Vintage</h3><p>India's People's Classic</p><div class="price">₹2,999/day <button class="mini" onclick="openBook('Maruti 800 Vintage')">Book</button></div></div></div>
<div class="card"><img src="https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=900&q=85"><div class="cardbody"><h3>Premier 118 NE</h3><p>Retro Executive Sedan</p><div class="price">₹4,299/day <button class="mini" onclick="openBook('Premier 118 NE')">Book</button></div></div></div>
<div class="card"><img src="https://images.unsplash.com/photo-1503736334956-4c8f8e92946d?auto=format&fit=crop&w=900&q=85"><div class="cardbody"><h3>Maruti Gypsy Classic</h3><p>Legendary Indian 4x4</p><div class="price">₹5,999/day <button class="mini" onclick="openBook('Maruti Gypsy Classic')">Book</button></div></div></div>
</div>
</section>

<div class="features"><div class="feature"><b>🛡 Fully Insured</b><span>Safe & Secure</span></div><div class="feature"><b>◉ 24/7 Support</b><span>Always Here</span></div><div class="feature"><b>🚘 Well Maintained</b><span>Top Condition</span></div><div class="feature"><b>◇ Best Prices</b><span>No Hidden Charges</span></div><div class="feature"><b>⌖ Multiple Locations</b><span>Easy Pickup & Drop</span></div></div>

<section id="about"><div class="about"><div><small style="letter-spacing:4px">ABOUT ARYA</small><h2>Drive Classic.<br>Live Legendary.</h2><p>ARYA Car Rental Portal is a premium concept for people who appreciate timeless automobiles. Browse, select and book your dream classic car through a clean, modern rental experience.</p><button class="btn" onclick="openBook()">Start Booking</button></div><div style="background:#0a1820;color:#fff;border-radius:16px;padding:40px"><h3 style="font:40px 'Cormorant Garamond';color:#e5c37e">Created by Aryan</h3><p style="color:#bbc3c6;line-height:1.8">Designed as a student project / portfolio-ready car rental portal with classic luxury styling.</p></div></div></section>

<footer id="contact"><div><div class="footlogo">ARYA</div><p>Indian Classic Car Rental · Drive Classic. Live Legendary.</p></div><div><b>Quick Links</b><p>Home · Cars · About · Contact</p></div><div><b>Created by Aryan 👑</b><p>© 2026 ARYA Car Rental Portal</p></div></footer>

<div class="modal" id="modal"><div class="box"><span class="close" onclick="closeBook()">×</span><h2>Reserve Your Ride</h2><p id="selectedCar" style="margin-bottom:10px;color:#6d604b"></p><input id="name" placeholder="Your Name"><input id="phone" placeholder="Mobile Number"><input id="date" type="date"><select id="location"><option value="">Select Pickup Location</option><option>Chalisgaon</option><option>Jalgaon</option><option>Nashik</option><option>Mumbai</option><option>Pune</option><option>Delhi</option></select><button class="btn" style="width:100%;margin-top:10px" onclick="confirmBook()">Confirm Booking</button></div></div>

<script>
const modal=document.getElementById('modal');
let selectedCar='';
function openBook(car=''){
  selectedCar=car;
  modal.classList.add('show');
  document.getElementById('selectedCar').textContent=car?'Selected car: '+car:'Select your preferred classic car.';
}
function closeBook(){modal.classList.remove('show')}
async function confirmBook(){
  const name=document.getElementById('name').value.trim();
  const phone=document.getElementById('phone').value.trim();
  const date=document.getElementById('date').value;
  const location=document.getElementById('location').value;
  if(!name||!phone){alert('Please enter your name and mobile number.');return}
  try{
    const res=await fetch('/api/book',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:name,phone:phone,car:selectedCar,date:date,location:location})
    });
    const data=await res.json();
    if(!res.ok){alert(data.error);return}
    alert(data.customerNotified
      ?'Booking ho gayi! Aapki ID: '+data.bookingId+'. Confirmation WhatsApp par bhej diya gaya hai.'
      :'Booking ho gayi! Aapki ID: '+data.bookingId+'. ARYA Car Rental aapse jaldi contact karega.');
    document.getElementById('name').value='';
    document.getElementById('phone').value='';
    closeBook();
  }catch(e){
    alert('Server se connect nahi ho paya. Thodi der baad try karein.');
  }
}
function searchCars(){document.getElementById('cars').scrollIntoView({behavior:'smooth'});alert('Showing our available classic cars.')}
window.onclick=e=>{if(e.target===modal)closeBook()}
</script>
</body>
</html>`;

const ADMIN_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>ARYA Admin Panel</title>
<style>
body{font-family:Arial,sans-serif;background:#f4efe3;margin:0;padding:20px;color:#17212a}
h1{color:#07131b;font-size:24px;margin:0}
.box{background:#fff;border-radius:10px;padding:20px;box-shadow:0 4px 12px #0002;overflow-x:auto}
table{width:100%;border-collapse:collapse;min-width:1000px}
th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left;font-size:14px;vertical-align:middle}
th{background:#07131b;color:#f0cf8a}
input{padding:10px;font-size:15px;border:1px solid #ccc;border-radius:6px}
select{padding:6px;border-radius:5px;border:1px solid #ccc}
.top{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:15px}
.btn{background:#d7ad61;color:#111;padding:10px 16px;border:0;border-radius:6px;font-weight:bold;cursor:pointer}
.del{background:#c0392b;color:#fff;border:0;padding:6px 10px;border-radius:5px;cursor:pointer}
.live{font-size:13px;color:#2e7d32}
.new td{background:#fff8e1}
</style>
</head>
<body>

<div id="login" class="box" style="max-width:350px;margin:80px auto">
  <h2>Admin Login</h2>
  <input id="pass" type="password" placeholder="Admin password" style="width:100%;margin:10px 0;box-sizing:border-box">
  <button class="btn" onclick="login()" style="width:100%">Login</button>
</div>

<div id="panel" style="display:none">
  <div class="top">
    <div>
      <h1>ARYA Bookings (<span id="count">0</span>)</h1>
      <span class="live">● Live: har 10 second me auto update</span>
    </div>
    <button class="btn" onclick="loadBookings()">Refresh</button>
  </div>
  <div class="box">
    <table>
      <thead>
        <tr><th>#</th><th>Name</th><th>Mobile</th><th>Car</th><th>Date</th><th>Pickup</th><th>Booked On</th><th>WhatsApp</th><th>Status</th><th>Action</th></tr>
      </thead>
      <tbody id="rows"></tbody>
    </table>
  </div>
</div>

<script>
let password='';
let loggedIn=false;
const STATUSES=['Pending','Confirmed','Completed','Cancelled'];

function esc(s){
  return String(s||'-').replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

async function login(){
  const pwd=document.getElementById('pass').value;
  const ok=await loadBookings(pwd);
  if(ok){
    password=pwd;
    loggedIn=true;
    document.getElementById('login').style.display='none';
    document.getElementById('panel').style.display='block';
  }else{
    alert('Wrong password');
  }
}

async function loadBookings(pwd){
  if(pwd===undefined) pwd=password;
  const res=await fetch('/api/bookings',{headers:{'x-admin-password':pwd}});
  if(!res.ok) return false;
  render(await res.json());
  return true;
}

function render(list){
  document.getElementById('count').textContent=list.length;
  if(!list.length){
    document.getElementById('rows').innerHTML='<tr><td colspan="10">Abhi koi booking nahi hai</td></tr>';
    return;
  }
  document.getElementById('rows').innerHTML=list.map(function(b,i){
    const status=b.status||'Pending';
    const n=b.notified||{};
    const opts=STATUSES.map(function(s){
      return '<option'+(s===status?' selected':'')+'>'+s+'</option>';
    }).join('');
    return '<tr class="'+(status==='Pending'?'new':'')+'">'
      +'<td>'+(i+1)+'</td>'
      +'<td>'+esc(b.name)+'</td>'
      +'<td>'+esc(b.phone)+'</td>'
      +'<td>'+esc(b.car)+'</td>'
      +'<td>'+esc(b.date)+'</td>'
      +'<td>'+esc(b.location)+'</td>'
      +'<td>'+new Date(b.createdAt).toLocaleString('en-IN')+'</td>'
      +'<td>'+(n.customer?'✅ Customer':'❌ Customer')+'<br>'+(n.owner?'✅ Owner':'❌ Owner')+'</td>'
      +'<td><select onchange="updateStatus('+b.id+', this.value)">'+opts+'</select></td>'
      +'<td><button class="del" onclick="deleteBooking('+b.id+')">Delete</button></td>'
      +'</tr>';
  }).join('');
}

async function updateStatus(id,status){
  await fetch('/api/bookings/'+id,{
    method:'PATCH',
    headers:{'Content-Type':'application/json','x-admin-password':password},
    body:JSON.stringify({status:status})
  });
  loadBookings();
}

async function deleteBooking(id){
  if(!confirm('Yeh booking delete karni hai?')) return;
  await fetch('/api/bookings/'+id,{
    method:'DELETE',
    headers:{'x-admin-password':password}
  });
  loadBookings();
}

setInterval(function(){ if(loggedIn) loadBookings(); },10000);
</script>
</body>
</html>`;

// ------------------------------------------------------------
//  BOOKING LOGIC
// ------------------------------------------------------------
async function handleBook(req) {
  const data = await req.json().catch(() => ({}));
  const { name, phone, car, date, location } = data;
  const cleanPhone = normalizePhone(phone || "");

  if (!name || !cleanPhone) {
    return json({ error: "Naam aur 10 digit mobile number daliye" }, 400);
  }

  const booking = {
    id: Date.now(),
    name: String(name).trim(),
    phone: cleanPhone,
    car: car || "",
    date: date || "",
    location: location || "",
    status: "Pending",
    notified: { owner: false, customer: false },
    createdAt: new Date().toISOString(),
  };

  // Pehle booking save karo, taaki WhatsApp fail hone par bhi data safe rahe
  const bookings = await readBookings();
  bookings.push(booking);
  await saveBookings(bookings);

  try {
    await sendWhatsApp(ENV.OWNER_PHONE, ownerMessage(booking));
    booking.notified.owner = true;
  } catch (err) {
    console.error("Owner ko WhatsApp fail:", err.message);
  }

  try {
    await sendWhatsApp(cleanPhone, customerMessage(booking));
    booking.notified.customer = true;
  } catch (err) {
    console.error("Customer ko WhatsApp fail:", err.message);
  }

  await saveBookings(bookings);
  return json({
    success: true,
    bookingId: booking.id,
    customerNotified: booking.notified.customer,
  });
}

// ------------------------------------------------------------
//  ROUTER (sab requests yahin aati hain, netlify.toml ke redirect se)
// ------------------------------------------------------------
export default async (req) => {
  const url = new URL(req.url);
  // Redirect ke baad path me function ka prefix aa sakta hai, use hata dete hain
  let route = url.pathname.replace(/^\/\.netlify\/functions\/api/, "");
  if (route === "") route = "/";
  const method = req.method;

  try {
    // Pages
    if (method === "GET" && (route === "/" || route === "/index.html")) {
      return html(CUSTOMER_PAGE);
    }
    if (method === "GET" && (route === "/admin" || route === "/admin.html" || route === "/admin/")) {
      return html(ADMIN_PAGE);
    }

    // Customer booking
    if (method === "POST" && route === "/api/book") {
      return await handleBook(req);
    }

    // Admin: saari bookings
    if (route === "/api/bookings" && method === "GET") {
      if (!isAdmin(req)) return json({ error: "Wrong password" }, 401);
      return json(await readBookings());
    }

    // Admin: status badalna / delete karna
    const match = route.match(/^\/api\/bookings\/(\d+)$/);
    if (match) {
      if (!isAdmin(req)) return json({ error: "Wrong password" }, 401);
      const id = match[1];

      if (method === "PATCH") {
        const { status } = await req.json().catch(() => ({}));
        if (!STATUSES.includes(status)) return json({ error: "Invalid status" }, 400);

        const bookings = await readBookings();
        const booking = bookings.find((b) => String(b.id) === id);
        if (!booking) return json({ error: "Booking nahi mili" }, 404);

        booking.status = status;
        await saveBookings(bookings);
        return json({ success: true });
      }

      if (method === "DELETE") {
        const list = (await readBookings()).filter((b) => String(b.id) !== id);
        await saveBookings(list);
        return json({ success: true });
      }
    }

    return json({ error: "Not found" }, 404);
  } catch (err) {
    console.error(err);
    return json({ error: "Server error" }, 500);
  }
};
