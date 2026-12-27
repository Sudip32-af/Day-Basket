// Offer install only in response to user interaction; do not trigger notifications or ask for permission.
(()=>{
  const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  let installEvent=null;
  const footer=document.querySelector('footer .footgrid > div:last-child');
  if(!footer)return;
  const button=document.createElement('button');button.type='button';button.className='footbutton pwa-footer';button.textContent='Install DayBasket app';footer.append(button);
  const section=document.createElement('section');section.className='pwa-install-card';section.hidden=true;
  section.innerHTML='<img src="/assets/app-icon-192.png" width="56" height="56" alt=""><div><strong>DayBasket in your pocket</strong><p>Install the free app for quick access to your groceries, basket and orders.</p></div><button type="button" class="button primary" data-pwa-install>Install app</button>';
  if(location.pathname==='/'||location.pathname==='/index.html'){
    const main=document.querySelector('main');if(main)main.append(section);
  }
  const dialog=document.createElement('dialog');dialog.className='location-dialog pwa-dialog';dialog.setAttribute('aria-labelledby','pwa-title');
  dialog.innerHTML='<div class="drawer-head"><div><span class="eyebrow">FREE WEB APP</span><h2 id="pwa-title">Install DayBasket</h2></div><button type="button" class="icon-button" aria-label="Close install instructions">×</button></div><div class="location-body"><div class="pwa-intro"><img src="/assets/app-icon-192.png" width="64" height="64" alt=""><p>Shop from your Home Screen in an app-style window. No app-store account or download fee needed.</p></div><div class="pwa-steps"><h3>Android</h3><ol><li>Open DayBasket in Chrome.</li><li>Tap the three-dot menu and select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm and open DayBasket from your apps.</li></ol><h3>iPhone / iPad</h3><ol><li>Open DayBasket in Safari.</li><li>Tap Share and choose <strong>Add to Home Screen</strong>. If offered, enable <strong>Open as Web App</strong>.</li><li>Tap Add, then open the icon.</li></ol></div><p class="loc-help">A connection is required for current stock, checkout, order history and notifications. Guest history may differ in another browser or installed app.</p><button class="button primary full" type="button" data-pwa-close>Got it</button></div>';
  document.body.append(dialog);
  function update(){const installed=standalone();button.hidden=installed;section.hidden=installed;if(installed&&dialog.open)dialog.close()}
  async function install(){if(standalone())return;const prompt=installEvent;if(prompt){installEvent=null;try{await prompt.prompt();const choice=await prompt.userChoice;if(choice?.outcome==='accepted'){section.hidden=true;button.hidden=true;return}}catch{}}if(!dialog.open){dialog.showModal();document.body.style.overflow='hidden'}}
  button.addEventListener('click',install);section.querySelector('[data-pwa-install]').addEventListener('click',install);
  dialog.querySelector('.icon-button').addEventListener('click',()=>dialog.close());
  dialog.querySelector('[data-pwa-close]').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>document.body.style.overflow='');
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installEvent=event;update()});
  window.addEventListener('appinstalled',()=>{installEvent=null;section.hidden=true;button.hidden=true;if(dialog.open)dialog.close()});
  window.matchMedia('(display-mode: standalone)').addEventListener?.('change',update);
  update();
  if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{});
})();
