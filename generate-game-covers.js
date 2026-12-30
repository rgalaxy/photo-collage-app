// Makes the card-sized game covers used on the home page.
//
//   node generate-game-covers.js
//
// For every cover in src/assets/images/game-covers it writes
// <name>-480.webp and <name>-760.webp next to the original.
// Run it again after adding or replacing a cover.
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'src/assets/images/game-covers');
const widths = [480, 760];

const covers = fs
  .readdirSync(dir)
  .filter(f => /\.(png|jpe?g|webp)$/i.test(f) && !/-(480|760)\.webp$/.test(f));

Promise.all(
  covers.flatMap(file =>
    widths.map(width => {
      const out = `${path.parse(file).name}-${width}.webp`;
      return sharp(path.join(dir, file))
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 74, effort: 6 })
        .toFile(path.join(dir, out))
        .then(info => console.log(`${out}  ${Math.round(info.size / 1024)} kB`));
    })
  )
).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
