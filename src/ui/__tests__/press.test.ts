import { describe, expect, it } from '@jest/globals';

import { highlightBox, ROW_INSET, ROW_RADIUS } from '../press';

describe('the press highlight', () => {
  it('fills a card or tile exactly, with its own corners', () => {
    expect(highlightBox({ borderRadius: 22, padding: 16 })).toEqual({
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderRadius: 22,
    });
  });

  it('gives a bare row room: a little past its sides, inside its top and bottom', () => {
    expect(highlightBox({ paddingVertical: 12 })).toEqual({
      top: ROW_INSET,
      right: -8,
      bottom: ROW_INSET,
      left: -8,
      borderRadius: ROW_RADIUS,
    });
  });

  it('stays inside a row that has its own side padding, so nothing clips it', () => {
    expect(highlightBox({ paddingVertical: 10, paddingHorizontal: 16 })).toMatchObject({
      left: 4,
      right: 4,
    });
    expect(highlightBox({ paddingLeft: 8, paddingRight: 16 })).toMatchObject({
      left: 4,
      right: 4,
    });
  });

  it('does not squeeze a tight row: it grows past the text instead', () => {
    expect(highlightBox({})).toMatchObject({ top: -6, bottom: -6 });
    expect(highlightBox({ paddingTop: 12, borderTopWidth: 1 })).toMatchObject({
      top: ROW_INSET,
      bottom: -6,
    });
  });
});
