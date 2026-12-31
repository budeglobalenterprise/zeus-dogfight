// The branding of both games. Change the values between the lines, reload the page, done.
// Put the logo next to this file (logo.png or logo.svg) and use artwork you are allowed to use.
const BRAND = {
  // ------------------------------------------------------------------
  roverName: "Rover Lab",          // top bar and tab titles of the rover game
  arcadeName: "Rover Arcade",      // title of the 100 level game
  planeName: "Zeus Dogfight",      // title of the plane game
  tagline: "",                     // small line next to the names: team, event ... Empty: not shown
  logo: "",                        // "logo.png" or "logo.svg". Empty: no logo
  accent: "",                      // main colour, "#rrggbb", dark enough to carry white text. Empty: as designed
  // ------------------------------------------------------------------
};

(() => {
  const was = { "Rover Lab": BRAND.roverName, "Rover Arcade": BRAND.arcadeName, "LiteWing Dogfight": BRAND.planeName };
  for (const [from, to] of Object.entries(was)) if (document.title.includes(from)) { document.title = document.title.replace(from, to); break; }

  if (/^#[0-9a-f]{6}$/i.test(BRAND.accent)) {
    const f = (i) => ((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))(parseInt(BRAND.accent.slice(i, i + 2), 16) / 255);
    if (1.05 / (0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5) + 0.05) < 4.5) console.warn(`brand.js: ${BRAND.accent} is too light, text in it is hard to read on white`);
    const s = document.createElement("style"); // --hot: the plane game's name for it
    s.textContent = `:root{--accent:${BRAND.accent};--hot:${BRAND.accent}}button.primary{background:${BRAND.accent}!important;border-color:${BRAND.accent}!important;color:#fff!important}`;
    document.head.append(s);
  } else if (BRAND.accent) console.warn('brand.js: accent must look like "#1a2b3c"');

  // <span data-brand="roverName">: the name, with the logo before it and the tagline behind it
  BRAND.fill = (root = document) => {
    for (const el of root.querySelectorAll("[data-brand]")) {
      const key = el.dataset.brand;
      el.textContent = BRAND[key] || el.textContent;
      if (BRAND.logo) {
        const img = Object.assign(new Image(), { src: `/brand/${BRAND.logo}`, alt: "" });
        img.style.cssText = "height:1.5em;max-width:8em;object-fit:contain;vertical-align:middle;margin-right:.5em";
        el.prepend(img);
      }
      if (BRAND.tagline) {
        const t = Object.assign(document.createElement("small"), { textContent: BRAND.tagline });
        t.style.cssText = "display:inline-block;white-space:nowrap;margin-left:.6em;font-size:max(.45em,12px);font-weight:600;letter-spacing:0;color:#475569;-webkit-text-fill-color:#475569";
        el.append(t);
      }
    }
  };
  window.BRAND = BRAND;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => BRAND.fill());
  else BRAND.fill();
})();
