// "How to cook it": short guides for the foods that go wrong most, and how long
// each keeps once cooked. Times are left to the packet or the recipe; a guide
// says what to look for instead. Food safety follows the UK Food Standards
// Agency: leftovers in the fridge within two hours and eaten within 48 hours,
// rice within one day, reheated once, until steaming hot.
export type Guide = { key: string; title: string; ids: string[]; steps: string[]; /** how to see it's ready */ ready: string };

export const GUIDES: Guide[] = [
  { key: 'chicken', title: 'Chicken', ids: ['chicken_breast', 'chicken_thigh', 'chicken_drumstick'],
    steps: ['Pat it dry with kitchen paper and season it. Dry chicken browns, wet chicken steams.', 'Lay it in a hot pan and leave it alone until it lifts off easily, then turn it once.', 'Let it rest for a few minutes before you cut it, so it stays juicy.'],
    ready: 'Cut the thickest part: the juices run clear and there’s no pink meat.' },
  { key: 'mince', title: 'Mince', ids: ['turkey_mince', 'beef_mince_5', 'beef_mince_10'],
    steps: ['Get the pan hot first and spread the mince out.', 'Leave it to brown before you break it up. That’s where the flavour comes from.', 'Stir until every piece is cooked, then add your sauce or spices.'],
    ready: 'It’s brown all the way through and steaming, with no pink left.' },
  { key: 'steak', title: 'Steak', ids: ['sirloin_steak', 'ribeye_steak', 'flank_steak'],
    steps: ['Take it out of the fridge a little before cooking and pat it dry.', 'Use a very hot pan. Brown both sides well, and the edges too.', 'Rest it for a few minutes, then slice across the grain.'],
    ready: 'Press it: soft is rare, springy is medium, firm is well done. The outside should be browned all over.' },
  { key: 'pork', title: 'Pork', ids: ['pork_tenderloin', 'pork_loin_chop'],
    steps: ['Pat it dry and season it.', 'Brown it on every side in a hot pan, then turn the heat down to finish it gently.', 'Rest it for a few minutes before slicing.'],
    ready: 'Cut the thickest part: the juices run clear and there’s no pink meat.' },
  { key: 'fish', title: 'Fish', ids: ['salmon', 'cod', 'haddock', 'sea_bass', 'tilapia', 'trout', 'mackerel', 'tuna_steak', 'lampuki', 'swordfish'],
    steps: ['Pat it dry, the skin most of all.', 'Start it skin side down in a hot pan, press lightly, and leave it until the skin is crisp.', 'Turn it once, gently. It finishes quickly.'],
    ready: 'The flesh has turned from see-through to solid in colour, and comes apart easily with a fork.' },
  { key: 'prawns', title: 'Prawns', ids: ['prawns'],
    steps: ['Pat them dry and heat the pan first.', 'Spread them out in one layer and turn each one once.', 'Take them off as soon as they’re done. They go rubbery fast.'],
    ready: 'They’re pink all over and curled into a C shape.' },
  { key: 'eggs', title: 'Eggs', ids: ['eggs', 'egg_whites'],
    steps: ['Keep the heat low to medium. High heat makes eggs tough.', 'Scrambled: stir slowly and stop while they still look a little soft.', 'Poached: use fresh eggs and water that is barely bubbling.'],
    ready: 'The whites are set. They keep cooking on the plate, so stop a moment early.' },
  { key: 'rice', title: 'Rice', ids: ['white_rice', 'brown_rice'],
    steps: ['Rinse it in a sieve until the water runs clear.', 'Use twice as much water as rice, bring it to the boil, then cover and turn it down low.', 'Leave the lid on. When the time on the packet is up, take it off the heat, wait 5 minutes and fluff it with a fork.'],
    ready: 'The water is gone and the grains are soft all the way through.' },
  { key: 'potatoes', title: 'Potatoes', ids: ['potatoes', 'sweet_potato'],
    steps: ['Cut them all the same size, so they’re ready together.', 'For crisp ones: dry them well, spread them out on the tray and don’t crowd it.', 'Turn them once, halfway.'],
    ready: 'A knife slides in with no push. Roasted ones are golden at the edges.' },
  { key: 'grains', title: 'Couscous and bulgur', ids: ['couscous', 'bulgur'],
    steps: ['Put it in a bowl with a pinch of salt.', 'Pour over boiling water, just enough to cover it, then cover the bowl with a plate.', 'When the time on the packet is up, fluff it with a fork and add lemon or herbs.'],
    ready: 'It’s soft and all the water has gone.' },
  { key: 'pasta', title: 'Pasta', ids: ['pasta', 'wholewheat_pasta', 'rice_noodles'],
    steps: ['Use a big pan and plenty of boiling, salted water.', 'Stir it in the first minute so it doesn’t stick.', 'Keep a cup of the water. A splash makes any sauce smoother.'],
    ready: 'Taste a piece a minute before the packet says. It should be soft with a little bite.' },
  { key: 'veg', title: 'Vegetables', ids: ['courgette', 'red_pepper', 'green_pepper', 'broccoli', 'green_beans', 'asparagus', 'mushrooms', 'cauliflower', 'aubergine', 'carrots', 'butternut_squash', 'pumpkin'],
    steps: ['Cut the pieces the same size.', 'Use a hot pan or a hot oven and give them space. Crowded vegetables go soggy.', 'Season at the end, with lemon if you have it.'],
    ready: 'Browned at the edges and still a little firm in the middle.' },
];

/** The guides that help with a dish, the main food first. At most three, so it stays quick to read. */
export function guidesFor(recipe: { ingredients: { id: string; grams: number | null }[] }): Guide[] {
  return GUIDES.flatMap((g) => { const n = recipe.ingredients.filter((i) => g.ids.includes(i.id)).length; return n ? [g] : []; }).slice(0, 3);
}
