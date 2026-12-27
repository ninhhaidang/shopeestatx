import { beforeEach, describe, expect, it } from 'vitest';
import { getStorageKey } from '../src/config';
import { loadShareStyle, saveShareStyle } from '../src/dashboard-app/share-style';

const KEY = getStorageKey('share-style');

beforeEach(() => localStorage.clear());

describe('remembered share style', () => {
  it('starts on Siêu sale, square, no account, and returns what was saved', () => {
    expect(loadShareStyle()).toEqual({ template: 'sale', ratio: 'square' });
    saveShareStyle({ template: 'cat', ratio: 'story' });
    expect(loadShareStyle()).toEqual({ template: 'cat', ratio: 'story' });
  });

  it('ignores old account preferences and removes them on save', () => {
    localStorage.setItem(KEY, JSON.stringify({ template: 'cat', ratio: 'story', account: 'avatar' }));
    const style = loadShareStyle();
    expect(style).toEqual({ template: 'cat', ratio: 'story' });
    saveShareStyle(style);
    expect(JSON.parse(localStorage.getItem(KEY)!)).not.toHaveProperty('account');
  });

  it.each([
    ['not JSON', '{oops'],
    ['unknown values', JSON.stringify({ template: 'shopee-logo', ratio: 'toString', account: 'email' })],
    ['wrong types', JSON.stringify({ template: 3, ratio: null, account: 1 })],
  ])('falls back to the default for %s', (_, raw) => {
    localStorage.setItem(KEY, raw);
    expect(loadShareStyle()).toEqual({ template: 'sale', ratio: 'square' });
  });
});
