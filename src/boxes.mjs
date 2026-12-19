export const recharge = 3;
export const available = (box, time) => time >= (box.readyAt ?? 0);

// Compare when each front bumper reaches a row, even if both contacts
// occur in one simulation tick. Each lap has a distinct row crossing.
export function collectBoxes(r, dt) {
  const contacts = [];
  for (const c of r.cars) {
    if (c.finish !== null || c.height > 2.35 || c.recover) continue;
    const travel = c.d - c.beforeD;
    if (travel <= 0) continue;
    for (const box of r.pickups) {
      if (box.type !== "box") continue;
      const row = box.d + Math.floor((c.d + 2.1 - box.d) / r.length) * r.length;
      const fraction = (row - 2.1 - c.beforeD) / travel;
      if (fraction < 0 || fraction > 1 || c.row === row) continue;
      const distance = Math.abs(
        c.beforeX + (c.x - c.beforeX) * fraction - box.x,
      );
      if (distance <= (box.reach ?? 2))
        contacts.push({ c, box, row, fraction, distance });
    }
  }
  contacts.sort(
    (a, b) =>
      a.fraction - b.fraction || a.distance - b.distance || a.c.id - b.c.id,
  );
  for (const { c, box, row, fraction } of contacts) {
    const time = r.time - dt * (1 - fraction);
    if (c.row === row || !available(box, time)) continue;
    c.row = row;
    box.readyAt = time + recharge;
    box.collector = c.id;
    if (c.item) continue;
    r.award(c.id, time);
  }
}
