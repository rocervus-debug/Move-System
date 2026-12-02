const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const env={window:{},Intl};vm.createContext(env);vm.runInContext(fs.readFileSync('core-cobros.js','utf8'),env);const core=env.window.CoreCobros;
test('El resumen del enlace explica clases y duración sin prometer fecha antes del pago',()=>{
 const text=core.condiciones({num_classes:8,duration_days:30},false);
 assert.match(text,/8 clases incluidas/);assert.match(text,/30 días/);assert.match(text,/Un solo pago; no activa cobros automáticos/);assert.match(text,/vencimiento se confirma al procesar el pago/);assert.match(text,/anteriores conservan su propia vigencia/);
});
test('Mensualidad y monto libre no prometen el mismo acceso',()=>{
 const mensual=core.condiciones({unlimited_classes:true,duration_days:30},true);
 assert.match(mensual,/Acceso sin límite/);assert.match(mensual,/después de que el cliente lo autorice/);
 const libre=core.condiciones(null,false,true);assert.match(libre,/no incluye un paquete/);assert.doesNotMatch(libre,/30 días|incluidas/);
 assert.match(core.condiciones({}),/Vigencia por confirmar/);
});
test('Frecuencia conserva identificación de pagos recurrentes y desconocidos históricos',()=>{
 assert.equal(core.frequency({kind:'sub'}),'Mensual recurrente');
 assert.equal(core.frequency({kind:'paid',data:{stripe_sub_id:'sub_1'}}),'Recurrente');
 assert.equal(core.frequency({kind:'paid',data:{metodo:'Stripe (link)'}}),'Pago único');
 assert.equal(core.frequency({kind:'paid',data:{metodo:'Stripe'}}),'Frecuencia por confirmar');
});
