/** Points for a correct answer: full points for an instant answer, down to 50 % at the very end. */
function scoreAnswer(points, timeMs, durationMs) {
  const ratio = Math.min(Math.max(timeMs, 0), durationMs) / durationMs;
  return Math.round(points * (1 - 0.5 * ratio));
}

/** Answer is correct only when the selected set equals the set of correct options (all-or-nothing). */
function isCorrectSelection(question, selectedIds) {
  const correct = question.options.filter((o) => o.isCorrect).map((o) => o.id).sort((a, b) => a - b);
  const chosen = [...new Set(selectedIds)].sort((a, b) => a - b);
  return correct.length === chosen.length && correct.every((id, i) => id === chosen[i]);
}

/** Sorts by score (desc), then by nickname, and assigns shared ranks (ties get the same rank). */
function rankPlayers(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname));
  let rank = 0;
  let prev = null;
  return sorted.map((p, i) => {
    if (prev === null || p.score !== prev) rank = i + 1;
    prev = p.score;
    return { id: p.id, nickname: p.nickname, score: p.score, correct: p.correct, rank };
  });
}

module.exports = { scoreAnswer, isCorrectSelection, rankPlayers };
