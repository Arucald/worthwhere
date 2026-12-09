import { test } from "node:test";
import assert from "node:assert/strict";
import { addHolding, reduceHolding, readHoldings } from "../apps/web/src/live";
test("scaled buys store raw units and partial sells preserve the final atom",()=>{
 const previousStorage=globalThis.localStorage, previousDispatch=globalThis.dispatchEvent;
 const map=new Map<string,string>();
 globalThis.localStorage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}} as Storage;
 globalThis.dispatchEvent=()=>true;
 try {
  addHolding({symbol:"TEST",issuer:"Ondo",mint:"test",dec:9,tokens:2.2e-9,multiplier:1.1,cost:2});
  assert.equal(readHoldings()[0].tokens,2e-9);
  reduceHolding(readHoldings()[0].id,1e-9);
  assert.equal(readHoldings()[0].tokens,1e-9);assert.equal(readHoldings()[0].cost,1);
  reduceHolding(readHoldings()[0].id,1e-9);assert.equal(readHoldings().length,0);
 } finally {globalThis.localStorage=previousStorage;globalThis.dispatchEvent=previousDispatch;}
});
