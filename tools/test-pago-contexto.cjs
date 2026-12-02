const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const env={window:{},document:{addEventListener(){}},Intl,Date};vm.createContext(env);vm.runInContext(fs.readFileSync('core-pago-contexto.js','utf8'),env);const core=env.window.CorePagoContexto;
test('Vencimiento suma días desde pago con fin de mes y año, sin mes calendario ni stacking',()=>{
 assert.equal(core.fechaVencimiento('2026-01-31',30),'2026-03-02');assert.equal(core.fechaVencimiento('2026-12-31',1),'2027-01-01');assert.equal(core.fechaVencimiento('',30),'');
});
test('Resumen manual distingue pago recibido, conserva vencimiento explícito y no promete extensión de clases',()=>{
 const lines=core.descripcionNueva({name:'Ángela · 8 clases',num_classes:8,duration_days:30,billing_type:'recurring'},{fecha:'2026-12-31',vence:'2027-02-15',usadas:2}).join('\n');
 assert.match(lines,/Pago recibido/);assert.match(lines,/15 de febrero de 2027/);assert.match(lines,/2 ya usadas/);assert.match(lines,/no se suma automáticamente/);assert.match(lines,/no cobra una tarjeta ni activa o cancela/);
});
test('Resumen vacío propone mismo fallback que guardado, no afirma sin vencimiento',()=>{
 const lines=core.descripcionNueva({name:'Mes',duration_days:30},{fecha:'2026-12-31',vence:''}).join('\n');assert.match(lines,/30 de enero de 2027/);assert.equal(core.descripcionNueva(null,{}).length,1);
});
