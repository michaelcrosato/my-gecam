// What pilots call the places where a small aircraft can land. The list of lines for translators (core/own-lines.ts) reads them here as well.

/** What a pilot would be told. Short: name, kind, slope, distance and direction have to fit into 60 letters of a goal line. */
export const KIND: Record<string, string> = { airfield: 'airfield', meadow: 'valley grass', lake_shore: 'lake beach', gravel_bar: 'gravel bar', ledge: 'hillside ledge', snowfield: 'high snowfield' };
/** What there is when the land has no such place in reach. */
export const INSTEAD: Record<string, string> = { lake_shore: 'old lake bed', gravel_bar: 'dry wash', ledge: 'low terrace', snowfield: 'high saddle' };
/** The same kinds, as people there would call them. */
export const LOCAL: Record<string, Record<string, string>> = { desert_basin: { meadow: 'salt flat', lake_shore: 'edge of the pan', gravel_bar: 'dry wash', ledge: 'mountain bench' }, island_coast: { meadow: 'coast pasture', lake_shore: 'sea beach', gravel_bar: 'river mouth', ledge: 'coast shelf' }, forest_hills: { meadow: 'hay field', lake_shore: 'lakeside field', gravel_bar: 'river bottom', ledge: 'ridge-top bald' }, japan_mountains: { meadow: 'plateau field', gravel_bar: 'dry river bed', ledge: 'volcano shoulder' }, alps: { meadow: 'valley meadow', gravel_bar: 'river flats', ledge: 'high alp' } };
export const NAMES: Record<string, Record<string, string[]>> = {
  alaska_valley: { airfield: ['Merrill Camp'], meadow: ['Shamrock Camp', 'Dall Creek', 'Moose Flat'], lake_shore: ['Barrier Beach', 'Chakachamna Point'], gravel_bar: ['Barrier Bar', 'Nagishlamina Bar'], ledge: ['Sourdough Ledge', 'Kestrel', 'Tin Cup'], snowfield: ['Shamrock Glacier', 'Neacola'] },
  alps: { airfield: ['Samedan'], meadow: ['Samaden', 'Plaun', 'Bever'], lake_shore: ['Isola', 'Sankt Gian'], gravel_bar: ['Punt Muragl', 'Champagna'], ledge: ['Alp Surlej', 'Alp Muottas', 'Alp Languard'], snowfield: ['Vadret', 'Diavolezza'] },
  desert_basin: { airfield: ['Furnace Creek'], meadow: ['Stovepipe', 'Borax Flat', 'Badwater'], lake_shore: ['Salt Creek'], gravel_bar: ['Furnace Wash', 'Lost Wagon'], ledge: ['Emigrant Bench', 'Echo Mine', 'Keane Wonder', 'Skidoo'] },
  forest_hills: { airfield: ['Elkins'], meadow: ['Seneca Farm', 'Harman Field', 'Judy Gap'], gravel_bar: ['North Fork', 'Dry Run'], ledge: ['Spruce Knob', 'Dolly Sods', 'Roaring Plains', 'Bear Rocks'] },
  japan_mountains: { airfield: ['Fujigawa'], meadow: ['Asagiri', 'Gotemba', 'Fujino'], lake_shore: ['Yamanaka', 'Shoji'], gravel_bar: ['Sakawa', 'Oshino'], ledge: ['Hakone Ridge', 'Hoei', 'Gogome', 'Ashigara'] },
  island_coast: { airfield: ['Lihue'], meadow: ['Hanapepe', 'Kilauea', 'Poipu'], lake_shore: ['Hanalei', 'Barking Sands'], gravel_bar: ['Wailua', 'Waimea Mouth'], ledge: ['Kokee', 'Kalalau', 'Kapahi'] },
};
/** For land without names of its own. */
export const MADE = ['Mile Nine', 'Willow Bar', 'Goat Ledge', 'Lonesome', 'Teakettle', 'Whitlock'];
/** Where the next strip lies, eighth by eighth from the north. */
export const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
