import { icon, landscape } from "./art.js";
import { normalizePassport, passportUnlocks } from "./passport.mjs";

import { themes as courses } from "./terrain.mjs";
const finite = (n) => (Number.isFinite(n) ? Math.max(0, n) : 0);

// Sample after simulation steps. Only completed jumps count; pause adds no airtime.
export function createHighlightTracker() {
  let lowest = 1,
    regained = 0,
    airborneAt = null,
    longestJump = 0,
    longestJumpMetres = 0;
  return {
    update(race) {
      lowest = Math.max(lowest, race.rank);
      regained = Math.max(regained, lowest - race.rank);
      if (race.player.height > 0 && airborneAt === null) airborneAt = race.time;
      if (race.player.height === 0 && airborneAt !== null) {
        longestJump = Math.max(longestJump, race.time - airborneAt);
        airborneAt = null;
      }
    },
    // Only B's completed authored tricks count. Ordinary hops and rival jumps
    // cannot win this badge; max makes duplicate delivery harmless.
    record(type, payload, playerId = 0) {
      if (
        type !== "trickLanded" ||
        payload?.actorId !== playerId ||
        !["star-roll", "nose-wiggle", "wheel-fan"].includes(payload.trick)
      )
        return;
      longestJumpMetres = Math.max(longestJumpMetres, finite(payload.distance));
    },
    reset() {
      lowest = 1;
      regained = 0;
      airborneAt = null;
      longestJump = 0;
      longestJumpMetres = 0;
    },
    read(stars = 0) {
      const stats = { placesRegained: regained, longestJump, stars };
      // Preserve the legacy stats shape when there is no completed ramp jump.
      if (longestJumpMetres > 0) stats.longestJumpMetres = longestJumpMetres;
      return stats;
    },
  };
}
export function selectHighlight({
  placesRegained = 0,
  longestJump = 0,
  longestJumpMetres = 0,
  stars = 0,
} = {}) {
  if (finite(longestJumpMetres) > 0)
    return {
      icon: "megaJump",
      text: `${Math.floor(longestJumpMetres)} m · Longest jump!`,
    };
  if (finite(placesRegained) >= 1)
    return {
      icon: "arrows",
      text: `${Math.floor(placesRegained)} ${placesRegained === 1 ? "place" : "places"} regained!`,
    };
  if (finite(longestJump) >= 0.5)
    return {
      icon: "vault",
      text: `${longestJump.toFixed(1)} seconds in flight!`,
    };
  const n = Math.floor(finite(stars));
  return {
    icon: "star",
    text: `${n} ${n === 1 ? "star" : "stars"} collected!`,
  };
}

// Presentation only: E banks the actual finish once, then passes the returned record.
// Next is enabled before the optional flourish and never waits on its completion.
export function showFinish({
  highlightElement,
  nextButton,
  place,
  stats,
  final = false,
  reducedMotion = false,
}) {
  const highlight = selectHighlight(stats);
  const metres = finite(stats?.longestJumpMetres);
  highlightElement.getAnimations?.().forEach((a) => a.cancel());
  highlightElement.hidden = false;
  const rank = Math.min(6, Math.max(1, Math.floor(place) || 6));
  const quiet =
    reducedMotion ||
    globalThis.document?.documentElement.dataset.gentleEffects === "true" ||
    globalThis.document?.documentElement.dataset.reducedMotion === "true" ||
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  highlightElement.dataset.celebration = rank <= 3 ? "podium" : "finish";
  highlightElement.dataset.quiet = String(!!quiet);
  highlightElement.innerHTML = `<div class="finishCelebration"><span class="finishTrophy">${icon(rank <= 3 ? "trophy" : "star")}</span><b>${rank <= 3 ? ["", "1st!", "2nd!", "3rd!"][rank] : "You finished!"}</b>${rank <= 3 ? '<span class="finishPodium" aria-hidden="true"><i>2</i><i>1</i><i>3</i></span>' : ""}<span class="finishSprinkles" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--i:${i};--x:${(i * 37) % 100}%">${rank <= 3 ? "▰" : "✦"}</i>`).join("")}</span></div><span class="finishCar">${icon("car")}</span><span class="finishPlace">#${Math.min(6, Math.max(1, Math.floor(place) || 6))}</span>${icon(highlight.icon)}<strong></strong>`;
  highlightElement.querySelector("strong").textContent = highlight.text;
  if (metres > 0) {
    // A dedicated badge keeps the distance visible even alongside podium art.
    highlightElement.insertAdjacentHTML(
      "beforeend",
      `<div class="finishJump">${icon("megaJump")}<span><small>LONGEST JUMP</small><b>${Math.floor(metres)}<span> m</span></b><small>THIS RACE</small></span></div>`,
    );
    highlightElement.querySelector("strong").hidden = true;
    highlightElement
      .querySelector(":scope > .glyph")
      .setAttribute("hidden", "");
  }
  nextButton.disabled = false;
  nextButton.textContent = final ? "New cup ▶" : "Next ▶";
  if (!quiet && !metres)
    highlightElement
      .querySelector(".finishCar")
      .animate(
        [
          { transform: "rotate(0deg) scale(1)" },
          { transform: "rotate(-12deg) scale(1.18)", offset: 0.35 },
          { transform: "rotate(8deg) scale(1.1)", offset: 0.7 },
          { transform: "rotate(0deg) scale(1)" },
        ],
        { duration: 1200 },
      );
}

export function createPassportView(element, { onPreview = () => {} } = {}) {
  let selected = "none";
  function render(record) {
    const value = normalizePassport(record);
    const unlocks = passportUnlocks(value);
    const choices = [
      ["none", true, "car", "Your car"],
      ["windFin", unlocks.windFin, "fin", "Wind fin · 4 islands"],
      ["wakeTrail", unlocks.wakeTrail, "trail", "Wake trail · 50 stars"],
      ["sparkTrail", unlocks.sparkTrail, "star", "Spark trail · 100 stars"],
    ];
    element.innerHTML =
      '<div class="passportPages">' +
      courses
        .map((name, i) => {
          const earned = value.stamps.includes(i);
          return `<div class="passportPage ${earned ? "stamped" : ""}" aria-label="${name}: ${earned ? "stamp earned" : "finish to earn stamp"}">${landscape(i)}<strong>${name}</strong><span class="stampMark">${earned ? icon("flag") : icon("lock")}</span></div>`;
        })
        .join("") +
      `</div><p class="passportCount">${value.stamps.length} / 4 ${icon("flag")} · ${value.totalStars} ${icon("star")}</p><div class="cosmeticPreview" data-cosmetic="${selected}" aria-label="Car preview">${icon("car")}<span class="previewAccessory"></span></div><div class="cosmeticChoices"></div>`;
    const controls = element.querySelector(".cosmeticChoices");
    for (const [id, unlocked, glyph, label] of choices) {
      const button = element.ownerDocument.createElement("button");
      button.type = "button";
      button.disabled = !unlocked;
      button.setAttribute(
        "aria-label",
        `${label}${unlocked ? ", preview" : ", locked"}`,
      );
      button.setAttribute("aria-pressed", String(selected === id));
      button.innerHTML =
        icon(glyph) + `<span>${label}</span>` + (unlocked ? "" : icon("lock"));
      button.onclick = () => {
        selected = id;
        render(value);
        onPreview(id);
      };
      controls.append(button);
    }
    const accessory = element.querySelector(".previewAccessory");
    accessory.innerHTML =
      selected === "none"
        ? ""
        : icon(
            selected === "windFin"
              ? "fin"
              : selected === "wakeTrail"
                ? "trail"
                : "star",
          );
  }
  return {
    render,
    resetPreview() {
      selected = "none";
      onPreview("none");
    },
  };
}
