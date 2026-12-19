export const points = [12, 9, 7, 5, 3, 1];
export class Cup {
  constructor() {
    this.round = 0;
    this.scores = points.map(() => 0);
    this.wins = points.map(() => 0);
  }
  record(order) {
    if (this.round >= 4) return;
    this.round++;
    this.wins[order[0].id]++;
    order.forEach((c, i) => (this.scores[c.id] += points[i]));
    // Ties go to most race wins, then the better result in this race.
    return [...order].sort(
      (a, b) =>
        this.scores[b.id] - this.scores[a.id] ||
        this.wins[b.id] - this.wins[a.id],
    );
  }
}
