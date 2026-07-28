/**
 * Password dictionaries for the TERMLINK hack, bucketed by length.
 *
 * Every word is thematically local to the Basin — waterworks, radiology,
 * municipal paperwork — because half the pleasure of a real terminal is that
 * the junk in the memory dump reads like it belongs to the building you are
 * standing in. A password list full of DRAGON and WIZARD would break that.
 */
export const WORD_BANK = {
  4: ['DUST', 'RUST', 'VENT', 'BONE', 'SALT', 'PUMP', 'WELL', 'ACID', 'IRON', 'GATE',
      'LOCK', 'FUSE', 'SLAG', 'HAZE', 'MASK', 'TANK', 'DRIP', 'SUMP', 'COIL', 'GRIT'],
  5: ['WATER', 'DRAWS', 'RADIO', 'VALVE', 'SIREN', 'RATIO', 'BONES', 'SILOS', 'TOWER',
      'ASHES', 'DRUMS', 'CRATE', 'GLASS', 'LIGHT', 'MOTOR', 'PIPES', 'SPOOL', 'TRUCK',
      'BASIN', 'SHAFT', 'CHALK', 'BRINE'],
  6: ['COOLED', 'INTAKE', 'SIPHON', 'RATION', 'MARROW', 'GEIGER', 'SODIUM', 'BUNKER',
      'VALVES', 'DRAINS', 'SLUICE', 'WINTER', 'HOLLOW', 'SILENT', 'TUNNEL', 'DOCKET',
      'LEDGER', 'GASKET', 'BOILER', 'FILTER', 'SEALED', 'PARLOR'],
  7: ['AQUIFER', 'COOLANT', 'CISTERN', 'RATIONS', 'TURBINE', 'LANTERN', 'PASTURE',
      'FALLOUT', 'CONDUIT', 'DRAINED', 'BOILERS', 'SHELTER', 'CULVERT', 'MEASURE',
      'KETTLES', 'WELDING', 'GASKETS', 'DECAYED', 'SILICON', 'STORAGE'],
  8: ['REACTORS', 'SPILLWAY', 'SEDIMENT', 'PIPEWORK', 'DRAINAGE', 'CHLORIDE',
      'INTERRED', 'HOLDINGS', 'CANISTER', 'ISOTOPES', 'PRESSURE', 'REGISTER',
      'SANITARY', 'TAILINGS', 'WELLHEAD', 'SHUTOFFS', 'RADIOLOG', 'SETTLING'],
  9: ['RADIATION', 'RESERVOIR', 'HYDRAULIC', 'CORROSION', 'DIVERSION', 'MUNICIPAL',
      'CANISTERS', 'SEDIMENTS', 'WELLHEADS', 'SPILLWAYS', 'EVACUATED', 'CHLORINES',
      'PENSTOCKS', 'DOSIMETER', 'RECLAIMED', 'INTERMENT'],
  10: ['QUARANTINE', 'EVAPORATOR', 'CIRCULATOR', 'RESERVOIRS', 'RADIOLOGIC',
       'MAINTAINED', 'DISCHARGES', 'CONTAINERS', 'ENGINEERED', 'SUBSTATION',
       'IRRADIATED', 'PARTICULAR', 'CONDENSATE', 'DEPOSITION'],
  11: ['CONTAMINATE', 'PRECIPITATE', 'CHLORINATED', 'ENGINEERING', 'TEMPERATURE',
       'MAINTENANCE', 'CALCULATION', 'SUBSTATIONS', 'REQUISITION', 'EVAPORATION',
       'PENETRATION', 'CIRCULATION', 'RESERVATION', 'DISPOSITION'],
  12: ['CONTAMINATED', 'ADMINISTRATE', 'INSTALLATION', 'CONSTRUCTION', 'RECIRCULATOR',
       'DISTRIBUTION', 'RADIOLOGICAL', 'PARTICULATES', 'PRESSURIZING', 'HYDROSTATICS',
       'REQUISITIONS', 'INTERMENTALS'],
};

/** Junk that fills the memory dump. No letters, no digits — same as the real thing. */
export const JUNK = '!@#$%^&*-_+=.,:;?/\\|"\'`~';

export const BRACKETS = [['<', '>'], ['[', ']'], ['(', ')'], ['{', '}']];

export const DIFFICULTY = {
  none:     { label: 'UNLOCKED',        len: 0,  words: 0,  science: 0,  xp: 0 },
  novice:   { label: 'NOVICE',          len: 5,  words: 8,  science: 0,  xp: 20 },
  advanced: { label: 'ADVANCED',        len: 7,  words: 10, science: 20, xp: 35 },
  expert:   { label: 'EXPERT',          len: 9,  words: 12, science: 45, xp: 60 },
  master:   { label: 'MASTER',          len: 11, words: 14, science: 70, xp: 100 },
};
