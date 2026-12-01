const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../App_Test/Json and embed veiw/script.js'), 'utf8');
const cacheFunction = script.slice(script.indexOf('async function fetchGithubJsonData('), script.indexOf('/* ✅ Parse '));
const viewFunction = script.slice(script.indexOf('async function applyViewConfig('), script.indexOf('/* ===================== VIEW HTML EMBED'));
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

function cacheHarness(fetch) {
  let now = 1000;
  const context = vm.createContext({fetch, CONFIG: {GITHUB_BASE_URL: 'https://example.test/app/'}, Date: {now: () => now}});
  vm.runInContext(`const JSON_CACHE_TTL_MS=60000, JSON_CACHE_MAX_ENTRIES=8; const jsonDataCache=new Map(); ${cacheFunction}`, context);
  return {context, advance: ms => { now += ms; }, clear: () => vm.runInContext('jsonDataCache.clear()', context), size: () => vm.runInContext('jsonDataCache.size', context)};
}

test('JSON requests deduplicate, reuse for one minute, and revalidate the stable URL', async () => {
  const pending = deferred(), calls = [];
  const h = cacheHarness((...args) => { calls.push(args); return calls.length === 1 ? pending.promise : Promise.resolve({ok:true, json:async()=>[['fresh']]}); });
  const first = h.context.fetchGithubJsonData('DATA.json');
  const second = h.context.fetchGithubJsonData('DATA.json');
  assert.equal(calls.length, 1);
  pending.resolve({ok:true, json:async()=>[['cached']]});
  assert.deepEqual(await first, [['cached']]);
  assert.deepEqual(await second, [['cached']]);
  assert.deepEqual(await h.context.fetchGithubJsonData('DATA.json'), [['cached']]);
  assert.equal(calls.length, 1);
  h.advance(60000);
  assert.deepEqual(await h.context.fetchGithubJsonData('DATA.json'), [['fresh']]);
  assert.equal(calls[1][0], 'https://example.test/app/View/Json/DATA.json');
  assert.equal(calls[1][1].cache, 'no-cache');
});

test('failures are retried and clearing while loading cannot repopulate cache', async () => {
  const pending = deferred(); let calls = 0;
  const h = cacheHarness(() => { calls++; return calls === 1 ? Promise.resolve({ok:false,status:500}) : calls === 2 ? pending.promise : Promise.resolve({ok:true,json:async()=>[['new']]}); });
  await assert.rejects(h.context.fetchGithubJsonData('DATA.json'), /500/);
  const old = h.context.fetchGithubJsonData('DATA.json');
  h.clear();
  pending.resolve({ok:true,json:async()=>[['old']]});
  await old;
  assert.equal(h.size(), 0);
  assert.deepEqual(await h.context.fetchGithubJsonData('DATA.json'), [['new']]);
  assert.equal(calls, 3);
});

test('cache is bounded and rejects invalid JSON shapes', async () => {
  const h = cacheHarness(async url => ({ok:true,json:async()=>url.endsWith('bad.json') ? {} : [[url]]}));
  await assert.rejects(h.context.fetchGithubJsonData('bad.json'), /expected an array/);
  for(let i=0;i<10;i++) await h.context.fetchGithubJsonData(i+'.json');
  assert.equal(h.size(), 8);
});

test('slow previous selection cannot overwrite a newer view or show an obsolete error', async () => {
  const a = deferred(), b = deferred(), elements = new Map();
  const element = id => {if(!elements.has(id)) elements.set(id,{innerHTML:'',textContent:''}); return elements.get(id);};
  const rowA = []; rowA[0]='A';rowA[27]='A.json';
  const rowB = []; rowB[0]='B';rowB[27]='B.json';
  let renders=0;
  const ctx = vm.createContext({
    viewConfig:[rowA,rowB], currentLevel:'admin', CONFIG:{DATA_FETCH_END_COL:'AB'},
    getLevelCols:()=>({sheetCol:27,subCol:28}), isHtmlFileRef:()=>false,
    isJsonFileRef:()=>true, closeViewHtmlEmbed:()=>{},
    fetchGithubJsonData: name => name==='A.json'?a.promise:b.promise,
    document:{getElementById:element}, buildViewDropdowns:()=>{renders++}, checkViewOutput:()=>{}
  });
  vm.runInContext(`let viewRequestId=0; let viewState={subject:'A',subSubject:'',inputValues:{}}; ${viewFunction}`,ctx);
  const first=ctx.applyViewConfig(0);
  vm.runInContext("viewState.subject='B'",ctx);
  const second=ctx.applyViewConfig(1);
  b.resolve([['B']]); await second;
  a.reject(new Error('old failed')); await first;
  assert.equal(renders,1);
  assert.equal(vm.runInContext('viewState.dataValues[0][0]',ctx),'B');
  assert.equal(element('viewOutput').textContent,'');
});

test('late successful selection does not replace the latest results', async () => {
  const a=deferred(), b=deferred(), element={innerHTML:'',textContent:''};
  const rowA=[];rowA[27]='A.json'; const rowB=[];rowB[27]='B.json';
  let renders=0;
  const ctx=vm.createContext({viewConfig:[rowA,rowB],currentLevel:'admin',CONFIG:{DATA_FETCH_END_COL:'AB'},
    getLevelCols:()=>({sheetCol:27,subCol:28}),isHtmlFileRef:()=>false,isJsonFileRef:()=>true,
    closeViewHtmlEmbed:()=>{},fetchGithubJsonData:name=>name==='A.json'?a.promise:b.promise,
    document:{getElementById:()=>element},buildViewDropdowns:()=>{renders++},checkViewOutput:()=>{}});
  vm.runInContext(`let viewRequestId=0; let viewState={subject:'A',subSubject:'',inputValues:{}}; ${viewFunction}`,ctx);
  const first=ctx.applyViewConfig(0);
  vm.runInContext("viewState.subject='B'",ctx);
  const second=ctx.applyViewConfig(1);
  b.resolve([['B']]);await second;
  a.resolve([['A']]);await first;
  assert.equal(renders,1);
  assert.equal(vm.runInContext('viewState.dataValues[0][0]',ctx),'B');
  assert.equal(vm.runInContext('viewState.dataFormulas===viewState.dataValues',ctx),true);
});
