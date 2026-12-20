import { BEFORE, COMMENT, FILE } from './responses-pilot.mjs';

const schema = {
  type: 'object',
  properties: { path: { type: 'string' }, before: { type: 'string' }, after: { type: 'string' } },
  required: ['path', 'before', 'after'],
  additionalProperties: false,
};

// Only a trusted, isolated caller can supply a transport. No ambient credentials,
// SDK retries, configurable host, branch checkout, or automatic live fallback.
export function responsesClient(post) {
  return async ({ feedback, contents }) => {
    if (feedback !== COMMENT || contents !== BEFORE) throw new Error('Unexpected pilot input');
    const response = await post('https://api.openai.com/v1/responses', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-6.3-astra',
        store: false,
        tools: [],
        tool_choice: 'none',
        max_output_tokens: 1024,
        instructions: 'Correct only the requested spelling. Return path and complete before and after text including trailing newlines.',
        input: JSON.stringify({ path: FILE, feedback, contents }),
        text: { format: { type: 'json_schema', name: 'documentation_patch', strict: true, schema } },
      }),
    });
    if (response.status !== 200) throw new Error('Responses request failed');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > 32768) throw new Error('Response too large');
      chunks.push(chunk);
    }
    const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (result.status !== 'completed' || result.error || !Array.isArray(result.output))
      throw new Error('Incomplete response');
    const messages = result.output.filter(item => item.type !== 'reasoning');
    const [message] = messages;
    if (messages.length !== 1 || message.type !== 'message' || message.role !== 'assistant' ||
        message.status !== 'completed' || !Array.isArray(message.content) ||
        message.content.length !== 1 || message.content[0].type !== 'output_text' ||
        typeof message.content[0].text !== 'string') throw new Error('Unexpected response');
    return JSON.parse(message.content[0].text);
  };
}
