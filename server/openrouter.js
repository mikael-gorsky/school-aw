// Calls to AI models through OpenRouter (decision of 9 December 2026: the site
// moves from the Claude API to OpenRouter, so that any model can be used).
// OpenRouter reports the cost of each call, so no price table is needed.
// No name or email address is ever sent (specification 7).
const API = 'https://openrouter.ai/api/v1/chat/completions';

// system: a string, or text blocks; a block may carry cache_control, which
// OpenRouter passes to the providers that cache (Anthropic, Google).
export async function chat({ key, model, system, messages, maxTokens = 4000, effort, plugins, timeout = 180e3 }) {
  const sys = typeof system === 'string' ? system : (system || []).map(b => ({ type: 'text', text: b.text, ...(b.cache_control ? { cache_control: b.cache_control } : {}) }));
  const started = Date.now();
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'x-title': 'The Agentic Work' },
    body: JSON.stringify({
      model, max_tokens: maxTokens,
      messages: [...(sys && sys.length ? [{ role: 'system', content: sys }] : []), ...messages],
      ...(effort ? { reasoning: { effort } } : {}),
      ...(plugins ? { plugins } : {}),
      usage: { include: true },
    }),
    signal: AbortSignal.timeout(timeout),
  });
  const ms = Date.now() - started;
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw Object.assign(new Error(`OpenRouter answered ${res.status}: ${(data.error && data.error.message) || ''}`.trim()), { status: res.status });
  const c = (data.choices || [])[0] || {};
  const content = c.message && c.message.content;
  const text = (Array.isArray(content) ? content.map(p => p.text || '').join('') : content || '').trim();
  const u = data.usage || {};
  return {
    text, ms, model: data.model || model, finish: c.finish_reason,
    usage: { input: u.prompt_tokens || 0, output: u.completion_tokens || 0, cached: (u.prompt_tokens_details || {}).cached_tokens || 0, reasoning: (u.completion_tokens_details || {}).reasoning_tokens || 0 },
    cost: Number(u.cost) || 0,
  };
}
