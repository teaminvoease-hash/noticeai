const {test} = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {classifyVerification, verifyPayment} = require("../server/src/services/payuVerification");
const p = {txnId:"abc123",amount:2500,gatewayRequest:{udf1:"client",udf2:"notice",productinfo:"Legal Notice - notice"}};
const row = {txnid:p.txnId,mihpayid:"123",transaction_amount:"2500.00",...p.gatewayRequest,status:"success",unmappedstatus:"captured"};
const body = (r, status=1) => ({status,transaction_details:{[p.txnId]:r}});
test("only matching captured transaction is paid",()=>{
  assert.equal(classifyVerification(body(row),p),"paid");
  for(const r of [{...row,transaction_amount:"1.00"},{...row,udf2:"wrong"},{...row,unmappedstatus:"auth"},{...row,txnid:"other"}])
    assert.equal(classifyVerification(body(r),p),"unknown");
});
test("terminal failures are retryable; uncertain states cannot be retried",()=>{
  for(const state of ["failed","bounced","userCancelled"]) assert.equal(classifyVerification(body({...row,status:"failure",unmappedstatus:state}),p),"failed");
  for(const state of ["pending","initiated","in progress","dropped","autoRefund"]) assert.equal(classifyVerification(body({...row,status:"failure",unmappedstatus:state}),p),"unknown");
  assert.equal(classifyVerification(body({mihpayid:"Not Found",status:"Not Found"},0),p),"not-found");
  assert.equal(classifyVerification(body({status:"Not Found"},0),p),"unknown");
  assert.equal(classifyVerification({},p),"unknown");
});
test("live verification uses only production endpoint with signed transaction",async()=>{
  const env={PAYU_KEY:"mock",PAYU_SALT:"mock-salt",PAYU_IS_LIVE:"true"};
  const result=await verifyPayment(p,env,async(url,options)=>{
    assert.equal(url,"https://info.payu.in/merchant/postservice.php?form=2");
    assert.equal(options.body.get("var1"),p.txnId);
    assert.equal(options.body.get("hash"),crypto.createHash("sha512").update("mock|verify_payment|abc123|mock-salt").digest("hex"));
    return {ok:true,json:async()=>body(row)};
  });
  assert.equal(result,"paid");
  assert.equal(await verifyPayment(p,env,async()=>{throw Error("timeout")}),"unknown");
});
