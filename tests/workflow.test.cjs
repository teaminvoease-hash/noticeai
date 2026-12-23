const{test,before,after}=require('node:test');const assert=require('node:assert/strict');const request=require('supertest');const mongoose=require('mongoose'),bcrypt=require('bcryptjs'),fs=require('fs'),os=require('os'),path=require('path');const{MongoMemoryReplSet}=require('mongodb-memory-server');
let mongo,app,admin,client,other,lawyer,adminUser,clientUser,lawyerUser,otherLawyerUser;let temp;
const providerResults=new Map();
const originalFetch=global.fetch;
function providerOutcome(d, status='success'){
  providerResults.set(d.txnid,{txnid:d.txnid,transaction_amount:d.amount,mihpayid:'123456789',status,unmappedstatus:status==='success'?'captured':'failed',udf1:d.udf1,udf2:d.udf2});
}
function mockPayUVerification(){
  global.fetch=async(url,options)=>{
    if(String(url)!=='https://test.payu.in/merchant/postservice.php?form=2') return originalFetch(url,options);
    const form=new URLSearchParams(options.body),txn=form.get('var1'),result=providerResults.get(txn);
    assert.equal(form.get('command'),'verify_payment');
    assert.equal(form.get('key'),'test-key');
    return {ok:true,json:async()=>result?{status:1,transaction_details:{[txn]:result}}:{status:0,transaction_details:{}}};
  };
}

const standardVetting={jurisdiction: { regions: ['Delhi', 'Haryana'], source: 'QA only - synthetic state references', assessment: 'Synthetic QA assessment of jurisdiction, time limits and service.' },serviceRoute:{mode:'manual_service',basis:'Synthetic QA: advocate-selected non-email service after representation checks.'},checklist:{instructionsAndAuthority:true,conflictsAndIndependence:true,factsAndEvidence:true,lawAndDeadlines:true,correctionsAndUpdates:true,communicationAndService:true,scopeAndFees:true,confidentiality:true},note:'Synthetic advocate review: supplied evidence and instructions checked for this test.',updates:'Synthetic review conclusion: all necessary corrections were checked in this saved version.'};
async function call(agent,method,url,body){if(method==='post'&&/\/notices\/[^/]+\/status$/.test(url)&&['approved','verified'].includes(body?.status)&&!Object.hasOwn(body,'vetting')){const n=await require('../server/src/access').ClientNotice.findById(url.split('/').at(-2));body={...body,revision:body.revision??n?.draftRevision??0,vetting:standardVetting};}const s=await agent.get('/api/session');return agent[method](url).set('X-CSRF-Token',s.body.csrf).send(body||{})}
before(async()=>{process.env.SESSION_SECRET='integration-test-secret-with-at-least-32-characters';process.env.APP_ORIGIN='http://localhost:6001';process.env.PAYU_KEY='test-key';process.env.PAYU_SALT='test-salt';process.env.PAYU_IS_LIVE='false';mockPayUVerification();temp=fs.mkdtempSync(path.join(os.tmpdir(),'noticeai-'));process.env.DATA_DIR=temp;if(process.env.TEST_MONGODB_URI){process.env.MONGODB_URI=process.env.TEST_MONGODB_URI;}else{mongo=await MongoMemoryReplSet.create({replSet:{count:1},binary:{version:'7.0.24',downloadDir:path.resolve('.cache/mongodb')}});process.env.MONGODB_URI=mongo.getUri("noticeai_integration_test");}require('../server/src/config/isolation').assertTestDatabase(process.env.MONGODB_URI);await mongoose.connect(process.env.MONGODB_URI);await mongoose.connection.dropDatabase();const{createApp}=require('../server/app');app=createApp({sessionStore:new(require('express-session').MemoryStore)()});await Promise.all(Object.values(mongoose.models).map(m=>m.init()));admin=request.agent(app);client=request.agent(app);other=request.agent(app);lawyer=request.agent(app);const{Admin}=require('../server/src/models/admin.model');const{Lawyer}=require('../server/src/models/lawyer.model');const password=await bcrypt.hash('Testing-password-123',10);adminUser=await Admin.create({name:'Administrator',email:'admin@example.test',password});lawyerUser=await Lawyer.create({name:'Assigned Lawyer',email:'lawyer@example.test',password,status:'active'});otherLawyerUser=await Lawyer.create({name:'Other Lawyer',email:'lawyer2@example.test',password,status:'active'});for(const [a,role,email]of[[admin,'admin','admin@example.test'],[lawyer,'lawyer','lawyer@example.test']]){const r=await call(a,'post','/api/auth/'+role+'/login',{email,password:'Testing-password-123'});assert.equal(r.body.success,true)}for(const u of [lawyerUser,otherLawyerUser])assert.equal((await call(admin,'post','/api/advocates/'+u.id+'/credential-review',{status:'verified',barCouncil:'Synthetic QA State Bar Council',enrolmentNumber:'QA-'+u.id,sourceReference:'Synthetic fixture verification, not a real advocate verification.',practisingStatusChecked:true})).status,200);for(const [a,email]of[[client,'client@example.test'],[other,'other@example.test']]){const r=await call(a,'post','/api/auth/client/signup',{name:'Example Client',email,password:'Testing-password-123',phone:'9999999999'});assert.equal(r.body.success,true);if(a===client)clientUser=r.body.data;}});
after(async()=>{global.fetch=originalFetch;await mongoose.disconnect();if(mongo)await mongo.stop();if(temp)fs.rmSync(temp,{recursive:true,force:true})});
test('server-side auth, session rotation, role guards and CSRF',async()=>{assert.equal((await request(app).get('/api/get-client')).status,401);assert.equal((await client.get('/api/get-client')).status,403);assert.equal((await client.post('/api/logout')).status,403);const session=(await client.get('/api/session')).body;assert.equal(session.user.role,'client');assert.equal(session.user.password,undefined);assert.equal((await call(other,'post','/api/auth/admin/signup',{name:'Intruder',email:'intruder@example.test',password:'Testing-password-123'})).status,403)});
test('full client intake, payment verification, assignment and document ownership',async()=>{
 const s=await client.get('/api/session');const upload=await client.post('/api/file-upload').set('X-CSRF-Token',s.body.csrf).attach('file',Buffer.from('%PDF-1.7\n%%EOF'),{filename:'authority.pdf',contentType:'application/pdf'});assert.equal(upload.body.success,true,JSON.stringify(upload.body));const name=upload.body.fileName;
 assert.equal((await other.get('/uploads/'+name)).status,404);
 const authorityUrl='/api/authority/'+clientUser._id;
 assert.equal((await other.get(authorityUrl)).status,404);
 assert.equal((await call(client,'post',authorityUrl,{action:'approve',expectedFile:name})).status,403);
 assert.equal((await call(client,'post',authorityUrl,{action:'submit',authorityLetter:name})).body.data.authorityStatus,'pending');
 assert.equal((await client.get(authorityUrl)).body.data.authorityLetter,name);
 const tSession=await admin.get('/api/session');const template=await admin.post('/api/file-upload').set('X-CSRF-Token',tSession.body.csrf).attach('file',Buffer.from('%PDF-1.7\n%%EOF'),{filename:'letter-to-sign.pdf',contentType:'application/pdf'});
 assert.equal((await call(admin,'post',authorityUrl,{action:'template',authorityTemplate:template.body.fileName})).body.success,true);
 assert.equal((await client.get('/uploads/'+template.body.fileName)).status,200);
 assert.equal((await other.get('/uploads/'+template.body.fileName)).status,404);
 assert.equal((await call(admin,'post',authorityUrl,{action:'approve',expectedFile:'old.pdf'})).status,409);
 assert.equal((await call(admin,'post',authorityUrl,{action:'changes',expectedFile:name})).status,400);
 assert.equal((await call(admin,'post',authorityUrl,{action:'changes',expectedFile:name,feedback:'Please sign page 2.'})).body.data.authorityStatus,'changes_required');
 assert.equal((await call(client,'post',authorityUrl,{action:'submit',authorityLetter:name})).body.data.authorityStatus,'pending');

 const d=await call(client,'post','/api/client-portal/defaulters',{name:'Recipient',email:'recipient@example.test',phone:'9999999999',companyName:'Recipient Ltd',address:'Sample Address',totalDueAmount:1000,lastInvoiceDate:'2026-01-01'});assert.equal(d.body.success,true,JSON.stringify(d.body));
 const n=await call(client,'post','/api/client-portal/notices',{subject:'Invoice demand',category:'Invoice',defaulterId:d.body.data._id,caseSummary:'Invoice remains unpaid after the agreed date.'});assert.equal(n.body.success,true,JSON.stringify(n.body));const id=n.body.data._id,code=n.body.data.noticeId;
 assert.equal((await other.get('/api/client-portal/notices')).body.data.length,0);
 assert.equal((await call(other,'put','/api/client-portal/notices/'+id,{clientId:clientUser._id})).status,403);
 assert.equal((await other.get('/api/client-portal/workflow')).body.data.length,0);
 assert.equal((await client.get('/api/client-portal/workflow')).body.data[0].workflow.owner,'admin');
 const pricing=await call(admin,'post','/api/create-admin-payment',{paymentScope:'global',totalAmount:1000,platformFee:200,advocateFee:800,status:'verified'});assert.equal(pricing.body.success,true);
 assert.equal((await call(client,'post','/api/payu/initiate',{noticeId:code})).status,409);
 assert.equal((await call(client,'post','/api/client-portal/payments',{noticeId:code,method:'Bank Transfer',amount:1000})).status,409);
 assert.equal((await call(admin,'post',authorityUrl,{action:'approve',expectedFile:name})).body.data.authorityStatus,'approved');
 assert.equal((await call(client,'post','/api/client-portal/profile/'+clientUser._id,{name:'Updated name',authorityLetter:name})).body.success,true);
 assert.equal((await client.get(authorityUrl)).body.data.authorityStatus,'approved');
 const payment=await call(client,'post','/api/payu/initiate',{noticeId:code});assert.equal(payment.body.success,true,JSON.stringify(payment.body));const data=payment.body.data;const reused=await call(client,'post','/api/payu/initiate',{noticeId:code});assert.equal(reused.body.data.txnid,data.txnid);assert.equal(await require('../server/src/models/clientPayment.model').ClientPayment.countDocuments({noticeId:code,method:'PayU'}),1);
 assert.equal((await call(other,'post','/api/payu/initiate',{noticeId:code})).status,404);
 const callback={...data,status:'success'};callback.hash=require('../server/src/payments').responseHash(callback,'test-salt','test-key');
 assert.equal((await request(app).post('/api/payu/success').send({...callback,amount:'0.01'})).status,400);
 assert.equal((await request(app).post('/api/payu/success').send(callback)).status,409,'a signed callback is not sufficient without a provider result');
 assert.equal((await require('../server/src/models/clientPayment.model').ClientPayment.findOne({txnId:data.txnid})).status,'Pending');
 providerOutcome(data);
 assert.equal((await call(client,'post','/api/payu/reconcile/'+data.txnid,{})).status,403);
 assert.equal((await call(admin,'post','/api/payu/reconcile/'+data.txnid,{})).body.data.status,'Paid');
 assert.equal((await request(app).post('/api/payu/success').send(callback)).status,302);assert.equal((await request(app).post('/api/payu/success').send(callback)).status,302);
 assert.equal((await require('../server/src/models/clientPayment.model').ClientPayment.findOne({txnId:data.txnid})).gatewayOutcome,'captured');
 assert.equal(await require('../server/src/access').ClientNotification.countDocuments({noticeId:code,message:/^Payment verified\./}),1,'repeated gateway callbacks notify the client only once');
 const assignment=await call(admin,'post','/api/client-portal/notices/'+id+'/assign-lawyer',{lawyerId:lawyerUser.id});assert.equal(assignment.body.success,true,JSON.stringify(assignment.body));
 assert.equal((await lawyer.get('/api/client-portal/notices')).body.data.length,1);
 assert.equal((await lawyer.get('/api/client-portal/workflow')).body.data[0].workflow.step,3);
 const reopenedApp=require('../server/app').createApp({sessionStore:new(require('express-session').MemoryStore)()});
 const resumedLawyer=request.agent(reopenedApp);await call(resumedLawyer,'post','/api/auth/lawyer/login',{email:'lawyer@example.test',password:'Testing-password-123'});
 const download=await resumedLawyer.get('/uploads/'+name);assert.equal(download.status,200);assert.equal(download.headers['content-type'],'application/pdf');
 assert.equal(download.body.toString(),'%PDF-1.7\n%%EOF');
 const attachment=await require('../server/src/storage').attachment(name,'signed.pdf');assert.equal(attachment.filename,'signed.pdf');
 if(attachment.content){const chunks=[];for await(const part of attachment.content)chunks.push(part);assert.equal(Buffer.concat(chunks).toString(),'%PDF-1.7\n%%EOF');}
 
 const secondLawyer=request.agent(app);await call(secondLawyer,'post','/api/auth/lawyer/login',{email:'lawyer2@example.test',password:'Testing-password-123'});assert.equal((await secondLawyer.get('/api/client-portal/notices')).body.data.length,0);assert.equal((await secondLawyer.get('/uploads/'+name)).status,404);
 const edit=await call(lawyer,'post','/api/client-portal/notices/'+id+'/generated-notice',{generatedNotice:'<p>Reviewed draft</p><script>alert(1)</script>'});assert.equal(edit.body.success,true);assert.ok(!edit.body.data.generatedNotice.includes('<script>'));
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/status',{status:'approved'})).body.success,true);
 const signSession=await lawyer.get('/api/session');const signed=await lawyer.post('/api/file-upload').set('X-CSRF-Token',signSession.body.csrf).attach('file',Buffer.from('%PDF-1.7\n%%EOF'),{filename:'signed.pdf',contentType:'application/pdf'});
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/signed-file',{signedFile:signed.body.fileName})).body.success,true);
 assert.equal((await client.get('/api/client-portal/downloads')).body.data.length,1);
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/generated-notice',{generatedNotice:'Changed after signing'})).status,409);
 assert.equal((await call(admin,'post','/api/client-portal/notices/'+id+'/status',{status:'pending'})).status,409);
 assert.equal((await call(admin,'post','/api/client-portal/notices/'+id+'/assign-lawyer',{lawyerId:otherLawyerUser.id})).status,409);
 assert.equal((await call(admin,'post','/api/client-portal/notices/'+id+'/delivery',{deliveryStatus:'In Transit'})).status,400);

 assert.equal((await call(client,'post','/api/client-portal/notices/'+id+'/delivery',{deliveryStatus:'Delivered'})).status,403);
 assert.equal((await call(admin,'post','/api/client-portal/notices/'+id+'/delivery',{courier:'Recorded carrier',trackingId:'REAL-REF',deliveryStatus:'In Transit',dispatchDate:'2026-11-16'})).body.success,true);
 assert.equal((await client.get('/api/client-portal/delivery-tracking')).body.data[0].trackingId,'REAL-REF');
 assert.equal((await client.get('/api/client-portal/workflow')).body.data[0].workflow.label,'In transit — update delivery');
});
test('guided requests persist privately, submit once and share a scoped matter workspace',async()=>{
 const flowApp=require('../server/app').createApp({sessionStore:new(require('express-session').MemoryStore)()});
 const client=request.agent(flowApp),other=request.agent(flowApp),lawyer=request.agent(flowApp),admin=request.agent(flowApp);
 for(const [agent,role,email]of[[client,'client','client@example.test'],[other,'client','other@example.test'],[lawyer,'lawyer','lawyer@example.test'],[admin,'admin','admin@example.test']])assert.equal((await call(agent,'post','/api/auth/'+role+'/login',{email,password:'Testing-password-123'})).body.success,true);
 const upload=async(agent,name)=>{const s=await agent.get('/api/session');const r=await agent.post('/api/file-upload').set('X-CSRF-Token',s.body.csrf).attach('file',Buffer.from('%PDF-1.7\n%%EOF'),{filename:name,contentType:'application/pdf'});assert.equal(r.body.success,true);return r.body.fileName};
 const createdDraft=await call(client,'post','/api/intake-drafts');assert.equal(createdDraft.body.success,true);let d=createdDraft.body.data;
 assert.equal((await other.get('/api/intake-drafts/'+d._id)).status,404);assert.equal((await lawyer.get('/api/intake-drafts/'+d._id)).status,403);
 const partial=await call(client,'put','/api/intake-drafts/'+d._id,{revision:0,fields:{subject:'Unfinished'},step:0});assert.equal(partial.body.success,true);d=partial.body.data;
 assert.equal((await call(client,'post','/api/intake-drafts/'+d._id+'/submit',{revision:d.revision})).status,400);
 const recipient=await call(client,'post','/api/intake-recipients',{name:'Example Supplier',address:'Example postal address'});assert.equal(recipient.body.success,true);
 const file=await upload(client,'records.pdf'),second=await upload(client,'correspondence.pdf'),foreign=await upload(other,'other.pdf');
 const fields={subject:'Supplier request',category:'Contract',defaulterId:recipient.body.data._id,caseSummary:'Goods were not delivered on the agreed date. Please arrange delivery or refund.',supportingDocuments:[file,second]};
 assert.equal((await call(client,'put','/api/intake-drafts/'+d._id,{revision:d.revision,fields:{...fields,supportingDocuments:[foreign]},step:4})).status,403);
 const saved=await call(client,'put','/api/intake-drafts/'+d._id,{revision:d.revision,fields,step:4});assert.equal(saved.body.success,true);d=saved.body.data;
 assert.equal((await call(client,'put','/api/intake-drafts/'+d._id,{revision:d.revision-1,fields,step:3})).status,409);
 assert.equal((await client.get('/api/intake-drafts/'+d._id)).body.data.fields.subject,fields.subject);
 const concurrent=await Promise.all([call(client,'post','/api/intake-drafts/'+d._id+'/submit',{revision:d.revision}),call(client,'post','/api/intake-drafts/'+d._id+'/submit',{revision:d.revision})]);assert.ok(concurrent.some(r=>r.body.success));
 const repeated=await call(client,'post','/api/intake-drafts/'+d._id+'/submit',{revision:d.revision});assert.equal(repeated.body.success,true,JSON.stringify(repeated.body));const n=repeated.body.data,id=n._id,code=n.noticeId;
 assert.equal(await require('../server/src/access').ClientNotice.countDocuments({intakeDraftId:d._id}),1);
 assert.equal((await client.get('/api/intake-drafts')).body.data.some(r=>r._id===d._id),false);
 assert.equal((await other.get('/api/matters/'+id)).status,404);assert.equal((await lawyer.get('/api/matters/'+id)).status,404);
 let matter=(await client.get('/api/matters/'+id)).body.data;assert.equal(matter.notice.supportingDocuments.length,2);assert.equal(matter.versions.length,0);
 const facts=await call(client,'put','/api/client-portal/notices/'+id,{...n,subject:'Updated supplier request'});assert.equal(facts.body.success,true,JSON.stringify(facts.body));let revision=facts.body.data.draftRevision;assert.equal(revision,1);
 await require('../server/src/access').ClientNotice.updateOne({_id:id},{$set:{paymentStatus:'Paid'}});
 assert.equal((await call(admin,'post','/api/client-portal/notices/'+id+'/assign-lawyer',{lawyerId:lawyerUser.id})).body.success,true);
 assert.equal((await lawyer.get('/api/matters/'+id)).body.success,true);assert.equal((await lawyer.get('/uploads/'+second)).status,200);assert.equal((await other.get('/uploads/'+second)).status,404);
 assert.equal((await call(client,'post','/api/matters/'+id+'/document-requests',{type:'Agreement',requestMessage:'Provide the signed agreement.'})).status,403);
 const requested=await call(lawyer,'post','/api/matters/'+id+'/document-requests',{type:'Agreement',requestMessage:'Provide the signed agreement.'});assert.equal(requested.body.success,true);let doc=requested.body.data;assert.equal(doc.status,'Requested');
 assert.equal((await client.get('/api/matters/'+id)).body.data.workflow.owner,'client');
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/status',{status:'approved',revision})).status,409);
 assert.equal((await call(other,'post','/api/document-requests/'+doc._id+'/respond',{revision:0,responseFiles:[foreign]})).status,404);
 assert.equal((await call(client,'post','/api/document-requests/'+doc._id+'/review',{revision:0,status:'Reviewed'})).status,403);
 let response=await call(client,'post','/api/document-requests/'+doc._id+'/respond',{revision:0,responseFiles:[file]});assert.equal(response.body.success,true,JSON.stringify(response.body));doc=response.body.data;assert.equal(doc.status,'Uploaded');
 assert.equal((await call(client,'put','/api/client-portal/documents/'+doc._id,{status:'Reviewed',responseFiles:[file]})).status,409);
 assert.equal((await call(lawyer,'post','/api/document-requests/'+doc._id+'/review',{revision:0,status:'Reviewed'})).status,409);
 assert.equal((await call(lawyer,'post','/api/document-requests/'+doc._id+'/review',{revision:doc.revision,status:'Corrections needed'})).status,400);
 response=await call(lawyer,'post','/api/document-requests/'+doc._id+'/review',{revision:doc.revision,status:'Corrections needed',reviewNote:'Please include the signature page.'});assert.equal(response.body.success,true);doc=response.body.data;
 const replacement=await upload(client,'complete-agreement.pdf');response=await call(client,'post','/api/document-requests/'+doc._id+'/respond',{revision:doc.revision,responseFiles:[replacement]});assert.equal(response.body.success,true);doc=response.body.data;
 assert.equal(doc.responseHistory.length,2);assert.equal((await lawyer.get('/uploads/'+file)).status,200);
 response=await call(lawyer,'post','/api/document-requests/'+doc._id+'/review',{revision:doc.revision,status:'Reviewed',reviewNote:'Complete copy checked.'});assert.equal(response.body.success,true);assert.equal(response.body.data.status,'Reviewed');
 assert.equal((await call(client,'post','/api/client-portal/notices/'+id+'/generated-notice',{generatedNotice:'No authority'})).status,403);
 let draft=await call(lawyer,'post','/api/client-portal/notices/'+id+'/generated-notice',{generatedNotice:'<p>First reviewed draft</p><script>bad()</script>',revision});assert.equal(draft.body.success,true,JSON.stringify(draft.body));revision=draft.body.data.draftRevision;assert.ok(!draft.body.data.generatedNotice.includes('<script>'));
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/status',{status:'approved',revision:revision-1})).status,409);
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/status',{status:'approved',revision})).body.success,true);
 draft=await call(lawyer,'post','/api/client-portal/notices/'+id+'/generated-notice',{generatedNotice:'<p>Second reviewed draft</p>',revision});assert.equal(draft.body.success,true);assert.equal(draft.body.data.status,'pending');revision=draft.body.data.draftRevision;
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/generated-notice',{generatedNotice:'Stale edit',revision:revision-1})).status,409);
 matter=(await client.get('/api/matters/'+id)).body.data;assert.equal(matter.versions.length,4);assert.ok(matter.versions.some(v=>v.content.includes('First reviewed draft')));assert.ok(matter.events.some(e=>e.label==='Document corrections requested'));assert.ok(matter.events.some(e=>e.label.startsWith('Draft version')));
 assert.equal((await other.get('/api/matters/'+id+'/versions')).status,404);assert.equal((await other.get('/api/matters/'+id+'/events')).status,404);
 assert.equal((await client.get('/api/matters/'+id+'/versions?before=2')).body.data.length,2);
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/status',{status:'approved',revision})).body.success,true);
 const final=await upload(lawyer,'final.pdf');assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/signed-file',{signedFile:final,revision})).body.success,true);
 assert.equal((await call(lawyer,'post','/api/matters/'+id+'/document-requests',{type:'Another file',requestMessage:'More records'})).status,409);
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+id+'/generated-notice',{generatedNotice:'Change final',revision})).status,409);
 assert.ok((await client.get('/api/matters/'+id)).body.data.events.some(e=>e.label==='Final signed PDF uploaded'));
});
test('wallet reservation blocks overspending and duplicate processing',async()=>{const credit=await call(admin,'post','/api/wallet/credit',{lawyerId:lawyerUser.id,amount:500,note:'Verified fee reference'});assert.equal(credit.body.success,true);const withdrawal=await call(lawyer,'post','/api/create-admin-withdrawal',{amount:400,bankAccount:'1234567890',ifsc:'TEST0000001',status:'approved'});assert.equal(withdrawal.body.data.status,'pending');assert.equal((await call(lawyer,'post','/api/create-admin-withdrawal',{amount:200,bankAccount:'123',ifsc:'TEST'})).status,409);const id=withdrawal.body.data._id;assert.equal((await call(admin,'post','/api/update-admin-withdrawal/'+id,{status:'rejected'})).body.success,true);assert.equal((await call(admin,'post','/api/update-admin-withdrawal/'+id,{status:'rejected'})).status,409);assert.equal((await lawyer.get('/api/wallet')).body.data.balance,500)});
test('modern APIs preserve role boundaries, source text and unsigned exports',async()=>{
 const n=await require('../server/src/access').ClientNotice.findOne({clientId:clientUser._id});
 assert.equal((await other.get('/api/matters/'+n.id+'/export/pdf')).status,404);
 const pdf=await client.get('/api/matters/'+n.id+'/export/pdf');assert.equal(pdf.status,200);assert.equal(pdf.headers['content-type'],'application/pdf');assert.ok(pdf.body.subarray(0,4).equals(Buffer.from('%PDF')));assert.match(pdf.headers['content-disposition'],/working-copy/);
 const docx=await client.get('/api/matters/'+n.id+'/export/docx').buffer(true).parse((res,done)=>{const parts=[];res.on('data',p=>parts.push(p));res.on('end',()=>done(null,Buffer.concat(parts)));});assert.equal(docx.status,200);assert.equal(docx.body.subarray(0,2).toString(),'PK');
 const session=await client.get('/api/session');const upload=await client.post('/api/file-upload').set('X-CSRF-Token',session.body.csrf).attach('file',pdf.body,{filename:'source.pdf',contentType:'application/pdf'});assert.equal(upload.body.success,true);
 const extracted=await call(client,'post','/api/ai/extract',{fileName:upload.body.fileName});assert.equal(extracted.status,200,JSON.stringify(extracted.body));assert.match(extracted.body.data.text,/UNSIGNED WORKING COPY/);
 assert.equal((await call(other,'post','/api/ai/extract',{fileName:upload.body.fileName})).status,404);
 assert.equal((await request(app).get('/api/ai/status')).status,401);assert.equal((await client.get('/api/ai/status')).body.data.aiEnabled,false);
 const open=await require('../server/src/access').ClientNotice.create({noticeId:'N-MODERN-GUARDS',clientId:String(clientUser._id),authorityLetter:n.authorityLetter,category:'Invoice',subject:'Test source',caseSummary:'Recorded facts',status:'pending'});
 assert.equal((await call(client,'post','/api/ai/matters/'+open.id+'/draft',{text:'Source facts'})).status,400);
 assert.equal((await call(client,'post','/api/ai/matters/'+open.id+'/draft',{text:'Source facts',consentToAi:true})).status,503);
 assert.equal((await call(client,'post','/api/client-portal/payments',{noticeId:open.noticeId,method:'Bank Transfer',amount:1})).status,400);
 const File=require('../server/src/models/file.model');const signature='private-signature.png';await File.create({name:signature,ownerId:lawyerUser.id,role:'lawyer'});await require('../server/src/models/lawyer.model').Lawyer.updateOne({_id:lawyerUser.id},{$set:{signatureImage:signature}});
 assert.equal((await client.get('/uploads/'+signature)).status,404);assert.ok((await client.get('/api/get-lawyer')).body.data.every(x=>!x.signatureImage));
 assert.equal((await admin.get('/api/delete-client/'+clientUser._id)).status,405);assert.ok(await require('../server/src/access').Client.findById(clientUser._id));
 const anonymous=request.agent(app);const enquiry=await call(anonymous,'post','/api/public/enquiries',{name:'Test Requester',phone:'9999999999',email:'request@example.test',message:'Please explain the notice review process.'});assert.equal(enquiry.body.success,true);assert.match(enquiry.body.data.reference,/^ENQ-/);assert.equal((await client.get('/api/enquiries')).status,403);const queue=await admin.get('/api/enquiries');assert.equal(queue.body.data.total,1);assert.equal((await call(admin,'post','/api/enquiries/'+queue.body.data.items[0]._id,{status:'In progress',adminNote:'Test follow-up'})).body.success,true);
});
test('concurrent signup is unique and legacy PHP bcrypt login stays compatible',async()=>{
 const first=request.agent(app),second=request.agent(app);const body={name:'Concurrent Client',email:'race@example.test',password:'Testing-password-123'};const results=await Promise.all([call(first,'post','/api/auth/client/signup',body),call(second,'post','/api/auth/client/signup',body)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(await require('../server/src/access').Client.countDocuments({email:body.email}),1);
 const hash=(await bcrypt.hash('Testing-password-123',10)).replace(/^\$2b\$/,'$2y$');const u=await require('../server/src/access').Client.create({email:'Legacy@Example.test',name:'Legacy',password:hash,status:'active'});const legacy=request.agent(app);assert.equal((await call(legacy,'post','/api/auth/client/login',{email:'legacy@example.test',password:'Testing-password-123'})).body.success,true);assert.equal((await require('../server/src/access').Client.findById(u.id)).password,hash);
});
test('AI proposals remain separate until the assigned advocate reviews the current revision',async()=>{
 const previous={fetch:global.fetch,enabled:process.env.AI_FEATURES_ENABLED,key:process.env.OPENAI_API_KEY};
 try{
  process.env.AI_FEATURES_ENABLED='true';process.env.OPENAI_API_KEY='mock-provider-test-only';let outbound=0;
  global.fetch=async(url,options)=>{outbound++;assert.equal(url,'https://api.openai.com/v1/responses');assert.match(JSON.parse(options.body).input[1].content[0].text,/Supplied evidence/);return {ok:true,json:async()=>({output_text:'Proposed notice for advocate review.\n\nVerify the agreement and remedy.'})}};
  const n=await require('../server/src/access').ClientNotice.create({noticeId:'N-AI-REVIEW',clientId:String(clientUser._id),lawyerId:lawyerUser.id,authorityLetter:'reference.pdf',category:'Contract',subject:'Synthetic agreement',caseSummary:'Supplied evidence',generatedNotice:'Existing draft',paymentStatus:'Paid'});
  const proposal=await call(client,'post','/api/ai/matters/'+n.id+'/draft',{text:'Supplied evidence',consentToAi:true});assert.equal(proposal.status,200,JSON.stringify(proposal.body));assert.equal(outbound,1);const artifact=proposal.body.data.artifact;assert.equal((await require('../server/src/access').ClientNotice.findById(n.id)).generatedNotice,'Existing draft');
  assert.equal((await other.get('/api/ai/matters/'+n.id+'/artifacts')).status,404);
  assert.equal((await call(client,'post','/api/ai/artifacts/'+artifact._id+'/apply',{reviewed:true})).status,403);
  assert.equal((await call(lawyer,'post','/api/ai/artifacts/'+artifact._id+'/apply',{reviewed:false})).status,400);
  const applied=await call(lawyer,'post','/api/ai/artifacts/'+artifact._id+'/apply',{reviewed:true});assert.equal(applied.status,200,JSON.stringify(applied.body));assert.equal(applied.body.data.draftRevision,1);assert.equal(applied.body.data.status,'pending');assert.match(applied.body.data.generatedNotice,/Proposed notice/);
  assert.equal((await call(lawyer,'post','/api/ai/artifacts/'+artifact._id+'/apply',{reviewed:true})).status,409);
 }finally{global.fetch=previous.fetch;for(const [name,value]of[['AI_FEATURES_ENABLED',previous.enabled],['OPENAI_API_KEY',previous.key]]){if(value===undefined)delete process.env[name];else process.env[name]=value}}
});
test('authority retries preserve approval and reviewed timestamps',async()=>{
 // Separate the extended regression fixture from the earlier high-volume journey.
 // Keep the application's real rate limits enabled on both app instances.
 app=require('../server/app').createApp({sessionStore:new(require('express-session').MemoryStore)()});admin=request.agent(app);client=request.agent(app);other=request.agent(app);lawyer=request.agent(app);
 for(const [agent,role,email]of[[admin,'admin','admin@example.test'],[client,'client','client@example.test'],[other,'client','other@example.test'],[lawyer,'lawyer','lawyer@example.test']])assert.equal((await call(agent,'post','/api/auth/'+role+'/login',{email,password:'Testing-password-123'})).status,200);

 const url='/api/authority/'+clientUser._id;const before=(await client.get(url)).body.data;assert.equal(before.authorityStatus,'approved');const retry=await call(client,'post',url,{action:'submit',authorityLetter:before.authorityLetter});assert.equal(retry.status,200);assert.equal(retry.body.data.authorityStatus,'approved');assert.equal(retry.body.data.authorityReviewedAt,before.authorityReviewedAt);assert.equal(retry.body.data.authoritySubmittedAt,before.authoritySubmittedAt);
});
test('legacy document intake and advocate reassignment invalidate review and final signing rechecks documents',async()=>{
 const {ClientNotice,ClientDocument}=require('../server/src/access');const authority=(await client.get('/api/authority/'+clientUser._id)).body.data.authorityLetter;
 const n=await ClientNotice.create({noticeId:'N-RECHECK-LEGACY',clientId:String(clientUser._id),authorityLetter:authority,category:'Contract',subject:'Document lock review',generatedNotice:'<p>Reviewed source facts</p>',caseSummary:'Synthetic facts for review',paymentStatus:'Paid',lawyerId:lawyerUser.id,status:'approved'});
 const created=await call(client,'post','/api/client-portal/documents',{noticeId:n.noticeId,type:'Additional source',fileName:authority,requestedByRole:'admin',requestedById:adminUser.id});assert.equal(created.status,200,JSON.stringify(created.body));assert.equal(created.body.data.requestedByRole,'client');assert.equal(created.body.data.requestedById,String(clientUser._id));assert.equal((await ClientNotice.findById(n.id)).status,'pending');
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+n.id+'/status',{status:'approved',revision:0})).status,409);
 const doc=created.body.data;assert.equal((await call(lawyer,'post','/api/document-requests/'+doc._id+'/review',{revision:0,status:'Reviewed'})).status,200);assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+n.id+'/status',{status:'approved',revision:0})).status,200);
 const reassign=await call(admin,'post','/api/client-portal/notices/'+n.id+'/assign-lawyer',{lawyerId:otherLawyerUser.id});assert.equal(reassign.status,200);assert.equal(reassign.body.data.status,'pending');assert.equal((await lawyer.get('/api/matters/'+n.id)).status,404);
 const reviewer=request.agent(app);assert.equal((await call(reviewer,'post','/api/auth/lawyer/login',{email:'lawyer2@example.test',password:'Testing-password-123'})).status,200);
 assert.equal((await call(reviewer,'post','/api/client-portal/notices/'+n.id+'/status',{status:'approved',revision:0})).status,200);
 const sess=await reviewer.get('/api/session');const final=await reviewer.post('/api/file-upload').set('X-CSRF-Token',sess.body.csrf).attach('file',Buffer.from('%PDF-1.7\n%%EOF'),{filename:'final-review.pdf',contentType:'application/pdf'});assert.equal(final.body.success,true);
 // Simulate a pre-upgrade inconsistent record: approval plus an unreviewed document.
 const dirty=await ClientDocument.create({noticeId:n.noticeId,clientId:String(clientUser._id),docId:'DOC-LEGACY-UNREVIEWED',type:'Legacy file',status:'Uploaded',fileName:authority});
 assert.equal((await call(reviewer,'post','/api/client-portal/notices/'+n.id+'/signed-file',{signedFile:final.body.fileName,revision:0})).status,409);
 assert.equal((await call(reviewer,'post','/api/document-requests/'+dirty.id+'/review',{revision:0,status:'Reviewed'})).status,200);assert.equal((await call(reviewer,'post','/api/client-portal/notices/'+n.id+'/status',{status:'approved',revision:0})).status,200);
 assert.equal((await call(reviewer,'post','/api/client-portal/notices/'+n.id+'/signed-file',{signedFile:final.body.fileName,revision:0})).status,200);
 assert.equal((await call(client,'post','/api/client-portal/documents',{noticeId:n.noticeId,type:'Late file',fileName:authority})).status,409);assert.equal((await call(reviewer,'post','/api/matters/'+n.id+'/document-requests',{type:'Late request',requestMessage:'Should be frozen'})).status,409);
});
test('concurrent final signing and legacy document intake cannot both commit',async()=>{
 const {ClientNotice,ClientDocument}=require('../server/src/access');const authority=(await client.get('/api/authority/'+clientUser._id)).body.data.authorityLetter;
 const n=await ClientNotice.create({noticeId:'N-RECHECK-RACE',clientId:String(clientUser._id),authorityLetter:authority,category:'Contract',subject:'Race guard',generatedNotice:'<p>Reviewed draft</p>',paymentStatus:'Paid',lawyerId:lawyerUser.id,status:'approved'});
 assert.equal((await call(lawyer,'post','/api/client-portal/notices/'+n.id+'/status',{status:'approved',revision:0})).status,200);
 const sess=await lawyer.get('/api/session');const uploaded=await lawyer.post('/api/file-upload').set('X-CSRF-Token',sess.body.csrf).attach('file',Buffer.from('%PDF-1.7\n%%EOF'),{filename:'race-final.pdf',contentType:'application/pdf'});assert.equal(uploaded.body.success,true);
 const results=await Promise.all([call(lawyer,'post','/api/client-portal/notices/'+n.id+'/signed-file',{signedFile:uploaded.body.fileName,revision:0}),call(client,'post','/api/client-portal/documents',{noticeId:n.noticeId,type:'Concurrent evidence',fileName:authority})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const saved=await ClientNotice.findById(n.id),count=await ClientDocument.countDocuments({noticeId:n.noticeId});if(saved.signedFile){assert.equal(count,0);assert.equal(saved.status,'approved')}else{assert.equal(count,1);assert.equal(saved.status,'pending')}
});
test('external payment reconciliation is administrator-only and cannot overwrite a gateway settlement',async()=>{
 const {ClientNotice}=require('../server/src/access');const authority=(await client.get('/api/authority/'+clientUser._id)).body.data.authorityLetter;
 const n=await ClientNotice.create({noticeId:'N-RECHECK-EXTERNAL',clientId:String(clientUser._id),authorityLetter:authority,category:'Contract',subject:'Synthetic payment reconciliation',generatedNotice:'Draft'});
 const body={noticeId:n.noticeId,amount:1000,method:'Bank Transfer',status:'Paid'};
 const first=await call(client,'post','/api/client-portal/payments',body);assert.equal(first.status,200);assert.equal(first.body.data.status,'Pending');assert.equal(first.body.data.receiptFileName,undefined);
 const second=await call(client,'post','/api/client-portal/payments',body);assert.equal(second.status,200);
 const ledger='/api/payment-ledger/'+first.body.data._id+'/verify';assert.equal((await call(client,'post',ledger,{reference:'synthetic-proof'})).status,403);assert.equal((await call(admin,'post',ledger,{})).status,400);assert.equal((await call(admin,'post',ledger,{reference:'synthetic-proof'})).status,200);
 assert.equal((await call(admin,'post','/api/payment-ledger/'+second.body.data._id+'/verify',{reference:'duplicate-proof'})).status,409);assert.equal((await require('../server/src/models/clientPayment.model').ClientPayment.findById(second.body.data._id)).status,'Pending');
 const race=await ClientNotice.create({noticeId:'N-RECHECK-SETTLEMENT',clientId:String(clientUser._id),authorityLetter:authority,category:'Contract',subject:'Synthetic settlement race',generatedNotice:'Draft'});
 const payment=await call(client,'post','/api/payu/initiate',{noticeId:race.noticeId});assert.equal(payment.status,200);const callback={...payment.body.data,status:'success'};callback.hash=require('../server/src/payments').responseHash(callback,'test-salt','test-key');
 providerOutcome(payment.body.data);
 const result=await Promise.all([request(app).post('/api/payu/success').send(callback),call(client,'post','/api/client-portal/payments',{noticeId:race.noticeId,amount:1000,method:'Bank Transfer'})]);assert.equal(result[0].status,302);assert.ok([200,409].includes(result[1].status));assert.equal((await ClientNotice.findById(race.id)).paymentStatus,'Paid');
});
test('profile and administrator account changes cannot create duplicate login identities',async()=>{
 const second=(await other.get('/api/session')).body.user;
 assert.equal((await call(client,'post','/api/client-portal/profile/'+clientUser._id,{email:'OTHER@EXAMPLE.TEST'})).status,409);
 assert.equal((await call(admin,'post','/api/update-client-basic/'+clientUser._id,{name:'Example Client',email:'other@example.test'})).status,409);
 assert.equal((await call(admin,'post','/api/create-lawyer',{name:'Duplicate advocate',email:'LAWYER@EXAMPLE.TEST',password:'Testing-password-123'})).status,409);
 assert.equal((await call(admin,'post','/api/update-lawyer/'+lawyerUser.id,{email:'lawyer2@example.test'})).status,409);
 assert.equal((await call(admin,'post','/api/update-client-basic/'+clientUser._id,{password:'short'})).status,400);
 const email='shared-login@example.test';const results=await Promise.all([call(client,'post','/api/client-portal/profile/'+clientUser._id,{email}),call(other,'post','/api/client-portal/profile/'+second._id,{email})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(await require('../server/src/access').Client.countDocuments({email}),1);
 const winner=results[0].status===200?clientUser._id:second._id;assert.equal((await require('../server/src/models/accountIdentity.model').findOne({role:'client',email})).accountId,String(winner));
});
test('client-scoped Excel import, repeat preparation and client fees',async()=>{
 const row={name:'Supplier',address:'Mumbai',totalDueAmount:500.25,invoiceAmount:900,gstin:'27AAPFU0939F1ZV',invoiceNumber:'INV-22',lastInvoiceDate:'2025-03-31'}
 const upload=()=>call(client,'post','/api/recipient-import',{rows:Array.from({length:200},(_,i)=>({...row,name:'Supplier '+i}))})
 const result=await upload()
 assert.equal(result.status,200,result.text)
 const ids=result.body.data.map(r=>r._id)
 assert.equal(ids.length,200)
 assert.deepEqual((await upload()).body.data.map(r=>r._id).sort(),ids.slice().sort())
 assert.equal((await call(other,'post','/api/recipient-requests',{ids})).status,404)
 const prepare=confirmation=>call(client,'post','/api/recipient-requests',{ids,confirmation})
 const preview=(await prepare()).body.data
 assert.equal(preview.rows.length,200)
 assert.equal((await prepare('stale')).status,409)
 const batch=(await prepare(preview.token)).body.data
 assert.ok(batch)
 assert.equal((await prepare(preview.token)).status,409)
 assert.ok((await prepare()).body.data.rows.every(r=>r.existing))
 const notices=(await client.get('/api/client-portal/workflow')).body.data.filter(n=>n.batchId===batch)
 assert.equal(notices.length,200)
 assert.equal(notices[0].batchDue,500.25)
 assert.equal(notices[0].batchGstin,'27AAPFU0939F1ZV')
 assert.equal(notices[0].paymentStatus,'Pending')
 assert.equal((await other.get('/api/client-portal/workflow')).body.data.some(n=>n.batchId===batch),false)
 const fee={paymentScope:'per_client',clientId:String(clientUser._id),totalAmount:777,platformFee:77,advocateFee:700,status:'verified'}
 assert.equal((await call(client,'post','/api/create-admin-payment',fee)).status,403)
 assert.equal((await call(admin,'post','/api/create-admin-payment',fee)).body.success,true)
 assert.equal((await client.get('/api/notice-fee')).body.data,777)
 assert.notEqual((await other.get('/api/notice-fee')).body.data,777)
 const quoteUrl='/api/payu/batch-quote?batchId='+batch
 const initiate='/api/payu/batch-initiate'
 assert.equal((await other.get(quoteUrl)).status,404)
 assert.equal((await call(admin,'post',initiate,{})).status,403)
 const quote=(await client.get(quoteUrl)).body.data
 assert.equal(quote.ids.length,200)
 assert.equal(quote.totalPaise,15540000)
 const payload={batchId:batch,token:quote.token,confirmed:true,amount:0.01}
 assert.equal((await call(client,'post',initiate,{...payload,confirmed:false})).status,409)
 assert.equal((await call(client,'post',initiate,{...payload,token:'stale'})).status,409)
 const start=await call(client,'post',initiate,payload)
 assert.equal(start.status,200,start.text)
 const requestData=start.body.data
 assert.equal(requestData.amount,'155400.00')
 assert.equal(requestData.udf2,batch)
 const resume=(await client.get(quoteUrl)).body.data
 assert.equal(resume.resume,requestData.txnid)
 assert.equal((await call(client,'post',initiate,{...payload,token:resume.token})).body.data.txnid,requestData.txnid)
 const noticeId=quote.ids[0]
 assert.equal((await call(client,'post','/api/payu/initiate',{noticeId})).status,409)
 assert.equal((await call(client,'post','/api/client-portal/payments',{method:'Bank Transfer',amount:777,noticeId})).status,409)
 const sign=d=>({...d,hash:require('../server/src/payments').responseHash(d,'test-salt','test-key')})
 const success={...requestData,status:'success'}
 const callback=d=>request(app).post('/api/payu/success').send(sign(d))
 assert.equal((await callback({...success,amount:'777.00'})).status,400)
 assert.equal((await callback({...success,udf2:'another'})).status,400)
 const {ClientNotice}=require('../server/src/access')
 const {ClientPayment}=require('../server/src/models/clientPayment.model')
 const {MatterEvent}=require('../server/src/models/matterWork.model')
 assert.equal(await ClientNotice.countDocuments({batchId:batch,paymentStatus:'Paid'}),0)
 providerOutcome(requestData,'failure');
 assert.equal((await callback({...success,status:'failure'})).status,302)
 assert.equal(await ClientPayment.countDocuments({batchId:batch,status:'Failed'}),200)
 providerOutcome(requestData);
 assert.equal((await callback(success)).status,409)
 const retry=(await call(client,'post',initiate,payload)).body.data
 assert.notEqual(retry.txnid,requestData.txnid)
 providerOutcome(retry);
 assert.equal((await callback({...retry,status:'success'})).status,302)
 assert.equal((await callback({...retry,status:'success'})).status,302)
 assert.equal(await ClientNotice.countDocuments({batchId:batch,paymentStatus:'Paid'}),200)
 assert.equal(await ClientPayment.countDocuments({gatewayTxnId:retry.txnid,status:'Paid',amount:777}),200)
 assert.equal(await MatterEvent.countDocuments({detail:retry.txnid}),200)
 assert.equal((await client.get(quoteUrl)).body.data.totalPaise,0)
 assert.equal((await call(client,'post',initiate,payload)).status,409)
})
test('logout destroys the session',async()=>{assert.equal((await call(other,'post','/api/logout')).body.success,true);assert.equal((await other.get('/api/client-portal/notices')).status,401)});
