import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { mailingSenders } from '../api/_lib/mailing.js';
import { validateMailInput, renderMailText, parseMailCc } from '../src/lib/mailing.js';
import { CONTACT_TEMPLATE } from '../src/lib/mailingContact.js';
import { composeProblem, modelsFor } from '../src/lib/mailingCompose.js';
import { PF, FIN, TABLES } from '../src/lib/config.js';
import { ORIENTATION_TEMPLATE_ID, SYSTEM_MAIL_TEMPLATES, ADMISSION_TEMPLATE_ID, ONBOARDING_TEMPLATE_ID, ONBOARDING_TEXT_TEMPLATE_ID } from '../src/lib/mailingSystemTemplates.js';
import { describeProposal,describeInvoices } from '../src/lib/mailingStudentAttachments.js';
import { ADMISSION_DEFAULT_ATTACHMENTS, ONBOARDING_DEFAULT_ATTACHMENTS } from '../src/lib/mailingAttachments.js';
import { readFileSync } from 'node:fs';
const originalFetch = globalThis.fetch;

test('long saved invoice filenames keep the PDF extension', () => {
  const invoices = describeInvoices([{ id: 'recPayment', fields: { [FIN.prospects]: ['recStudent'], [FIN.invoice]: [{ id: 'attInvoice', filename: `${'a'.repeat(150)}.pdf`, type: 'application/pdf', size: 10 }] } }], { id: 'recStudent', fields: {} });
  assert.ok(invoices[0].filename.endsWith('.pdf'));
  assert.equal(invoices[0].filename.length, 130);
});
test.afterEach(() => { globalThis.fetch = originalFetch; });
const input = { subject: 'Bonjour {{firstName}}', body: 'Bonjour {{fullName}}, {{email}}', cc: 'copy@example.com', fromKey: 'default', attachments: [] };
const env = { AIRTABLE_API_KEY:'test', RESEND_API_KEY:'test', RESEND_FROM:'Team <team@example.com>', MAILING_ATTACHMENTS_FIELD:'fldAttachments', NODE_ENV:'production', APP_ORIGIN:'https://dashboard.example' };
function req(body={}, method='POST') { return { method, url:'/api/mailing', headers:{ host:'dashboard.example',origin:'https://dashboard.example',cookie:'jeexpert_session='+'ab'.repeat(32) }, body }; }
function res() { return { code:200,setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;} }; }
function mock(role='Editor', missing=false) {
 const calls=[];
 globalThis.fetch=async(url,init={})=>{
  url=String(url);calls.push({url,...init});let body;
  if(url.includes('tblJ85bJE0loqwNvU'))body={records:[{id:'recSession',fields:{user:['recUser'],expires_at:new Date(Date.now()+60000).toISOString()}}]};
  else if(url.endsWith('/recUser'))body={id:'recUser',fields:{username:'operator',role,is_active:true}};
  else if(url.includes('/recStudent'))body={id:'recStudent',fields:{[PF.fullName]:'Ada Lovelace',[PF.name]:'Ada',[PF.email]:'ada@example.com'}};
  else if(url.includes('api.resend.com'))body={id:'provider-id'};
  else if(url.includes('content.airtable.com'))body={};
  else if(url.endsWith('/recTemplate'))body={id:'recTemplate',fields:{Name:'Welcome',Attachments:[{id:'attFile',filename:'guide.txt',size:1,url:'https://v5.airtableusercontent.com/test'}]}};
  else if(url.includes('Mailing%20Templates')&&missing)return{ok:false,status:404,json:async()=>({})};
  else if(init.method==='POST'||init.method==='PATCH')body={id:'recTemplate',fields:JSON.parse(init.body).fields};
  else body={records:[]};
  return{ok:true,json:async()=>body};
 };return calls;
}
test('validates CC, subject and aggregate attachment size',()=>{
 assert.deepEqual(parseMailCc('a@example.com; a@example.com b@example.com'),['a@example.com','b@example.com']);
 for(const patch of [{cc:'bad'}, {subject:'bad\r\nBcc: x'}, {attachments:[{filename:'../a',content:'YQ=='}]}, {attachments:[{filename:'a',content:Buffer.alloc(3*1024*1024+1).toString('base64')}]}])assert.throws(()=>validateMailInput({...input,...patch}));
 assert.equal(renderMailText(input.body,{fullName:'Ada Lovelace',firstName:'Ada',email:'ada@example.com'}),'Bonjour Ada Lovelace, ada@example.com');
 assert.deepEqual(mailingSenders({}),[]);
});
test('sends to stored student address, renders plain text and uses provider idempotency',async()=>{
 const calls=mock(),response=res();await handler(req({action:'send',studentId:'recStudent',toEmail:'attacker@example.com',idempotencyKey:'unique-request-1234',...input}),response,env);
 assert.equal(response.code,200);assert.equal(response.body.success,true);
 const sent=calls.find(call=>call.url.includes('api.resend.com'));const payload=JSON.parse(sent.body);
 assert.deepEqual(payload.to,['ada@example.com']);assert.equal(payload.subject,'Bonjour Ada');assert.equal(payload.text,'Bonjour Ada Lovelace, ada@example.com');assert.equal(payload.html,undefined);assert.equal(sent.headers['Idempotency-Key'],'mailing-recUser-unique-request-1234');
 assert.ok(calls.some(call=>call.method==='POST'&&call.url.includes('tblh1SfFHOgW7gLPK')));
});
test('View cannot send, missing sender cannot send, missing templates table warns',async()=>{
 let calls=mock('View'),response=res();await handler(req({action:'send',studentId:'recStudent',idempotencyKey:'unique-request-1234',...input}),response,env);assert.equal(response.code,403);assert.ok(!calls.some(call=>call.url.includes('resend.com')));
 calls=mock();response=res();await handler(req({action:'send',studentId:'recStudent',idempotencyKey:'unique-request-1234',...input,fromKey:'contact'}),response,env);assert.equal(response.code,400);assert.ok(!calls.some(call=>call.url.includes('resend.com')));
 mock('Editor',true);response=res();await handler(req({},'GET'),response,env);assert.equal(response.code,200);assert.ok(response.body.templates.some(template=>template.id===ONBOARDING_TEMPLATE_ID));assert.ok(response.body.warning);assert.equal(response.body.senders.length,1);
});
test('template save preserves attachment contents and rejects malformed IDs',async()=>{
 const calls=mock(),response=res();await handler(req({action:'save-template',input:{...input,name:'Welcome',attachments:[{filename:'guide.txt',content:'YQ=='}]}}),response,env);assert.equal(response.code,200);assert.deepEqual(response.body.template.attachments[0],{id:'attFile',filename:'guide.txt',size:1,templateId:'recTemplate'});assert.equal(JSON.parse(calls.find(call=>call.url.includes('content.airtable.com')).body).file,'YQ==');
 const bad=res();await handler(req({action:'save-template',id:'bad',input:{...input,name:'Welcome'}}),bad,env);assert.equal(bad.code,400);assert.equal(calls.filter(call=>call.method==='POST').length,2);
});
test('stored files resolve server-side, hide URLs, and reject untrusted attachment hosts',async()=>{
 const calls=mock();const base=globalThis.fetch;
 globalThis.fetch=async(url,init)=>String(url).startsWith('https://v5.airtableusercontent.com/') ? new Response('a',{status:200}) : base(url,init);
 const response=res();await handler(req({action:'send',studentId:'recStudent',idempotencyKey:'stored-file-send-123',...input,attachments:[{id:'attFile',filename:'guide.txt',templateId:'recTemplate'}]}),response,env);
 assert.equal(response.code,200);assert.equal(JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body).attachments[0].content,'YQ==');
 mock();const normal=globalThis.fetch;
 globalThis.fetch=async(url,init)=>String(url).endsWith('/recTemplate') ? {ok:true,json:async()=>({id:'recTemplate',fields:{Attachments:[{id:'attFile',filename:'guide.txt',size:1,url:'https://localhost/private'}]}})} : normal(url,init);
 const rejected=res();await handler(req({action:'send',studentId:'recStudent',idempotencyKey:'stored-file-send-123',...input,attachments:[{id:'attFile',filename:'guide.txt',templateId:'recTemplate'}]}),rejected,env);assert.equal(rejected.code,400);
});
test('partial upload reports stable saved template ID',async()=>{
 mock();const normal=globalThis.fetch;globalThis.fetch=async(url,init)=>String(url).includes('content.airtable.com')?{ok:false,status:503}:normal(url,init);
 const response=res();await handler(req({action:'save-template',input:{...input,name:'Welcome',attachments:[{filename:'guide.txt',content:'YQ=='}]}}),response,env);
 assert.equal(response.code,503);assert.equal(response.body.partial,true);assert.equal(response.body.templateId,'recTemplate');
});
test('system onboarding renders canonical escaped HTML and inline logo using stored identity',async()=>{
 const calls=mock();const normal=globalThis.fetch;
 globalThis.fetch=async(url,init)=>String(url).includes('/recStudent')?{ok:true,json:async()=>({id:'recStudent',fields:{[PF.fullName]:'Ada <script>alert(1)</script>',[PF.name]:'Ada <b>',[PF.surname]:'<script>',[PF.email]:'ada@example.com'}})}:normal(url,init);
 const response=res();await handler(req({...input,action:'send',studentId:'recStudent',systemTemplateId:ONBOARDING_TEMPLATE_ID,variables:{formule:'Premium <img src=x>',date_echeance:'2026-10-30',montant_a_payer:'1200'},idempotencyKey:'system-request-1234',body:'Injected client body',subject:'Injected subject'}),response,env);
 assert.equal(response.code,200);const payload=JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body);
 assert.ok(payload.html);assert.ok(payload.text);assert.ok(!payload.html.includes('<script>'));assert.ok(!payload.html.includes('<img src=x>'));assert.ok(!payload.html.includes('Injected client body'));assert.equal(payload.subject,'Injected subject');
 assert.ok(payload.html.includes('cid:jeexpert-logo'));assert.ok(payload.attachments.some(file=>file.content_id==='jeexpert-logo'&&file.content_type==='image/png'));
});
test('plain-text onboarding sends text only, without HTML or logo, and stays protected',async()=>{
 const calls=mock(),send={...input,action:'send',studentId:'recStudent',systemTemplateId:ONBOARDING_TEXT_TEMPLATE_ID,variables:{formule:'Premium',date_echeance:'2026-10-30',montant_a_payer:'1200'},idempotencyKey:'system-request-1234',body:'Injected client body',attachments:undefined};
 let response=res();await handler(req(send),response,env);
 assert.equal(response.code,200);const payload=JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body);
 assert.equal(payload.html,undefined);assert.ok(payload.text.startsWith('Bonjour Ada,\n'));assert.ok(!/<[a-z]|\{\{|Injected/i.test(payload.text));
 for(const value of ['Premium','30/10/2026','TND'])assert.ok(payload.text.includes(value),value);
 for(const value of ['2 500 DT','https://student.jeexpert.com'])assert.ok(!payload.text.includes(value),value);
 assert.deepEqual(payload.attachments.map(file=>file.filename),ONBOARDING_DEFAULT_ATTACHMENTS.filter(file=>file.systemFile!=='onboarding-manual').map(file=>file.filename));
 for(const patch of [{variables:{}},{action:'save-template',id:ONBOARDING_TEXT_TEMPLATE_ID,systemTemplateId:undefined,input:{...input,name:'Overwrite'}}]){response=res();await handler(req({...send,...patch}),response,env);assert.equal(response.code,400);}
});
test('admission email sends the student list generated from saved ticks, and is refused without it',async()=>{
 const calls=mock(),normal=globalThis.fetch;let saved=JSON.stringify({version:2,selected:['photo','cv']});
 globalThis.fetch=async(url,init)=>String(url).includes('/recStudent')?{ok:true,json:async()=>({id:'recStudent',fields:{[PF.fullName]:'Ada Lovelace',[PF.name]:'Ada',[PF.email]:'ada@example.com',fldsMJ7gvO2Qz9UzT:saved}})}:normal(url,init);
 const get=req({},'GET');get.url+='?studentId=recStudent';let response=res();await handler(get,response,env);
 const list=response.body.admissionAttachment;assert.equal(list.count,2);assert.equal(list.filename,'Documents admission - Ada Lovelace.pdf');
 const send={...input,action:'send',studentId:'recStudent',systemTemplateId:ADMISSION_TEMPLATE_ID,idempotencyKey:'admission-request-1234',attachments:[...ADMISSION_DEFAULT_ATTACHMENTS,list]};
 response=res();await handler(req(send),response,env);assert.equal(response.code,200);
 const payload=JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body);
 assert.equal(payload.html,undefined);assert.ok(payload.text.startsWith('Bonjour Ada,\n'));assert.ok(!/\{\{|À compléter|TND/.test(payload.text));
 assert.ok(payload.text.includes('40 DT par document'));
 assert.deepEqual(payload.attachments.map(file=>file.filename),[...ADMISSION_DEFAULT_ATTACHMENTS.map(file=>file.filename),list.filename]);
 for(const file of payload.attachments)assert.equal(Buffer.from(file.content,'base64').subarray(0,5).toString(),'%PDF-');
 for(const patch of [{attachments:[]},{attachments:[{...list,studentId:'recOther'}]},{attachments:[{...list,filename:'forged.pdf'}]},{systemTemplateId:undefined}]){response=res();await handler(req({...send,...patch}),response,env);assert.equal(response.code,400);}
 saved=undefined;response=res();await handler(req(send),response,env);assert.equal(response.code,400);
 assert.equal(calls.filter(call=>call.url.includes('api.resend.com')).length,1);
});
test('system unknown ID, absent variables and immutable model save are rejected before sending',async()=>{
 const calls=mock();
 for(const patch of [{action:'send',systemTemplateId:'system-unknown'},{action:'send',systemTemplateId:ONBOARDING_TEMPLATE_ID,variables:{}},{action:'save-template',id:ONBOARDING_TEMPLATE_ID,input:{...input,name:'Overwrite'}}]) {
  const response=res();await handler(req({...input,studentId:'recStudent',idempotencyKey:'system-request-1234',...patch}),response,env);assert.equal(response.code,400);
 }
 assert.ok(!calls.some(call=>call.url.includes('api.resend.com')));
});
test('payment context includes only linked unpaid TND payments and fails closed on ownership mismatch',async()=>{
 mock();const normal=globalThis.fetch;
 const records=[{id:'recPayOne',fields:{[FIN.prospects]:['recStudent'],[FIN.currency]:'TND',[FIN.status]:'À payer',[FIN.amount]:'1200',[FIN.dueDate]:'2026-10-30'}},{id:'recPayTwo',fields:{[FIN.prospects]:['recStudent'],[FIN.currency]:'EUR',[FIN.status]:'À payer',[FIN.amount]:'300'}}];
 let mismatch=false;
 globalThis.fetch=async(url,init)=>{
  if(String(url).includes('/recStudent'))return{ok:true,json:async()=>({id:'recStudent',fields:{[PF.fullName]:'Ada Lovelace',[PF.email]:'ada@example.com',[PF.paiementsLink]:['recPayOne','recPayTwo']}})};
  if(String(url).includes(TABLES.paiements))return{ok:true,json:async()=>({records:mismatch?[{...records[0],fields:{...records[0].fields,[FIN.prospects]:['recOther']}},records[1]]:records})};
  return normal(url,init);
 };
 let request=req({},'GET');request.url+='?studentId=recStudent';let response=res();await handler(request,response,env);assert.equal(response.code,200);assert.equal(response.body.student.id,'recStudent');assert.equal(response.body.payments.length,1);assert.equal(response.body.payments[0].amount,'1200');assert.equal(response.body.contextWarning,undefined);
 mismatch=true;response=res();await handler(request,response,env);assert.deepEqual(response.body.payments,[]);assert.ok(response.body.contextWarning);
});

test('onboarding defaults expose three file references and send the exact bundled PDFs above 2 MiB', async () => {
  const calls = mock(); const listing = res(); await handler(req({}, 'GET'), listing, env);
  const model = listing.body.templates.find(item => item.id === ONBOARDING_TEMPLATE_ID);
  assert.deepEqual(model.attachments, ONBOARDING_DEFAULT_ATTACHMENTS);
  assert.ok(model.attachments.every(file => !file.content && !file.url));
  const response = res();
  await handler(req({ ...input, action: 'send', systemTemplateId: ONBOARDING_TEMPLATE_ID, studentId: 'recStudent', variables: { formule: 'Admission', date_echeance: '2026-10-30', montant_a_payer: '700' }, attachments: model.attachments, idempotencyKey: 'default-pdf-send-1234' }), response, env);
  assert.equal(response.code, 200);
  const payload = JSON.parse(calls.find(call => call.url.includes('api.resend.com')).body);
  assert.equal(payload.attachments.length, 4);
  let total = 0;
  for (const expected of ONBOARDING_DEFAULT_ATTACHMENTS) {
    const attached = payload.attachments.find(file => file.filename === expected.filename);
    const bytes = Buffer.from(attached.content, 'base64'); total += bytes.length;
    assert.equal(bytes.length, expected.size);
    assert.deepEqual(bytes, readFileSync(new URL(`../api/_lib/mailing-defaults/${expected.systemFile}.pdf`, import.meta.url)));
  }
  assert.ok(total > 2 * 1024 * 1024);
});

test('default PDFs can be removed per send; invalid system references and generic reuse are rejected', async () => {
  const calls = mock();
  const system = { ...input, action: 'send', systemTemplateId: ONBOARDING_TEMPLATE_ID, studentId: 'recStudent', variables: { formule: 'Admission', date_echeance: '2026-10-30', montant_a_payer: '700' }, idempotencyKey: 'selected-pdf-send-1234' };
  let response = res(); await handler(req({ ...system, attachments: [ONBOARDING_DEFAULT_ATTACHMENTS[0]] }), response, env);
  assert.equal(response.code, 200);
  assert.equal(JSON.parse(calls.find(call => call.url.includes('api.resend.com')).body).attachments.length, 2);
  for (const patch of [
    { attachments: [{ systemFile: '../private', filename: 'secret.pdf' }] },
    { attachments: [{ ...ONBOARDING_DEFAULT_ATTACHMENTS[0], filename: 'forged.pdf' }] },
    { attachments: [ONBOARDING_DEFAULT_ATTACHMENTS[0], ONBOARDING_DEFAULT_ATTACHMENTS[0]] },
    { systemTemplateId: undefined, attachments: [ONBOARDING_DEFAULT_ATTACHMENTS[0]] },
  ]) {
    response = res(); await handler(req({ ...system, ...patch }), response, env); assert.equal(response.code, 400);
  }
  assert.equal(calls.filter(call => call.url.includes('api.resend.com')).length, 1);
});
test('student document metadata requires saved proposal data and lists invoices across currencies/statuses without URLs',()=>{
 const student={id:'recStudent',fields:{[PF.fullName]:'Ada Lovelace'}};
 assert.equal(describeProposal(student),null);
 student.fields[PF.proposalDate]='2026-10-19';assert.equal(describeProposal(student).studentDocument,'proposal');
 const invoices=describeInvoices([{id:'recPayOne',fields:{[FIN.prospects]:['recStudent'],[FIN.currency]:'EUR',[FIN.status]:'Payé',[FIN.reference]:'INV-1',[FIN.invoice]:[{id:'attInvoice',filename:'actual.pdf',type:'application/pdf',url:'https://private',size:5}]}}],student);
 assert.equal(invoices[0].invoiceAttachmentId,'attInvoice');assert.equal(invoices[0].currency,'EUR');assert.equal(invoices[0].url,undefined);
});
test('student invoice send resolves stored PDF; cross-student and generic/template document refs never send',async()=>{
 const calls=mock();const normal=globalThis.fetch;
 const student={id:'recStudent',fields:{[PF.fullName]:'Ada Lovelace',[PF.email]:'ada@example.com',[PF.proposalDate]:'2026-10-19'}};
 const payment={id:'recPayOne',fields:{[FIN.amount]:'700',[FIN.currency]:'TND',[FIN.prospects]:['recStudent'],[FIN.invoice]:[{id:'attInvoice',filename:'actual.pdf',type:'application/pdf',size:5,url:'https://v5.airtableusercontent.com/invoice'}]}};
 globalThis.fetch=async(url,init)=>String(url).includes('/recStudent')?{ok:true,json:async()=>student}:String(url).includes('/recPayOne')?{ok:true,json:async()=>payment}:String(url).startsWith('https://v5.airtableusercontent.com/')?new Response('%PDF-'):normal(url,init);
 const descriptor=describeInvoices([payment],student)[0];
 const system={...input,action:'send',systemTemplateId:ONBOARDING_TEMPLATE_ID,studentId:'recStudent',variables:{formule:'Admission',date_echeance:'2026-10-30',montant_a_payer:'700'},idempotencyKey:'student-doc-send-1234',attachments:[descriptor]};
 let response=res();await handler(req(system),response,env);assert.equal(response.code,200);assert.equal(Buffer.from(JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body).attachments[0].content,'base64').toString(),'%PDF-');
 for(const patch of [{attachments:[{...descriptor,studentId:'recOther'}]},{systemTemplateId:undefined},{attachments:[{...descriptor,invoiceAttachmentId:'attMissing'}]},{attachments:[descriptor,descriptor]}]){response=res();await handler(req({...system,...patch}),response,env);assert.equal(response.code,400);}
 payment.fields[FIN.prospects]=['recOther'];response=res();await handler(req(system),response,env);assert.equal(response.code,400);
 response=res();await handler(req({action:'save-template',input:{...input,name:'Unsafe',attachments:[descriptor]}}),response,env);assert.equal(response.code,400);
 assert.equal(calls.filter(call=>call.url.includes('api.resend.com')).length,1);
});
test('saved proposal and generated invoice are built from server records as PDFs',async()=>{
 const calls=mock();const normal=globalThis.fetch;
 const student={id:'recStudent',fields:{[PF.fullName]:'Ada Lovelace',[PF.email]:'ada@example.com',[PF.proposalDate]:'2026-10-19'}};
 const payment={id:'recPayOne',fields:{[FIN.prospects]:['recStudent'],[FIN.reference]:'INV-123',[FIN.amount]:'500',[FIN.currency]:'TND'}};
 globalThis.fetch=async(url,init)=>String(url).includes('/recStudent')?{ok:true,json:async()=>student}:String(url).includes('/recPayOne')?{ok:true,json:async()=>payment}:normal(url,init);
 const response=res();await handler(req({...input,action:'send',systemTemplateId:ONBOARDING_TEMPLATE_ID,studentId:'recStudent',variables:{formule:'Admission',date_echeance:'2026-10-30',montant_a_payer:'700'},idempotencyKey:'generated-doc-send-123',attachments:[describeProposal(student),...describeInvoices([payment],student)]}),response,env);
 assert.equal(response.code,200,JSON.stringify(response.body));const sent=JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body);assert.equal(sent.attachments.length,3);assert.equal(sent.attachments[0].filename,describeProposal(student).filename);assert.equal(sent.attachments[1].filename,describeInvoices([payment],student)[0].filename);assert.ok(sent.attachments.slice(0,2).every(file=>Buffer.from(file.content,'base64').subarray(0,5).toString()==='%PDF-'));
});

test('two invoice attachments remain attached and canonical amounts sum by currency, ignoring forged client totals',async()=>{
 for(const secondCurrency of ['EUR','TND']){
  const calls=mock(),normal=globalThis.fetch;
  const student={id:'recStudent',fields:{[PF.fullName]:'Ada Lovelace',[PF.email]:'ada@example.com'}};
  const payments=['One','Two'].map((suffix,index)=>({id:`recPay${suffix}`,fields:{[FIN.prospects]:['recStudent'],[FIN.amount]:index?'200.125':'100.125',[FIN.currency]:index?secondCurrency:'EUR',[FIN.invoice]:[{id:`att${suffix}`,filename:`invoice-${suffix}.pdf`,type:'application/pdf',size:5,url:`https://v5.airtableusercontent.com/${suffix}`}]}}));
  globalThis.fetch=async(url,init)=>{const path=String(url);if(path.includes('/recStudent'))return{ok:true,json:async()=>student};const payment=payments.find(item=>path.includes('/'+item.id));if(payment)return{ok:true,json:async()=>payment};if(path.startsWith('https://v5.airtableusercontent.com/'))return new Response('%PDF-');return normal(url,init);};
  const response=res();await handler(req({...input,action:'send',studentId:'recStudent',systemTemplateId:ONBOARDING_TEMPLATE_ID,idempotencyKey:`invoice-totals-${secondCurrency}-12345`,variables:{formule:'Admission',date_echeance:'2026-11-15',montant_a_payer:'999',devise:'USD',totaux:[{currency:'USD',amount:'999'}]},attachments:describeInvoices(payments,student)}),response,env);
  assert.equal(response.code,200,JSON.stringify(response.body));const sent=JSON.parse(calls.find(c=>c.url.includes('api.resend.com')).body);
  assert.deepEqual(sent.attachments.slice(0,2).map(f=>f.filename),['invoice-One.pdf','invoice-Two.pdf']);
  const plain=sent.text.replace(/\s/g,'');
  if(secondCurrency==='EUR')assert.ok(plain.includes('300,25EUR'));else{assert.ok(plain.includes('100,125EUR'));assert.ok(plain.includes('200,125TND'));}
  assert.ok(!plain.includes('999USD'));assert.ok(!sent.html.includes('}} DT'));
 }
});

test('an email can go to somebody outside the database, and is kept in the history',async()=>{
 const calls=mock(),send={...input,action:'send',recipient:{email:' guest@example.com ',firstName:'Lina'},idempotencyKey:'outside-request-1234'};
 let response=res();await handler(req(send),response,env);assert.equal(response.code,200,JSON.stringify(response.body));
 const payload=JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body);
 assert.deepEqual(payload.to,['guest@example.com']);assert.equal(payload.subject,'Bonjour Lina');assert.equal(payload.text,'Bonjour Lina, guest@example.com');
 assert.equal(JSON.parse(calls.find(call=>call.method==='POST'&&call.url.includes('tblh1SfFHOgW7gLPK')).body).fields.Recipient,'guest@example.com');
 assert.ok(!calls.some(call=>call.url.includes(TABLES.prospects)));
 for(const patch of [{recipient:{email:'bad'}},{recipient:{email:'a@example.com,b@example.com'}},{recipient:{email:'a@example.com',firstName:'x\r\nBcc: y'}},{recipient:{email:'a@example.com',firstName:'x'.repeat(101)}},{recipient:['a@example.com']},{studentId:'recStudent'},{recipient:undefined},
  {systemTemplateId:ONBOARDING_TEMPLATE_ID,variables:{formule:'Premium',date_echeance:'2026-10-30',montant_a_payer:'1200'}},{attachments:[{studentDocument:'proposal',studentId:'recStudent',filename:'p.pdf'}]}]){
  response=res();await handler(req({...send,...patch}),response,env);assert.equal(response.code,400,JSON.stringify(patch));
 }
 assert.equal(calls.filter(call=>call.url.includes('api.resend.com')).length,1);
 const view=mock('View');response=res();await handler(req(send),response,env);assert.equal(response.code,403);assert.ok(!view.some(call=>call.url.includes('api.resend.com')));
});
test('without a first name the greeting has no stray space',()=>{
 assert.equal(renderMailText('Bonjour {{firstName}},\nMerci {{fullName}}.',{email:'a@example.com'}),'Bonjour,\nMerci.');
});
test('models: the file models need a client; the others are open to everybody',()=>{
 const list=[{id:'s',system:true},{id:'recA'}];
 assert.deepEqual(modelsFor(list,'client').map(item=>item.id),['s','recA']);
 assert.deepEqual(modelsFor(list,'other').map(item=>item.id),['recA']);
});
test('the page says what is missing before sending',()=>{
 const ready={type:'other',recipient:{email:'a@example.com'},subject:'S',body:'B',cc:'',fromKey:'default'};
 assert.equal(composeProblem(ready),'');
 for(const [patch,word] of [[{recipient:{email:'x'}},/email/],[{type:'client',client:null},/client/],[{type:'client',client:{email:''}},/email/],[{subject:' '},/objet/],[{body:''},/message/],[{fromKey:''},/expéditeur/],[{cc:'bad'},/CC/]])assert.match(composeProblem({...ready,...patch}),word);
 assert.equal(composeProblem({...ready,type:'client',client:{email:'c@example.com'},body:'',system:true}),'');
});
test('the two welcome models are hidden from the list, the others stay',()=>{
 const list=[{id:ONBOARDING_TEMPLATE_ID,system:true,name:'Bienvenue / Onboarding JEEXPERT'},{id:ONBOARDING_TEXT_TEMPLATE_ID,system:true,name:'Votre dossier Italie'},{id:'recA',name:' onboarding mail '},{id:'recB',name:'Onboarding Mail 2'}];
 assert.deepEqual(modelsFor(list,'client').map(item=>item.id),[ONBOARDING_TEXT_TEMPLATE_ID,'recB']);
 assert.deepEqual(modelsFor(list,'other').map(item=>item.id),['recB']);
});
test('the file models have short names in the list; the subject the client reads is unchanged',()=>{
 assert.deepEqual(modelsFor(SYSTEM_MAIL_TEMPLATES,'client').map(item=>[item.name,item.subject]),[['Facture et Contrat','Votre dossier Italie : conditions et facture'],['Documents d’admission','Votre dossier Italie : documents d’admission'],['Onboarding : Proposal et Tarifs','Votre Proposal pour vos études en Italie']]);
});
test('the contact model gives address, hours, numbers, site and Facebook, to a client or anybody else',async()=>{
 for(const value of ['11 Avenue Habib Thameur, Bureau 3/4','1000 Tunis','9h à 17h','+216 50 511 915','+39 352 088 0880','contact@jeexpert-study.com','https://www.jeexpert-study.com','https://facebook.com/jeexpertstd'])assert.ok(CONTACT_TEMPLATE.body.includes(value),value);
 const calls=mock();let response=res();await handler(req({},'GET'),response,env);
 const model=response.body.templates.find(item=>item.id===CONTACT_TEMPLATE.id);
 assert.equal(model.name,'Nos coordonnées');
 for(const type of ['client','other'])assert.ok(modelsFor(response.body.templates,type).some(item=>item.id===model.id));
 response=res();await handler(req({action:'send',recipient:{email:'guest@example.com',firstName:''},idempotencyKey:'contact-request-1234',...model,fromKey:'default'}),response,env);
 assert.equal(response.code,200,JSON.stringify(response.body));assert.ok(JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body).text.startsWith('Bonjour,\n'));
 response=res();await handler(req({action:'save-template',id:model.id,input:{...input,name:'Overwrite'}}),response,env);assert.equal(response.code,400);
});
test('the Proposal onboarding sends the latest orientation PDF, the services, the fees and the universities',async()=>{
 const calls=mock(),normal=globalThis.fetch;
 const report=(id,name,url='https://v5.airtableusercontent.com/'+id)=>({id,filename:name,type:'application/pdf',size:5,url});
 let reports=[report('attOld','JEEXPERT_Orientation_Ada.pdf'),report('attNew','JEEXPERT_Orientation_Ada-0000000.pdf')];
 globalThis.fetch=async(url,init)=>String(url).includes('/recStudent')?{ok:true,json:async()=>({id:'recStudent',fields:{[PF.fullName]:'Ada Lovelace',[PF.name]:'Ada',[PF.email]:'ada@example.com',[PF.orientationReport]:reports}})}:String(url).startsWith('https://v5.airtableusercontent.com/')?new Response('%PDF-'):normal(url,init);
 const get=req({},'GET');get.url+='?studentId=recStudent';let response=res();await handler(get,response,env);
 const found=response.body.orientationAttachment,model=response.body.templates.find(item=>item.id===ORIENTATION_TEMPLATE_ID);
 assert.equal(found.reportId,'attNew');assert.equal(found.url,undefined);assert.equal(found.stale,true);
 assert.deepEqual(model.attachments.map(file=>file.filename),['JEEXPERT_Nos_services.pdf','JEEXPERT_Frais_de_service.pdf','JEEXPERT_Tableau_Universites_Italie_2027-28.pdf']);
 const send={...input,action:'send',studentId:'recStudent',systemTemplateId:ORIENTATION_TEMPLATE_ID,idempotencyKey:'orientation-request-1',attachments:[...model.attachments,found]};
 response=res();await handler(req(send),response,env);assert.equal(response.code,200,JSON.stringify(response.body));
 const payload=JSON.parse(calls.find(call=>call.url.includes('api.resend.com')).body);
 assert.equal(payload.html,undefined);assert.ok(payload.text.startsWith('Bonjour Ada,\n'));assert.ok(!/\{\{|À compléter/.test(payload.text));
 assert.deepEqual(payload.attachments.map(file=>file.filename),[...model.attachments,found].map(file=>file.filename));
 for(const file of payload.attachments)assert.equal(Buffer.from(file.content,'base64').subarray(0,5).toString(),'%PDF-');
 for(const patch of [{attachments:model.attachments},{attachments:[{...found,studentId:'recOther'}]},{attachments:[{...found,reportId:'attOld'}]},{attachments:[{...found,reportId:'../x'}]},{attachments:[{...found,filename:'forged.pdf'}]},{systemTemplateId:undefined}]){response=res();await handler(req({...send,...patch}),response,env);assert.equal(response.code,400,JSON.stringify(patch));}
 reports=[report('attNew','JEEXPERT_Orientation_Ada-0000000.pdf','https://localhost/private')];response=res();await handler(req(send),response,env);assert.equal(response.code,400);
 reports=[];response=res();await handler(req(send),response,env);assert.equal(response.code,400);
 response=res();await handler(get,response,env);assert.equal(response.body.orientationAttachment,null);
 assert.equal(calls.filter(call=>call.url.includes('api.resend.com')).length,1);
});
