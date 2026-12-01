const { scoreAnswer, isCorrectSelection, rankPlayers } = require('../src/game/scoring');

describe('scoring', () => {
  it('gives full points for an instant answer and 50% at the deadline', () => {
    expect(scoreAnswer(1000, 0, 20000)).toBe(1000);
    expect(scoreAnswer(1000, 10000, 20000)).toBe(750);
    expect(scoreAnswer(1000, 20000, 20000)).toBe(500);
    expect(scoreAnswer(1000, 99999, 20000)).toBe(500); // clamped
  });

  it('requires the exact set of correct options', () => {
    const question = { options: [{ id: 1, isCorrect: true }, { id: 2, isCorrect: true }, { id: 3, isCorrect: false }] };
    expect(isCorrectSelection(question, [2, 1])).toBe(true);
    expect(isCorrectSelection(question, [1])).toBe(false);
    expect(isCorrectSelection(question, [1, 2, 3])).toBe(false);
    expect(isCorrectSelection(question, [1, 1, 2])).toBe(true);
  });

  it('ranks by score, sharing ranks for ties', () => {
    const board = rankPlayers([
      { id: 1, nickname: 'b', score: 500, correct: 1 },
      { id: 2, nickname: 'a', score: 900, correct: 2 },
      { id: 3, nickname: 'c', score: 500, correct: 1 },
      { id: 4, nickname: 'd', score: 0, correct: 0 },
    ]);
    expect(board.map((p) => [p.nickname, p.rank])).toEqual([['a', 1], ['b', 2], ['c', 2], ['d', 4]]);
  });
});
