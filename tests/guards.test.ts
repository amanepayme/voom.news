import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const run = (script: string) => {
  const dir = fs.mkdtempSync(path.join(process.cwd(), "preview-run-test-"));
  try {
    const p = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      env: { ...process.env, ANTHROPIC_API_KEY: "synthetic-not-a-real-key", CONTENT_DIR: path.relative(process.cwd(), dir) }, encoding: "utf8"
    });
    assert.equal(p.status, 0, p.stdout + p.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};
test("reservations persist and prevent concurrent overspend; settlement releases only unused reserve", () => run(`
  import assert from 'node:assert/strict';
  import {setRunLimit, reserveRequest, recordUsage, reservedThisRun, spentThisRun, spentThisMonth, BudgetError} from './src/lib/budget.ts';
  setRunLimit(0.3);
  const a=reserveRequest(0.2);
  assert.throws(()=>reserveRequest(0.11), BudgetError);
  assert.equal(reservedThisRun(),0.2);
  assert.equal(spentThisMonth(),0.2);
  recordUsage('claude-sonnet-5-6','factcheck',{input_tokens:1000,output_tokens:1000},a);
  assert(Math.abs(spentThisRun()-0.012)<1e-6);
  assert.equal(reservedThisRun(),0);
  assert.throws(()=>recordUsage('claude-sonnet-5-6','factcheck',{},a),BudgetError);
  reserveRequest(0.28);
  assert.throws(()=>reserveRequest(0.01),BudgetError);
`));
test("uncertain failure preserves reservation and next call fails closed", () => run(`
  import assert from 'node:assert/strict';
  import {client, ask} from './src/lib/claude.ts';
  import {setRunLimit, reservedThisRun, spentThisRun, BudgetError} from './src/lib/budget.ts';
  let requests=0; client.beta.messages.countTokens=async()=>({input_tokens:1000}); client.beta.messages.stream=()=>{ requests++; throw new Error('synthetic timeout'); };
  setRunLimit(0.095);
  const args={agent:'factcheck',system:'test',prompt:'test',effort:'medium',maxTokens:8000};
  await assert.rejects(()=>ask(args), /synthetic timeout/);
  assert(reservedThisRun()>0.08); assert.equal(spentThisRun(),0);
  await assert.rejects(()=>ask(args),BudgetError); assert.equal(requests,1);
`));
test("mocked successful request tracks usage and caps output; unknown tool is refused", () => run(`
  import assert from 'node:assert/strict';
  import {client, ask} from './src/lib/claude.ts';
  import {setRunLimit, reservedThisRun, spentThisRun} from './src/lib/budget.ts';
  let requests=0; client.beta.messages.countTokens=async()=>({input_tokens:1000});
  client.beta.messages.stream=p=>{ requests++; assert.equal(p.max_tokens,6000); assert.equal(p.thinking.type,'disabled'); assert(!p.fallbacks); return {finalMessage:async()=>({model:p.model,usage:{input_tokens:1000,output_tokens:1000},stop_reason:'end_turn',content:[{type:'text',text:'ok'}]})}; };
  setRunLimit(0.2);
  const args={agent:'writer',system:'test',prompt:'test',effort:'medium',maxTokens:999999};
  assert.equal(await ask(args),'ok'); assert.equal(reservedThisRun(),0); assert(spentThisRun()>0);
  await assert.rejects(()=>ask({...args,tools:[{type:'unbudgeted'}]}), /Unbudgeted tool/);
  assert.equal(requests,1);
`));
test("deterministic editorial checks catch short SEO description, missing keypoint and Arabic number drift", () => run(`
  import assert from 'node:assert/strict';
  import {formatIssues,translationNumberIssues,blockingReviewIssues} from './src/lib/editorial.ts';
  const en={headline:'Sample 20',dek:'Summary',key_points:['First','Second','Third'],what_happened:['20 reports'],why_it_matters:['Reason'],whats_next:['Next'],meta_description:'m'.repeat(145),keywords:[]};
  assert.deepEqual(formatIssues(en,'en'),[]);
  assert(formatIssues({...en,key_points:['one'],meta_description:'short'},'en').length===2);
  assert.deepEqual(blockingReviewIssues({blocking_issues:[],issues:['corrected headline']}),[]);
  assert.deepEqual(blockingReviewIssues({blocking_issues:['unread official statement'],issues:[]}),['English source review unresolved']);
  assert.deepEqual(blockingReviewIssues({issues:[]}),['English source review unresolved']);
  assert.deepEqual(blockingReviewIssues({blocking_issues:[],issues:['Before publication: verify figures']}),['English source review unresolved']);
  assert.deepEqual(translationNumberIssues(en,{...en,headline:'Sample 21',what_happened:['21 reports']}),['Arabic numeric facts differ']);
  assert.deepEqual(translationNumberIssues({...en,headline:'Sample 4,000',what_happened:['4,000.50 total']},{...en,headline:'Sample 4000',what_happened:['4000.50 total']}),[]);
  assert.deepEqual(translationNumberIssues({...en,headline:'Sample 4.25'},{...en,headline:'Sample 425'}),['Arabic numeric facts differ']);
`));
test("held titles and paths never enter the public admin index", () => run(`
  import assert from 'node:assert/strict';
  import {adminData} from './src/build/extras.ts';
  const item={slug:'held-secret',published_at:'2027-01-01',en:{headline:'PRIVATE_MARKER'},status:'held'};
  const result=adminData([item]);
  assert(!result.includes('PRIVATE_MARKER')); assert(!result.includes('held-secret')); assert.deepEqual(JSON.parse(result).held_drafts,[]);
`));
test("preview draft writer refuses CI and writes private files locally", () => run(`
  import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
  import {savePrivateDraft} from './src/lib/private-drafts.ts';
  const destination=path.resolve(process.env.CONTENT_DIR,'drafts');
  process.env.GITHUB_ACTIONS='true'; assert.throws(()=>savePrivateDraft({marker:'private'},destination)); delete process.env.GITHUB_ACTIONS;
  const file=savePrivateDraft({marker:'private'},destination);
  assert.equal(fs.statSync(file).mode & 0o777,0o600); assert.equal(fs.statSync(destination).mode & 0o777,0o700);
`));
