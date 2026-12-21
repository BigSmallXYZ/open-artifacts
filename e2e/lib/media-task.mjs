import assert from 'node:assert/strict';
import { until } from './http.mjs';

/** A video's result, delivered once to the requesting session in its next tool response. */
export async function mediaTask(answer, poll) {
  assert.equal(answer.pending, true, JSON.stringify(answer));
  assert.match(answer.task, /^media-/);
  const find = ({ messages = [] }) => messages.find(text =>
    text.startsWith('[Artifact task finished]') && text.includes(`Task: ${answer.task} (media)`));
  let message = find(answer);
  if (!message) {
    assert.ok(await until(async () => {
      message = find(await poll());
      return !!message;
    }, 20000), `no completion for ${answer.task}`);
  }
  return JSON.parse(message.slice(message.indexOf('\n\n') + 2));
}
