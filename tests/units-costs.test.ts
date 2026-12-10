import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMintUnits, unitScale, UNIT_MAX_AGE_MS, type MintUnits } from "../packages/quotes/src/units";
import { order, quoteBuy, quoteSell } from "../packages/quotes/src/jupiter";
const u = (): MintUnits => ({decimals:8,multiplier:1.001701196801074,nextMultiplier:1.0028200945446666,effectiveAt:1796175000,checkedAt:new Date().toISOString(),slot:479432670});
test("activation selects new multiplier including timestamp zero",()=>{
 const v=u(); assert.equal(unitScale({...v,checkedAt:new Date(1796174999000).toISOString()},1796174999000),v.multiplier);
 assert.equal(unitScale({...v,checkedAt:new Date(1796175000000).toISOString()},1796175000000),v.nextMultiplier);
 assert.equal(unitScale({...v,effectiveAt:0}),v.nextMultiplier);
});
test("stale, missing and invalid mint units cannot authorize quotes",()=>{
 assert.throws(()=>unitScale(undefined!));
 assert.throws(()=>unitScale({...u(),checkedAt:new Date(Date.now()-UNIT_MAX_AGE_MS-1).toISOString()}));
 assert.throws(()=>unitScale({...u(),nextMultiplier:NaN}));
 assert.throws(()=>parseMintUnits({},1,new Date().toISOString()));
});
test("scaled buy and full sell conserve raw atoms, including fractional multipliers", async()=>{
 const units=u(),v={iss:"xStocks",mint:"token",dec:8,units};const raw="966139466";let calls:string[]=[];
 const fetchImpl=async(input:any)=>{const url=new URL(String(input));calls.push(url.searchParams.get("amount")!);return new Response(JSON.stringify({inAmount:calls.at(-1),outAmount:calls.length===1?raw:"995000000"}));};
 const b=await quoteBuy(v,1000,{fetchImpl}); assert.equal(b.tokens,Number(raw)/1e8*units.nextMultiplier);
 assert.equal(b.price,1000/b.tokens);assert.equal(calls[1],raw);
 await quoteSell(v,b.tokens,{fetchImpl});assert.equal(calls[2],raw);
});
test("walletless fee zero is unknown; percentage fields are normalized once",async()=>{
 const leg=await order("a","b",100n,{fetchImpl:async()=>new Response(JSON.stringify({inAmount:"100",outAmount:"200",otherAmountThreshold:"198",slippageBps:100,priceImpactPct:"-0.002",feeBps:10,feeMint:"a",signatureFeeLamports:0,transaction:null}))});
 assert.equal(leg.costs.signatureLamports,null);assert.equal(leg.costs.walletCostsKnown,false);
 assert.equal(leg.costs.priceImpactPercent,-0.2);assert.equal(leg.costs.minimumOutRaw,"198");assert.equal(leg.outAmount,200);
 const newer=await order("a","b",100n,{fetchImpl:async()=>new Response(JSON.stringify({inAmount:"100",outAmount:"200",priceImpact:-0.2,priceImpactPct:"-0.002"}))});assert.equal(newer.costs.priceImpactPercent,-0.2);
});
test("no route HTTP response is not a timeout",async()=>{
 await assert.rejects(order("a","b",100n,{fetchImpl:async()=>new Response(JSON.stringify({error:"Could not find any route"}),{status:400})}),(e:any)=>e.kind==="no-route");
});
test("unsafe sell quantities and invalid budgets never reach network",async()=>{
 const fetchImpl=async()=>{throw new Error("network must not be called")};
 await assert.rejects(quoteSell({iss:"test",mint:"t",dec:18},1,{fetchImpl}),/safe precision/);
 await assert.rejects(quoteBuy({iss:"test",mint:"t",dec:8},NaN,{fetchImpl}),/invalid amount/);
});

import { rankQuotes, interpolate, type Quote } from "../packages/quotes/src/index";
test("captured SPY quotes reverse raw-unit ordering after mint scaling",()=>{
 const rows = [
  {issuer:"xStocks",rawPrice:731.6758,multiplier:1.007474126658766},
  {issuer:"Ondo",rawPrice:732.5104,multiplier:1.0094730727840426},
  {issuer:"Backpack",rawPrice:726.6385699752942,multiplier:1},
 ];
 const rank=(scaled:boolean)=>rankQuotes(rows.map(r=>{const price=r.rawPrice/(scaled?r.multiplier:1);return {issuer:r.issuer,mint:"test",price,shares:10000/price,amount:10000,roundTripPct:0.4,reference:726,evidence:"live",method:"test",asOf:new Date().toISOString()} as Quote}));
 assert.equal(rank(false).best?.issuer,"Backpack");assert.equal(rank(true).best?.issuer,"Ondo");
});
test("invalid bucket prices never become estimates",()=>{
 assert.equal(interpolate([Infinity,100,100],1000),null);
 assert.equal(interpolate([100,NaN,100],5000),null);
});

test("sell result reports quantized tokens rather than unsent fractional atoms",async()=>{
 const q=await quoteSell({iss:"test",mint:"t",dec:6},1.0000009,{fetchImpl:async(input:any)=>new Response(JSON.stringify({inAmount:new URL(String(input)).searchParams.get("amount"),outAmount:"100000000"}))});
 assert.equal(q.tokens,1);assert.equal(q.price,100);
});

test("a retired lite-api host falls back to api.jup.ag once and stays there", async () => {
  const hosts: string[] = [];
  const fetchImpl = async (input: any) => {
    const u = new URL(String(input)); hosts.push(u.host);
    if (u.host === "lite-api.jup.ag") return new Response("gone", { status: 410 });
    return new Response(JSON.stringify({ inAmount: u.searchParams.get("amount"), outAmount: "5" }));
  };
  await order("a", "b", 100n, { fetchImpl });
  await order("a", "b", 100n, { fetchImpl });
  assert.deepEqual(hosts, ["lite-api.jup.ag", "api.jup.ag", "api.jup.ag"]);
});
