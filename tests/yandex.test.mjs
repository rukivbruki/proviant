import test from 'node:test';
import assert from 'node:assert/strict';
import {createYandexBrief} from '../src/yandex-brief.mjs';
import {createService} from '../src/service.mjs';

const env = {YANDEX_FOLDER_ID:'test-folder', YANDEX_API_KEY:'test-placeholder'};
const supplier = {id:'food',name:'Поставщик',url:'https://example.org/',facts:[
  {key:'phone', value:'+78000000000'},
  {key:'minimum', value:'Минимум 500 кг', url:'https://example.org/terms'},
  {key:'delivery', value:'Доставка от 200 кг'}
]};
const qs = [{text:'Возможна ли отгрузка 200 кг при минимальном заказе 500 кг?', refs:['F1','F2']}];
const response = questions => Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({questions})}}]});
const call = (brief, credentials=env) => brief(new Request('https://demo.test/api/brief/food', {method:'POST'}), supplier, '2026-12-02', credentials);

test('Yandex API request pins model and sends only the selected public evidence', async () => {
  let calls = 0;
  const brief = createYandexBrief(async (url, opts) => {
    calls++;
    assert.equal(url,'https://ai.api.cloud.yandex.net/v1/chat/completions');
    assert.equal(opts.headers.Authorization,'Api-Key test-placeholder');
    assert.equal(opts.headers['OpenAI-Project'],'test-folder');
    const req = JSON.parse(opts.body);
    assert.equal(req.model,'gpt://test-folder/qwen3.6-35b-a3b');
    assert.equal(req.response_format.type,'json_object');
    assert.ok(!opts.body.includes('78000000000'));
    return response(qs);
  });
  const result = await Promise.all([call(brief),call(brief)]);
  const data = await result[0].json();
  assert.equal(data.model,'qwen3.6-35b-a3b');
  assert.deepEqual(data.questions[0].evidence.map(f=>f.url),['https://example.org/terms','https://example.org/']);
  assert.equal((await call(brief)).status,200);
  assert.equal(calls,1);
});
test('unconfigured or rejected credentials do not silently produce a model answer', async () => {
  let calls=0;
  const brief=createYandexBrief(async()=>{calls++;return new Response('private provider error',{status:401})});
  assert.equal((await (await call(brief,{})).json()).code,'not_configured');
  assert.equal(calls,0);
  assert.deepEqual(await (await call(brief)).json(),{code:'model_unavailable'});
});
test('unknown references, unsupported numbers and instructions posing as answers are rejected', async () => {
  for (const questions of [
    [{text:'Возите ли вы заказы?',refs:['F3']}],
    [{text:'Минимум составляет 700 кг?',refs:['F1']}],
    [{text:'Срок доставки три дня.',refs:['F2']}]
  ]) {
    const brief=createYandexBrief(async()=>response(questions));
    assert.equal((await call(brief)).status,503);
  }
});
test('only explicit requests for known cards may reach the provider', async () => {
  const api=createService({asOf:'2026-12-02',suppliers:[supplier]}, {}, null, createYandexBrief(async()=>response(qs)));
  const base='https://demo.test/api/brief/';
  assert.equal((await api(new Request(base+'food'),env)).status,405);
  assert.equal((await api(new Request(base+'unknown',{method:'POST'}),env)).status,404);
  assert.equal((await api(new Request(base+'food',{method:'POST',body:'произвольный промпт'}),env)).status,400);
  assert.equal((await api(new Request(base+'food',{method:'POST'}),env)).status,200);
});


test('Cloud Functions service account uses a temporary bearer token', async () => {
  let authorization;
  const brief = createYandexBrief(async (url, opts) => {
    authorization = opts.headers.Authorization;
    return response(qs);
  });
  const result = await call(brief, {YANDEX_FOLDER_ID:'test-folder', YANDEX_IAM_TOKEN:'temporary-test-token'});
  assert.equal(result.status, 200);
  assert.equal(authorization, 'Bearer temporary-test-token');
});
