// Floor plans: each household gets its own house shape and starting furniture.
// Coordinates are logical px (20 px = 1 world unit). Furniture: [type, x, y, rot] where rot turns it a quarter at a time
// (0 = front faces down the plan, 1 = faces left, 2 = faces up, 3 = faces right).
import { ROOMS as CLASSIC_ROOMS, DEFAULT_LAYOUT } from "./sim.js";

const R = (name, x, y, w, h, floor, style) => ({ name, x, y, w, h, floor, style });
const WOOD = "#d9c7a7", TILE = "#f3e3c3", BATH = "#cfe3ea", PINK = "#e6d3e8", GREEN = "#d5ead0", WARM = "#ead9c9", BLUE = "#c9d6f2", SAND = "#e0d2b8";

// A kitchen run along a wall that starts at (x, y) and goes right: fridge, counters, sink, stove.
const kitchenRun = (x, y) => [["fridge", x + 8, y + 8, 0], ["counter", x + 26, y + 7, 0], ["sink", x + 46, y + 7, 0], ["counter", x + 66, y + 7, 0], ["stove", x + 84, y + 8, 0], ["counter", x + 102, y + 7, 0]];

export const PLANS = {
  // The original six-room house, kept for saves made before floor plans existed.
  classic: { w: 360, h: 560, door: 270, rooms: CLASSIC_ROOMS, layout: DEFAULT_LAYOUT.map(([t, x, y]) => [t, x, y, 0]) },

  // Kourtanné & Von: three bedrooms off a hallway, kitchen and living room up front.
  family: {
    w: 400, h: 600, door: 300,
    rooms: [
      R("Main bedroom", 0, 0, 160, 190, PINK, "carpet"),
      R("Bathroom", 160, 0, 100, 110, BATH, "tile"),
      R("Guest room", 260, 0, 140, 190, BLUE, "carpet"),
      R("Hallway", 160, 110, 100, 270, SAND, "wood"),
      R("Kids' room", 0, 190, 160, 190, GREEN, "carpet"),
      R("Den", 260, 190, 140, 190, WARM, "wood"),
      R("Kitchen", 0, 380, 180, 220, TILE, "tile"),
      R("Living room", 180, 380, 220, 220, WOOD, "wood"),
    ],
    doors: [["Living room", "Kitchen"], ["Living room", "Hallway"], ["Hallway", "Main bedroom"], ["Hallway", "Bathroom"], ["Hallway", "Guest room"], ["Hallway", "Kids' room"], ["Hallway", "Den"]],
    layout: [
      // main bedroom
      ["bed", 60, 24, 0], ["nightstand", 35, 9, 0], ["nightstand", 85, 9, 0], ["dresser", 8, 120, 3], ["rug", 60, 75, 0], ["vanity", 130, 182, 2], ["plant", 148, 14, 0],
      // bathroom
      ["toilet", 180, 10, 0], ["shower", 245, 14, 0], ["tub", 222, 12, 1], ["sink", 180, 102, 2],
      // guest room (Stacy)
      ["bed", 340, 24, 0], ["nightstand", 315, 9, 0], ["dresser", 392, 120, 1], ["armchair", 290, 150, 3], ["lamp", 290, 12, 0],
      // hallway
      ["rug", 210, 240, 1], ["plant", 248, 370, 0],
      // kids' room
      ["singlebed", 23, 214, 3], ["singlebed", 23, 262, 3], ["singlebed", 23, 324, 3], ["nightstand", 9, 238, 3], ["toys", 120, 368, 2], ["books", 110, 197, 0], ["rug", 95, 290, 1],
      // den
      ["computer", 389, 225, 1], ["treadmill", 378, 330, 0], ["stereo", 290, 200, 0], ["armchair", 300, 300, 0], ["aquarium", 300, 372, 2],
      // kitchen
      ...kitchenRun(4, 383), ["table", 80, 505, 0], ["plant", 165, 588, 0],
      // living room
      ["tv", 391, 470, 1], ["console", 391, 425, 1], ["couch", 280, 470, 3], ["coffeetable", 330, 470, 1], ["rug", 318, 470, 1], ["armchair", 300, 405, 0],
      ["lamp", 388, 392, 0], ["books", 196, 590, 2], ["tree", 385, 580, 0], ["plant", 194, 394, 0],
    ],
  },

  // Beverly & Jay (and Jabin): two bedrooms, a big kitchen.
  threebed: {
    w: 380, h: 520, door: 290,
    rooms: [
      R("Main bedroom", 0, 0, 170, 200, PINK, "carpet"),
      R("Bathroom", 170, 0, 90, 110, BATH, "tile"),
      R("Jabin's room", 260, 0, 120, 260, BLUE, "carpet"),
      R("Hallway", 170, 110, 90, 150, SAND, "wood"),
      R("Kitchen", 0, 200, 170, 320, TILE, "tile"),
      R("Living room", 170, 260, 210, 260, WOOD, "wood"),
    ],
    doors: [["Living room", "Kitchen"], ["Living room", "Hallway"], ["Hallway", "Main bedroom"], ["Hallway", "Bathroom"], ["Hallway", "Jabin's room"]],
    layout: [
      ["bed", 70, 24, 0], ["nightstand", 45, 9, 0], ["nightstand", 95, 9, 0], ["dresser", 8, 130, 3], ["rug", 70, 80, 0], ["vanity", 140, 192, 2],
      ["toilet", 188, 10, 0], ["shower", 245, 14, 0], ["sink", 190, 102, 2],
      ["singlebed", 357, 24, 0], ["nightstand", 336, 9, 0], ["computer", 270, 150, 3], ["console", 368, 200, 1], ["books", 330, 252, 2],
      ["plant", 250, 250, 0],
      ...kitchenRun(4, 203), ["table", 80, 340, 0], ["grill", 30, 480, 0], ["plant", 160, 510, 0],
      ["tv", 371, 390, 1], ["couch", 260, 390, 3], ["coffeetable", 310, 390, 1], ["rug", 300, 390, 1], ["armchair", 300, 300, 0],
      ["piano", 200, 500, 2], ["lamp", 368, 272, 0], ["tree", 365, 500, 0],
    ],
  },

  // Couples: a bedroom, an office, open kitchen and living room.
  couple: {
    w: 340, h: 440, door: 250,
    rooms: [
      R("Bedroom", 0, 0, 190, 200, PINK, "carpet"),
      R("Bathroom", 190, 0, 150, 100, BATH, "tile"),
      R("Office", 190, 100, 150, 100, WARM, "wood"),
      R("Kitchen", 0, 200, 150, 240, TILE, "tile"),
      R("Living room", 150, 200, 190, 240, WOOD, "wood"),
    ],
    doors: [["Living room", "Kitchen"], ["Living room", "Bedroom"], ["Living room", "Office"], ["Office", "Bathroom"]],
    layout: [
      ["bed", 80, 24, 0], ["nightstand", 55, 9, 0], ["nightstand", 105, 9, 0], ["dresser", 8, 120, 3], ["rug", 80, 80, 0], ["vanity", 140, 14, 0], ["plant", 178, 188, 0],
      ["toilet", 210, 10, 0], ["tub", 260, 12, 1], ["shower", 324, 16, 0], ["sink", 315, 90, 2],
      ["computer", 329, 150, 1], ["books", 220, 107, 0], ["treadmill", 225, 160, 0],
      ...kitchenRun(4, 203).slice(0, 5), ["table", 70, 330, 0], ["plant", 14, 428, 0],
      ["tv", 331, 330, 1], ["couch", 230, 330, 3], ["coffeetable", 280, 330, 1], ["rug", 270, 330, 1], ["stereo", 170, 428, 2], ["lamp", 328, 212, 0], ["tree", 325, 425, 0],
    ],
  },

  // One person: bedroom, bathroom, kitchen and living room.
  single: {
    w: 320, h: 400, door: 230,
    rooms: [
      R("Bedroom", 0, 0, 190, 170, PINK, "carpet"),
      R("Bathroom", 190, 0, 130, 170, BATH, "tile"),
      R("Kitchen", 0, 170, 130, 230, TILE, "tile"),
      R("Living room", 130, 170, 190, 230, WOOD, "wood"),
    ],
    doors: [["Living room", "Kitchen"], ["Living room", "Bedroom"], ["Living room", "Bathroom"]],
    layout: [
      ["bed", 70, 24, 0], ["nightstand", 45, 9, 0], ["nightstand", 95, 9, 0], ["dresser", 8, 110, 3], ["rug", 70, 80, 0], ["books", 150, 10, 0],
      ["toilet", 210, 10, 0], ["shower", 304, 16, 0], ["tub", 300, 120, 0], ["sink", 215, 160, 2],
      ["fridge", 12, 180, 0], ["counter", 30, 179, 0], ["stove", 48, 180, 0], ["counter", 66, 179, 0], ["sink", 86, 179, 0], ["table", 60, 300, 0],
      ["tv", 311, 290, 1], ["couch", 210, 290, 3], ["coffeetable", 260, 290, 1], ["rug", 250, 290, 1], ["computer", 160, 380, 2], ["lamp", 308, 182, 0], ["plant", 140, 182, 0], ["tree", 305, 385, 0],
    ],
  },
};

const BY_HOUSEHOLD = { home: "family", beverly: "threebed", deontre: "couple", rashad: "couple" };
export const planIdFor = hid => BY_HOUSEHOLD[hid] || "single";

// Saves made before floor plans keep the classic house so nobody's furniture ends up inside a wall.
export function planOf(saved, hid) {
  saved.plan ||= saved.objects ? "classic" : planIdFor(hid);
  return PLANS[saved.plan] || PLANS.classic;
}
export function layoutObjects(plan) {
  return plan.layout.map(([type, x, y, rot], i) => ({ id: `${type}-${i}-${Math.random().toString(36).slice(2, 6)}`, type, x, y, rot: rot || 0 }));
}

// Draw the new plans a little tighter so rooms feel lived-in rather than empty.
const TIGHT = 0.85, sc = v => Math.round(v * TIGHT);
for (const [id, p] of Object.entries(PLANS)) {
  if (id === "classic") continue;
  p.w = sc(p.w); p.h = sc(p.h); p.door = sc(p.door);
  p.rooms = p.rooms.map(r => ({ ...r, x: sc(r.x), y: sc(r.y), w: sc(r.x + r.w) - sc(r.x), h: sc(r.y + r.h) - sc(r.y) }));   // scale edges so rooms still meet
  p.layout = p.layout.map(([t, x, y, rot]) => [t, sc(x), sc(y), rot]);
}
