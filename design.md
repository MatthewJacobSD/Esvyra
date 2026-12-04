# Esvyra design rules

Read this before building or changing any page. Plan against it, then check desktop (1440px) and phone (390px) screenshots against it before calling the work done. Keep it to one page. When a new choice works well, add it here.

## Who it's for

Agency and creative team leads who run client campaigns with a small team. They want to see where work stands, who owns it and what needs approving. They distrust hype. A first-time visitor should be able to say in one sentence what Esvyra does and know what to click.

## Type

| Use | Font | Size / line height | Weight |
|---|---|---|---|
| H1 (one per page) | Fraunces | 60/64px desktop, 40/44px phone | 400 |
| H2 | Fraunces | 36/42px desktop, 28/34px phone | 400 |
| H3, card titles | IBM Plex Sans | 18/26px | 600 |
| Body | IBM Plex Sans | 16/26px (app: 14–15px) | 400 |
| Small | IBM Plex Sans | 14/20px | 400 |
| Labels, ids, dates | IBM Plex Mono | 11–12px, uppercase, 0.12em tracking | 500 |

Fraunces is only for H1 and H2 (and the wordmark). Italic Fraunces is allowed for one or two words in a heading, in foam, never in a gradient.

## Colour (60-30-10)

| Role | Token | Hex | Share |
|---|---|---|---|
| Base | Ink | `#0E0B1F` | 60%: page background |
| Secondary | Ink 2 + Foam | `#141029` surface, `#F4EFE9` text | 30%: panels, cards, text |
| Accent | Gold | `#F2C98F` | 10%: one primary button per view, the active nav item, key numbers |

Muted text is Foam at 66%, faint text at 52% (both pass 4.5:1 on Ink for body sizes; faint is for labels 12px+ only, never for sentences). Borders are Foam at 8–15%. Rose `#E99AB3`, Lilac `#B3A0F0`, green `#86D3A5`, amber `#E8BD72` and red `#EE8F8F` are for data and status inside the product (role tags, chart series, status), never for marketing headings or backgrounds. The dusk gradient lives only in the logo mark and the 2px active-nav marker.

## Spacing and shape

Scale: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 160px. Nothing in between. Sections are 96px apart on desktop, 64px on phone. Card padding 16–24px. Radius scale: 6px tags, 8px buttons and inputs, 12px cards, 16px large panels (board columns, chat, dialogs). Pills (999px) only for status tones, counts and badges. Nothing else is rounder, except avatars.

## Layout

Left-aligned on a 12-column grid, max width 1200px, 24px gutters. Text columns stop at 64 characters. Hairline borders separate things. Surfaces get a soft, low shadow plus a 1px top highlight so they sit above the canvas; floating layers (menus, dialogs, toasts) get the deeper pop shadow. Motion is under 300ms and only explains a change (a fade on page load, a progress bar filling). In the signed-in app, interactive cards may rise 1px on hover; nothing bounces.

## App surfaces (signed-in app)

Tokens live in `client/src/components/app/app-v2.css` and are defined for both themes: `--raise` (card surface), `--wash`/`--wash-2` (hover and selected fills), `--shadow-1`, `--shadow-2`, `--shadow-pop`, `--hl` (top highlight), radii `--r-sm` 6, `--r` 8, `--r-lg` 12, `--r-xl` 16. Never hard-code `rgba(...)` for a surface or text colour; mix from a token with `color-mix(in srgb, var(--token) N%, transparent)` so light and dark both work.

- Dropdowns: always the shared `Select` component (`components/app/Select.jsx`), never a native `<select>`. It supports icons (brand marks, status dots), hints, groups and search.
- Brand logos: `BrandIcon` (Simple Icons). Very dark or white marks render in the text colour so they show in both themes.
- Dialogs: `<dialog class="dlg">` with `dlg__body`, `dlg__title`, `dlg__actions`.
- Empty states: `.empty-hero` with one icon, one line, one action.
- Status: `.tone--*` pills, always with a word, never colour alone.

## Homepage outline (in this order, nothing else)

1. Nav: wordmark, Product, Demo, Pricing, About, Log in, Start free.
2. Hero: H1 says what it is, one sentence says who it's for and what they get, Start free (gold) and Try the demo (outline). The real product beside it.
3. Product in action: the interactive demo, labelled as sample data.
4. What you get: three blocks (Clients and campaigns, Team roles and approvals, Reports), each with plain, checkable statements.
5. How work moves: the six-step E-S-V-Y-R-A method, as a compact stepper.
6. Pricing: from `shared/plans.js`, never hand-typed.
7. Final call to action: one line, one button.
8. Footer.

## Copy

Say what the customer gets, concretely: "Members upload photos and videos; a Mentor approves them into your Google Drive." Only real numbers: plan prices, seat limits and anything else that comes from our own data. Sample screens say "Sample data". Sentence case everywhere. Short sentences. Banned words: supercharge, revolutionize, seamless, effortless, next-gen, unlock, elevate, game-changing, magic, blazing, world-class, AI-powered.

## Photos

One style: real dusk landscape photography, calm, warm horizon light, no people posing at laptops, no 3D blobs. One photo per page at most, used as the hero backdrop behind the product with an ink fade so text sits on plain ink; product screens do the rest. Homepage photo: "Explore with Joshua" on Unsplash (sunset over a rippled sea). Self-host as WebP under 300KB when we have our own; credit Unsplash photographers when we use theirs.

## Never

- Centre every section, or centre body paragraphs.
- Purple or pink glows, blurred orbs, radial light blooms, or a glowing background behind text.
- Gradient text in headings, or more than one accent colour in one area.
- Emoji or sparkle glyphs (✦ ✨ 🚀) as icons or separators.
- Invented stats or claims (10x, 99.9%, "3.2× return"), fake testimonials, or logo walls of customers or integrations we don't have.
- Pill-shaped cards, radii over 16px, glow shadows. Hover lifts on the marketing site.
- Inter, or more than three typefaces.
- Placeholder buttons that pretend to work ("Report sent!") when nothing happened.

## Before finishing

Screenshot 1440px and 390px. Check: one H1; headings don't wrap to a single orphan word; cards in a row are the same height; text contrast ≥ 4.5:1; buttons ≥ 40px tall on phone; no cropped photos or text; nothing on the never-list. Then the first-time visitor test: from the hero alone, say in one sentence what Esvyra does and what to click. If that's hard, fix the hero.
