import test from "node:test";
import assert from "node:assert/strict";
import {routeIssue,CHOICES} from "../apps/hosts/admin/public/deploymentSelector.js";
test("all twenty shared Docker routes are selectable",()=>{
 for(const [host] of CHOICES.host)for(const [backend] of CHOICES.backend)
  assert.equal(routeIssue({environment:"docker",host,backend,storage:"shared"}),"");
});
test("unsupported storage and native Uno are blocked",()=>{
 assert.match(routeIssue({environment:"docker",host:"uno",backend:"spring",storage:"independent"}),/not available/);
 assert.match(routeIssue({environment:"native",host:"uno",backend:"spring",storage:"shared"}),/not implemented/);
 assert.equal(routeIssue({environment:"native",host:"electron",backend:"node",storage:"shared"}),"");
});
