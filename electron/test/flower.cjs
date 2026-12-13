const bloom = [
  '11111111',
  '11111111',
  '11111111',
  '11212111',
  '12212211',
  '22212221',
  '22131221',
  '21333121',
  '11131111',
]
const pixels = [...bloom, ...bloom.map((s) => s.replaceAll('3', '4'))].map((s) =>
  Array.from(s, Number),
)
const yarns = '11111111221122112211223311223311331111111122112211221122441122441144'
const pairs = Buffer.from('ffffffd728936c11ee29c610458238ef10', 'hex')
const masks = Array.from(yarns, (_, i) =>
  parseInt(
    pairs[Math.floor(i / 2) % 17].toString(2).padStart(8, '0').split('').reverse().join(''),
    2,
  ),
)
module.exports = { pixels, yarns, masks }
