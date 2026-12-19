const shapes = {
  driftSpark:
    '<path fill="currentColor" d="m30 3 6 20 18-10-11 19 18 8-23 2-2 19-11-17-19 9 10-20-13-8 22-2Z"/><path fill="#fff" stroke="none" d="m30 20 4 11 10 2-11 5-3 10-4-11-10-3 11-4Z"/>',
  driftFlame:
    '<path fill="currentColor" d="M31 3c7 16 22 19 18 33l11-8c4 23-16 34-30 32C9 59 1 43 9 27l6 9C12 22 27 19 31 3Z"/><path fill="#fff6ad" stroke="none" d="M32 28c1 12 14 12 10 22-4 10-23 8-22-3 0-6 8-9 12-19Z"/>',
  megaJump:
    '<path fill="none" stroke="#b7f8ff" stroke-width="4" stroke-dasharray="3 6" d="M5 47Q28-19 59 40"/><path fill="#ffde57" d="m47 35 12 5-2-13Z"/><g transform="rotate(-20 31 28)"><path fill="#ff7859" d="M15 33V23l8-9h15l9 9v10Z"/><path fill="#c6fbff" d="m24 17-4 8h22l-6-8Z"/><circle cx="22" cy="34" r="5" fill="#14234d"/><circle cx="40" cy="34" r="5" fill="#14234d"/></g><path fill="none" stroke="#fff" d="M6 56h52M6 52v8m52-8v8"/>',

  trophy:
    '<path fill="#ffcb29" d="M18 8H46V27Q46 40 32 44 18 40 18 27Z"/><path fill="none" stroke="#ffcb29" stroke-width="7" d="M18 14H6Q5 33 22 33M46 14H58Q59 33 42 33M32 43V54M20 57H44"/><path fill="#fff6a0" stroke="none" d="M24 12H29V29H24Z"/>',
  splat:
    '<path fill="#ff55ae" stroke-width="2" d="M20 14 10 3 12 22 2 19 9 31 1 41 16 40 13 50 24 43V56Q27 63 30 56V45L36 43V51Q39 58 42 51V43L55 49 50 38 63 30 52 23 60 10 42 17 38 2 29 17Z"/><path fill="none" stroke="#ffb5dc" stroke-width="3" d="M16 24 23 23M19 31 45 27M30 39V48"/><g fill="#ff55ae" stroke-width="1.5"><ellipse cx="5" cy="9" rx="3" ry="4"/><ellipse cx="58" cy="56" rx="3" ry="4"/><circle cx="7" cy="56" r="3"/></g>',

  lightning:
    '<path fill="#ffea72" d="M38 2 9 35H29L23 62 57 23H36Z"/><path fill="none" stroke="white" d="M9 12 3 5M54 51 61 59"/>',
  star: '<path fill="#ffcf1b" d="M32 3 41 21 61 24 46 39 50 60 32 50 14 60 18 39 3 24 23 21Z"/><path fill="#fff799" stroke="none" d="M32 10 28 26 12 27 26 32Z"/>',
  shield:
    '<path fill="#26dccc" d="M32 4 57 14Q55 44 32 60 9 44 7 14Z"/><path fill="none" stroke="#caffee" stroke-width="7" d="M13 19 48 40M12 32 39 49M23 12 52 28M50 14 17 40M54 28 28 51"/>',
  turbo:
    '<path fill="#21dccc" d="M13 48Q6 14 43 5 29 20 53 34 39 27 35 44Z"/><path fill="none" stroke="white" stroke-width="4" d="M6 52H32M18 60H42M24 38Q20 22 36 15"/>',
  banana:
    '<path fill="#fb8a9e" d="M32 11C49-2 65 23 49 34 61 54 31 67 25 49 3 51-1 23 20 21 21 15 26 12 32 11Z"/><path fill="none" stroke="#23d6ba" stroke-width="5" d="M31 34Q10 34 8 54M32 34Q42 31 57 53M31 34V58"/>',
  pulse:
    '<ellipse fill="none" stroke="#ffe3a6" cx="32" cy="38" rx="29" ry="19"/><path fill="#bd703d" d="M15 22V42Q32 57 49 42V22Z"/><ellipse fill="#ffe1a7" cx="32" cy="22" rx="17" ry="10"/><path fill="none" stroke="#fff" d="M20 29 26 44 32 33 39 46 45 29"/>',
  comet:
    '<path fill="#ff852d" d="M32 5 57 43 31 36 8 44Z"/><path fill="#ffe28a" d="M32 5V36L8 44Z"/><path fill="none" stroke="#fff4ba" stroke-width="4" d="M32 36V55M10 52Q32 63 55 51"/>',
  magnet:
    '<path fill="#fb77b6" d="M32 3 54 23 32 43 10 23Z"/><path fill="none" stroke="#fff6ca" d="M32 3V43M10 23H54M32 43Q50 47 32 54T24 62"/><g fill="#ffeb55" stroke="none"><circle cx="9" cy="9" r="4"/><circle cx="55" cy="9" r="4"/><circle cx="6" cy="40" r="4"/><circle cx="58" cy="40" r="4"/><circle cx="16" cy="56" r="4"/></g>',
  vault:
    '<path fill="#61edb1" d="M7 51 32 38 57 51 32 61ZM7 18 32 5 57 18 32 31Z"/><path fill="none" stroke="#d3ff9b" stroke-width="5" d="M15 23 47 30 17 36 48 43"/>',
  triple:
    '<path fill="#22d5d2" d="M7 46Q5 18 22 10L20 34ZM25 50Q23 19 40 6L38 36ZM43 54Q42 28 58 17L57 42Z"/>',
  bloom:
    '<path fill="#ba83f2" d="M32 7C43 0 53 12 47 21 63 22 63 39 48 41 49 57 34 62 27 49 12 60 1 46 13 35-3 26 5 10 21 16 22 8 25 5 32 7Z"/><path fill="none" stroke="#ffd16e" d="M32 24V53M32 37 17 45M32 42 46 52"/>',
  tempest:
    '<path fill="#987aed" d="M3 23 24 17 32 6 40 17 61 23 44 40 35 36 32 59 29 36 20 40Z"/><path fill="none" stroke="#9affef" d="M5 24 32 29 59 24M32 9V45M23 19 21 37M41 19 43 37"/>',
  ghost:
    '<path fill="#d4c7ff" d="M7 14 51 5 38 22 58 31 18 42 5 32 31 25ZM12 50 52 39 42 57 23 61Z"/><path fill="none" stroke="#fff" d="M7 14 31 25 51 5M18 42 38 22"/>',
  arrows:
    '<path fill="#75f6dc" d="M4 18 21 4 38 18H28V37H14V18ZM26 46 43 60 60 46H50V27H36V46Z"/>',
  wind: '<path fill="none" stroke="#98f5eb" stroke-width="6" d="M7 23Q18 2 43 9T53 38 22 44 23 25 40 27 32 36M10 53Q27 65 49 53"/>',
  fin: '<path fill="#65f0d5" d="M7 55Q12 13 51 5L39 45 58 55Z"/><path fill="none" stroke="#fff" d="M13 49 43 16"/>',
  trail:
    '<path fill="none" stroke="#66eaff" stroke-width="7" d="M5 14Q47 1 55 25T8 43 56 56"/>',
  lock: '<rect x="12" y="26" width="40" height="33" rx="8" fill="#a9bad7"/><path fill="none" stroke="#fff" stroke-width="6" d="M22 26V17a10 10 0 0 1 20 0v9"/><circle cx="32" cy="41" r="4" fill="#14224b"/>',
  box: '<path fill="#9161ff" d="M5 16 32 4 59 16V48L32 60 5 48Z"/><path fill="none" stroke="#edfaff" stroke-width="6" d="M23 25C23 13 43 13 41 25Q40 29 32 34V37M32 45V46"/>',
  sound:
    '<path fill="white" d="M5 23H17L34 8V56L17 41H5Z"/><path fill="none" stroke="white" stroke-width="5" d="M42 21Q52 32 42 43M51 12Q68 32 51 52"/>',
  mute: '<path fill="white" d="M5 23H17L34 8V56L17 41H5Z"/><path stroke="white" stroke-width="5" d="M42 23 58 41M42 41 58 23"/>',
  pause: '<path fill="white" d="M11 8H27V56H11ZM37 8H53V56H37Z"/>',
  flag: '<path stroke="white" stroke-width="5" d="M9 6V58"/><path fill="white" d="M10 8H58V41H10Z"/><path fill="#162243" stroke="none" d="M11 9H26V24H11ZM26 24H41V40H26ZM41 9H57V24H41Z"/>',
  car: '<path fill="currentColor" d="M5 45V32L13 13Q32 7 51 13L59 32V47H54V54H43V47H21V54H10V47Z"/><path fill="#162b54" d="M15 27 20 17H44L49 27Z"/><path stroke="white" d="M14 37H21M43 37H50"/>',
};
export function icon(name) {
  return (
    '<svg class="glyph" aria-hidden="true" viewBox="0 0 64 64" stroke="#101940" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
    (shapes[name] ?? shapes.box) +
    "</svg>"
  );
}
const scenes = [
  '<path fill="#00d5ea" d="M0 41H180V95H0Z"/><path fill="#ffce59" d="M0 48Q65 51 100 79H0Z"/><path fill="none" stroke="#612c41" stroke-width="6" d="M34 66Q42 37 31 19"/><path fill="#13855b" d="M30 24Q12 22 3 37 0 12 28 18 10 10 12 2 26 0 32 14 53 -4 63 11L38 20Q65 14 69 41L33 23Q27 40 17 42Z"/>',
  '<path fill="#c34b33" d="M0 53 14 47 22 9H48L55 42 65 43 76 24H97L106 60 130 39 133 23H156L169 52 180 58V95H0Z"/><path fill="#873044" d="M0 58 40 52 88 59 126 49 180 53V95H0Z"/><path fill="none" stroke="#ff9852" stroke-width="5" d="M20 17H50M74 31H99M131 30H157"/>',
  '<path fill="#24205d" d="M0 75V20H21V46H34V9H56V30H82V4H108V40H120V18H138V47H150V13H180V95H0Z"/><path stroke="#0ff" stroke-width="4" d="M5 25H16M5 34H16M38 17H49M38 28H49M154 20H176M154 31H176M87 17H102"/><path fill="none" stroke="#ff27c4" stroke-width="5" d="M27 74a55 55 0 0 1 110 0"/>',
  '<path fill="#457bd1" d="M0 66 37 13 64 48 94 4 121 47 151 18 180 54V95H0Z"/><path fill="#efffff" d="M22 35 37 13 55 37 40 30 35 38 30 29ZM69 41 94 4 116 38 97 27 91 35 84 27ZM0 55Q82 77 180 45V95H0Z"/>',
];
export function landscape(i) {
  return (
    '<svg viewBox="0 0 180 95" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="180" height="95" fill="' +
    ["#39beff", "#ff9648", "#7226c8", "#7ee1ff"][i] +
    '"/><circle cx="120" cy="26" r="21" fill="' +
    (i === 2 ? "#ff51d8" : "#fffaad") +
    '"/>' +
    scenes[i] +
    "</svg>"
  );
}

// One original, reusable picture sentence: turn + wheel sparks, then straight + flame.
export function autoDriftPicture() {
  return `<svg class="autoDriftPicture" viewBox="0 0 270 92" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g stroke="#9af9ff" stroke-width="7"><path d="M18 40V24q0-12 14-12h36M54 3l14 9-14 10"/></g>
    <g transform="translate(26 34) rotate(-22 23 25)" stroke="#101940" stroke-width="3"><rect x="6" y="7" width="35" height="43" rx="11" fill="#ff7b59"/><path fill="#b9f8ff" d="M12 18h23v13H12Z"/><path stroke="#fff" d="M12 12h5m13 0h5"/><path stroke="#14234d" stroke-width="7" d="M3 16v8m41-8v8M3 39v7m41-7v7"/></g>
    <path fill="#67dcff" d="m21 65-3-12-5 9-10-2 7 8-4 10 12-5 8 5Z"/><path fill="#ffad46" d="m72 63 3-12 6 10 11-3-8 10 4 10-11-4-8 5Z"/><path fill="#d292ff" d="m84 40 3-9 4 8 9 2-9 4-2 8-3-9-8-2Z"/>
    <path stroke="#fff" stroke-width="6" d="M111 47h36m-10-11 11 11-11 11"/>
    <path fill="#ffac43" d="m204 55-13 27 14-6 8 14 9-16 15 9-15-31Z"/><path fill="#fff49b" d="m212 54-5 19 8-5 4 7 4-20Z"/>
    <g stroke="#101940" stroke-width="3"><rect x="195" y="20" width="37" height="40" rx="10" fill="#ff7b59"/><path fill="#b9f8ff" d="M202 29h23v12h-23Z"/><path stroke="#14234d" stroke-width="7" d="M192 30v8m43-8v8m-43 12v7m43-7v7"/></g>
    <path stroke="#9affc5" stroke-width="6" d="M214 12V2m-8 6 8-6 8 6M178 36v20m70-25v20"/>
  </svg>`;
}
