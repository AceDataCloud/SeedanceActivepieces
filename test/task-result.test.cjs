const assert = require('node:assert/strict');
const test = require('node:test');

const { seedanceClient } = require('../dist/src/lib/common/client.js');

test('a streaming preview stays pending', () => {
  const result = seedanceClient.normalizeTask({
    taskId: 'one-task',
    body: {
      id: 'one-task',
      finished_at: null,
      response: { state: 'pending', data: [{ video_url: 'https://example.com/preview.mp4' }] },
    },
  });
  assert.equal(result.status, 'pending');
  assert.equal(result.success, false);
  assert.deepEqual(result.media_urls, []);
  assert.deepEqual(result.result, {});
  assert.doesNotMatch(JSON.stringify(result), /preview/);
});

test('a finished task exposes its video and hides internal routing', () => {
  const result = seedanceClient.normalizeTask({
    taskId: 'same-task',
    body: {
      id: 'same-task',
      finished_at: '2026-10-11T00:00:00Z',
      response: JSON.stringify({
        state: 'complete',
        task_id: 'same-task',
        data: [{ task_id: 'provider-task', video_url: 'https://example.com/final.mp4', supplier: 'internal' }],
      }),
    },
  });
  assert.equal(result.status, 'succeeded');
  assert.equal(result.success, true);
  assert.deepEqual(result.media_urls, ['https://example.com/final.mp4']);
  assert.equal(JSON.stringify(result).includes('internal'), false);
});

test('failed tasks cannot appear as successful media', () => {
  const result = seedanceClient.normalizeTask({
    taskId: 'failed-task',
    body: { id: 'failed-task', response: { state: 'failed', error: { message: 'private detail' }, video_url: 'https://example.com/preview.mp4' } },
  });
  assert.equal(result.status, 'failed');
  assert.equal(result.success, false);
  assert.deepEqual(result.media_urls, []);
  assert.equal(JSON.stringify(result).includes('private detail'), false);
  assert.doesNotMatch(JSON.stringify(result), /preview/);
});

test('missing finish time or missing final video cannot report success', () => {
  const preview = seedanceClient.normalizeTask({ taskId: 'same', body: {
    id: 'same', response: { state: 'succeeded', video_url: 'https://example.com/preview.mp4' },
  } });
  assert.equal(preview.status, 'pending');
  assert.deepEqual(preview.result, {});
  const empty = seedanceClient.normalizeTask({ taskId: 'same', body: {
    id: 'same', finished_at: 1, response: { success: true, data: {} },
  } });
  assert.equal(empty.status, 'failed');
  assert.equal(empty.success, false);
});

test('only the original task and matching response can be returned', () => {
  assert.throws(() => seedanceClient.normalizeTask({ taskId: 'same', body: {} }), /matching task/);
  assert.throws(() => seedanceClient.normalizeTask({ taskId: 'same', body: { id: 'other' } }), /matching task/);
  assert.throws(() => seedanceClient.normalizeTask({ taskId: 'same', body: {
    id: 'same', response: { task_id: 'other' },
  } }), /original task/);
  assert.throws(() => seedanceClient.normalizeTask({ taskId: 'same', body: {
    id: 'same', trace_id: 'first', response: { trace_id: 'second' },
  } }), /task trace/);
});

test('the lookup uses the documented retrieve action and original ID', async (t) => {
  const { getTask } = require('../dist/src/lib/actions/get-task.js');
  const send = t.mock.method(seedanceClient, 'post', async () => ({ id: 'saved' }));
  const result = await getTask.run({ auth: { secret_text: 'fixture' }, propsValue: { taskId: ' saved ' } });
  assert.equal(result.status, 'pending');
  assert.equal(send.mock.callCount(), 1);
  assert.deepEqual(send.mock.calls[0].arguments[0].body, { action: 'retrieve', id: 'saved' });
});
