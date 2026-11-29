# KHB website

One page that takes the visitor on a journey. A single line starts at "You are here". It tangles through the problems an owner recognises, is magnified in Detail A, and straightens through the five steps. Then it becomes the three stripes of the logo and ends at the booking form.

- **Hosting:** Netlify deploys the `site/` folder on every push to `main`.
- **Search engines are kept out** while it's a draft: a `noindex` tag in `site/index.html` and a header in `netlify.toml`. Remove both at launch.

## How to look at it

- Double-click `site/index.html` to open it in a browser. It needs internet for the fonts and the animation library.
- Or run a small local server and open http://localhost:4317:

  ```bash
  python3 -m http.server 4317 --bind 127.0.0.1 --directory site
  ```

## Files

| File | What it does |
|---|---|
| `site/index.html` | All the words and the page structure |
| `site/assets/css/site.css` | The look: colours, the grid, type, layout for phones |
| `site/assets/js/walk.js` | The line itself: a seeded lattice walk, loop erasure, the stripe geometry |
| `site/assets/js/site.js` | Measures the page, draws the line to fit, and runs every animation |
| `site/assets/img/` | The full logo, the favicon, the share card (`share-card.png`) and the phone icon (`apple-touch-icon.png`) |
| `share/cards.html`, `share/render.sh` | The source of the share card and phone icon, and the script that renders them (not published) |
| `netlify.toml` | Netlify settings: publish `site/`, fill in the site address for link previews, no indexing for now |

## Deploying with Netlify (first time)

1. In Netlify, choose **Add new site**, then **Import an existing project**, then **GitHub**.
2. If `KHB-Automations` isn't listed, choose **Configure Netlify on GitHub**. Install it on the `KHB-Automations` organization and give it access to `website`.
3. Pick `KHB-Automations/website`. Leave the build command empty; `netlify.toml` sets it, along with the publish directory `site`.
4. Deploy. Every push to `main` deploys again.

## Sharing

The site has a link-preview card. Messages, LinkedIn, X and Slack show it when someone pastes the link.

- **Image:** `share-card.png` (2400 x 1260). It shows the headline and the full logo. The line from "You are here" tangles, straightens and becomes the three stripes.
- **Title:** Fix the one thing slowing your business down
- **Description:** We help busy, profitable businesses fix the one thing costing them the most time or money, inside the tools they already use. Free 30-minute call.
- **Address:** previews need the full web address. The page holds `__SITE_URL__`, and Netlify swaps in the real address on every deploy, including a custom domain once there is one.
- **Changing the card:** edit `share/cards.html`, then run `bash share/render.sh`.
- **Saved previews:** some apps keep an old preview for days. To force a fresh one after a change, save the image under a new file name.

## The design

- **Style:** Swiss grid, Bauhaus geometry and Braun-manual labels (Fig. 2.1, numbered callouts, Detail A at scale 3:1), with a drawing's title block in the footer.
- **Colours:** background `#f4e9d9`, text `#494847`, rust `#a0470a`, orange `#dd6f0b`, amber `#db960e`.
- **Type:** Archivo Black for headings, Work Sans for text.
- **Logo:** the full logo, "KHB Autonomous Automations", in the masthead and the footer.
- **Libraries:** GSAP 3.13 (ScrollTrigger, SplitText, ScrambleText, DrawSVG) and Lenis 1.3.27 for smooth scrolling, loaded from jsDelivr.
- **The journey:**
  - The line draws as you scroll, and the pen shows its grid position.
  - Each problem lights up as the line passes its knot, dead end, loop, detour or fork.
  - Through the five steps the line straightens, and at step 5 it splits into the three logo stripes.
  - The route map on the right shows progress. At the end it flies into the centre, the loops are erased, the line pulls straight, and it becomes the three logo bars.
- **Respects "reduce motion":** with that setting, everything is drawn and still.
- **Changing the line:** `SEED` in `site.js` changes the path. The `tau` values change how much each part wanders, from 0 (straight) to 1 (tangled).
