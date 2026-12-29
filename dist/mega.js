"use strict";
(()=>{
 const bar=document.querySelector(".category-nav");
 if(!bar||!Array.isArray(window.DAYBASKET_CATALOG))return;
 const nav=bar.querySelector(".cat-nav-inner");
 const toggles=[...nav.querySelectorAll("[data-mega]")],products=window.DAYBASKET_CATALOG;
 const departments=[
  {name:"All departments",category:"",subtitle:"Explore the whole market, from fresh groceries to home essentials.",image:"hero",tone:"#f7e7dd"},
  {name:"Fresh produce",category:"Fruits & vegetables",subtitle:"Fruit, leafy greens and vegetables for your everyday cooking.",image:"bananas",tone:"#fae7dc"},
  {name:"Dairy & breakfast",category:"Dairy & breakfast",subtitle:"Milk, eggs, bread and breakfast essentials.",image:"milk",tone:"#e7edf9"},
  {name:"Pantry staples",category:"Pantry staples",subtitle:"Rice, atta, lentils and wholesome pantry essentials.",image:"rice",tone:"#f7ecdb"},
  {name:"Snacks & treats",category:"Snacks & treats",subtitle:"Crunchy snacks and little sweet treats.",image:"chips",tone:"#fae3d9"},
  {name:"Drinks",category:"Drinks",subtitle:"Refresh your day with drinks from our market.",image:"juice",tone:"#f9efd5"},
  {name:"Home essentials",category:"Home essentials",subtitle:"Convenient everyday household essentials.",image:"handwash",tone:"#eae6f7"},
  {name:"DayBasket Originals",category:"DayBasket Originals",subtitle:"Illustrative regional ingredient kits for home cooking.",image:"db-original-shukto-kit",tone:"#f5e2d5"}
 ];
 const icons={arrow:'<path d="m9 18 6-6-6-6"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',heart:'<path d="M12 21 4 13C-1 8 6 2 12 8c6-6 13 0 8 5Z"/>',bag:'<path d="M5 8h14l2 13H3L5 8zm4 0V6a3 3 0 0 1 6 0v2"/>',tag:'<path d="M3 4h9l9 9-8 8-10-10V4Z"/><circle cx="7.5" cy="8.5" r="1"/>'};
 const svg=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[n]+'</svg>';
 const esc=v=>String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
 const money=n=>"₹"+Number(n).toLocaleString("en-IN");
 const shop=(d,extra={})=>{const p=new URLSearchParams(extra);if(d.category)p.set("category",d.category);return "/shop.html"+(p.size?"?"+p.toString():"")};
 const details=p=>"/product.html?id="+encodeURIComponent(p.id);
 const stockKnown=p=>typeof p.stock==="number"&&Number.isFinite(p.stock);
 const activeStock=p=>stockKnown(p)&&p.stock>0;
 const savings=p=>p.mrp>p.price?Math.round((p.mrp-p.price)/p.mrp*100):0;
 const inDept=d=>products.filter(p=>!d.category||p.category===d.category).sort((a,b)=>Number(activeStock(b))-Number(activeStock(a))||savings(b)-savings(a)||a.name.localeCompare(b.name));
 // Upgrade static fallback menus only after the live catalog is available.
 bar.querySelectorAll(".mega-panel").forEach(p=>p.remove());
 const hub=document.createElement("div");
 hub.id="mega-hub";hub.className="mega-hub";hub.hidden=true;
 hub.setAttribute("aria-label","Shop departments");hub.setAttribute("role","region");
 hub.innerHTML='<div class="mega-hub-head"><div><span class="mega-hub-kicker">THE DAYBASKET MARKET</span><strong>Explore every aisle</strong></div><a class="mega-hub-all" href="/shop.html">View all products '+svg("arrow")+'</a><button class="mega-hub-close" type="button" aria-label="Close shopping menu">'+svg("close")+'</button></div><div class="mega-hub-body"><section class="mega-hub-rail" aria-label="Departments"><span class="mega-hub-label">DEPARTMENTS</span><div class="mega-hub-tabs">'+departments.map((d,i)=>'<button type="button" class="mega-department" data-department="'+i+'" aria-pressed="false"><span class="mega-department-icon" style="--dept-tone:'+d.tone+'">'+(i?'<img src="/assets/'+d.image+'.webp" alt="">':svg("grid"))+'</span><span class="mega-department-copy"><b>'+esc(d.name)+'</b><small>'+inDept(d).length+' product'+(inDept(d).length===1?'':'s')+'</small></span>'+svg("arrow")+'</button>').join("")+'</div></section><section class="mega-hub-preview" aria-labelledby="mega-preview-title"></section><aside class="mega-hub-feature" aria-label="Featured pick"></aside></div><div class="mega-hub-footer"><span>Quick access</span><a href="/shop.html?deals=1">'+svg("tag")+' Offers</a><a href="/shop.html?under=1">'+svg("grid")+' Under ₹100</a><a href="/shop.html?favorites=1">'+svg("heart")+' Saved products</a><a href="/orders.html">'+svg("bag")+' My orders</a></div>';
 bar.append(hub);
 const deptButtons=[...hub.querySelectorAll("[data-department]")],preview=hub.querySelector(".mega-hub-preview"),feature=hub.querySelector(".mega-hub-feature");
 let active=null,selected=-1,pinned=false,openTimer,closeTimer,previewTimer;
 const desktop=()=>matchMedia("(min-width:1025px) and (hover:hover) and (pointer:fine)").matches;
 const currentCategory=new URLSearchParams(location.search).get("category");
 toggles.forEach((b,i)=>{b.setAttribute("aria-controls",hub.id);b.setAttribute("aria-expanded","false");if((i===0&&!currentCategory&&location.pathname==="/shop.html")||(i>0&&currentCategory===departments[i].category))b.classList.add("is-current")});
 function render(i){
  if(selected===i)return;
  selected=i;const d=departments[i],list=inDept(d),available=list.filter(activeStock);
  deptButtons.forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));
  const picks=(i?list:available.length?available:list).slice(0,4);
  const productCards=picks.map(p=>'<a class="mega-live-product" href="'+esc(details(p))+'"><span class="mega-live-image"><img src="'+esc(p.image||"/assets/"+p.id+".webp")+'" alt=""></span><span class="mega-live-copy"><b>'+esc(p.name)+'</b><small>'+esc(p.size)+'</small><span class="mega-live-price"><strong>'+money(p.price)+'</strong>'+(p.mrp>p.price?'<del>'+money(p.mrp)+'</del>':'')+'</span>'+(!stockKnown(p)?'<small class="mega-stock-unknown">Stock not connected</small>':!activeStock(p)?'<small class="mega-oos">Out of stock</small>':'')+'</span>'+svg("arrow")+'</a>').join("");
  preview.innerHTML='<div class="mega-preview-heading"><div><span class="mega-hub-label">'+(i?"DEPARTMENT":"CURATED COLLECTION")+'</span><h2 id="mega-preview-title">'+esc(d.name)+'</h2><p>'+esc(d.subtitle)+'</p></div><a class="mega-preview-shop" href="'+esc(shop(d))+'">'+(i?"Shop all":"Browse market")+' '+svg("arrow")+'</a></div><div class="mega-hub-filters"><a href="'+esc(shop(d,{in_stock:"1"}))+'">In stock</a><a href="'+esc(shop(d,{under:"1"}))+'">Under ₹100</a><a href="'+esc(shop(d,{deals:"1"}))+'">Offers</a></div><div class="mega-preview-subtitle"><span>Featured products</span><small>'+list.length+' available in catalog</small></div><div class="mega-live-grid">'+(productCards||'<p class="mega-no-products">This department currently has no products. Explore the rest of the market.</p>')+'</div>';
  const best=available.find(p=>savings(p)>0)||available[0]||list[0];
  feature.style.setProperty("--feature-tone",d.tone);
  feature.innerHTML=best?'<span class="mega-hub-label">FEATURED FIND</span><div class="mega-feature-picture"><img src="'+esc(best.image||"/assets/"+best.id+".webp")+'" alt="'+esc(best.name)+'">'+(savings(best)>0?'<span>'+savings(best)+'% OFF</span>':'')+'</div><strong>'+esc(best.name)+'</strong><small>'+esc(best.size)+'</small><div class="mega-feature-price">'+money(best.price)+(best.mrp>best.price?' <del>'+money(best.mrp)+'</del>':'')+'</div><a class="mega-feature-cta" href="'+esc(details(best))+'">View product '+svg("arrow")+'</a>':'<span class="mega-hub-label">EXPLORE MORE</span><strong>Find your everyday essentials.</strong><a class="mega-feature-cta" href="/shop.html">Shop the market '+svg("arrow")+'</a>';
 }
 function clearTimers(){clearTimeout(openTimer);clearTimeout(closeTimer);clearTimeout(previewTimer)}
 function fitMobileMenu(){if(!active||!matchMedia("(max-width:760px)").matches){hub.style.removeProperty("--mega-visible-height");return}const viewport=window.visualViewport;const end=(viewport?.offsetTop||0)+(viewport?.height||window.innerHeight);const bottom=document.querySelector(".mobile-bottom");const bottomStyle=bottom?getComputedStyle(bottom):null;const reserved=bottomStyle?.position==="fixed"&&bottomStyle.display!=="none"?Math.max(0,end-bottom.getBoundingClientRect().top):0;const room=Math.max(120,Math.floor(end-bar.getBoundingClientRect().bottom-reserved-9));hub.style.setProperty("--mega-visible-height",room+"px")}
 function close(restore=false){const prior=active;clearTimers();active=null;pinned=false;hub.hidden=true;bar.classList.remove("mega-open");toggles.forEach(b=>b.setAttribute("aria-expanded","false"));if(restore)prior?.focus({preventScroll:true})}
 function open(button,lock=false){clearTimers();active=button;pinned=lock;hub.hidden=false;bar.classList.add("mega-open");toggles.forEach(b=>b.setAttribute("aria-expanded",String(b===button)));let i=toggles.indexOf(button);if(i===0&&currentCategory){const idx=departments.findIndex(d=>d.category===currentCategory);if(idx>=0)i=idx}render(Math.max(0,i));fitMobileMenu();hub.querySelector(".mega-hub-body").scrollTop=0;}
 function delayedClose(){clearTimeout(openTimer);clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(!pinned&&!hub.contains(document.activeElement)&&!bar.matches(":hover"))close()},300)}
 toggles.forEach((b,i)=>{
  b.addEventListener("pointerenter",e=>{if(!desktop()||e.pointerType!=="mouse")return;clearTimers();if(active===b)return;openTimer=setTimeout(()=>open(b,false),active?115:170)});
  b.addEventListener("pointerleave",()=>clearTimeout(openTimer));
  b.addEventListener("click",()=>{if(active===b&&pinned)close();else open(b,true)});
  b.addEventListener("keydown",e=>{if(e.key==="ArrowDown"){e.preventDefault();open(b,true);deptButtons[selected].focus()}else if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();const n=(i+(e.key==="ArrowRight"?1:-1)+toggles.length)%toggles.length;toggles[n].focus()}});
 });
 deptButtons.forEach((b,i)=>{
  b.addEventListener("pointerenter",e=>{if(desktop()&&e.pointerType==="mouse"){clearTimeout(previewTimer);previewTimer=setTimeout(()=>render(i),90)}});
  b.addEventListener("pointerleave",()=>clearTimeout(previewTimer));
  b.addEventListener("focus",()=>{clearTimeout(previewTimer);render(i)});
  b.addEventListener("click",()=>{clearTimeout(previewTimer);render(i)});
  b.addEventListener("keydown",e=>{let j;if(e.key==="ArrowDown")j=(i+1)%deptButtons.length;else if(e.key==="ArrowUp")j=(i+deptButtons.length-1)%deptButtons.length;else if(e.key==="Home")j=0;else if(e.key==="End")j=deptButtons.length-1;else if(e.key==="ArrowRight"){e.preventDefault();preview.querySelector("a")?.focus();return}else return;e.preventDefault();deptButtons[j].focus()});
 });
 hub.querySelector(".mega-hub-close").addEventListener("click",()=>close(true));
 bar.addEventListener("pointerenter",()=>clearTimeout(closeTimer));
 bar.addEventListener("pointerleave",()=>{if(desktop())delayedClose()});
 document.addEventListener("click",e=>{if(!bar.contains(e.target)&&active)close()});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&active){e.preventDefault();close(true)}});
 bar.addEventListener("focusout",()=>setTimeout(()=>{if(active&&!bar.contains(document.activeElement)&&!bar.matches(":hover"))close()},0));
 window.addEventListener("resize",fitMobileMenu);window.visualViewport?.addEventListener("resize",fitMobileMenu);window.visualViewport?.addEventListener("scroll",fitMobileMenu);window.addEventListener("scroll",fitMobileMenu,{passive:true});
})();
