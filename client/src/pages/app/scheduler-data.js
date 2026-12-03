// Sample data for the Post scheduler preview, used until the workspace has a
// brand of its own. Captions and file names stand in for a Drive folder and its
// caption Sheet.
import { DEFAULT_CADENCE } from "@esvyra/shared/scheduler";

const img = (name, caption) => ({ name, mimeType: "image/jpeg", caption });
const vid = (name, caption) => ({ name, mimeType: "video/mp4", caption });

export const SAMPLE_BRANDS = [
  {
    id: "sample-bakery",
    name: "Northside Bakery",
    publisher: "METRICOOL",
    networks: ["facebook", "instagram"],
    driveFolderId: "1aB-bakery-to-post",
    postedFolderId: "1aB-bakery-posted",
    sheetId: "1Sx-bakery-captions",
    sheetRange: "A2:B",
    cadence: { ...DEFAULT_CADENCE },
    aiGenerated: false,
    aiLabel: "Made with AI",
    rampStartedOn: null,
    lastSyncedAt: "Today, 09:12",
    files: [
      img("sourdough-crumb.jpg", "Forty-eight hours from starter to slice. Fresh loaves from 7am."),
      img("croissant-lamination.jpg", "27 layers, one very patient baker."),
      vid("morning-bake.mp4", "What 5am looks like in our kitchen."),
      img("cinnamon-knots.jpg", "Saturday special: cardamom cinnamon knots, while they last."),
      img("team-maria.jpg", "Meet Maria, our head baker for eleven years."),
      img("rye-loaf.jpg", "Dark rye is back on the shelf this week."),
      img("window-display.jpg", "New window, same bread."),
      vid("glazing-buns.mp4", "Glaze, wait, glaze again."),
      img("market-stall.jpg", "Find us at the Sunday market on Kade Street."),
      img("focaccia-art.jpg", "Garden focaccia for this weekend's orders."),
    ],
    missingCaption: ["IMG_2231.jpg"],
    orphanRows: [{ row: 14, file: "pumpkin-loaf.jpg" }],
    viewsByDay: [820, 910, 1180, 1340, 1210, 1650, 1820, 1700, 2100, 2340, 2280, 2610, 2890, 3120],
    byFormat: [{ label: "Images", v: 18400 }, { label: "Carousels", v: 9100 }, { label: "Videos", v: 6900 }],
    posted7: 29,
  },
  {
    id: "sample-studio",
    name: "Lumen Illustration Studio",
    publisher: "META",
    networks: ["facebook"],
    driveFolderId: "1cD-studio-queue",
    postedFolderId: "1cD-studio-posted",
    sheetId: "1Sy-studio-captions",
    sheetRange: "Captions!A2:B",
    cadence: { ...DEFAULT_CADENCE, maxPerDay: 4, gapHours: 4, firstPostAt: "09:00" },
    aiGenerated: true,
    aiLabel: "Made with AI, edited by our artists",
    rampStartedOn: null,
    lastSyncedAt: "Yesterday, 18:40",
    files: [
      img("harbour-dusk.png", "Harbour at dusk, from this week's concept set."),
      img("forest-study-03.png", "Forest study no. 3. Prints open Friday."),
      img("city-rain.png", "Rain over the old town, a palette test."),
      img("lighthouse.png", "The lighthouse series continues."),
      img("market-morning.png", "Market morning, early sketch to final."),
      img("winter-fields.png", "First frost, softly."),
    ],
    missingCaption: [],
    orphanRows: [],
    viewsByDay: [310, 290, 420, 380, 510, 560, 540, 610, 700, 680, 760, 820, 790, 900],
    byFormat: [{ label: "Images", v: 7400 }, { label: "Carousels", v: 2100 }],
    posted7: 18,
  },
];
