// The cattle story: the Brighton Center market, the Abattoir on the river, the railroad Stock Yards,
// and the restaurant that kept the name. Dates and sizes live in the table below.
import * as THREE from 'three';
import { Kit, Herds, M, P, tint, toWorld } from './_placekit.js';

export const id = 'stockyards';
const BAHS = 'https://bahistory.org/', S = {
  hotel: { title: 'Brighton Allston Historical Society: Cattle Fair Hotel', url: BAHS + 'CattlefairHotel.html' }, center: { title: 'Brighton Allston Historical Society: Brighton Center History', url: BAHS + 'BriCenter%20History.html' },
  cattle: { title: 'Brighton Allston Historical Society: Cattle Industry', url: BAHS + 'CattleIndustry.html' }, king: { title: 'William P. Marchione: When Cattle Was King', url: BAHS + 'HistoryCattle.html' }, market: { title: 'Brighton Allston Historical Society: Market Street photos', url: BAHS + 'MarketStreet.html' },
  paper: { title: 'Brighton Independent, May 1884', url: BAHS + 'CattleyardsClosedBrightonIndependent1984.pdf' }, diss: { title: 'William P. Marchione, dissertation', url: 'https://www.bahistory.org/Brighton_Dissertation_BillMarchione.pdf' },
  bpl: { title: 'Boston Public Library: The Brighton Abattoir, Part III', url: 'https://www.bpl.org/blogs/post/inexpressibly-offensive-the-brighton-abattoir-part-iii/' }, station: { title: 'Wikipedia: Boston Landing station', url: 'https://en.wikipedia.org/wiki/Boston_Landing_station' }, rest: { title: 'Boston Restaurant Talk', url: 'https://bostonrestaurants.blogspot.com/2012/07/stockyard-in-brighton-has-closed-status.html' },
  health: { title: 'Massachusetts State Board of Health, annual report, 1872 to 1873', url: 'https://archive.org/download/annualreportofst7273mass/annualreportofst7273mass_djvu.txt' }, globe: { title: 'Boston Globe, 9 February 1910 (scan)', url: BAHS + 'StockyardsFireGlobe1910_Lo.jpg' },
};
// at: [x, z, bearing of the long side]. size: [along, height, across] in meters. c: d documented, i inferred, m imagined.
// A record can be documented while its exact size is an estimate; the research file says which.
// <places> made from data/research/stockyards.json: x, z, bearing, along, across, from, to, confidence.
// test/gallery-places.html warns in the console and prints a new block when the research changes.
export const PLACES = {
  'stock-yards': [1851, -746, 103, 320, 130, 1884, 1968, 'd'],
  'abattoir-grounds': [1349, -1046, 80, 600, 200, 1873, 1957, 'i'],
  'abattoir-rendering': [1378, -1142, 170, 61, 24, 1873, 1910, 'd'],
  'abattoir-rendering-1910': [1379, -1145, 73, 45, 37, 1910, 1957, 'i'],
  'abattoir-beef-long': [1488, -1152, 79, 115, 16, 1873, 1910, 'd'],
  'abattoir-beef-yards': [1486, -1166, 79, 115, 12, 1873, 1910, 'i'],
  'abattoir-beef-sheds': [1483, -1177, 79, 115, 11, 1873, 1910, 'i'],
  'abattoir-sheep': [1543, -1170, 79, 23, 46, 1873, 1910, 'i'],
  'abattoir-east-range-1910': [1488, -1159, 82, 145, 46, 1910, 1957, 'i'],
  'abattoir-east-end-1910': [1547, -1170, 173, 43, 28, 1910, 1957, 'i'],
  'abattoir-boiler': [1359, -1138, 170, 34, 12, 1873, 1910, 'i'],
  'abattoir-beef-u1': [1330, -1139, 174, 47, 39, 1874, 1910, 'i'],
  'abattoir-beef-u2': [1290, -1135, 173, 46, 29, 1875, 1910, 'i'],
  'abattoir-beef-u3': [1240, -1130, 169, 46, 44, 1875, 1910, 'i'],
  'abattoir-comb-a-1910': [1244, -1125, 84, 57, 47, 1910, 1957, 'i'],
  'abattoir-comb-b-1910': [1314, -1135, 86, 73, 54, 1910, 1957, 'i'],
  'abattoir-stables': [1503, -1114, 94, 44, 19, 1873, 1910, 'i'],
  'abattoir-stables-1910': [1506, -1114, 89, 53, 18, 1910, 1957, 'i'],
  'abattoir-south-shed': [1425, -1036, 168, 85, 31, 1875, 1910, 'i'],
  'abattoir-south-shed-1910': [1424, -1035, 168, 85, 36, 1910, 1957, 'i'],
  'abattoir-brick-square-1925': [1452, -1063, 84, 20, 19, 1920, 1957, 'i'],
  'abattoir-wharf': [1076, -1111, 65, 29, 8, 1873, 1957, 'i'],
  'abattoir-north-block': [1167, -1102, 62, 69, 25, 1875, 1910, 'i'],
  'abattoir-north-block-1910': [1167, -1101, 61, 70, 21, 1910, 1957, 'i'],
  'abattoir-wharf-house': [1088, -1081, 71, 32, 18, 1875, 1957, 'i'],
  'collins-packing': [1456, -1113, 66, 40, 20, 1920, 1958, 'i'],
  'sy-pens-north': [1870, -802, 100, 273, 30, 1884, 1910, 'i'],
  'sy-pens-north-1910': [1796, -826, 102, 125, 32, 1910, 1968, 'i'],
  'sy-shed-central': [1819, -771, 98, 182, 25, 1884, 1910, 'i'],
  'sy-shed-central-1910': [1819, -771, 98, 182, 25, 1910, 1920, 'i'],
  'sy-pens-south1': [1795, -738, 100, 145, 29, 1884, 1910, 'i'],
  'sy-pens-south1-1910': [1795, -738, 100, 145, 29, 1910, 1920, 'i'],
  'sy-pens-south2': [1789, -702, 100, 146, 28, 1884, 1910, 'i'],
  'sy-pens-south2-1910': [1789, -702, 100, 146, 28, 1910, 1920, 'i'],
  'sy-pens-south2-1920': [1752, -720, 101, 77, 27, 1920, 1968, 'i'],
  'sy-sheep-1': [1962, -768, 13, 50, 18, 1884, 1910, 'i'],
  'sy-sheep-2': [1991, -768, 13, 50, 18, 1884, 1910, 'i'],
  'sy-sheep-3': [2020, -768, 13, 50, 18, 1884, 1910, 'i'],
  'sy-iron-shed-1': [1886, -809, 11, 29, 6, 1910, 1968, 'i'],
  'sy-iron-shed-2': [1894, -806, 11, 29, 6, 1910, 1968, 'i'],
  'sy-iron-shed-3': [1903, -802, 12, 29, 6, 1910, 1968, 'i'],
  'sy-iron-shed-4': [1912, -798, 12, 29, 6, 1910, 1968, 'i'],
  'sy-scale-house': [1928, -755, 8, 17, 9, 1884, 1910, 'd'],
  'sy-scale-house-1910': [1928, -755, 8, 17, 9, 1910, 1968, 'm'],
  'sy-south-shed': [2077, -747, 9, 65, 25, 1884, 1910, 'i'],
  'sy-south-shed-1910': [2070, -750, 14, 54, 16, 1910, 1968, 'i'],
  'sy-loading-platform': [1818, -724, 103, 30.5, 2.4, 1945, 1968, 'd'],
  'albany-house': [1669, -656, 110, 27, 27, 1884, 1950, 'i'],
  'bna-paint-shop': [1920, -896, 100, 124, 34, 1890, 1963, 'i'],
  'brighton-depot-1885': [1604, -896, 100, 22, 12, 1885, 1960, 'd'],
  'stockyard-restaurant': [1488, -866, 91, 59, 26, 1972, null, 'd'],
};
// </places>
const FIRE = 1910, AB = 1957, SY = 1968;
export const T = {
  hotelOld: { name: 'Cattle Fair Hotel', from: 1830, to: 1852, c: 'i', at: [1062, 69, 90], size: [32, 14, 18], src: [S.hotel, S.paper], text: 'This hotel opened in 1830 beside the cattle market. Farmers and cattle buyers slept, ate and did business here. Its exact size and color are not known.' },
  hotel: { name: 'Cattle Fair Hotel', from: 1852, to: 1898, c: 'i', at: [1062, 69, 90], size: [45, 22, 32], src: [S.hotel, S.center], text: 'Architect William Washburn enlarged the hotel in 1852 to about 100 rooms. The cattle pens stood right behind it. It was torn down in the 1890s, but the exact year is not known.' },
  center: { name: 'Brighton cattle market', from: 1830, to: 1884, c: 'i', at: [1068, -34, 104], size: [80, 2, 112], src: [S.king, S.paper, S.cattle], text: 'Every week, farmers from across New England walked their cattle and sheep to these pens to sell them. The Brighton market began during the American Revolution. It left this spot in the spring of 1884.' },
  auction: { name: 'Auctioneer\'s stand', from: 1830, to: 1884, c: 'i', at: [1069, -14, 104], size: [5, 8, 5], src: [S.cattle], text: 'The auctioneer stood on this raised deck to call out prices. The shape comes from an engraving made around 1850.' },
  barn1: { name: 'Cattle barn', from: 1830, to: 1884, c: 'i', at: [1053, -131, 111], size: [35, 11, 12], src: [S.cattle], text: 'Long white barns stood along Bennett Street at the back of the market. They appear in an engraving from around 1850.' },
  barn2: { name: 'Cattle barn', from: 1830, to: 1884, c: 'i', at: [1098, -113.5, 111], size: [35, 11, 12], src: [S.cattle], text: 'Hay and animals were kept in barns like this one. Its exact place along Bennett Street is an estimate.' },
  westShed: { name: 'Open cattle shed', from: 1850, to: 1884, c: 'i', at: [1017, -28, 10], size: [72, 5, 6], src: [S.market], text: 'The 1875 atlas shows long, narrow sheds on this edge of the market. Animals could stand here out of the rain.' },
  stable: { name: 'Hotel stable', from: 1850, to: 1884, c: 'i', at: [1085, 37, 104], size: [16, 9, 12], src: [S.market], text: 'Guests arrived by horse, so the hotel needed a stable. The 1875 atlas shows a wooden building in this spot.' },
  depot1834: { name: 'First railroad depot', from: 1834, to: 1885, c: 'i', at: [1532, -946, 100], size: [14, 6, 7], src: [S.station], text: 'The railroad reached Brighton in 1834. Cattle that came by train walked from here up Market Street to the pens. How the building looked is a guess.' },
  // From here on, r names the PLACES record that gives position, plan size, dates and confidence. h is the height.
  // q turns the plan a quarter so that the model's front faces the right way. dx, dz are small shifts, all inside
  // the stated error of the research, that keep neighbors from overlapping.
  grounds: { r: 'abattoir-grounds', name: 'Brighton Abattoir', to: FIRE, at: [1370, -1105, 80], size: [330, 1, 100], src: [S.cattle, S.diss, S.bpl], text: 'In 1873 the butchers of Brighton began to move into one large complex on the river. Before that, more than forty small slaughterhouses were spread around the town.' },
  grounds2: { r: 'abattoir-grounds', name: 'Brighton Abattoir after the fire', from: FIRE, at: [1370, -1105, 80], size: [330, 1, 100], src: [S.globe, S.cattle], text: 'A large fire burned here in February 1910. Accounts differ: one newspaper said the whole Abattoir was destroyed, and a trade magazine said it was badly damaged. Maps from 1916 and 1925 show buildings in nearly the same places as before.' },
  rendering: { r: 'abattoir-rendering', h: 24, name: 'Rendering house', src: [S.cattle, S.health], text: 'This was the tallest building at the Abattoir. It was made of wood on a brick base, and its chimney was 160 feet (49 meters) high. Workers boiled fat here to make products such as tallow, which was used in soap and candles.' },
  rendering2: { r: 'abattoir-rendering-1910', h: 14, name: 'Middle brick block', src: [S.globe, S.cattle], text: 'A map from 1925 shows this brick block in the middle of the Abattoir. We do not know if it survived the fire of 1910 or was built again. Its height and windows are guesses.' },
  boiler: { r: 'abattoir-boiler', h: 9, name: 'Boiler house', src: [S.cattle, S.health], text: 'This brick house held the ten boilers that made steam for the whole complex.' },
  beefLong: { r: 'abattoir-beef-long', h: 14, name: 'Long beef house', src: [S.diss, S.bpl, S.health], text: 'Ten slaughterhouses worked side by side under this one long roof. Small towers on the roof let hot air out.' },
  beefSheds: { r: 'abattoir-beef-sheds', h: 6, name: 'Cattle sheds', src: [S.diss], text: 'Cattle waited in these low sheds beside the river.' },
  sheepHouse: { r: 'abattoir-sheep', h: 14, name: 'Sheep house', src: [S.diss], text: 'Sheep had their own building at the east end of the Abattoir.' },
  beefU1: { r: 'abattoir-beef-u1', h: 14, q: 1, name: 'Beef house', src: [S.diss, S.health], text: 'This beef house was shaped like the letter U, with a cattle yard in the middle. It was still being finished in January 1874.' },
  beefU2: { r: 'abattoir-beef-u2', h: 14, q: 1, name: 'Beef house', src: [S.diss, S.health], text: 'This is the second of the U-shaped beef houses. The open side faced the river.' },
  beefU3: { r: 'abattoir-beef-u3', h: 14, q: 1, from: 1876, name: 'Beef house', src: [S.diss], text: 'A map from 1909 shows a third U-shaped building here. The year it was built is not known.' },
  eastRange2: { r: 'abattoir-east-range-1910', h: 13, name: 'Long east range', src: [S.globe, S.cattle], text: 'After the fire of 1910, maps show a long wooden range here with two brick blocks. It stood in almost the same place as the older beef house. Its height is a guess.' },
  eastEnd2: { r: 'abattoir-east-end-1910', h: 11, name: 'East brick block', src: [S.cattle], text: 'A map from 1925 shows a brick block at the Market Street end of the Abattoir. Its windows and height are guesses.' },
  combA2: { r: 'abattoir-comb-a-1910', h: 13, name: 'West slaughterhouse block', src: [S.cattle], text: 'This wooden block kept the old U shape, with the open side facing the river. The outline comes from a map made in 1925.' },
  combB2: { r: 'abattoir-comb-b-1910', h: 13, name: 'Two U-shaped blocks', src: [S.cattle], text: 'Two wooden blocks stood here with small round tanks between them. The outline comes from a map made in 1925.' },
  stables: { r: 'abattoir-stables', h: 9, name: 'Ten stables', src: [S.cattle], text: 'Horses pulled the delivery wagons, so the Abattoir had ten stables in one row.' },
  stables2: { r: 'abattoir-stables-1910', h: 9, name: 'Stable shed', src: [S.cattle], text: 'A map from 1925 still shows a wooden stable shed in this place.' },
  southShed: { r: 'abattoir-south-shed', h: 11, q: 1, name: 'Large wooden building', src: [S.cattle], text: 'This long wooden building appears on a map from 1909. We do not know what it was used for.' },
  southShed2: { r: 'abattoir-south-shed-1910', h: 11, q: 1, name: 'Large wooden building', src: [S.cattle], text: 'This long wooden building appears on maps from before and after the fire of 1910. We do not know what it was used for.' },
  brickSquare: { r: 'abattoir-brick-square-1925', h: 8, name: 'Small brick building', src: [S.cattle], text: 'This square brick building first appears on a map from 1925. Its use is not known.' },
  northBlock: { r: 'abattoir-north-block', h: 13, name: 'West block', src: [S.cattle], text: 'Two joined buildings stood at the west end of the Abattoir, beside the railroad track. Their use is not known.' },
  northBlock2: { r: 'abattoir-north-block-1910', h: 13, name: 'West brick block', src: [S.cattle], text: 'By 1925 a map shows these two joined buildings in brick. Their height is a guess.' },
  wharf: { r: 'abattoir-wharf', h: 3, name: 'River wharf', src: [S.diss], text: 'Boats brought coal and lumber to the Abattoir. Maps from 1909 to 1925 show the wharf here, but an older drawing puts it closer to the tall chimney.' },
  wharfHouse: { r: 'abattoir-wharf-house', h: 9, name: 'Wharf building', src: [S.cattle], text: 'This wooden building stood at the head of the wharf. It appears on maps from 1909, 1916 and 1925.' },
  collins: { r: 'collins-packing', h: 20, name: 'Collins Packing Company', src: [S.cattle], text: 'This company packed meat such as ham and bacon. The building is modeled on a photo from the late 1950s. Its place on the site is a guess.' },
  yard: { r: 'stock-yards', name: 'Brighton Stock Yards', size: [320, 1, 130], src: [S.cattle, S.diss], text: 'The market moved from Brighton Center to this land beside the railroad in 1884. Trains brought the animals in, and buyers chose them in these pens. The yards closed in 1967.' },
  northComb: { r: 'sy-pens-north', h: 8, name: 'Cattle sheds', src: [S.cattle], text: 'Seen from above, these sheds look like a comb. Roofed sheds are the teeth, and open pens fill the spaces between them.' },
  northComb2: { r: 'sy-pens-north-1910', h: 8, dz: 8, name: 'Cattle sheds', src: [S.cattle, S.globe], text: 'This is the half of the north sheds that still appears on maps after the fire of February 1910. The other half was gone by 1916. The fire may be the reason, but no source says so.' },
  central: { r: 'sy-shed-central', h: 10, name: 'Main cattle shed', src: [S.cattle], text: 'This was the longest roof at the Stock Yards. Openings along the top let fresh air in.' },
  central2: { r: 'sy-shed-central-1910', h: 10, name: 'Main cattle shed', src: [S.cattle], text: 'The longest shed was still here in 1916. It was gone from the map by 1925.' },
  south1: { r: 'sy-pens-south1', h: 8, name: 'Cattle sheds and pens', src: [S.cattle], text: 'The 1909 atlas shows a row of roofed sheds here with open pens between them.' },
  south12: { r: 'sy-pens-south1-1910', h: 8, name: 'Cattle sheds and pens', src: [S.cattle], text: 'This row of sheds was still here in 1916. It was gone from the map by 1925.' },
  south2: { r: 'sy-pens-south2', h: 8, name: 'South cattle sheds', src: [S.cattle], text: 'This was the last row of sheds before the open land near North Beacon Street.' },
  south22: { r: 'sy-pens-south2-1910', h: 8, name: 'South cattle sheds', src: [S.cattle], text: 'This row of sheds still had its full length in 1916.' },
  south23: { r: 'sy-pens-south2-1920', h: 8, name: 'South cattle sheds', src: [S.cattle], text: 'By 1925 only the western end of this row was left. The map does not tell us why.' },
  iron1: { r: 'sy-iron-shed-1', h: 5, name: 'Iron shed', src: [S.cattle], text: 'Four narrow iron sheds stood here by 1916, where older cattle sheds had been. Their use is not known.' },
  iron2: { r: 'sy-iron-shed-2', h: 5, name: 'Iron shed', src: [S.cattle], text: 'This is one of four narrow iron sheds that appear on maps from 1916 and 1925.' },
  iron3: { r: 'sy-iron-shed-3', h: 5, name: 'Iron shed', src: [S.cattle], text: 'This is one of four narrow iron sheds that appear on maps from 1916 and 1925.' },
  iron4: { r: 'sy-iron-shed-4', h: 5, name: 'Iron shed', src: [S.cattle], text: 'This is one of four narrow iron sheds that appear on maps from 1916 and 1925.' },
  eastShed: { r: 'sy-south-shed', h: 8, q: 0, name: 'East shed', src: [S.cattle], text: 'A large wooden shed stood at the far east end of the yards. The 1909 atlas does not say what it was for.' },
  eastShed2: { r: 'sy-south-shed-1910', h: 8, name: 'East shed', src: [S.cattle], text: 'A large wooden shed still stood at the far east end of the yards in 1925.' },
  openPens: { name: 'Open pens', from: 1884, to: SY, c: 'i', at: [1915, -706, 103], size: [104, 2, 62], src: [S.cattle], text: 'These pens had wooden fences about five feet high and no roof. An 1884 insurance map describes them.' },
  midPens: { name: 'Open pens', from: 1920, to: SY, c: 'm', at: [1832, -723, 101], size: [52, 2, 62], cols: [-26, -13, 0, 13, 26], src: [S.cattle], text: 'The large sheds here were gone by 1925. Cattle were still sold at the yards, so we imagine open pens in this space.' },
  sheep1: { r: 'sy-sheep-1', h: 11, dz: 20, name: 'Sheep house', src: [S.cattle], text: 'Three sheep houses stood at the east end of the yards on the 1884 insurance map.' },
  sheep2: { r: 'sy-sheep-2', h: 11, dz: 20, name: 'Sheep house', src: [S.cattle], text: 'An old photo shows sheep walking down a wide wooden ramp from an upper floor, like the one here.' },
  sheep3: { r: 'sy-sheep-3', h: 11, dz: 20, name: 'Sheep house', src: [S.cattle], text: 'This is the last of the three sheep houses. By 1916 all three were gone from the map, and we do not know why.' },
  scale: { r: 'sy-scale-house', h: 7, q: 1, name: 'Scale house', src: [S.cattle], text: 'Animals were weighed here at the yards. The 1884 insurance map and the 1909 atlas both show a scale house.' },
  scale2: { r: 'sy-scale-house-1910', h: 7, q: 1, dz: -9, name: 'Scale house', src: [S.cattle], text: 'The yards still needed a place to weigh animals in later years. This position is imagined.' },
  platform: { r: 'sy-loading-platform', h: 2, dx: -20, dz: -38.5, name: 'Truck loading platform', src: [S.cattle], text: 'By the 1950s, farmers brought cows in trucks. Workers weighed 150 to 300 cows a day here in 1954.' },
  albany: { r: 'albany-house', h: 16, name: 'Albany House', src: [S.cattle], text: 'This brick hotel stood at the gate of the Stock Yards. Guests could stay the night close to the market.' },
  paint: { r: 'bna-paint-shop', h: 15, name: 'Railroad paint shop', src: [S.market], text: 'The Boston and Albany Railroad painted and repaired train cars here. The shop was removed when the Massachusetts Turnpike was built.' },
  depot: { r: 'brighton-depot-1885', h: 8, name: 'Brighton station', src: [S.station], text: 'This small station opened in 1885. It came from the office of the famous architect H. H. Richardson. It was torn down in 1959 to make room for the Turnpike.' },
  cars: { name: 'Stock cars', from: 1884, to: SY, c: 'i', at: [1837, -846, 103], size: [150, 5, 8], src: [S.cattle], text: 'Cattle traveled in wooden train cars with open slats, so that air could move through. They walked down ramps straight into the pens.' },
  drive: { name: 'The cattle drive', from: 1884, to: 1942, c: 'i', src: [S.cattle], text: 'Drovers walked herds of up to 120 cattle from the Stock Yards, over the Market Street Bridge, to the Abattoir. Teenagers with canes helped at the back. One man who grew up here remembered that the last drive was around 1941.' },
  restaurant: { r: 'stockyard-restaurant', h: 8, name: 'The Stockyard restaurant', src: [S.rest], text: 'This steakhouse opened around 1972 and kept the name of the old cattle yards. The outside of this model is a guess.' },
};
for (const k in T) { const t = T[k]; t.id = 'sy-' + k; t.title = t.name; if (!t.r) continue; const [x, z, b, w, d, from, to, c] = PLACES[t.r]; t.at ??= [x + (t.dx || 0), z + (t.dz || 0), t.q ? (b > 90 ? b - 90 : b + 90) : b]; t.size ??= t.q ? [d, t.h, w] : [w, t.h, d]; if (t.from === undefined) t.from = from; if (t.to === undefined) t.to = to; t.c = c; }

// Cattle walked these streets. Dates: to the Center until 1884, to the Abattoir from 1873 to about 1941.
const MARKET = [[1535, -876], [1524, -853], [1513, -828], [1497, -792], [1472, -738], [1448, -686], [1417, -620], [1390, -562], [1347, -468], [1301, -366], [1263, -284], [1233, -220], [1190, -127], [1169, -81], [1145, -30], [1122, 11], [1106, 38]];
const DRIVES = [
  { from: 1834, to: 1873, pts: [[1558, -928], [1544, -896], ...MARKET, [1086, 27], [1072, 12], [1071, -30]], n: 46, men: 6, width: 5 },
  { from: 1873, to: 1884, pts: [[1071, -30], [1072, 12], [1086, 27], ...MARKET.slice().reverse(), [1544, -896], [1563, -938], [1580, -975], [1590, -1010], [1564, -1062], [1552, -1112], [1532, -1131], [1478, -1129]], n: 46, men: 6, width: 5 },
  { from: 1884, to: 1942, pts: [[1902, -752], [1800, -775], [1712, -795], [1640, -803], [1563, -818], [1516, -829], [1530, -866], [1544, -896], [1563, -938], [1580, -975], [1590, -1010], [1564, -1062], [1552, -1112], [1532, -1131], [1478, -1129]], n: 72, men: 4, width: 5 },
];
export const footprints = [
  { poly: [1006, 56, 1041, -146, 1112, -121, 1104, -62, 1112, -40, 1094, 52, 1088, 90, 1034, 90, 1034, 56], from: 1830, to: 1884 }, { poly: [1034, 48, 1090, 48, 1090, 90, 1034, 90], from: 1884, to: 1898 },
  { poly: [1055, -1062, 1080, -1130, 1220, -1152, 1390, -1180, 1500, -1204, 1580, -1200, 1590, -1060, 1500, -1040, 1450, -985, 1395, -985, 1380, -1060, 1220, -1066], from: 1873, to: AB },
  { poly: [1682, -862, 2020, -790, 2095, -790, 2092, -706, 1960, -664, 1712, -684, 1690, -760], from: 1884, to: SY }, { poly: [1652, -672, 1694, -672, 1694, -634, 1652, -634], from: 1884, to: 1950 },
  { poly: [1855, -925, 1985, -905, 1982, -868, 1850, -888], from: 1890, to: 1963 }, { poly: [1588, -906, 1620, -906, 1620, -882, 1588, -882], from: 1885, to: 1960 }, { poly: [1522, -954, 1542, -954, 1542, -938, 1522, -938], from: 1834, to: 1885 },
  { poly: [1456, -886, 1524, -886, 1524, -842, 1456, -846], from: null, to: null },
];

// Called before the world loads. The map data gives several modern streets dates that are too early for this ground:
// they would run through standing sheds and pens. They wait here until the yards or the Abattoir are gone (the
// Abattoir was cleared in 1956 and 1957 for Soldiers Field Road). A later date in the data wins. Guest Street in
// 1950 stays: a court case about 1954 puts the loading platform on it. Map trees and street furniture stay out of
// the working yards too.
const LATER = { 727: SY, 3369: SY, 350: SY, 5002: SY, 4610: SY, 370: AB, 898: AB, 938: AB, 1751: AB, 6080: AB };
const WORK = footprints.filter((f) => f.from && f.poly.length > 8);
export function prepare(G) {
  const W = G.world; for (const f of footprints) W.exclude(f.poly, f.from, f.to); for (const f of WORK) G.dressed.push({ poly: f.poly, owns: ['furniture', 'lamps', 'poles'], from: f.from, to: f.to });
  const R = W.roadsys, load = R.load; R.load = async function (base) { const out = await load.call(this, base); for (const q of this.roads) { const y = LATER[q.id]; if (y && (q.from ?? 0) < y) { q.from = y; q.life[0] = y; } } return out; };
  const off = W.offRails; W.offRails = function (x, z, a, b) { let L = off.call(this, x, z, a, b); for (const f of WORK) if (within(f.poly, x, z)) L = L.flatMap(([c, d]) => (f.to <= c || f.from >= d ? [[c, d]] : [...(f.from > c ? [[c, f.from]] : []), ...(f.to < d ? [[f.to, d]] : [])])); return L; };
}
function within(q, x, z) { let c = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if ((q[i + 1] > z) !== (q[j + 1] > z) && x < (q[j] - q[i]) * (z - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) c = !c; return c; }

// ---------------------------------------------------------------- parts
const wallOn = (k, side, w, d, fn) => k.on(...(side === 's' ? [0, 0, d / 2, 0] : side === 'n' ? [0, 0, -d / 2, Math.PI] : side === 'e' ? [w / 2, 0, 0, Math.PI / 2] : [-w / 2, 0, 0, -Math.PI / 2]), fn);
const spread = (n, w) => Array.from({ length: n }, (_, i) => (i + 0.5) / n * w - w / 2), rotX = (x, y, z) => new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z), SQ = { a0: Math.PI / 4, a1: Math.PI * 2.25, top: false };
function cupola(k, x, y, z, s = 1.4, h = 1.8, spire = 0.9) { k.box(M.whitePaint, x - s / 2, x + s / 2, y, y + h, z - s / 2, z + s / 2); k.fine(() => { for (const r of [0, 1, 2, 3]) k.on(x, y, z, r * Math.PI / 2, () => k.box(tint(M.black, 0x4a4b47, { p: P.HRIB, g: [1, 0.12] }), -s * 0.32, s * 0.32, h * 0.3, h * 0.9, s / 2, s / 2 + 0.04)); }); k.cyl(M.slate, x, y + h, y + h + spire, z, s * 0.95, 0.03, 4, SQ); }
function vane(k, x, y, z) { k.beam(M.iron, [x, y, z], [x, y + 1.8, z], 0.06); k.fine(() => { k.beam(M.iron, [x - 0.7, y + 1.3, z], [x + 0.7, y + 1.3, z], 0.04, 0.05); k.box(M.iron, x + 0.35, x + 0.8, y + 1.15, y + 1.5, z - 0.01, z + 0.01, { no: '' }); }); }
function chimney(k, x, y0, y1, z, w, m = M.brick) { k.on(x, y0, z, 0, () => { const h = y1 - y0, a = w / 2, b = w * 0.39; for (const r of [0, 1, 2, 3]) k.on(0, 0, 0, r * Math.PI / 2, () => k.quad(m, [-a, 0, a], [a, 0, a], [b, h, b], [-b, h, b])); k.box(m, -b * 1.25, b * 1.25, h * 0.93, h * 0.955, -b * 1.25, b * 1.25, { no: '' }); k.box(m, -b * 1.15, b * 1.15, h, h + 0.5, -b * 1.15, b * 1.15); k.box(M.hole, -b * 0.7, b * 0.7, h + 0.45, h + 0.52, -b * 0.7, b * 0.7); }); }
// a boarded barn with doors, small windows and, if asked, hooded hay doors in the roof
function barn(k, w, d, h, o = {}) {
  const m = o.wall || M.greyBoard, r = o.roof || M.shingle, rise = o.rise ?? d * 0.32, t = o.trim || M.whitePaint; k.box(m, -w / 2, w / 2, 0, h, -d / 2, d / 2, { no: 'bt' }); k.box(M.foundation, -w / 2 - 0.05, w / 2 + 0.05, -4, 0.25, -d / 2 - 0.05, d / 2 + 0.05);
  k.gable(r, -w / 2, w / 2, -d / 2, d / 2, h, rise, 0.45, 'x', { ...m, trim: t }); const nD = o.doors ?? Math.max(1, Math.round(w / 14));
  for (const s of o.sides || ['s', 'n']) wallOn(k, s, w, d, () => { const xs = spread(nD, w); for (const x of xs) { k.quad(M.hole, [x - 1.5, 0, 0.02], [x + 1.5, 0, 0.02], [x + 1.5, 2.9, 0.02], [x - 1.5, 2.9, 0.02]); k.box(tint(m, o.door || 0x7b6a55, { p: P.BOARD }), x - 3.1, x - 1.4, 0.05, 3, 0.03, 0.11, { no: 'nb' }); k.fine(() => { k.box(M.iron, x - 3.2, x + 1.7, 3.02, 3.1, 0.02, 0.14); k.beam(t, [x - 3.05, 0.15, 0.13], [x - 1.45, 2.9, 0.13], 0.02, 0.14); k.box(t, x + 1.5, x + 1.66, 0, 3, 0, 0.06); }); }
    const nw = o.win ?? Math.round(w / 4.5); if (nw) for (const x of spread(nw, w)) if (!xs.some((q) => x > q - 3.9 && x < q + 2.3) || h > 5) k.window(x, h > 5 ? h - 1.5 : 1.7, 0.75, 0.8, { panes: [2, 2], trim: t, case: 0.09 }); });
  for (const s of ['e', 'w']) wallOn(k, s, w, d, () => { k.quad(M.hole, [-1.5, 0, 0.02], [1.5, 0, 0.02], [1.5, 3, 0.02], [-1.5, 3, 0.02]); k.box(tint(m, 0x7b6a55, { p: P.BOARD }), 1.45, 3, 0.05, 3.05, 0.03, 0.1, { no: 'nb' }); k.box(tint(m, 0x6f5f4c, { p: P.BOARD }), -0.8, 0.8, h - 0.3, h + 1.2, 0.01, 0.07, { no: 'n' }); k.fine(() => k.box(M.darkWood, -0.1, 0.1, h + 1.4, h + 1.6, 0, 1.1)); });
  if (o.dormers) for (const s of o.dormerSides || [1]) for (const x of spread(o.dormers, w - 4)) k.on(x, h, s * d / 2, s > 0 ? 0 : Math.PI, () => { k.box(m, -0.95, 0.95, -0.7, 1.9, -2.6, 0.12, { no: 'bn' }); k.gable(r, -0.95, 0.95, -4, 0.9, 1.9, 0.95, 0.2, 'z', m); k.box(tint(m, 0x5f5142, { p: P.BOARD }), -0.6, 0.6, -0.1, 1.6, 0.12, 0.17, { no: 'n' }); k.fine(() => k.box(M.darkWood, -0.07, 0.07, 2.1, 2.25, 0, 1.3)); });
  if (o.cup) for (const x of spread(o.cup, w)) cupola(k, x, h + rise - 0.35, 0); if (o.vent) { k.box(m, -w * 0.46, w * 0.46, h + rise - 0.5, h + rise + 0.45, -0.7, 0.7); k.gable(r, -w * 0.46, w * 0.46, -0.7, 0.7, h + rise + 0.45, 0.4, 0.25, 'x', m); }
}
// a roof on posts, half boarded, open to a pen on its long sides. ridge along x
function openShed(k, w, d, h, o = {}) {
  const m = o.wall || M.greyBoard, rise = o.rise ?? d * 0.22; k.gable(o.roof || M.tar, -w / 2, w / 2, -d / 2, d / 2, h, rise, 0.5, 'x', m); const n = Math.max(2, Math.round(w / 4)); k.quad(M.hole, [-w / 2, h - 0.02, -d / 2], [w / 2, h - 0.02, -d / 2], [w / 2, h - 0.02, d / 2], [-w / 2, h - 0.02, d / 2]);
  for (const s of [-1, 1]) { for (let i = 0; i <= n; i++) k.box(M.darkWood, i / n * w - w / 2 - 0.1, i / n * w - w / 2 + 0.1, -1.5, h, s * d / 2 - 0.1, s * d / 2 + 0.1, { no: 'bt' }); if ((o.closed || []).includes(s)) k.box(m, -w / 2, w / 2, -1.5, h, s * d / 2 - 0.05, s * d / 2 + 0.05); else { k.box(m, -w / 2, w / 2, h - 0.7, h, s * d / 2 - 0.04, s * d / 2 + 0.04, { no: '' }); for (const y of [0.35, 0.8, 1.25]) k.box(M.wood, -w / 2, w / 2, y - 0.07, y + 0.07, s * d / 2 + 0.05, s * d / 2 + 0.1, { no: 'ew' }); } }
  for (const s of [-1, 1]) if (o.ends !== false) k.box(m, s * w / 2 - 0.05, s * w / 2 + 0.05, -1.5, h, -d / 2, d / 2); if (o.trough) k.fine(() => { k.box(M.wood, -w / 2 + 0.5, w / 2 - 0.5, 0.2, 0.65, -0.35, 0.35); k.box(M.hay, -w / 2 + 0.6, w / 2 - 0.6, 0.6, 0.78, -0.28, 0.28); });
}
function troughs(k, list) { k.fine(() => k.world(() => { for (const [x, z, a] of list) k.on(x, k.gy(x, z), z, a, () => k.box(M.wood, -1.3, 1.3, 0.1, 0.55, -0.35, 0.35, { top: tint(M.black, 0x35403f, { r: 0.1 }) })); })); }
function haystack(k, x, z, s = 1) { k.world(() => k.blob(M.hay, x, k.gy(x, z) + 0.5 * s, z, 2.1 * s, 1.7 * s, 1.9 * s, 10, 5)); }
function horse(k, x, z, h, c = 0x4a3020) { const m = tint(M.whitePaint, c, { r: 0.7 }), y = k.gy(x, z); k.world(() => k.on(x, y, z, h, () => { k.blob(m, 0, 1.12, 0, 0.92, 0.38, 0.32, 9, 6); k.beam(m, [0.62, 1.2, 0], [1.12, 1.85, 0], 0.24, 0.36); k.beam(m, [1.02, 1.9, 0], [1.55, 1.6, 0], 0.18, 0.22); k.fine(() => { k.beam(M.black, [0.6, 1.5, 0], [1.05, 2.0, 0], 0.05, 0.2); k.beam(M.black, [-0.9, 1.25, 0], [-1.05, 0.55, 0], 0.1, 0.12); for (const s of [-1, 1]) k.box(m, 1.02, 1.08, 1.98, 2.12, s * 0.07 - 0.025, s * 0.07 + 0.025); }); for (const [a, b] of [[0.55, 0.16], [0.55, -0.16], [-0.6, 0.17], [-0.6, -0.17]]) k.cyl(m, a, 0, 1.0, b, 0.055, 0.11, 6, { top: false }); })); }
function wheel(k, x, y, z, r, n = 12) { for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, b = (i + 1) / 16 * 6.283; k.beam(M.darkWood, [x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(b) * r, y + Math.sin(b) * r, z], 0.06, 0.07, false); } k.fine(() => { for (let i = 0; i < n; i++) { const a = i / n * 6.283; k.beam(M.darkWood, [x, y, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], 0.03, 0.04, false); } k.beam(M.iron, [x, y, z - 0.1], [x, y, z + 0.1], 0.14); }); }
function wagon(k, x, z, h, o = {}) { const y = k.gy(x, z), b = o.buggy; k.world(() => k.on(x, y, z, h, () => { const c = tint(M.wood, o.c || 0x3f4f3a, { p: P.BOARD }); if (b) { k.box(c, -0.7, 0.6, 0.75, 1.0, -0.45, 0.45, { no: '' }); k.box(M.black, -0.5, 0.05, 1.0, 1.25, -0.42, 0.42); k.box(M.black, -0.6, -0.5, 1.0, 1.75, -0.42, 0.42); } else { k.box(c, -1.9, 1.5, 0.85, 1.05, -0.8, 0.8, { no: '' }); for (const s of [-1, 1]) k.box(c, -1.9, 1.5, 1.05, 1.6, s * 0.8 - 0.04, s * 0.8 + 0.04, { no: '' }); k.box(c, -1.94, -1.86, 1.05, 1.6, -0.8, 0.8, { no: '' }); k.box(c, 1.1, 1.5, 1.6, 1.75, -0.7, 0.7, { no: '' }); if (o.load) k.box(M.hay, -1.8, 1, 1.05, 2.2, -0.75, 0.75); } const r = b ? 0.6 : 0.62, a = b ? 0.5 : 1.05; for (const s of [-1, 1]) { wheel(k, a, r * 0.9, s * (b ? 0.6 : 0.95), r * 0.9); wheel(k, -a, r, s * (b ? 0.6 : 0.95), r); k.beam(M.darkWood, [a, 0.7, s * 0.4], [a + 2.6, 1.05, s * 0.4], 0.06); } })); const q = b ? 2.3 : 2.9; horse(k, x + Math.cos(h) * q, z - Math.sin(h) * q, h, o.horse); }
function stockCar(k, x, z, h) {
  const c = tint(M.wood, 0x64483c, { p: P.DECK }), y = k.gy(x, z) + 0.3, L = 5.6, W = 1.4; k.world(() => k.on(x, y, z, h, () => { k.box(M.iron, -L, L, 0.75, 1.0, -0.35, 0.35, { no: '' }); k.box(c, -L, L, 1.0, 1.15, -W, W, { no: '' }); k.box(M.hole, -L + 0.1, L - 0.1, 1.15, 3.2, -W + 0.16, W - 0.16, { no: 'bt' });
    for (const s of [-1, 1]) { for (let i = 0; i < 8; i++) k.box(c, -L, L, 1.2 + i * 0.265, 1.36 + i * 0.265, s * W - 0.04, s * W + 0.04, { no: 'ew' }); k.box(c, -L, L, 3.25, 3.5, s * W - 0.05, s * W + 0.05, { no: '' }); for (let i = 0; i <= 8; i++) k.box(c, -L + i * L / 4 - 0.06, -L + i * L / 4 + 0.06, 1.1, 3.4, s * (W + 0.05) - 0.05, s * (W + 0.05) + 0.05); k.fine(() => { for (const q of [-4.2, -1.4, 1.4, 4.2]) k.beam(c, [q - 1.3, 1.2, s * (W + 0.08)], [q + 1.3, 3.3, s * (W + 0.08)], 0.04, 0.12); k.box(tint(c, 0x755446), -0.9, 0.9, 1.15, 3.3, s * (W + 0.1) - 0.03, s * (W + 0.1) + 0.03, { no: '' }); }); for (let i = 0; i < 7; i++) k.box(c, s * L - 0.04, s * L + 0.04, 1.2 + i * 0.3, 1.4 + i * 0.3, -W, W, { no: '' }); }
    k.gable(M.tar, -L, L, -W, W, 3.5, 0.42, 0.12, 'x', c); k.fine(() => k.box(M.wood, -L, L, 4.0, 4.06, -0.25, 0.25, { no: '' })); for (const t of [-3.9, 3.9]) { k.box(M.iron, t - 1.0, t + 1.0, 0.45, 0.7, -0.75, 0.75); for (const a of [-0.75, 0.75]) for (const s of [-1, 1]) k.mtx(rotX(t + a, 0.42, s * 0.72), () => k.cyl(M.iron, 0, -0.06, 0.06, 0, 0.42, 0.42, 12)); } }));
}

// ---------------------------------------------------------------- Brighton Center
function hotelOld(k) {
  const m = M.whiteClap, w = 32, d = 18, sh = tint(M.whitePaint, 0x2f4a35, { p: P.HRIB, g: [1, 0.07] }); k.box(M.foundation, -16.1, 16.1, -3, 0.5, -9.1, 9.1); k.box(m, -16, 16, 0.5, 9.8, -9, 9, { no: 'bt' }); k.hip(M.shingle, -16, 16, -9, 9, 9.8, 3.6, 0.6);
  for (const s of ['s', 'n', 'e', 'w']) { const L = s === 's' || s === 'n' ? w : d, n = L === w ? 9 : 5; wallOn(k, s, w, d, () => { for (let f = 0; f < 3; f++) for (const x of spread(n, L - 1.5)) if (!(f === 0 && s === 's' && Math.abs(x) < 1)) k.window(x, 1.3 + f * 3.05, 0.95, 1.65 - f * 0.12, { panes: [3, 4], shut: sh }); if (s === 's') k.on(0, 0.5, 0, 0, () => k.door(0, 1.3, 2.4)); }); }
  for (const x of [-11, -3, 5, 12]) chimney(k, x, 10.5, 14.4, x < 0 ? -2 : 2, 1.1);
  k.box(M.wood, -14, 14, 0.2, 0.5, 9, 12); k.box(M.whitePaint, -14.2, 14.2, 3.4, 3.75, 9, 12.2, { no: '' }); for (const x of spread(9, 29)) k.cyl(M.whitePaint, x, 0.5, 3.4, 11.8, 0.16, 0.13, 10, { top: false }); k.fine(() => k.box(M.wood, -1.5, 1.5, -0.3, 0.2, 12, 12.7)); k.on(0, 0, 9, 0, () => k.text('CATTLE FAIR HOTEL', 0, 3.8, 0.42, 0x2a2a28, 0.12));
}
function hotel(k) {
  const m = tint(M.creamClap, 0xdcd3bd, { p: P.PANEL, g: [1.1, 0.42] }), sh = tint(M.whitePaint, 0x37423a, { p: P.HRIB, g: [1, 0.07] }), H = 15.2, t = tint(M.whitePaint, 0xe6dfcd);
  // a wide back block with four floors and a front block with three taller ones, as in the old photo
  const blocks = [[-22.5, 22.5, -16, 9], [-15, 15, 9, 14]]; for (const [a, b, c, d] of blocks) { k.box(M.foundation, a - 0.1, b + 0.1, -3, 0.7, c - 0.1, d + 0.1); k.box(m, a, b, 0.7, H, c, d, { no: 'bt' }); k.box(M.tar, a, b, H, H + 0.6, c, d); }
  for (const [a, b, c, d] of blocks) { k.box(t, a - 0.9, b + 0.9, H + 0.1, H + 0.55, c - 0.9, d + 0.9, { no: '' }); k.box(t, a - 0.15, b + 0.15, H - 0.75, H + 0.1, c - 0.15, d + 0.15, { no: 'bt' }); k.fine(() => { for (let x = a; x <= b + 0.01; x += 1.25) for (const z of [c - 0.5, d + 0.5]) k.box(t, x - 0.1, x + 0.1, H - 0.55, H + 0.1, z - 0.38, z + 0.38); for (let z = c; z <= d + 0.01; z += 1.25) for (const x of [a - 0.5, b + 0.5]) k.box(t, x - 0.38, x + 0.38, H - 0.55, H + 0.1, z - 0.1, z + 0.1); }); }
  const row = (n, L, front) => { const Y = front ? [1.7, 6.0, 10.8] : [1.7, 5.5, 9.2, 12.4], Q = front ? [2.4, 2.9, 2.5] : [2.1, 2.05, 1.8, 1.25]; Y.forEach((y, f) => { for (const x of spread(n, L)) { if (front === 2 && f < 2 && Math.abs(x) < 7.5) continue; k.window(x, y, 1.05, Q[f], { panes: [2, 4], shut: f < 3 ? sh : null, trim: t }); } }); };
  k.on(0, 0, 14, 0, () => row(8, 29, 2)); k.on(0, 0, -16, Math.PI, () => row(12, 44)); for (const s of [-1, 1]) { k.on(s * 22.5, 0, -3.5, s * Math.PI / 2, () => row(7, 24)); k.on(s * 15, 0, 11.5, s * Math.PI / 2, () => row(1, 5, 1)); k.on(s * 18.75, 0, 9, 0, () => row(2, 7)); }
  const y1 = 8.4; k.box(t, -7.6, 7.6, y1, y1 + 1.1, 14, 18.6, { no: '' }); k.box(t, -8.1, 8.1, y1 + 1.1, y1 + 1.4, 13.6, 19.1, { no: '' }); k.box(M.stoneTrim, -7.8, 7.8, -0.5, 0.55, 14, 18.8); for (const x of [-7.1, -2.4, 2.4, 7.1]) k.cyl(t, x, 0.5, 6.2, 18, 0.52, 0.46, 12, { top: false }); for (const s of [-1, 1]) k.cyl(t, s * 7.1, 0.5, 6.2, 14.5, 0.5, 0.46, 10, { top: false });
  const arches = (x0, w, z, ry) => k.on(x0, 0, z, ry, () => { const r = w / 2 - 0.5, pts = [], uv = [], idx = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12, c = Math.cos(a); pts.push([c * r, 6.0 + Math.sin(a) * r, 0], [c * w / 2, y1, 0]); uv.push(i, 0, i, 1); if (i) { const q = i * 2; idx.push(q - 2, q - 1, q, q, q - 1, q + 1); } } for (const zz of [0.42, -0.42]) k.put(t, pts.map((p) => [p[0], p[1], zz]), uv, idx); for (const s of [-1, 1]) k.box(t, Math.min(s * r, s * w / 2), Math.max(s * r, s * w / 2), 5.9, y1, -0.42, 0.42, { no: 't' }); });
  for (const x of [-4.75, 0, 4.75]) arches(x, 4.75, 18, 0); for (const s of [-1, 1]) arches(s * 7.1, 3.6, 16.2, Math.PI / 2);
  k.fine(() => { for (const x of spread(20, 15.6)) k.box(t, x - 0.07, x + 0.07, y1 + 1.4, y1 + 2.1, 18.7, 18.84); k.box(t, -7.8, 7.8, y1 + 2.1, y1 + 2.22, 18.62, 18.92, { no: '' }); for (let i = 0; i < 3; i++) k.box(M.stoneTrim, -3, 3, -0.6, 0.35 - i * 0.18, 18.8 + i * 0.35, 19.15 + i * 0.35); }); k.on(0, 0.7, 14, 0, () => { k.door(0, 2.2, 3); k.window(-3.4, 0.6, 1.1, 2.4, { trim: t }); k.window(3.4, 0.6, 1.1, 2.4, { trim: t }); });
  for (const s of [-1, 1]) { const a = s > 0 ? 22.5 : -26, b = s > 0 ? 26 : -22.5, c = s > 0 ? 15 : -22.5, e = s > 0 ? 22.5 : -15; k.box(M.wood, a, b, 0.2, 0.55, -14, 12); k.box(M.tarGrey, a - 0.2, b + 0.2, 3.9, 4.15, -14.2, 12.4, { no: '' }); k.box(M.wood, c, e, 0.2, 0.55, 9, 12); k.box(M.tarGrey, c, e, 3.9, 4.15, 9, 12.4, { no: '' }); for (let z = -13.6; z < 12; z += 3.6) k.cyl(t, s * 25.7, 0.5, 3.9, z, 0.17, 0.14, 8, { top: false }); for (const x of [16.5, 20.5, 25.7]) k.cyl(t, s * x, 0.5, 3.9, 11.8, 0.17, 0.14, 8, { top: false }); }
  for (const [x, z] of [[-18, -12], [-18, 3], [-6, -13], [6, -13], [18, -12], [18, 3], [-9, 4]]) chimney(k, x, H, H + 2.6, z, 1.2);
  k.box(t, -3.4, 3.4, H + 0.3, H + 1.6, 3.6, 10.4); k.cyl(m, 0, H + 1.6, H + 5.2, 7, 2.6, 2.6, 8, { top: false }); k.cyl(t, 0, H + 5.2, H + 5.6, 7, 3.4, 3.4, 8, { bottom: true }); k.cyl(M.slate, 0, H + 5.6, H + 7, 7, 3.1, 0.1, 8, { top: false }); for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 6.283; k.on(Math.cos(a) * 2.42, H + 1.6, 7 + Math.sin(a) * 2.42, Math.PI / 2 - a, () => k.window(0, 0.9, 1.0, 1.9, { trim: t, case: 0.12 })); } vane(k, 0, H + 7, 7);
  k.on(0, 0, 18.6, 0, () => k.text('CATTLE FAIR HOTEL', 0, y1 + 0.3, 0.55, 0x34322c, 0.03));
}
const pensX = [[-40, -25], [-20, -4], [4, 17]], pensZ = [-68, -54, -40, -26, -12, 2, 16, 30, 42];
function center(k, def) {
  const at = def.at, Q = (x, z) => toWorld(at, x, z); k.drape(M.dirt, [[1008, 55], [1040, -139], [1113, -115], [1104, -60], [1116, -42], [1094, 46], [1090, 56]], 0.06, 5);
  for (const [a, b] of pensX) { pensZ.forEach((z, i) => k.fence([Q(a, z), Q(b, z)], i === 0 || i === pensZ.length - 1 ? { picket: true, h: 1.45 } : { rails: 3, h: 1.35 })); for (const x of [a, b]) for (let i = 0; i + 1 < pensZ.length; i++) { const z0 = pensZ[i], z1 = pensZ[i + 1]; k.fence([Q(x, z0), Q(x, z1 - 3)], { picket: true, h: 1.4 }); k.fence([Q(x, z1 - 3), Q(x + (x === a ? -1.6 : 1.6), z1 - 0.6)], { rails: 4, h: 1.3, post: 2 }); } }
  for (const [x, z] of [[-22.5, -45], [-22.5, -5], [-22.5, 30], [-3, 45], [3, 45], [18.5, -20], [18.5, 25]]) { const q = Q(x, z); k.tree(q[0], q[1], 5.5 + (x + z & 3), { n: 3 }); } troughs(k, [[-32, -47], [-12, -20], [10, 8], [-32, 22], [-12, 36], [10, -60]].map(([x, z], i) => [...Q(x, z), i]));
  const w = Q(8, 49); wagon(k, w[0] - 9, w[1] - 2, 2.6, { buggy: true, horse: 0x6a4a30 }); wagon(k, 1102, 62, 2.1, { buggy: true, horse: 0x8a8378 }); wagon(k, 1024, 42, 0.4, { load: true, horse: 0x3a2418 });
  k.fence([[1034, 91.5], [1052, 92]], { picket: true, h: 1.1 }); k.fence([[1072, 92], [1090, 92.5]], { picket: true, h: 1.1 }); k.tree(1040, 89.5, 13, { n: 6 }); k.tree(1086, 89.5, 11, { n: 5 });
}
function auction(k) {
  const t = M.whitePaint; for (const [x, z] of [[-1.9, -1.9], [1.9, -1.9], [1.9, 1.9], [-1.9, 1.9]]) k.box(t, x - 0.12, x + 0.12, -0.5, 5.1, z - 0.12, z + 0.12); k.box(M.wood, -2.3, 2.3, 1.7, 1.95, -2.3, 2.3, { no: '' }); for (const r of [0, 1, 2, 3]) k.on(0, 1.95, 0, r * Math.PI / 2, () => { k.box(t, -2.2, 2.2, 0.9, 1.0, 2.15, 2.27, { no: '' }); k.fine(() => { for (const x of spread(14, 4.4)) k.box(t, x - 0.03, x + 0.03, 0, 0.9, 2.18, 2.24); }); });
  const dk = tint(M.slate, 0x43474a); k.cyl(dk, 0, 5.0, 5.7, 0, 4.0, 2.2, 4, SQ); k.cyl(dk, 0, 5.7, 7.2, 0, 2.2, 0.5, 4, SQ); k.cyl(dk, 0, 7.2, 8.2, 0, 0.5, 0.05, 4, SQ); vane(k, 0, 8.1, 0); k.on(0, 0, 2.3, 0, () => { for (let i = 0; i < 8; i++) k.box(M.wood, -0.5, 0.5, i * 0.21, i * 0.21 + 0.06, (7 - i) * 0.26, (7 - i) * 0.26 + 0.3, { no: '' }); });
}

// ---------------------------------------------------------------- the Abattoir, as first built
const PALE = tint(M.creamClap, 0xcfc8b6), PTRIM = tint(M.whitePaint, 0xe3ddcf);
function rendering(k) {
  const w = 61, d = 24, H = 16.5; k.box(M.brick, -w / 2, w / 2, -4, 4.2, -d / 2, d / 2, { no: 'bt' }); k.box(PALE, -w / 2, w / 2, 4.2, H, -d / 2, d / 2, { no: 'bt' }); k.box(M.stoneTrim, -w / 2 - 0.12, w / 2 + 0.12, 4.1, 4.4, -d / 2 - 0.12, d / 2 + 0.12, { no: '' }); k.gable(M.slate, -w / 2, w / 2, -d / 2, d / 2, H, 7, 0.8, 'x', { ...PALE, trim: PTRIM });
  for (const s of ['s', 'n', 'e', 'w']) { const L = s === 's' || s === 'n' ? w : d, n = L === w ? 13 : 6; wallOn(k, s, w, d, () => { for (let f = 0; f < 4; f++) for (const x of spread(n, L - 2)) { if (f === 0 && Math.abs(x) < 2.2) continue; k.window(x, 1.4 + f * 4, 1.15, f ? 1.7 : 2.1, { panes: [3, 4], trim: f ? PTRIM : M.stoneTrim, arch: f === 0, case: f ? 0.12 : 0 }); } k.quad(M.hole, [-1.7, 0, 0.03], [1.7, 0, 0.03], [1.7, 3.4, 0.03], [-1.7, 3.4, 0.03]); if (L === d) for (const x of [-3.2, 0, 3.2]) k.window(x, H + 1.1, 1.1, 1.6, { panes: [2, 4], trim: PTRIM }); }); }
  chimney(k, 8, -2, 49, -15.5, 4.8, M.brick); const y = H + 5.2; k.on(-6, y, 0, 0, () => { k.box(PALE, -2.4, 2.4, 0, 6, -2.4, 2.4, { no: 'bt' }); k.box(PTRIM, -2.8, 2.8, 5.9, 6.4, -2.8, 2.8, { no: '' }); k.cyl(M.slate, 0, 6.4, 13.5, 0, 2.5, 0.05, 8, { top: false }); for (const r of [0, 1, 2, 3]) k.on(0, 4.1, 0, r * Math.PI / 2, () => { k.mtx(rotX(0, 0, 2.44), () => { k.cyl(M.black, 0, -0.03, 0.0, 0, 1.25, 1.25, 20); k.cyl(tint(M.white, 0xf2eee0), 0, 0, 0.03, 0, 1.12, 1.12, 20); }); k.beam(M.black, [0, 0, 2.5], [0.45, 0.62, 2.5], 0.03, 0.1); k.beam(M.black, [0, 0, 2.5], [-0.25, 0.45, 2.5], 0.03, 0.12); }); vane(k, 0, 13.3, 0); });
}
function beefLong(k) {
  const [w, , d] = T.beefLong.size, H = 9.2; barn(k, w, d, H, { wall: PALE, trim: PTRIM, roof: M.slate, cup: 6, doors: 10, win: 26, rise: 5 });
  k.quad(M.slate, [-w / 2, 3.9, d / 2 + 4], [w / 2, 3.9, d / 2 + 4], [w / 2, 5.1, d / 2], [-w / 2, 5.1, d / 2]); for (const x of spread(24, w)) { k.box(PTRIM, x - 0.1, x + 0.1, -1, 3.9, d / 2 + 3.7, d / 2 + 3.9, { no: 'bt' }); k.fine(() => k.beam(PTRIM, [x, 2.9, d / 2 + 3.8], [x + 0.9, 3.85, d / 2 + 3.8], 0.08)); }
  for (const x of spread(4, w)) k.on(x, 0, d / 2, 0, () => k.gable(M.slate, -3, 3, -6, 0.4, H, 2.6, 0.4, 'z', PALE));
}
function beefU(k, def, o = {}) { // open to the river (-z)
  const w = o.w || def.size[0], D = o.d || def.size[2], B = 12, leg = Math.min(11, w * 0.29), S = 5, L = D - B - S - 1, W = o.wall || PALE, m = { wall: W, trim: PTRIM, roof: o.roof || M.slate, win: Math.round(w / 6), rise: 4.2 }, z0 = D / 2; k.on(0, 0, z0 - B / 2, 0, () => barn(k, w, B, 9, { ...m, doors: 2, cup: 2 })); k.on(0, 0, z0 - 5, 0, () => { k.box(W, -4.5, 4.5, 0, 10.5, 0, 5.4, { no: 'bt' }); k.gable(m.roof, -4.5, 4.5, -4, 5.4, 10.5, 3, 0.5, 'z', { ...W, trim: PTRIM }); k.on(0, 0, 5.4, 0, () => { for (const x of [-2.6, 0, 2.6]) k.window(x, 6.8, 1.1, 1.7, { trim: PTRIM }); k.quad(M.hole, [-1.6, 0, 0.03], [1.6, 0, 0.03], [1.6, 3.2, 0.03], [-1.6, 3.2, 0.03]); }); });
  for (const s of [-1, 1]) k.on(s * (w / 2 - leg / 2), 0, z0 - B - L / 2 + 0.3, Math.PI / 2, () => barn(k, L, leg, 7.5, { ...m, doors: 1, win: Math.max(2, Math.round(L / 6)), rise: 3.4 })); k.on(0, 0, -z0 + S / 2, 0, () => openShed(k, w, S, 3.4, { wall: W, roof: m.roof, closed: [-1] }));
}
function abattoirYard(k, late) {
  k.drape(late ? tint(M.dirt, 0x77706a) : M.mud, [[1062, -1066], [1086, -1096], [1146, -1112], [1236, -1128], [1300, -1150], [1400, -1164], [1500, -1190], [1574, -1186], [1592, -1012], [1576, -1000], [1500, -1036], [1452, -984], [1396, -984], [1380, -1064], [1220, -1070]], 0.2, 5);
  k.fence([[1220, -1070], [1380, -1064], [1396, -984], [1452, -984], [1500, -1036], [1574, -1002]], { rails: 4, h: 1.5 }); k.track([[1600, -960], [1560, -1030], [1500, -1084], [1400, -1096], [1300, -1098], [1196, -1082], [1110, -1062]], { lift: 0.42 });
  if (late) return;
  const Y = T.beefSheds.at; for (let i = 0; i <= 10; i++) k.fence([toWorld(Y, -57 + i * 11.4, 6), toWorld(Y, -57 + i * 11.4, 15)], { rails: 4 });
  const f = [1572, -1140], y = k.gy(...f); k.world(() => k.cyl(M.whitePaint, f[0], y, y + 17, f[1], 0.14, 0.07, 8)); haystack(k, 1470, -1104); haystack(k, 1465, -1108, 0.8); wagon(k, 1424, -1122, 0.6, { c: 0x4d3a2a }); wagon(k, 1330, -1090, 2.4, { load: true, horse: 0x7a7468 }); wagon(k, 1455, -1124, 3.4, { c: 0x2f4438 });
}
// ---------------------------------------------------------------- the Abattoir after 1910, on the outlines of the 1925 atlas
function works(k, w, d, H, o = {}) {
  const m = o.wall || M.darkBrick, fl = Math.max(1, Math.round(H / 4)), fh = H / fl, gl = tint(M.oldGlass, 0x3c4644); k.box(m, -w / 2, w / 2, -4, H, -d / 2, d / 2, { no: 'bt' }); k.box(M.stoneTrim, -w / 2 - 0.1, w / 2 + 0.1, H, H + 0.25, -d / 2 - 0.1, d / 2 + 0.1, { no: 'b' }); k.box(M.tar, -w / 2 + 0.3, w / 2 - 0.3, H + 0.2, H + 0.28, -d / 2 + 0.3, d / 2 - 0.3);
  for (const s of ['s', 'n', 'e', 'w']) { const L = s === 's' || s === 'n' ? w : d, n = Math.max(2, Math.round(L / (o.bay || 4.4))); wallOn(k, s, w, d, () => { for (const x of spread(n, L)) { if (o.pier !== false) k.box(m, x + L / n / 2 - 0.3, x + L / n / 2 + 0.3, -1, H - 0.7, 0, 0.18, { no: 'nb' }); for (let f = 0; f < fl; f++) { const i = Math.round((x + L / 2) / (L / n)); if (o.blank && f && i % o.blank) continue; if (f === 0 && i % 3 === 1 && L > 20) { k.box(tint(M.greyBoard, 0x5d6258), x - 1.5, x + 1.5, 0, 3, 0.02, 0.1, { no: 'n' }); k.box(M.tar, x - 2, x + 2, 3.3, 3.45, 0, 1.6, { no: '' }); } else k.window(x, f * fh + 1.2, o.ww || 1.9, fh - 2, { panes: [4, 4], case: 0, sill: M.stoneTrim, glass: gl }); } } }); }
}
const FRAME = tint(M.greyBoard, 0xa39a86), FT = tint(M.whitePaint, 0xc9c2b2);
function rendering2(k, def) { const [w, , d] = def.size; k.on(0, 0, d / 2 - 9, 0, () => works(k, w, 18, 12)); k.on(-w / 2 + 9, 0, -9, 0, () => works(k, 18, d - 18, 9.5)); k.fine(() => { for (const x of [-10, 4, 14]) k.cyl(M.steel, x, 12, 14.4, d / 2 - 9, 0.6, 0.6, 10); }); }
function eastRange2(k, def) { // a long frame range, small bays on the land side, two brick blocks, sheds toward the river
  const [w, , d] = def.size, o = { wall: FRAME, trim: FT, roof: M.tar, rise: 4 }; k.on(0, 0, 4, 0, () => { barn(k, w, 17, 8.2, { ...o, doors: 12, win: 30, cup: 5 }); for (const x of [-4, w / 2 - 12]) k.on(x, 0, 0, 0, () => works(k, 22, 20, 10.5)); }); for (const x of spread(11, w - 30)) k.on(x - 4, 0, d / 2 - 5.6, Math.PI / 2, () => barn(k, 10, 6, 4.4, { ...o, rise: 2, doors: 1, win: 1, sides: ['s'] })); k.on(0, 0, -d / 2 + 5.5, 0, () => openShed(k, w, 11, 3.8, { closed: [-1], wall: FRAME, trough: true })); for (let x = -w / 2; x <= w / 2; x += 12) k.box(M.wood, x - 0.08, x + 0.08, 0, 1.4, -d / 2 + 11, -4.6);
}
function combB2(k, def) { const [w, , d] = def.size, u = w / 2 - 3; for (const s of [-1, 1]) k.on(s * (u / 2 + 3), 0, 0, 0, () => beefU(k, def, { w: u, d, wall: FRAME, roof: M.tar })); for (const z of [-6, 1, 8]) { k.cyl(tint(M.iron, 0x6d5a4c), 0, -1, 5.4, z, 2, 2, 16); k.cyl(M.tar, 0, 5.4, 6.2, z, 2.1, 0.1, 16, { top: false }); } }
function collins(k) {
  works(k, 40, 20, 16, { pier: false, bay: 3.8, ww: 1.2 }); k.on(0, 0, 10, 0, () => k.text('COLLINS PACKING CO.', 0, 14.4, 1.2, 0xe6e1d2, 0.1)); k.on(0, 0, -10, Math.PI, () => k.text('COLLINS PACKING CO.', 0, 14.4, 1.2, 0xe6e1d2, 0.1)); const H = 16;
  k.fine(() => k.on(20, 0, 0, Math.PI / 2, () => { for (let f = 1; f < 4; f++) { k.box(M.iron, -4, 1, f * 4, f * 4 + 0.08, 0.1, 1.3, { no: '' }); k.beam(M.iron, [-4, f * 4 - 3.9, 0.9], [0.5, f * 4, 0.9], 0.6, 0.12); k.box(M.iron, -4, 1, f * 4 + 1, f * 4 + 1.05, 1.25, 1.3, { no: '' }); } }));
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]]) k.box(M.iron, 12 + x - 0.1, 12 + x + 0.1, H - 0.5, H + 3, z - 0.1, z + 0.1); k.cyl(tint(M.wood, 0x5e4a38, { p: P.BOARD }), 12, H + 3, H + 6.6, 0, 2.1, 2, 14); k.cyl(M.slate, 12, H + 6.6, H + 7.9, 0, 2.3, 0.05, 14, { top: false }); k.cyl(M.darkBrick, -23.5, -3, 34, -4, 1.7, 1.15, 14);
}
function wharf(k) { k.on(0, 0, 0, 0, () => { const L = T.wharf.size[0] / 2; k.box(M.wood, -L, L, -0.3, 0, -4, 4, { no: '' }); for (let x = -L + 1; x <= L; x += 4.5) for (const z of [-3.6, 0, 3.6]) k.cyl(M.darkWood, x, -4, z < -3 ? 0.7 : -0.2, z, 0.19, 0.17, 7); k.box(M.wood, -L, L, 0.02, 0.25, -3.9, -3.6, { no: '' }); k.fine(() => { for (const [x, q] of [[-8, 0.8], [2, 0.6]]) k.blob(tint(M.black, 0x1d1c1c, { p: P.BALLAST }), x, 0, 0.6, 2 * q, 1.4 * q, 1.7 * q); for (let i = 0; i < 5; i++) k.box(M.newWood, 7, 12, i * 0.3, i * 0.3 + 0.24, -1, 1.4 + i * 0.05); }); }); }

// ---------------------------------------------------------------- the Stock Yards
const YA = T.yard.at, YQ = (x, z) => toWorld(YA, x, z);
function comb(k, w, d, teeth, h = 4.4) { const sd = 8, tw = w / teeth * 0.45; k.on(0, 0, -d / 2 + sd / 2, 0, () => openShed(k, w, sd, h, { closed: [-1], trough: true })); for (let i = 0; i < teeth; i++) k.on(-w / 2 + tw / 2 + i * (w - tw) / (teeth - 1), 0, sd / 2, Math.PI / 2, () => openShed(k, d - sd, tw, h - 0.3, { ends: false, trough: true, rise: tw * 0.24 })); }
function combPens(k, at, w, d, teeth) { const tw = w / teeth * 0.45, st = (w - tw) / (teeth - 1); for (let i = 0; i + 1 < teeth; i++) { const a = -w / 2 + tw + i * st, b = a + st - tw; k.fence([toWorld(at, a, d / 2 - 0.3), toWorld(at, a + (b - a) * 0.6, d / 2 - 0.3)]); k.fence([toWorld(at, a + (b - a) * 0.6, d / 2 - 0.3), toWorld(at, b - 0.4, d / 2 + 1.8)], { post: 2 }); k.fence([toWorld(at, a, 2), toWorld(at, b, 2)]); } }
const GS = [[1692, -793], [1739, -783], [1750, -781], [2000, -731], [2060, -719]], LATE = 1945; // Guest Street, in the map data from 1950
function yardGround(k, late) {
  const N = GS.map(([x, z]) => [x + 1.2, z - 6]), Z = GS.map(([x, z]) => [x - 1.2, z + 6]);
  if (late) { k.drape(M.mud, [YQ(-150, -100), YQ(-162, -52), ...N, YQ(178, -52), YQ(150, -100)], 0.06, 6); k.drape(M.mud, [...Z, YQ(172, 40), YQ(110, 72), YQ(20, 70), YQ(-160, 66)], 0.06, 6); }
  else { k.drape(M.mud, [YQ(-168, -68), YQ(-160, 66), YQ(20, 70), YQ(110, 72), YQ(172, 40), YQ(178, -52), YQ(150, -100), YQ(-150, -100)], 0.06, 6); k.drape(M.dirt, [[1702, -802], [1702, -790], [1566, -812], [1566, -824]], 0.05, 5); k.fence([YQ(168, 36), YQ(172, -50)]); }
  k.drape(M.dirt, [[1702, -794], [1706, -780], [1690, -700], [1688, -606], [1677, -602], [1680, -700], [1692, -790]].map((q) => (late && q[1] < -775 ? [q[0] - 1, -778] : q)), 0.07, 5);
  k.drape(tint(M.wood, 0x7d7264), [YQ(-132, -46), YQ(134, -46), YQ(134, -42.5), YQ(-132, -42.5)], 0.12, 8); k.fence([YQ(-160, -82), YQ(-164, -20)]); k.fence([YQ(-162, 6), YQ(-158, 64), YQ(20, 66), YQ(104, 62), YQ(168, 36)]); k.fence([[1698, -768], [1684, -700], [1682, -668]], { rails: 3 });
  if (late) { k.fence([[1800, -754], [1866, -741.5]]); k.fence([[1868, -776], [1916, -767]]); }
  k.track([YQ(-152, -92), YQ(168, -92)]); k.track([YQ(-168, -97.5), YQ(178, -97.5)]);
  k.world(() => { for (const x of [-126, -113, -100, -87, -74, -61]) { const a = YQ(x, -89.8), b = YQ(x, -82), y = k.gy(...a); k.beam(M.wood, [a[0], y + 1.25, a[1]], [b[0], k.gy(...b) + 0.1, b[1]], 1.9, 0.12); for (const s of [-1, 1]) { const p = YQ(x + s, -89.8), q = YQ(x + s, -82); for (const h of [0.5, 0.95, 1.4]) k.beam(M.wood, [p[0], y + 1.25 + h, p[1]], [q[0], k.gy(...q) + h, q[1]], 0.05, 0.16, false); for (const t of [0, 0.5, 1]) { const e = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], g = k.gy(...e); k.box(M.wood, e[0] - 0.08, e[0] + 0.08, g - 0.3, g + 1.25 * (1 - t) + 1.6, e[1] - 0.08, e[1] + 0.08); } } } });
  for (const [x, z] of [[-140, 60], [-20, 64], [60, 66]]) { const q = YQ(x, z); haystack(k, q[0], q[1], 1.2); } for (const [x, z] of late ? [[-150, -24], [-60, -29], [30, -29], [118, -36]] : [[-150, -8], [-60, -8], [30, -8], [118, -8]]) { const q = YQ(x, z), y = k.gy(...q); k.world(() => { k.cyl(M.darkWood, q[0], y, y + 9, q[1], 0.15, 0.1, 7); k.fine(() => k.box(M.darkWood, q[0] - 0.9, q[0] + 0.9, y + 8.2, y + 8.32, q[1] - 0.06, q[1] + 0.06, { no: '' })); }); }
}
const PX = [-52, -39, -26, -13, 0, 13, 26, 39, 52];
function ironShed(k, def) { const [w, , d] = def.size, m = tint(M.steel, 0x8d9290, { p: P.CORR, g: [0.3, 1], r: 0.6 }); k.box(m, -w / 2, w / 2, -2, 3, -d / 2, d / 2, { no: 'bt' }); k.gable(tint(m, 0x7a6f66), -w / 2, w / 2, -d / 2, d / 2, 3, 1.1, 0.3, 'x', m); sides4(k, w, d); }
function sides4(k, w, d) { for (const s of ['e', 'w']) wallOn(k, s, w, d, () => { k.quad(M.hole, [-1.2, 0, 0.03], [1.2, 0, 0.03], [1.2, 2.5, 0.03], [-1.2, 2.5, 0.03]); }); for (const s of ['s', 'n']) wallOn(k, s, w, d, () => { for (const x of spread(6, w - 2)) k.window(x, 1.5, 1.1, 0.8, { panes: [3, 2], case: 0 }); }); }
function openPens(k, def) { const OX = def.cols || PX, Q = (x, z) => toWorld(def.at, x, z); for (const [z0, z1] of [[-31, -17], [-17, -3], [5, 18], [18, 31]]) for (const x of OX) k.fence([Q(x, z0), Q(x, z1)]); for (const z of [-31, -17, -3, 5, 18, 31]) for (let i = 0; i + 1 < OX.length; i++) { const g = z === -3 || z === 5; k.fence([Q(OX[i], z), Q(OX[i + 1] - (g ? 3.4 : 0), z)]); if (g) k.fence([Q(OX[i + 1] - 3.4, z), Q(OX[i + 1] - 0.8, z + (z < 0 ? 2.2 : -2.2))], { rails: 5, post: 3 }); } troughs(k, OX.slice(1).flatMap((x, i) => [[...Q(x - 6, i % 2 ? -28 : -14), 0.2], [...Q(x - 6, i % 2 ? 28 : 8), 0.2]])); k.fine(() => k.world(() => { for (const x of OX.slice(1)) { const q = Q(x - 4, x % 26 ? -10 : 24); k.blob(M.hay, q[0], k.gy(...q) + 0.15, q[1], 1.1, 0.5, 0.8, 8, 4); } })); }
function sheepHouse(k, i) { barn(k, 48, 17, 6.2, { wall: tint(M.greyBoard, 0x9a9282), win: 9, doors: i === 1 ? 2 : 3, rise: 4.6 }); if (i === 1) k.on(0, 0, 8.5, 0, () => { k.box(M.hole, -1.7, 1.7, 3.1, 5.3, 0.02, 0.05); k.quad(M.wood, [-2.6, 0.1, 9], [2.6, 0.1, 9], [1.7, 3.1, 0], [-1.7, 3.1, 0]); for (const s of [-1, 1]) for (const h of [0.4, 0.8, 1.2]) k.beam(M.wood, [s * 2.6, 0.1 + h, 9], [s * 1.7, 3.1 + h, 0], 0.05, 0.14, false); }); }
function albany(k) {
  const w = 30, d = 27, H = 7.4; k.box(M.foundation, -15.1, 15.1, -3, 0.8, -13.6, 13.6); k.box(M.brick, -15, 15, 0.8, H, -13.5, 13.5, { no: 'bt' }); k.box(M.stoneTrim, -15.6, 15.6, H, H + 0.55, -14.1, 14.1, { no: '' }); k.hip(M.slate, -15, 15, -13.5, 13.5, H + 0.55, 4.6, 0.1, 0.84);
  for (const s of ['s', 'n', 'e', 'w']) { const L = s === 's' || s === 'n' ? w : d; wallOn(k, s, w, d, () => { for (let f = 0; f < 2; f++) for (const x of spread(L === w ? 9 : 7, L - 1.5)) if (!(f === 0 && s === 's' && Math.abs(x) < 1.2)) k.window(x, 1.7 + f * 3.3, 1, 1.9, { panes: [2, 2], case: 0, sill: M.stoneTrim }); for (const x of spread(L === w ? 6 : 5, L - 5)) k.on(x, H + 0.6, -0.55, 0, () => { k.box(M.whitePaint, -0.8, 0.8, 0.6, 2.7, -1.6, 0.35, { no: 'bn' }); k.gable(M.slate, -0.8, 0.8, -1.6, 0.35, 2.7, 0.6, 0.15, 'z', M.whitePaint); k.on(0, 0, 0.35, 0, () => k.window(0, 0.9, 0.9, 1.6, { panes: [2, 2], case: 0.08 })); }); if (s === 's') k.on(0, 0.8, 0, 0, () => k.door(0, 1.6, 2.6)); }); }
  k.box(M.wood, -12, 12, 0.3, 0.8, 13.5, 16.4); k.box(M.tar, -12.3, 12.3, 3.9, 4.15, 13.5, 16.7, { no: '' }); for (const x of spread(8, 26)) k.cyl(M.whitePaint, x * 0.9, 0.8, 3.9, 16.1, 0.13, 0.11, 8, { top: false }); for (const [x, z] of [[-10, 6], [10, 6], [-10, -6], [10, -6]]) chimney(k, x, H + 4.8, H + 7.6, z, 1.3); k.on(0, 0, 16.7, 0, () => k.text('ALBANY HOUSE', 0, 4.25, 0.6, 0x2f2a24, 0.03)); k.box(M.stoneTrim, -1.6, 1.6, -0.4, 0.3, 16.4, 17.2);
}
function paintShop(k) {
  const w = 124, d = 34, H = 9; k.box(M.darkBrick, -62, 62, -3, H, -17, 17, { no: 'bt' }); k.box(M.stoneTrim, -62.2, 62.2, H, H + 0.4, -17.2, 17.2, { no: '' }); k.gable(M.tar, -62, 62, -17, 17, H + 0.4, 2.6, 0.2, 'x', M.darkBrick); k.box(tint(M.oldGlass, 0x3c4648, { g: [0.8, 0.8] }), -57, 57, H + 1.8, H + 5, -5, 5, { no: 'bt' }); k.gable(M.tar, -57, 57, -5, 5, H + 5, 1.1, 0.7, 'x', M.darkBrick);
  for (const s of ['s', 'n']) wallOn(k, s, w, d, () => { for (const x of spread(24, w - 2)) { k.window(x, 1.4, 2.7, 6.2, { arch: true, panes: [5, 10], case: 0, sill: M.stoneTrim }); k.box(M.darkBrick, x + 2.35, x + 2.75, 0, H, 0, 0.28, { no: 'nb' }); } }); for (const s of ['e', 'w']) wallOn(k, s, w, d, () => { for (const x of spread(5, 32)) { k.box(tint(M.greyBoard, 0x4c5a4a), x - 2.1, x + 2.1, 0, 5.4, 0.02, 0.1, { no: 'n' }); k.fine(() => k.box(M.black, x - 0.03, x + 0.03, 0, 5.4, 0.1, 0.12)); } }); k.cyl(M.darkBrick, 50, -2, 33, -21, 1.8, 1.2, 14);
}
function depot(k) {
  const st = tint(M.foundation, 0x9a8468), rf = tint(M.slate, 0x5b4238); k.box(st, -11, 11, -2, 2, -6, 6, { no: 'bt' }); k.box(M.brick, -11, 11, 2, 4.1, -6, 6, { no: 'bt' }); k.box(M.stoneTrim, -11.1, 11.1, 1.9, 2.1, -6.1, 6.1, { no: '' }); k.hip(rf, -11, 11, -6, 6, 3.7, 4.3, 2.6); k.box(M.pave, -26, 26, -1, 0.15, -10.5, -6); k.box(M.pave, -14, 14, -1, 0.1, 6, 9);
  for (const s of ['s', 'n', 'e', 'w']) { const L = s === 's' || s === 'n' ? 22 : 12; wallOn(k, s, 22, 12, () => { for (const x of spread(L === 22 ? 6 : 3, L - 1.6)) { if (L === 22 && Math.abs(Math.abs(x) - 1.7) < 0.3) k.door(x, 1.5, 2.7, { mat: tint(M.darkWood, 0x3e4a38), trim: st }); else k.window(x, 1.05, 1.5, 2.2, { panes: [3, 4], case: 0, sill: M.stoneTrim }); } k.fine(() => { for (const x of spread(L === 22 ? 7 : 4, L)) k.beam(M.darkWood, [x, 2.1, 0.1], [x, 3.6, 2.1], 0.14, 0.16); }); if (L === 22) k.on(0, 0, 2.4, 0, () => k.box(M.black, -2, 2, 2.75, 3.3, 0, 0.06, { no: '' }).text('BRIGHTON', 0, 2.88, 0.32, 0xe8dfc4, 0.1)); }); } chimney(k, 4, 6, 10, 0, 1.2); k.on(-3, 5.0, 4.2, 0, () => { k.box(M.darkWood, -1.2, 1.2, 0, 0.8, -1.5, 0.6); k.gable(rf, -1.2, 1.2, -2, 0.6, 0.8, 0.5, 0.25, 'z', M.darkWood); });
}
function restaurant(k) {
  const m = tint(M.brick, 0x74493c), wd = tint(M.greyBoard, 0x5a3d2b), gl = tint(M.oldGlass, 0x3a3226), sh = M.shingle; k.box(m, -27, 20, -2, 4.2, -11, 11, { no: 'bt' }); k.box(wd, 10, 27, -2, 5, -12, 8, { no: 'bt' }); k.box(M.tar, -26.8, 19.8, 4.1, 4.2, -10.8, 10.8);
  k.quad(sh, [-28, 3.4, 12.6], [10, 3.4, 12.6], [10, 5.6, 10], [-25.4, 5.6, 10]); k.quad(sh, [10, 3.4, -12.6], [-28, 3.4, -12.6], [-25.4, 5.6, -10], [10, 5.6, -10]); k.quad(sh, [-28, 3.4, -12.6], [-28, 3.4, 12.6], [-25.4, 5.6, 10], [-25.4, 5.6, -10]); k.box(wd, -25.4, 10, 5.2, 5.6, -10, 10, { no: 'bt' }); k.gable(sh, 10, 27, -12, 8, 5, 3.4, 0.8, 'x', wd);
  for (const x of [-23, -18.5, -14, -9.5, -5, -0.5, 4]) for (const s of [1, -1]) k.on(x, 0, s * 11, s > 0 ? 0 : Math.PI, () => { k.window(0, 1.1, 2.2, 1.7, { panes: [4, 3], glass: gl, trim: wd, case: 0.14 }); k.fine(() => k.box(M.hedge, -1.7, 1.7, 0, 0.7, 0.6, 1.5)); });
  k.on(27, 0, -2, Math.PI / 2, () => { k.gable(sh, -3.6, 3.6, 0, 3.4, 3.1, 1.6, 0.4, 'z', wd); for (const s of [-1, 1]) k.box(wd, s * 3.2 - 0.18, s * 3.2 + 0.18, -1, 3.1, 2.9, 3.26); k.door(0, 2, 2.4, { mat: tint(M.darkWood, 0x4c2418), trim: wd }); for (const x of [-6.5, 6.5]) k.window(x, 1, 1.8, 1.7, { panes: [3, 3], glass: gl, trim: wd }); k.text('THE STOCKYARD', 0, 5.3, 0.85, 0xf0dfae, 0.12); }); k.on(18, 0, 8, 0, () => { k.text('THE STOCKYARD', 0, 3.6, 0.7, 0xf0dfae, 0.12); for (const x of [-5, 0, 5]) k.window(x, 1.0, 2.2, 1.7, { panes: [4, 3], glass: gl, trim: wd }); }); k.fine(() => { for (const x of [-20, -6, 6]) { k.box(M.silver, x - 1, x + 1, 4.2, 5.7, -3, -1); k.cyl(M.silver, x + 3, 4.2, 5.8, 2, 0.4, 0.4, 10); } });
}

export async function build(G) {
  const k = new Kit(G, 'stockyards'), st = (key, fn, o) => k.struct({ ...T[key], ...o }, fn), solid = true;
  k.area = 'center'; st('hotelOld', hotelOld, { solid }); st('hotel', hotel, { solid: [[-22.5, 22.5, -16, 9], [-15, 15, 9, 14]] }); st('center', center); st('auction', auction); for (const b of ['barn1', 'barn2']) st(b, () => barn(k, 35, 12, 6.2, { wall: M.whiteClap, win: 6, doors: 2, rise: 4.4 }), { solid }); st('westShed', () => openShed(k, 72, 6, 3, { closed: [-1], roof: M.shingle, trough: true })); st('stable', () => barn(k, 16, 12, 4.8, { wall: M.whiteClap, doors: 1, win: 3, dormers: 1, rise: 3.6 }), { solid });
  k.area = 'rail'; st('depot1834', () => barn(k, 14, 7, 3.4, { wall: M.creamClap, win: 4, doors: 1, rise: 2.2 }), { solid }); st('depot', depot, { solid, pct: 0.7 }); st('paint', paintShop, { solid });
  k.area = 'abattoir'; const U = (t, w = t.size[0], cx = 0) => { const D = t.size[2] / 2, l = Math.min(11, w * 0.29); return [[cx - w / 2, cx + w / 2, D - 12, D], [cx - w / 2, cx - w / 2 + l, -D + 6, D - 11], [cx + w / 2 - l, cx + w / 2, -D + 6, D - 11]]; }, pct = 0.6, frame = (key, o) => st(key, (q, def) => barn(k, def.size[0], def.size[2], o.H, { wall: FRAME, trim: FT, roof: M.tar, ...o }), { solid, pct });
  st('grounds', () => abattoirYard(k, false)); st('grounds2', () => abattoirYard(k, true)); st('rendering', rendering, { solid, pct }); st('boiler', () => barn(k, 34, 12, 6, { wall: M.brick, trim: M.stoneTrim, roof: M.slate, vent: true, doors: 2, win: 7, rise: 3 }), { solid, pct }); st('beefLong', beefLong, { solid, pct: 0.7 }); st('beefSheds', () => openShed(k, 115, 11, 3.6, { closed: [-1], wall: PALE, roof: M.slate, trough: true }), { pct: 0.7 });
  st('sheepHouse', () => k.on(0, 0, 0, Math.PI / 2, () => barn(k, 46, 23, 8.5, { wall: PALE, trim: PTRIM, roof: M.slate, cup: 3, doors: 3, win: 10, rise: 5 })), { solid, pct }); for (const u of ['beefU1', 'beefU2', 'beefU3']) st(u, (q, def) => beefU(k, def), { solid: U(T[u]), pct }); st('stables', (q, def) => barn(k, def.size[0], 12, 5, { wall: PALE, trim: PTRIM, roof: M.slate, dormers: 5, dormerSides: [1, -1], doors: 5, win: 10, cup: 3, rise: 3.8 }), { solid });
  frame('southShed', { H: 7, cup: 3, doors: 4, rise: 5, q: 1 }); frame('wharfHouse', { H: 5.5, rise: 4 }); st('northBlock', (q, def) => { k.on(-17, 0, 0, 0, () => works(k, 34, 22, 11)); k.on(17.5, 0, 0, 0, () => barn(k, 34, 22, 8, { wall: FRAME, trim: FT, roof: M.tar, rise: 4.5 })); }, { solid, pct }); st('wharf', wharf, { y: G.world.waterY + 1.35 });
  st('rendering2', rendering2, { solid: [[-22.5, 22.5, 0.5, 18.5], [-22.5, -4.5, -18.5, 1]], pct }); st('eastRange2', eastRange2, { solid: [[-72.5, 72.5, -4.5, 23]], pct }); st('eastEnd2', () => works(k, 43, 28, 9), { solid, pct }); st('combA2', (q, def) => beefU(k, def, { wall: FRAME, roof: M.tar }), { solid: U(T.combA2), pct }); { const t = T.combB2, w = t.size[0] / 2 - 3; st('combB2', combB2, { solid: [...U(t, w, -w / 2 - 3), ...U(t, w, w / 2 + 3)], pct }); } frame('stables2', { H: 5, rise: 4, doors: 6 }); frame('southShed2', { H: 7, doors: 4, rise: 6 }); st('brickSquare', () => works(k, 20, 19, 6.5), { solid, pct }); st('northBlock2', () => { for (const s of [-1, 1]) k.on(s * 17.5, 0, 0, 0, () => works(k, 34.5, 21, s < 0 ? 11 : 9)); }, { solid, pct }); st('collins', collins, { solid });
  for (const [f, t, m] of [[1876, FIRE, M.mud], [FIRE, AB, tint(M.dirt, 0x77706a)]]) k.struct({ id: 'sy-uyards', from: f, to: t, c: 'i' }, () => k.drape(m, [[1210, -1100], [1212, -1147], [1290, -1159], [1352, -1163], [1352, -1118]], 0.2, 5));
  k.area = 'yards'; st('yard', () => yardGround(k, false), { to: LATE }); st('yard', () => yardGround(k, true), { from: LATE }); const combs = (key, teeth, parts = 1) => st(key, (q, def) => { const w = def.size[0] / parts - (parts > 1 ? 2.5 : 0), d = def.size[2]; for (let i = 0; i < parts; i++) { const x = (i - (parts - 1) / 2) * def.size[0] / parts; k.on(x, 0, 0, 0, () => comb(k, w, d, teeth)); combPens(k, [...toWorld(def.at, x, 0), def.at[2]], w, d, teeth); } }, { pct: 0.35 });
  combs('northComb', 7, 2); combs('northComb2', 6); for (const c of ['south1', 'south12', 'south2', 'south22']) combs(c, 6); combs('south23', 4); for (const c of ['central', 'central2']) st(c, (q, def) => { for (const s of [-1, 1]) k.on(0, 0, s * 6.2, 0, () => barn(k, def.size[0], 12.4, 5.6, { roof: M.tar, trim: tint(M.whitePaint, 0xa89f8e), doors: 11, win: 22, rise: 3.4, sides: [s > 0 ? 's' : 'n'], vent: true })); }, { solid });
  st('openPens', openPens); st('midPens', openPens); ['sheep1', 'sheep2', 'sheep3'].forEach((s, i) => st(s, () => sheepHouse(k, i), { solid, pct: 0.35 })); for (const i of [1, 2, 3, 4]) st('iron' + i, ironShed, { solid }); for (const e of ['eastShed', 'eastShed2']) st(e, (q, def) => openShed(k, def.size[0], def.size[2], 4.4, { closed: [-1], trough: true }), { pct: 0.35 });
  for (const c of ['scale', 'scale2']) st(c, () => k.on(0, 0, 0, Math.PI / 2, () => { barn(k, 17, 9, 3.8, { wall: tint(M.greyClap, 0xb3aa96), win: 5, doors: 1, rise: 2.4 }); for (const s of [1, -1]) k.on(0, 0, s * 4.5, s > 0 ? 0 : Math.PI, () => k.text('SCALES', 0, 3.2, 0.4, 0x2a2622, 0.1)); }), { solid }); st('platform', () => { k.box(M.wood, -15.2, 15.2, 0.95, 1.2, -1.2, 1.2, { no: '' }); for (const x of spread(12, 30)) for (const z of [-1, 1]) k.box(M.wood, x - 0.1, x + 0.1, -0.5, 0.95, z - 0.1, z + 0.1); for (const x of spread(6, 28)) for (const y of [1.5, 1.9, 2.3]) k.box(M.wood, x - 1.9, x + 0.2, y - 0.07, y + 0.07, -1.2, -1.12, { no: '' }); }); st('albany', albany, { solid });
  st('cars', () => { for (let i = 0; i < 9; i++) { const q = YQ(-126 + i * 13, i < 6 ? -92 : -97.5); stockCar(k, q[0], q[1], k.rotY(103)); } });
  k.area = 'rest'; st('restaurant', restaurant, { solid, pct: 0.6 });
  // the drive has its own card along the road
  for (const [i, j] of [[2, 3], [4, 5], [7, 8], [9, 10]]) { const a = DRIVES[2].pts[i], b = DRIVES[2].pts[j]; k.proxy(T.drive, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 90], G.world.groundY(a[0], a[1]) - 0.5, [9, 1, 9]); }
  k.finish();

  // who is in the pens, year by year
  const pens = [], C = T.center.at, pen = (at, x0, x1, z0, z1, kind, n, from = 1884, to = SY) => pens.push({ at, x0, x1, z0, z1, kind, n, from, to });
  for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) if ((i * 3 + j) % 5 !== 4) { const sh = (i + j) % 4 === 1; pen(C, pensX[i][0] + 1.6, pensX[i][1] - 1.6, pensZ[j] + 1.6, pensZ[j + 1] - 1.6, sh ? 'sheep' : 'cow', sh ? 13 : 8 - (j % 3), 1830, 1884); }
  [[-31, -17], [-17, -3], [5, 18], [18, 31]].forEach(([a, b], r) => { for (let i = 0; i < 8; i++) if ((i + r) % 4 !== 3) pen(T.openPens.at, PX[i] + 1.6, PX[i + 1] - 1.6, a + 1.6, b - 1.6, i > 5 ? 'sheep' : 'cow', i > 5 ? 14 : 5 + (i + r) % 3); });
  for (let i = 0; i < 4; i++) [[-31, -17], [-17, -3], [5, 18], [18, 31]].forEach(([a, b], r) => { const X = T.midPens.cols; if ((i + r) % 3 !== 2) pen(T.midPens.at, X[i] + 1.6, X[i + 1] - 1.6, a + 1.6, b - 1.6, 'cow', 5, T.midPens.from, SY); });
  const gaps = (t, teeth, parts, skip) => { const W = t.size[0] / parts - (parts > 1 ? 2.5 : 0), tw = W / teeth * 0.45, st2 = (W - tw) / (teeth - 1); for (let j = 0; j < parts; j++) { const at = [...toWorld(t.at, (j - (parts - 1) / 2) * t.size[0] / parts, 0), t.at[2]]; for (let i = 0; i + 1 < teeth; i++) if (!skip(i)) pen(at, -W / 2 + tw + i * st2 + 1.6, -W / 2 + (i + 1) * st2 - 1.6, 3.6, t.size[2] / 2 - 2, 'cow', 6, t.from, t.to); } }; for (const t of [T.south1, T.south12, T.south2, T.south22]) gaps(t, 6, 1, (i) => i === 2); gaps(T.northComb, 7, 2, (i) => i % 3 === 2); gaps(T.northComb2, 6, 1, () => false); gaps(T.south23, 4, 1, () => false);
  for (let i = 0; i < 10; i++) if (i % 3) pen(T.beefSheds.at, -55 + i * 11.4, -48 + i * 11.4, 7, 13, 'cow', 4, 1873, FIRE); for (const u of [T.beefU1, T.beefU2, T.beefU3, T.combA2]) { const h = u.size[0] / 2 - Math.min(11, u.size[0] * 0.29) - 1.6, D = u.size[2] / 2; pen(u.at, -h, h, -D + 7.5, D - 14, 'cow', 5, u.from, u.to); } pen([1561, -1120, 80], -8, 8, -8, 8, 'sheep', 26, 1873, FIRE);
  const people = [], man = ([x, z], h, from, to, n = 1, lift = 0) => { for (let i = 0; i < n; i++) people.push({ x: x + (i ? Math.cos(i * 2.1 + x) : 0), z: z + (i ? Math.sin(i * 2.1 + x) : 0), h: h + i * 2.2, from, to, lift }); };
  for (const [x, z, n] of [[0, -50, 2], [0, -32, 3], [-22, -30, 2], [-22, 8, 2], [0, 20, 3], [1, 36, 2], [19, -8, 2], [19, 14, 1], [-22, 40, 3]]) man(toWorld(C, x, z), x * 0.3, 1830, 1884, n); man([1060, 91], 1, 1830, 1884, 3); man([1067, 90.5], 2, 1830, 1898, 2); man(T.auction.at, -1.4, 1830, 1884, 1, 1.95);
  for (const [x, z, n] of [[-52, 1, 2], [-20, 1, 2], [10, 1, 3], [40, 1, 2]]) man(toWorld(T.openPens.at, x, z), x, 1884, SY, n); for (const [x, z, n] of [[-120, -43, 1], [-60, -8, 2], [20, -9, 2], [-165, -4, 2], [-93, -84, 2], [-30, 28, 2]]) man(YQ(x, z), x, 1884, z > -10 && z < 0 ? LATE : SY, n); man([1680, -624], 1, 1884, 1950, 2); man([1604, -902], 1.5, 1885, 1960, 3); man([1440, -1130], 1, 1873, AB, 3); man([1404, -1118], 2, 1873, AB, 2); man([1310, -1096], 0, 1873, AB, 2);
  const herds = new Herds(G, k.group, pens, people, DRIVES);
  const api = { group: k.group, kit: k, herds, footprints, setYear(y) { k.setYear(y); herds.setYear(y); }, stats() { const a = k.stats(), b = herds.stats(); return { draws: a.draws + b.draws, tris: Math.round(a.tris + b.tris) }; } }; api.setYear(G.year ?? 2025); return api;
}
