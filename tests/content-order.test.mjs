import test from 'node:test';
import assert from 'node:assert/strict';
import { compareContent } from '../src/utils/content-order.js';

test('content chronology puts newest known dates first, then manual order and stable ID', () => {
  const entries = [
    { id: 'later-undated', order: 20 },
    { id: 'date-old', order: 1, date: new Date('2024-01-01T00:00:00Z') },
    { id: 'manual-b', order: 5 },
    { id: 'date-new', order: 99, date: new Date('2025-01-01T00:00:00Z') },
    { id: 'manual-a', order: 5 },
  ];
  assert.deepEqual(entries.sort(compareContent).map(({ id }) => id), ['date-new', 'date-old', 'manual-a', 'manual-b', 'later-undated']);
});
