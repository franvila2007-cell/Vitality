// Every local council area in Malta and Gozo. Pure: safe in the browser.
export type Island = 'Malta' | 'Gozo';

export const TOWNS: Record<Island, string[]> = {
  Malta: ["Attard", "Balzan", "Birgu", "Birkirkara", "Birżebbuġa", "Cospicua", "Dingli", "Fgura", "Floriana", "Għargħur", "Għaxaq", "Gudja", "Gżira", "Ħamrun", "Iklin", "Kalkara", "Kirkop", "Lija", "Luqa", "Marsa", "Marsaskala", "Marsaxlokk", "Mdina", "Mellieħa", "Mġarr", "Mosta", "Mqabba", "Msida", "Mtarfa", "Naxxar", "Paola", "Pembroke", "Pietà", "Qormi", "Qrendi", "Rabat", "Safi", "San Ġwann", "Santa Luċija", "Santa Venera", "Senglea", "Siġġiewi", "Sliema", "St Julian's", "St Paul's Bay", "Swieqi", "Ta' Xbiex", "Tarxien", "Valletta", "Xgħajra", "Żabbar", "Żebbuġ (Malta)", "Żejtun", "Żurrieq"],
  Gozo: ["Fontana", "Għajnsielem", "Għarb", "Għasri", "Kerċem", "Munxar", "Nadur", "Qala", "San Lawrenz", "Sannat", "Victoria", "Xagħra", "Xewkija", "Żebbuġ (Gozo)"],
};

export const islandOf = (town: string): Island | null => (TOWNS.Malta.includes(town) ? 'Malta' : TOWNS.Gozo.includes(town) ? 'Gozo' : null);
