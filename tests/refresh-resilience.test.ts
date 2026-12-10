import { test } from "node:test";
import assert from "node:assert/strict";
import { refreshMintUnits } from "../packages/quotes/src/mint-refresh";
import { unitScale, assertUnitsTradable, UNIT_MAX_AGE_MS, UNIT_ACTIVATION_PAUSE_MS, type MintUnits } from "../packages/quotes/src/units";
import { failReason } from "../apps/web/src/live";
const account = (paused=false) => ({data:{parsed:{type:"mint",info:{decimals:8,extensions:paused?[{extension:"pausableConfig",state:{paused:true}}]:[]}}}});
const reply = (value:any[]) => new Response(JSON.stringify({result:{context:{slot:123},value}}));
test("mint retries recover after rate limit and timeout", async()=>{
 let calls=0;const waits:number[]=[];
 const r=await refreshMintUnits(["mint"],{fetchImpl:async()=>{calls++;if(calls===1)return new Response("",{status:429});if(calls===2)throw new Error("timeout");return reply([account()]);},wait:async ms=>{waits.push(ms)}});
 assert.equal(calls,3);assert.equal(r.units.size,1);assert.deepEqual(waits,[1500,3000]);
});
test("exhausted RPC leaves missing units without throwing or inventing a multiplier", async()=>{
 const r=await refreshMintUnits(["mint"],{fetchImpl:async()=>new Response("",{status:503}),wait:async()=>{}});
 assert.equal(r.attempts,3);assert.equal(r.units.size,0);assert.equal(r.warnings.length,4);
});
test("one paused mint does not discard another valid mint",async()=>{
 const r=await refreshMintUnits(["good","paused"],{fetchImpl:async()=>reply([account(),account(true)])});assert.equal(r.units.size,1);assert.ok(r.units.has("good"));assert.equal(r.attempts,1);
});
test("invalid RPC structure retries and remains unavailable",async()=>{
 const r=await refreshMintUnits(["mint"],{fetchImpl:async()=>reply([]),wait:async()=>{}});assert.equal(r.attempts,3);assert.equal(r.units.size,0);
});
test("24h metadata age and activation guard are independent of balance conversion",()=>{
 const now=Date.now();const u:MintUnits={decimals:8,multiplier:1,nextMultiplier:1.02,effectiveAt:Math.floor(now/1000),checkedAt:new Date(now-3*3600000).toISOString(),slot:123};
 assert.equal(UNIT_MAX_AGE_MS,3*86400000);assert.equal(unitScale(u,now),1.02);
 assert.throws(()=>assertUnitsTradable(u,now),/activation/);
 assert.equal(failReason(new Error("Mint units activation in progress")),"units-transition");
 assert.equal(assertUnitsTradable(u,u.effectiveAt*1000+UNIT_ACTIVATION_PAUSE_MS+1),1.02);
 assert.equal(assertUnitsTradable(u,u.effectiveAt*1000-UNIT_ACTIVATION_PAUSE_MS-1),1);
 assert.throws(()=>unitScale({...u,checkedAt:new Date(now-UNIT_MAX_AGE_MS-1).toISOString()},now));
});
