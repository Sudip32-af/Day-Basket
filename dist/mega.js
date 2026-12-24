"use strict";
(()=>{const bar=document.querySelector(".category-nav");if(!bar)return;
 const toggles=[...bar.querySelectorAll("[data-mega]")];const panels=[...bar.querySelectorAll(".mega-panel")];let active=null,pinned=false,timer;
 const desktop=()=>matchMedia("(min-width:761px) and (hover:hover)").matches;
 function setOpen(button,lock=false){clearTimeout(timer);active=button;pinned=!!(button&&lock);toggles.forEach(b=>b.setAttribute("aria-expanded",String(b===button)));panels.forEach(p=>p.hidden=!(button&&p.id===button.dataset.mega));}
 function laterClose(){clearTimeout(timer);timer=setTimeout(()=>{if(!pinned&&!bar.contains(document.activeElement))setOpen(null)},250)}
 toggles.forEach(b=>{
  b.addEventListener("pointerenter",e=>{if(desktop()&&e.pointerType==="mouse"){clearTimeout(timer);if(active!==b)setOpen(b)}});
  b.addEventListener("pointerleave",e=>{if(desktop()&&e.pointerType==="mouse")laterClose()});
  b.addEventListener("click",()=>{if(active===b&&pinned)setOpen(null);else setOpen(b,true)});
  b.addEventListener("keydown",e=>{if(e.key==="ArrowDown"){e.preventDefault();setOpen(b,true);document.getElementById(b.dataset.mega)?.querySelector("a")?.focus()}});
 });
 panels.forEach(p=>{p.addEventListener("pointerenter",()=>clearTimeout(timer));p.addEventListener("pointerleave",()=>{if(desktop())laterClose()})});
 document.addEventListener("click",e=>{if(!bar.contains(e.target))setOpen(null)});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&active){const b=active;setOpen(null);b.focus()}});
 bar.addEventListener("focusout",()=>setTimeout(()=>{if(!bar.contains(document.activeElement))setOpen(null)},0));
 window.addEventListener("resize",()=>setOpen(null));
})();
