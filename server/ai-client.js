const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

export function aiProvider() {
  return process.env.AI_PROVIDER === 'openrouter' ? 'openrouter' : 'ollama';
}

export function aiModel(kind = 'chat') {
  const provider = aiProvider();
  if (provider === 'openrouter') {
    return kind === 'vision'
      ? process.env.OPENROUTER_VISION_MODEL || process.env.OPENROUTER_CHAT_MODEL
      : kind === 'embedding' ? process.env.OPENROUTER_EMBED_MODEL : process.env.OPENROUTER_CHAT_MODEL;
  }
  return kind === 'vision' ? process.env.OLLAMA_VISION_MODEL
    : kind === 'embedding' ? process.env.OLLAMA_EMBED_MODEL : process.env.OLLAMA_CHAT_MODEL;
}

export function aiConfigured(kind = 'chat') {
  const provider = aiProvider();
  return Boolean(aiModel(kind) && (provider === 'openrouter' ? process.env.OPENROUTER_API_KEY : process.env.OLLAMA_URL));
}

function openRouterMessages(messages) {
  return messages.map(message => ({
    role: message.role,
    content: Array.isArray(message.images) ? [
      { type: 'text', text: message.content },
      ...message.images.map(image => ({ type: 'image_url', image_url: { url: `data:image/${image.startsWith('/9j/') ? 'jpeg' : 'png'};base64,${image}` } })),
    ] : message.content,
  }));
}

export async function aiChat({ model, messages, signal, temperature = 0.1, maxTokens = 4000, jsonSchema, preferFastFreeProvider = false, provider = aiProvider() }) {
  const compatible = provider !== 'ollama';
  const url = provider === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : provider === 'openrouter'
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : `${(process.env.OLLAMA_URL || '').replace(/\/$/, '')}/api/chat`;
  const key = provider === 'groq' ? process.env.GROQ_API_KEY : provider === 'openrouter' ? process.env.OPENROUTER_API_KEY : process.env.OLLAMA_API_KEY;
  if (!model || compatible && !key || provider === 'ollama' && !process.env.OLLAMA_URL) {
    fail(503, 'Configure the selected AI provider, API key, and model before using this feature.');
  }
  const isJson = Boolean(jsonSchema);
  const body = compatible
    ? { model, messages: openRouterMessages(messages), temperature, max_tokens: maxTokens,
        ...(preferFastFreeProvider && (model === 'openrouter/free' || model.endsWith(':free'))
          ? { provider: { sort: 'throughput', max_price: { prompt: 0, completion: 0 } } } : {}),
        ...(isJson ? { response_format: jsonSchema === 'json' ? { type: 'json_object' } : { type: 'json_schema', json_schema: { name: 'factx_result', strict: true, schema: jsonSchema } } } : {}) }
    : { model, messages, stream: false, ...(isJson ? { format: jsonSchema } : {}), options: { temperature, num_predict: maxTokens } };
  let response;
  try {
    response = await fetch(url, { method: 'POST', redirect: 'error', signal: signal || AbortSignal.timeout(90000),
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
  } catch (error) {
    if (error.name === 'TimeoutError') fail(503, 'The AI request timed out. Try a smaller request.');
    if (error.status) throw error;
    fail(503, 'The configured AI service is unavailable.');
  }
  if (!response.ok) {
    if (provider === 'groq') {
      if (response.status === 401 || response.status === 403) fail(503, 'Groq denied access. Check GROQ_API_KEY and model access in your Groq project.');
      if (response.status === 429) fail(429, 'Groq reached its usage limit. Wait a moment and try again, or check your Groq project limits.');
      if (response.status === 404 || response.status === 400) fail(503, 'Groq rejected the chat request. Check that GROQ_CHAT_MODEL is available for your key.');
      fail(503, 'Groq could not complete this chat request (HTTP ' + response.status + '). Try again shortly.');
    }
    if (response.status === 429) fail(429, 'AI request limit reached. Try again later or check the provider quota.');
    if (response.status === 401 || response.status === 403) fail(503, 'The AI provider rejected access. Check the server API key and model permissions.');
    if (response.status === 402) fail(503, 'The AI provider requires credits for this request.');
    if (response.status === 404) fail(503, 'The configured AI model was not found. Check the exact provider model ID.');
    fail(503, 'The configured AI service could not complete the request.');
  }
  let result;
  try { result = await response.json(); } catch { fail(502, 'The AI service returned an invalid response.'); }
  const message = compatible ? result.choices?.[0]?.message : result.message;
  if (message?.tool_calls?.length) fail(502, 'The model returned an unsupported action.');
  if ((result.choices?.[0]?.finish_reason || result.done_reason) === 'length') throw Object.assign(new Error('The model reached its output limit. Try a smaller request.'), { status: 502, code: 'AI_OUTPUT_LIMIT' });
  const content = compatible ? result.choices?.[0]?.message?.content : result.message?.content;
  if (typeof content !== 'string') fail(502, 'The AI service returned no usable message.');
  if (content.length > 500000) fail(502, 'The AI response exceeded the allowed size.');
  return { content };
}

export async function aiEmbed(texts) {
  const provider = aiProvider();
  if (provider === 'ollama') {
    const url = `${(process.env.OLLAMA_URL || '').replace(/\/$/, '')}/api/embed`;
    const response = await fetch(url, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', ...(process.env.OLLAMA_API_KEY ? { Authorization: `Bearer ${process.env.OLLAMA_API_KEY}` } : {}) }, body: JSON.stringify({ model: aiModel('embedding'), input: texts }), signal: AbortSignal.timeout(90000) });
    if (!response.ok) fail(503, 'The AI service could not create document embeddings.');
    return (await response.json()).embeddings;
  }
  if (!aiConfigured('embedding')) fail(503, 'Configure an OpenRouter embedding model to enable document RAG.');
  const response = await fetch('https://openrouter.ai/api/v1/embeddings', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }, body: JSON.stringify({ model: aiModel('embedding'), input: texts }), signal: AbortSignal.timeout(90000) });
  if (!response.ok) fail(503, 'OpenRouter could not create document embeddings.');
  const result = await response.json();
  return result.data?.sort((a, b) => a.index - b.index).map(item => item.embedding);
}
