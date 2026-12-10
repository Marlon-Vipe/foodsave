import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server.mjs';
import {hashPassword} from '../store.mjs';
import {collectReminders,remindersCalendar} from '../reminders.mjs';
import {todayDO} from '../finance-store.mjs';
const password='Recordatorios-prueba-2026!';const hash=await hashPassword(password);
async function setup(t){
 const app=await createApp({database:':memory:',origin:'http://localhost:3000'});
 const users={};for(const role of ['administrador','editor','lector'])users[role]=Number(app.db.prepare('INSERT INTO users(name,email,password,role) VALUES (?,?,?,?)').run(role,role+'@example.test',hash,role).lastInsertRowid);
 app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
 t.after(async()=>{await new Promise(r=>app.server.close(r));app.db.close();});
 const req=async(path,session={},method='GET',body)=>{const r=await fetch(`http://127.0.0.1:${app.server.address().port}/api/${path}`,{method,headers:{Origin:'http://localhost:3000','Content-Type':'application/json',...(session.cookie?{Cookie:session.cookie}:{}),...(session.csrf?{'X-CSRF-Token':session.csrf}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,headers:r.headers,body:r.headers.get('content-type')?.includes('json')?await r.json():await r.text()};};
 const login=async(role='administrador')=>{const r=await req('login',{},'POST',{email:role+'@example.test',password});return{cookie:r.headers.get('set-cookie').split(';')[0],csrf:r.body.csrf};};
 const date=todayDO();const after=d=>new Date(Date.parse(date)+d*86400000).toISOString().slice(0,10);
 const lot=async(s,days,changes={})=>{const r=await req('inventory',s,'POST',{name:'Alimento '+days,category:'Otros',quantity:5,expires:after(days),unit_cost_cents:2500,...changes});assert.equal(r.status,201);return r.body.id;};
 return{...app,req,login,users,lot,date};
}
test('RE-01 alertas dinámicas, costos según permisos y ventana configurable con control de versión',async t=>{
 const {req,login,lot}=await setup(t),admin=await login(),reader=await login('lector');
 await lot(admin,0);await lot(admin,-1);await lot(admin,12);
 const first=await req('reminders',admin);assert.equal(first.body.items.length,2);assert.equal(first.body.unread,2);
 assert.match(first.body.items[0].message,/125.00/);assert.equal(first.body.items[0].kind,'expired');
 const r=await req('reminders',reader);assert.equal(r.status,200);assert(!JSON.stringify(r.body.items).includes('125.00'));
 assert.equal((await req('reminders')).status,401);
 const pref={days:14,browser_enabled:false,email:'demo@example.test',phone:'+18095551234',expected_version:0};
 assert.equal((await req('reminders/preferences',admin,'PUT',pref)).status,200);
 assert.equal((await req('reminders/preferences',admin,'PUT',pref)).status,409);
 assert.equal((await req('reminders',admin)).body.items.length,3);
});
test('RE-02 leer, posponer y atender son personales y los avisos se renuevan al día siguiente',async t=>{
 const {req,login,lot,db,users}=await setup(t),admin=await login(),editor=await login('editor');await lot(admin,1);
 const a=(await req('reminders',admin)).body.items[0];
 assert.equal((await req(`reminders/${a.id}/state`,admin,'PATCH',{state:'read'})).status,200);
 assert.equal((await req('reminders',admin)).body.unread,0);assert.equal((await req('reminders',editor)).body.unread,1);
 await req(`reminders/${a.id}/state`,admin,'PATCH',{state:'snoozed',minutes:60});
 assert.equal((await req('reminders',admin)).body.items[0].ready,false);
 db.prepare('UPDATE reminder_states SET until_at=? WHERE user_id=?').run(Date.now()-1,users.administrador);
 assert.equal((await req('reminders',admin)).body.unread,1);
 await req(`reminders/${a.id}/state`,admin,'PATCH',{state:'done'});assert.equal((await req('reminders',admin)).body.items[0].ready,false);
 const user=db.prepare('SELECT * FROM users WHERE id=?').get(users.administrador);
 assert.equal(collectReminders(db,user,['inventory.read'],Date.now()+86400000).unread,1);
 assert.equal((await req(`reminders/${a.id}/state`,{cookie:admin.cookie},'PATCH',{state:'done'})).status,403);
});
test('RE-03 tareas personales aisladas, fecha validada y calendario descargable sin inyección ICS',async t=>{
 const {req,login}=await setup(t),admin=await login(),reader=await login('lector');
 const title='Revisar verduras, comprar; luego\nBEGIN:VEVENT';
 const due_at=new Date(Date.now()+3600000).toISOString().replace(/\.\d{3}Z$/,'Z');
 const created=await req('reminders/personal',admin,'POST',{title,due_at});assert.equal(created.status,201);
 assert.equal((await req('reminders',reader)).body.items.length,0);
 assert.equal((await req(`reminders/${created.body.id}/state`,reader,'PATCH',{state:'done'})).status,404);
 const cal=await req('reminders/calendar.ics',admin);assert.equal(cal.status,200);assert.match(cal.body,/TRIGGER:-PT15M/);assert.match(cal.body,/SUMMARY:Revisar verduras\\, comprar\\;/);
 assert.equal(cal.body.split('\r\n').filter(s=>s==='BEGIN:VEVENT').length,1);
 assert.equal((await req('reminders/personal',admin,'POST',{title:'Comprar',due_at:'2026-01-01T12:00:00Z'})).status,400);
 assert.equal((await req('reminders/personal',admin,'POST',{title:'Comprar',due_at:due_at.slice(0,19)})).status,400);
 assert.equal((await req('reminders/personal',admin,'POST',{title:'Comprar',due_at:'2027-02-30T12:00:00Z'})).status,400);
 assert.equal((await req('reminders/personal',admin,'POST',{title:'Comprar',due_at:'2027-02-20T24:00:00Z'})).status,400);
 await req(`reminders/${created.body.id}/state`,admin,'PATCH',{state:'done'});
 assert(!((await req('reminders/calendar.ics',admin)).body.includes('BEGIN:VEVENT')));
});
test('RE-04 stock bajo cambia al reponer, restricciones de permisos y validaciones de preferencias',async t=>{
 const {req,login,lot,db}=await setup(t),admin=await login(),reader=await login('lector');const id=await lot(admin,20);
 assert.equal((await req('logistics/minimums',admin,'PUT',{food_id:id,minimum:10,expected_version:0})).status,200);
 assert.equal((await req('reminders',admin)).body.items[0].kind,'low');assert.equal((await req('reminders',reader)).body.items.length,0);
 await req('logistics/movements',admin,'POST',{food_id:id,type:'entry',quantity:6,reason:'Reposición para pruebas'});
 assert.equal((await req('reminders',admin)).body.items.length,0);
 const valid={days:7,browser_enabled:false,email:'',phone:'',expected_version:0};
 for(const change of [{days:31},{browser_enabled:1},{email:'mail\r\nBcc:bad'},{phone:'8091234567'},{unexpected:true}])assert.equal((await req('reminders/preferences',admin,'PUT',{...valid,...change})).status,400);
 db.prepare("UPDATE roles SET permissions='[]' WHERE id='lector'").run();assert.equal((await req('reminders',reader)).status,403);
});
test('RE-05 calendario dobla líneas UTF-8 a 75 bytes e incluye hora UTC',()=>{
 const a={id:'demo',title:'Ñ'.repeat(130),message:'Texto',due_at:Date.parse('2026-12-11T09:00:00-04:00'),status:'unread'};
 const text=remindersCalendar([a]);assert.match(text,/DTSTART:20261211T130000Z/);
 assert(text.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
});
