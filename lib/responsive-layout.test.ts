import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPACT_LAYOUT_QUERY, COMPACT_DESKTOP_QUERY, DESKTOP_LAYOUT_MIN_WIDTH, isCompactLayoutWidth } from './responsive-layout';

test('compact layout stops below 1024 CSS pixels', () => {
  for (const width of [320, 390, 768, 820, 1023]) assert.equal(isCompactLayoutWidth(width), true);
  for (const width of [1024, 1280, 1366, 1920, 3840]) assert.equal(isCompactLayoutWidth(width), false);
  assert.equal(DESKTOP_LAYOUT_MIN_WIDTH, 1024);
  assert.equal(COMPACT_LAYOUT_QUERY, '(max-width: 1023px)');
  assert.equal(COMPACT_DESKTOP_QUERY, '(min-width: 1024px) and (max-width: 1439px)');
});
