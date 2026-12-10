const when = (ms) => new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
const typeLabel = { expired: "Vencido", expiring: "Por vencer", low: "Stock bajo", personal: "Personal" };
let pollTimer, polling = false;
const shown = new Set();
const notices = new Set();
export function stopReminderPolling() {
  clearInterval(pollTimer);pollTimer=null;
  for (const n of notices) n.close();notices.clear();shown.clear();
}
export function startReminderPolling({api,userId,isCurrent,openPage}) {
  clearInterval(pollTimer);
  const poll = async () => {
    if (polling || !isCurrent()) return;
    polling = true;
    try {
      const data = await api("reminders");
      if (!isCurrent()) return;
      const count=document.querySelector("#reminder-count");
      if(count) count.textContent=data.unread>99 ? "99+" : String(data.unread);
      if (!data.preferences.browser_enabled || !("Notification" in window) || Notification.permission!=="granted") return;
      const ready = data.items.filter(a=>a.ready && a.status==="unread");
      const signatures = ready.map(a=>`${userId}:${a.id}:${a.snoozed_until??""}`);
      // Snoozed items are removed from the seen set so they can notify again when due.
      const allReady = new Set(signatures);
      for(const key of shown) if(!allReady.has(key)) shown.delete(key);
      const fresh=ready.filter((a,i)=>!shown.has(signatures[i]));
      if(!fresh.length) return;
      const n = new Notification(fresh.length===1 ? fresh[0].title : `FoodSave: ${fresh.length} recordatorios pendientes`, {
        body: fresh.length===1 ? fresh[0].message : "Consulta vencimientos, existencias y tareas en Recordatorios.", tag:`foodsave-${userId}`,
      });
      signatures.forEach(key=>shown.add(key));notices.add(n);
      n.onclose=()=>notices.delete(n);
      n.onclick=()=>{window.focus();if(isCurrent())openPage("reminders");n.close();};
    } catch { /* A blocked notification must not prevent navigation. The center remains available. */ }
    finally {polling=false;}
  };
  poll();pollTimer=setInterval(poll,60000);
}
export async function renderReminders({main,api,notify,escape,heading,openPage}) {
  const data=await api("reminders");
  if(!main.isConnected) return;
  const count=document.querySelector("#reminder-count");
  if(count) count.textContent=data.unread>99 ? "99+" : String(data.unread);
  const p=data.preferences;
  main.innerHTML=heading("FoodSave / Avisos", "Recordatorios", "Anticipa vencimientos, organiza compras y programa tus tareas.")+`
    <section class="reminder-intro"><div><strong>${data.unread}</strong><span>avisos sin leer que requieren atención</span></div><a class="secondary" href="/api/reminders/calendar.ics">Exportar al calendario</a></section>
    <div class="reminder-layout"><section class="panel"><div class="panel-head"><h2>Tu centro de avisos</h2><button class="secondary" id="reminder-refresh">Actualizar</button></div>
      <label for="reminder-filter">Mostrar</label><select id="reminder-filter"><option value="pending">Pendientes</option><option value="ready">Para atender ahora</option><option value="snoozed">Pospuestos</option><option value="done">Atendidos</option><option value="all">Todos</option></select>
      <div id="reminder-list" aria-live="polite"></div></section>
    <aside class="reminder-settings"><form class="panel" id="personal-reminder"><h2>Recordatorio personal</h2>
      <label for="reminder-title">¿Qué necesitas recordar?</label><input id="reminder-title" name="title" minlength="2" maxlength="140" placeholder="Comprar verduras para el comedor" required>
      <label for="reminder-due">Fecha y hora</label><input id="reminder-due" name="due" type="datetime-local" required>
      <small>Hora de este dispositivo: ${escape(Intl.DateTimeFormat().resolvedOptions().timeZone)}.</small><button type="submit">Crear recordatorio</button></form>
    <form class="panel" id="reminder-preferences"><h2>Preferencias de avisos</h2>
      <label for="reminder-days">Avisar días antes del vencimiento</label><input id="reminder-days" name="days" type="number" min="1" max="30" value="${p.days}" required>
      <label class="reminder-checkbox"><input name="browser" id="reminder-browser" type="checkbox" ${p.browser_enabled?"checked":""}> Avisos del navegador</label>
      <button id="reminder-permission" type="button" class="secondary">Permitir avisos en este dispositivo</button>
      <p id="reminder-browser-status"></p><small>Revisamos cada minuto mientras FoodSave está abierto y tu sesión está activa. Para avisos con la app cerrada, importa el calendario y activa sus alertas.</small>
      <label for="reminder-email">Correo para preparar mensajes</label><input id="reminder-email" name="email" type="email" maxlength="254" value="${escape(p.email)}">
      <label for="reminder-phone">WhatsApp con código de país</label><input id="reminder-phone" name="phone" type="tel" placeholder="+18095551234" value="${escape(p.phone)}">
      <small>Correo y WhatsApp abren un borrador. Tú revisas y envías el mensaje. No hay envíos automáticos.</small><button type="submit">Guardar preferencias</button></form></aside></div>`;
  const refresh=()=>renderReminders({main,api,notify,escape,heading,openPage});
  const status=main.querySelector("#reminder-browser-status");
  const browserStatus=()=>{status.textContent=!("Notification" in window)?"Este navegador no admite avisos del sistema.":Notification.permission==="granted"?"Permiso concedido en este dispositivo.":Notification.permission==="denied"?"Permiso bloqueado. Puedes cambiarlo en los ajustes del navegador.":"Activa el permiso para recibir avisos del sistema.";};browserStatus();
  main.querySelector("#reminder-permission").onclick=async()=>{
    if(!("Notification" in window))return notify("Este navegador no admite avisos del sistema.");
    try{const permission=await Notification.requestPermission();browserStatus();if(permission==="granted")main.querySelector("#reminder-browser").checked=true;}
    catch{notify("No se pudo activar el permiso. Usa el centro de avisos o el calendario.");}
  };
  main.querySelector("#reminder-refresh").onclick=()=>refresh().catch(e=>notify(e.message));
  const list=main.querySelector("#reminder-list");
  const draw=()=>{
    const filter=main.querySelector("#reminder-filter").value;
    const items=data.items.filter(a=>filter==="all" || (filter==="pending"?a.status!=="done":filter==="ready"?a.ready:a.status===filter));
    list.innerHTML=items.map(a=>`<article class="reminder-item ${a.urgent?"reminder-urgent":""}"><div class="reminder-item-top"><span class="badge">${typeLabel[a.kind]}</span><small>${a.status==="done"?"Atendido":a.status==="read"?"Leído":a.status==="snoozed"?"Pospuesto":"Sin leer"}</small></div>
      <h3>${escape(a.title)}</h3><p>${escape(a.message)}</p><small>${a.status==="snoozed"?"Volver a avisar: "+escape(when(a.snoozed_until)):"Fecha: "+escape(when(a.due_at))}</small>
      <div class="reminder-actions">${a.page!=="reminders"?`<button class="secondary" data-open="${a.page}">Ver ${a.page==="inventory"?"inventario":"logística"}</button>`:""}
      ${a.status!=="done"?`<button class="secondary" data-state="read" data-id="${a.id}">Marcar leído</button><button class="secondary" data-state="snoozed" data-id="${a.id}">Posponer 1 hora</button><button data-state="done" data-id="${a.id}">Atendido</button>`:""}
      <button class="secondary" data-copy="${a.id}">Copiar mensaje</button>${p.email?`<a class="secondary" href="${escape('mailto:'+encodeURIComponent(p.email)+'?subject='+encodeURIComponent('FoodSave: '+a.title)+'&body='+encodeURIComponent(a.title+'\n'+a.message))}">Preparar correo</a>`:""}
      ${p.phone?`<a class="secondary" target="_blank" rel="noopener noreferrer" href="https://wa.me/${p.phone.slice(1)}?text=${encodeURIComponent('FoodSave: '+a.title+'\n'+a.message)}">Preparar WhatsApp</a>`:""}</div></article>`).join("")||'<p class="empty">No hay recordatorios en esta vista.</p>';
    list.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>openPage(b.dataset.open));
    list.querySelectorAll("[data-state]").forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api(`reminders/${b.dataset.id}/state`,"PATCH",{state:b.dataset.state,...(b.dataset.state==="snoozed"?{minutes:60}:{})});await refresh();}catch(e){notify(e.message);b.disabled=false;}});
    list.querySelectorAll("[data-copy]").forEach(b=>b.onclick=async()=>{try{const a=data.items.find(a=>a.id===b.dataset.copy);await navigator.clipboard.writeText('FoodSave: '+a.title+'\n'+a.message);notify("Mensaje copiado.");}catch{notify("No se pudo copiar. Puedes seleccionar el texto del aviso.");}});
  };draw();main.querySelector("#reminder-filter").onchange=draw;
  main.querySelector("#personal-reminder").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;try{
    await api("reminders/personal","POST",{title:form.elements.title.value,due_at:new Date(form.elements.due.value).toISOString().replace(/\.\d{3}Z$/,"Z")});notify("Recordatorio creado.");await refresh();
  }catch(e){notify(e.message);button.disabled=false;}};
  main.querySelector("#reminder-preferences").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;try{
    await api("reminders/preferences","PUT",{days:Number(form.elements.days.value),browser_enabled:form.elements.browser.checked,email:form.elements.email.value.trim(),phone:form.elements.phone.value.trim(),expected_version:p.version});notify("Preferencias guardadas.");await refresh();
  }catch(e){notify(e.message);button.disabled=false;}};
}
