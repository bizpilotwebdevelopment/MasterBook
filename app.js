(() => {
  "use strict";
  const cfg = window.MASTER_BOOK_CONFIG || {};
  const configured = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("PASTE_") && !cfg.SUPABASE_ANON_KEY.includes("PASTE_");
  const db = configured && window.supabase ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
  let currentUser = null, authMode = "login", selectedBusiness = null, selectedService = null;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money = value => "R " + Number(value || 0).toLocaleString("en-ZA",{minimumFractionDigits:2,maximumFractionDigits:2});
  const dateTime = value => new Date(value).toLocaleString("en-ZA",{dateStyle:"medium",timeStyle:"short"});
  const toast = (msg, error=false) => { const t=$("toast");t.textContent=msg;t.className="toast show"+(error?" error":"");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.className="toast",4200); };
  const needDb = () => { if(!db){toast("Add your Supabase URL and anon key in config.js first.",true);return false;}return true; };
  const showView = view => {
    document.querySelectorAll(".view").forEach(v=>v.classList.remove("active"));
    const target=$("view-"+view); if(target) target.classList.add("active");
    document.querySelectorAll(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
    document.querySelector(".main-nav").classList.remove("open");
    window.scrollTo({top:0,behavior:"smooth"});
    if(view==="discover") loadBusinesses();
    if(view==="dashboard") renderDashboard();
  };
  const openAuth = mode => { setAuthMode(mode||"login");$("authModal").classList.add("open");$("authModal").setAttribute("aria-hidden","false"); };
  const closeAuth = () => {$("authModal").classList.remove("open");$("authModal").setAttribute("aria-hidden","true");};
  function setAuthMode(mode){
    authMode=mode;
    $("showLogin").classList.toggle("selected",mode==="login");
    $("showSignup").classList.toggle("selected",mode==="signup");
    $("nameLabel").classList.toggle("hidden",mode!=="signup");
    $("fullName").required=mode==="signup";
    $("authTitle").textContent=mode==="login"?"Welcome back.": "Create your Master Book account.";
    $("authEyebrow").textContent=mode==="login"?"WELCOME BACK":"GET STARTED";
    $("authSubmit").textContent=mode==="login"?"Log in":"Create account";
    $("password").autocomplete=mode==="login"?"current-password":"new-password";
  }
  async function refreshUser(){
    if(!db)return;
    const {data:{session}}=await db.auth.getSession();
    currentUser=session?.user||null;
    updateAuthButtons();
  }
  function updateAuthButtons(){
    $("loginOpen").textContent=currentUser?"Dashboard":"Log in";
    $("signupOpen").textContent=currentUser?"Account":"Get started ↗";
  }
  async function loadBusinesses(){
    const host=$("businessResults"); if(!needDb())return;
    host.innerHTML='<div class="empty-state">Loading businesses…</div>';
    const term=$("businessSearch").value.trim();
    let query=db.from("businesses").select("id,name,category,description,services(id,name,description,duration_minutes,price,is_active)").eq("is_active",true).order("name");
    if(term) query=query.or(`name.ilike.%${term}%,category.ilike.%${term}%,description.ilike.%${term}%`);
    const {data,error}=await query;
    if(error){host.innerHTML='<div class="empty-state">Could not load businesses. '+esc(error.message)+'</div>';return;}
    if(!data?.length){host.innerHTML='<div class="empty-state">No businesses found yet. Business listings will appear here when providers register.</div>';return;}
    host.innerHTML=data.map(b=>`<article class="business-card"><span class="category-pill">${esc(b.category||"OTHER")}</span><h3>${esc(b.name)}</h3><p>${esc(b.description||"Explore services and available appointments.")}</p><p><strong>${(b.services||[]).filter(s=>s.is_active).length}</strong> active services</p><button class="btn btn-blue" data-open-business="${b.id}">View services ↗</button></article>`).join("");
    host.querySelectorAll("[data-open-business]").forEach(btn=>btn.addEventListener("click",()=>showBusinessServices(data.find(x=>x.id===btn.dataset.openBusiness))));
  }
  function showBusinessServices(b){
    selectedBusiness=b;
    const services=(b.services||[]).filter(s=>s.is_active);
    const host=$("businessResults");
    host.innerHTML=`<div class="panel wide"><button class="btn btn-outline" id="backBusinesses">← All businesses</button><span class="category-pill">${esc(b.category||"OTHER")}</span><h2 style="margin-top:15px">${esc(b.name)}</h2><p class="muted">${esc(b.description||"")}</p><div class="business-grid">${services.map(s=>`<article class="business-card"><h3>${esc(s.name)}</h3><p>${esc(s.description||"")}</p><p><strong>${s.duration_minutes} minutes</strong> · ${money(s.price)}</p><button class="btn btn-gold" data-service="${s.id}">Choose service ↗</button></article>`).join("")||'<div class="empty-state">No active services listed yet.</div>'}</div></div>`;
    $("backBusinesses").onclick=loadBusinesses;
    host.querySelectorAll("[data-service]").forEach(btn=>btn.addEventListener("click",()=>{selectedService=services.find(s=>s.id===btn.dataset.service);showBookingPanel();}));
  }
  async function showBookingPanel(){
    if(!currentUser){openAuth("login");toast("Log in before booking.");return;}
    const host=$("businessResults");
    host.innerHTML=`<div class="panel wide"><button class="btn btn-outline" id="backServices">← Services</button><h2 style="margin-top:18px">Book ${esc(selectedService.name)}</h2><p class="muted">${esc(selectedBusiness.name)} · ${selectedService.duration_minutes} minutes · ${money(selectedService.price)}</p><div class="field-grid"><div class="field"><label for="bookingDate">Choose a date</label><input id="bookingDate" type="date" min="${new Date().toISOString().slice(0,10)}"></div><div class="field"><label for="bookingNotes">Notes (optional)</label><input id="bookingNotes" maxlength="2000" placeholder="Anything the provider should know?"></div></div><button id="findSlots" class="btn btn-blue">Show available times</button><div id="slotResults"></div></div>`;
    $("backServices").onclick=()=>showBusinessServices(selectedBusiness);
    $("findSlots").onclick=loadSlots;
  }
  async function loadSlots(){
    const date=$("bookingDate").value;if(!date){toast("Choose a date first.",true);return;}
    const host=$("slotResults");host.innerHTML='<p class="muted">Checking availability…</p>';
    const {data,error}=await db.rpc("get_available_slots",{p_business_id:selectedBusiness.id,p_service_id:selectedService.id,p_date:date});
    if(error){host.innerHTML=`<p class="muted">${esc(error.message)}</p>`;return;}
    if(!data?.length){host.innerHTML='<div class="empty-state">No available times on this date. Try another day.</div>';return;}
    host.innerHTML='<h3 style="font:700 14px Manrope;margin:20px 0 5px">Available times</h3><div class="slot-list">'+data.map((s,i)=>`<button class="slot-btn" data-slot="${i}">${new Date(s.slot_start).toLocaleTimeString("en-ZA",{hour:"2-digit",minute:"2-digit"})}</button>`).join("")+'</div><p class="muted">Choose a time to confirm your appointment.</p>';
    host.querySelectorAll("[data-slot]").forEach(btn=>btn.onclick=async()=>{
      const slot=data[Number(btn.dataset.slot)];btn.disabled=true;
      const {data:bookingData,error}=await db.rpc("create_booking",{p_business_id:selectedBusiness.id,p_service_id:selectedService.id,p_start_at:slot.slot_start,p_notes:$("bookingNotes").value||null});
      if(error){toast(error.message,true);btn.disabled=false;return;}
      const appointmentId=typeof bookingData==="string"?bookingData:(bookingData?.id||bookingData?.appointment_id||bookingData?.[0]?.id);
      if(appointmentId){
        const {error:mailError}=await db.functions.invoke("send-appointment-email",{body:{appointment_id:appointmentId,action:"confirmed"}});
        if(mailError)console.warn("Booking confirmed, but confirmation email could not be sent:",mailError.message);
      } else {
        console.warn("Booking confirmed, but the booking RPC did not return an appointment ID; email notification was skipped.");
      }
      toast("Your appointment is confirmed."+(appointmentId?" A confirmation email will be sent if email notifications are configured.":""));
      showView("dashboard");
    });
  }
  async function renderDashboard(){
    const host=$("dashboardContent");if(!needDb())return;if(!currentUser){openAuth("login");showView("home");return;}
    $("dashboardTitle").textContent="Welcome back";
    $("dashboardSubtitle").textContent=currentUser.email||"Your Master Book workspace";
    host.innerHTML='<div class="empty-state">Loading your workspace…</div>';
    const [{data:businesses,error:be},{data:profile}]=await Promise.all([
      db.from("businesses").select("id,name,category,description,email,phone,timezone,is_active").eq("owner_id",currentUser.id),
      db.from("profiles").select("full_name").eq("id",currentUser.id).maybeSingle()
    ]);
    const isOwner=!!businesses?.length;
    const {data:clientBookings}=await db.from("appointments").select("id,business_id,service_id,start_at,end_at,status,notes,businesses(name),services(name,price)").eq("client_id",currentUser.id).order("start_at",{ascending:false}).limit(100);
    if(be){host.innerHTML=`<div class="empty-state">${esc(be.message)}</div>`;return;}
    host.innerHTML=`<div class="dashboard-grid">
      <section class="panel"><h2>Your profile</h2><p class="muted">${esc(profile?.full_name||currentUser.email)}</p><p class="muted">${esc(currentUser.email)}</p><span class="category-pill">${isOwner?"BUSINESS PROVIDER":"CLIENT ACCOUNT"}</span></section>
      <section class="panel"><h2>${isOwner?"Your business":"Become a provider"}</h2>${isOwner?businesses.map(b=>`<p><strong>${esc(b.name)}</strong><br><span class="muted">${esc(b.category||"Other")} · ${b.is_active?"Active":"Inactive"}</span></p>`).join(""):'<p class="muted">Create a business profile, add services and set your availability.</p>'}<button id="toggleBusinessForm" class="btn btn-gold">${isOwner?"Add another business":"Register a business"} ↗</button></section>
      <section class="panel wide" id="businessFormPanel" hidden><h2>Business registration</h2><form id="businessForm"><div class="field-grid"><div class="field"><label>Business name</label><input name="name" required maxlength="100"></div><div class="field"><label>Category</label><select name="category"><option>Investment advisory</option><option>Financial planning</option><option>Wealth management</option><option>Business investment</option><option>Property investment</option><option>Agricultural investment</option><option>Beauty and wellness</option><option>Healthcare</option><option>Education and tutoring</option><option>Professional services</option><option>Home services</option><option>Other</option></select></div><div class="field"><label>Contact email</label><input name="email" type="email"></div><div class="field"><label>Contact phone</label><input name="phone" type="tel"></div></div><div class="field"><label>Description</label><textarea name="description" maxlength="1500" placeholder="Describe your business and the services you offer"></textarea></div><button class="btn btn-blue">Create business</button></form></section>
      ${isOwner?`<section class="panel wide"><h2>Manage your businesses</h2><div class="business-grid">${businesses.map(b=>`<article class="business-card"><h3>${esc(b.name)}</h3><p>${esc(b.category||"Other")}</p><button class="btn btn-outline" data-manage-business="${b.id}">Manage services & hours</button></article>`).join("")}</div><div id="managePanel"></div></section>`:""}
      <section class="panel wide"><h2>Your appointments</h2><div id="clientBookings">${renderBookingTable(clientBookings||[],false)}</div></section>
      ${isAdminSlot()}
    </div>`;
    $("toggleBusinessForm").onclick=()=>{$("businessFormPanel").hidden=!$("businessFormPanel").hidden;};
    $("businessForm").onsubmit=createBusiness;
    host.querySelectorAll("[data-manage-business]").forEach(btn=>btn.onclick=()=>manageBusiness(businesses.find(b=>b.id===btn.dataset.manageBusiness)));
    wireCancelButtons(host);
    checkAdmin(host);
  }
  function isAdminSlot(){return '<section class="panel wide" id="adminPanel" hidden><h2>Platform administration</h2><p class="muted">Administrator access is enabled for this account.</p><div id="adminStats"></div></section>';}
  function renderBookingTable(rows,owner){
    if(!rows.length)return '<div class="empty-state">No appointments to show yet.</div>';
    return `<div class="table-wrap"><table><thead><tr><th>APPOINTMENT</th><th>${owner?"CLIENT":"BUSINESS"}</th><th>DATE & TIME</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>${rows.map(a=>`<tr><td><strong>${esc(a.services?.name||"Service")}</strong></td><td>${esc(owner?(a.profiles?.full_name||"Client"):(a.businesses?.name||"Business"))}</td><td>${dateTime(a.start_at)}</td><td><span class="status ${esc(a.status)}">${esc(a.status)}</span></td><td>${a.status==="confirmed"||a.status==="pending"?`<button class="btn btn-outline" data-cancel="${a.id}">Cancel</button>`:"—"}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function wireCancelButtons(host){host.querySelectorAll("[data-cancel]").forEach(btn=>btn.onclick=async()=>{
    if(!confirm("Cancel this appointment?"))return;
    const appointmentId=btn.dataset.cancel;
    const {error}=await db.rpc("cancel_booking",{p_appointment_id:appointmentId});
    if(error){toast(error.message,true);return;}
    const {error:mailError}=await db.functions.invoke("send-appointment-email",{body:{appointment_id:appointmentId,action:"cancelled"}});
    if(mailError)console.warn("Appointment cancelled, but cancellation email could not be sent:",mailError.message);
    toast("Appointment cancelled."+(mailError?" Email notification could not be sent.":""));
    renderDashboard();
  });}
  async function createBusiness(e){
    e.preventDefault();const form=new FormData(e.target);const name=form.get("name").trim();
    const slug=name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-"+Math.random().toString(36).slice(2,6);
    const {data,error}=await db.from("businesses").insert({owner_id:currentUser.id,name,slug,category:form.get("category"),description:form.get("description"),email:form.get("email"),phone:form.get("phone")}).select().single();
    if(error){toast(error.message,true);return;}
    const defaults=[0,1,2,3,4,5,6].map(day=>({business_id:data.id,day_of_week:day,open_time:"09:00",close_time:"17:00",is_closed:day===0}));
    const {error:hourError}=await db.from("business_hours").insert(defaults);
    if(hourError)toast("Business created, but opening hours need attention: "+hourError.message,true);
    else toast("Business profile created. Add your services next.");
    renderDashboard();
  }
  async function manageBusiness(b){
    const host=$("managePanel");host.innerHTML=`<div class="panel" style="margin-top:18px"><h2>${esc(b.name)} — services</h2><form id="serviceForm"><div class="field-grid"><div class="field"><label>Service name</label><input name="name" required></div><div class="field"><label>Duration (minutes)</label><input name="duration" type="number" min="15" step="15" value="30" required></div><div class="field"><label>Price (ZAR)</label><input name="price" type="number" min="0" step=".01" value="0" required></div></div><div class="field"><label>Description</label><textarea name="description"></textarea></div><button class="btn btn-blue">Add service</button></form><div id="serviceList" style="margin-top:20px"></div><h2 style="margin-top:28px">Weekly opening hours</h2><div id="hoursEditor"></div><button id="saveHours" class="btn btn-gold">Save opening hours</button></div>`;
    const {data:services}=await db.from("services").select("*").eq("business_id",b.id).order("created_at");
    $("serviceList").innerHTML=(services||[]).map(s=>`<p class="muted"><strong>${esc(s.name)}</strong> · ${s.duration_minutes} min · ${money(s.price)} ${s.is_active?"":"(inactive)"}</p>`).join("")||'<p class="muted">No services added yet.</p>';
    $("serviceForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const {error}=await db.from("services").insert({business_id:b.id,name:f.get("name"),description:f.get("description"),duration_minutes:Number(f.get("duration")),price:Number(f.get("price"))});if(error)toast(error.message,true);else{toast("Service added.");manageBusiness(b);}};
    const days=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
    const {data:hours}=await db.from("business_hours").select("*").eq("business_id",b.id);
    $("hoursEditor").innerHTML=days.map((d,i)=>{const h=hours?.find(x=>x.day_of_week===i)||{open_time:"09:00",close_time:"17:00",is_closed:i===0};return `<div class="hour-row" data-day="${i}"><strong>${d}</strong><input type="time" class="open" value="${h.open_time.slice(0,5)}"><input type="time" class="close" value="${h.close_time.slice(0,5)}"><label><input type="checkbox" class="closed" ${h.is_closed?"checked":""}> Closed</label></div>`;}).join("");
    $("saveHours").onclick=async()=>{const rows=[...$("hoursEditor").querySelectorAll(".hour-row")];for(const row of rows){const obj={business_id:b.id,day_of_week:Number(row.dataset.day),open_time:row.querySelector(".open").value,close_time:row.querySelector(".close").value,is_closed:row.querySelector(".closed").checked};const {error}=await db.from("business_hours").upsert(obj,{onConflict:"business_id,day_of_week"});if(error){toast(error.message,true);return;}}toast("Opening hours saved.");};
    const {data:appointments}=await db.from("appointments").select("id,start_at,end_at,status,notes,services(name),profiles(full_name)").eq("business_id",b.id).order("start_at",{ascending:true}).limit(100);
    host.insertAdjacentHTML("beforeend",`<div class="panel" style="margin-top:18px"><h2>Business appointments</h2><div id="ownerAppointments">${renderBookingTable(appointments||[],true)}</div></div>`);
    wireCancelButtons(host);
  }
  async function checkAdmin(host){
    const {data,error}=await db.from("platform_admins").select("user_id").eq("user_id",currentUser.id).maybeSingle();
    if(error||!data)return;
    $("adminPanel").hidden=false;
    const [{count:users},{count:businesses},{count:appointments}]=await Promise.all([
      db.from("profiles").select("*",{count:"exact",head:true}),
      db.from("businesses").select("*",{count:"exact",head:true}),
      db.from("appointments").select("*",{count:"exact",head:true})
    ]);
    $("adminStats").innerHTML=`<div class="feature-grid"><article class="feature-card"><span>REGISTERED USERS</span><h3>${users??"—"}</h3></article><article class="feature-card"><span>BUSINESSES</span><h3>${businesses??"—"}</h3></article><article class="feature-card"><span>APPOINTMENTS</span><h3>${appointments??"—"}</h3></article></div>`;
  }
  async function authSubmit(e){
    e.preventDefault();if(!needDb())return;
    const email=$("email").value.trim(),password=$("password").value;
    let result;
    if(authMode==="signup"){
      result=await db.auth.signUp({email,password,options:{data:{full_name:$("fullName").value.trim()}}});
    }else result=await db.auth.signInWithPassword({email,password});
    if(result.error){toast(result.error.message,true);return;}
    if(authMode==="signup"&&!result.data.session){toast("Account created. Check your email to confirm your address.");closeAuth();return;}
    currentUser=result.data.user;closeAuth();updateAuthButtons();toast(authMode==="signup"?"Welcome to Master Book.":"You are signed in.");showView("dashboard");
  }
  async function logout(){if(!db)return;const {error}=await db.auth.signOut();if(error){toast(error.message,true);return;}currentUser=null;updateAuthButtons();toast("You have logged out.");showView("home");}
  document.addEventListener("click",e=>{
    const view=e.target.closest("[data-view]");if(view){e.preventDefault();showView(view.dataset.view);}
    if(e.target.matches("[data-close-modal]"))closeAuth();
  });
  $("loginOpen").onclick=()=>currentUser?showView("dashboard"):openAuth("login");
  $("signupOpen").onclick=()=>currentUser?showView("dashboard"):openAuth("signup");
  $("businessStart").onclick=()=>currentUser?showView("dashboard"):openAuth("signup");
  $("showLogin").onclick=()=>setAuthMode("login");$("showSignup").onclick=()=>setAuthMode("signup");
  $("authForm").onsubmit=authSubmit;$("logoutBtn").onclick=logout;
  $("searchBtn").onclick=loadBusinesses;$("businessSearch").addEventListener("keydown",e=>{if(e.key==="Enter")loadBusinesses();});
  $("menuToggle").onclick=()=>$("mainNav").classList.toggle("open");
  $("year").textContent=new Date().getFullYear();
  if(db){refreshUser();db.auth.onAuthStateChange((_event,session)=>{currentUser=session?.user||null;updateAuthButtons();});}
  else setTimeout(()=>toast("Setup needed: add your Supabase URL and anon key in config.js."),700);
})();