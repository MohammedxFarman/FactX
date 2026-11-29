import test from 'node:test';
import assert from 'node:assert/strict';
import { aiChat, aiEmbed, aiModel } from '../server/ai-client.js';

test('general chat uses the Google key and endpoint with OpenRouter configured', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer google-fixture');
    assert.equal(JSON.parse(options.body).model, 'gemini-3.1-flash-lite');
    return Response.json({choices:[{message:{content:'Hello'},finish_reason:'stop'}]});
  });
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'google-fixture';
  t.after(() => { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; });
  const reply = await aiChat({ provider:'gemini', model:'gemini-3.1-flash-lite', messages:[{role:'user',content:'Hi'}] });
  assert.equal(reply.content, 'Hello');
});

test('OpenRouter routes schema and image inputs and orders returned embeddings', async t => {
  Object.assign(process.env, {AI_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'fixture', OPENROUTER_CHAT_MODEL: 'openrouter/free', OPENROUTER_EMBED_MODEL: 'fixture/embed'});
  t.after(() => {
    for (const key of ['AI_PROVIDER', 'OPENROUTER_API_KEY', 'OPENROUTER_CHAT_MODEL', 'OPENROUTER_EMBED_MODEL']) delete process.env[key];
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    const body = JSON.parse(options.body);
    if (url.endsWith('/embeddings')) {
      assert.equal(body.model, 'fixture/embed');
      return Response.json({data: [{index: 1, embedding: [2]}, {index: 0, embedding: [1]}]});
    }
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(body.model, 'openrouter/free');
    assert.equal(body.response_format.type, 'json_schema');
    assert.equal(body.messages[0].content[1].image_url.url, 'data:image/jpeg;base64,/9j/AA==');
    return Response.json({choices: [{message: {content: '{"rows":[]}'}, finish_reason: 'stop'}]});
  });
  const reply = await aiChat({model: aiModel('vision'), messages: [{role:'user', content:'Extract sessions', images:['/9j/AA==']}], jsonSchema:{type:'object'}});
  assert.equal(reply.content, '{"rows":[]}');
  assert.deepEqual(await aiEmbed(['a','b']), [[1],[2]]);
});
