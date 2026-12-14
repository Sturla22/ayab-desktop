// Generate static pages so opening help only reads the selected language.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const template = fs.readFileSync('ui/user-guide.html', 'utf8')

function british(html) {
  return html
    .replaceAll('color', 'colour')
    .replaceAll('Centered', 'Centred')
    .replaceAll('Center', 'Centre')
    .replaceAll('Meters', 'Metres')
    .replaceAll('Initializing', 'Initialising')
    .replaceAll('initialize', 'initialise')
    .replaceAll('Practice in', 'Practise in')
    .replaceAll('Practice without', 'Practise without')
    .replaceAll('centered', 'centred')
    .replaceAll('center', 'centre')
    .replaceAll('meters', 'metres')
    .replaceAll('recognize', 'recognise')
    .replaceAll('labeled', 'labelled')
    .replace('and practice', 'and practise')
}

function readSections(locale) {
  const sections = new Map()
  let lines
  for (const line of fs.readFileSync('guide/' + locale + '.txt', 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue
    const key = /^\[([a-z-]+)\]$/.exec(line)?.[1]
    if (key) {
      assert(!sections.has(key), locale + ' duplicate section ' + key)
      lines = []
      sections.set(key, lines)
    } else lines.push(line)
  }
  return sections
}

const tags = (s) => (s.match(/<[^>]+>/g) || []).sort()
function translate(locale) {
  const sections = readSections(locale)
  const header = sections.get('guide')
  sections.delete('guide')
  assert.equal(header?.length, 12, locale + ' guide controls')
  assert(!header.some((text) => /[<>"]/.test(text)), locale + ' expected plain labels')
  const [title, large, print, topics, search, contents, empty, sample, ...groups] = header
  const group = new Map(
    ['Getting started', 'Design a pattern', 'Calculators', 'At the machine'].map((name, i) => [
      name,
      groups[i],
    ]),
  )
  const page = template
    .replaceAll('User guide', title)
    .replaceAll('Large text', large)
    .replace('Print guide', print)
    .replace('>Topics<', '>' + topics + '<')
    .replaceAll('Search the guide', search)
    .replace('Guide topics', contents)
    .replace(/(<p id="empty" hidden>).*?(<\/p>)/, (_, open, close) => open + empty + close)
    .replace(/aria-label="A checkerboard[^"]*"/, 'aria-label="' + sample + '"')
    .replace(
      /<article id="([^"]+)" data-group="([^"]+)">([\s\S]*?)<\/article>/g,
      (_, id, name, body) => {
        const lines = sections.get(id)
        const label = locale + ' [' + id + ']'
        assert(lines && group.has(name), label)
        sections.delete(id)
        let i = 0
        const translated = body.replace(
          /<(h[23]|p|li|dt|dd|th|td|figcaption)( [^>]*)?>([\s\S]*?)<\/\1>/g,
          (_, tag, attrs = '', original) => {
            const line = lines[i++]
            assert(line, label + ' missing line ' + i)
            assert.deepEqual(tags(line), tags(original), label + ' markup on line ' + i)
            return `<${tag}${attrs}>${line}</${tag}>`
          },
        )
        assert.equal(i, lines.length, label + ' block count')
        return `<article id="${id}" data-group="${group.get(name)}">${translated}</article>`
      },
    )
  assert.equal(sections.size, 0, locale + ' unused sections')
  return { page, title }
}

module.exports = function buildGuides(locales) {
  return locales.map((locale) => {
    const { page, title } =
      locale === 'en_US' || locale === 'en_GB'
        ? { page: locale === 'en_GB' ? british(template) : template, title: 'User guide' }
        : translate(locale)
    fs.writeFileSync(
      'dist/' + locale + '.user-guide.html',
      page.replace('lang="en"', 'lang="' + locale.replace('_', '-') + '"'),
    )
    return title + ' · F1'
  })
}

module.exports.british = british
