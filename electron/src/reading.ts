import { node, action } from './assistant'
import { msg, type Messages } from './i18n'

const terms = [
  ['Design rows', 'One image row can take several passes.', '▤'],
  ['Pass', 'One pass is one trip across the bed.', '⇆'],
  ['Selected needles', 'Raised bars show the needles selected for the next pass.', '╻╹╹╻╹╻'],
  ['Long floats', 'Loose strands across six or more stitches.', '●━━━━●'],
  ['Swatch gauge', 'Measure a swatch in this mode. Count image rows, not carriage passes.', '▦'],
  ['Multicolor slip', 'One yarn at a time. Knit out and back before changing yarn.', '⇄'],
  ['Two-color Fair Isle', 'Use both yarns on each pass.', '◑'],
  [
    'Repeats',
    'Repeat from the left edge of the base image. Each option uses the full bed as its limit.',
    '◆◆◆',
  ],
  ['Start row', 'Row 1 starts at the bottom.', '↑ 1'],
  [
    'Garment sections',
    'Enter the last design row and needle count for each section. Widths are centered. Shape the fabric by hand between sections.',
    '◢◣',
  ],
]
export function dictionary(messages?: Messages) {
  const d = document.getElementById('dictionary') as HTMLDialogElement
  const search = node('input')
  search.type = 'search'
  search.placeholder = msg('Search')
  const results = node('div', '', 'definitions')
  const bar = node('div', '', 'line')
  bar.append(
    node('h2', messages ? msg('Report translation problem') : msg('Knitting glossary')),
    action(msg('Close'), () => d.close()),
  )
  const items = messages ? Object.keys(messages).map((s) => [s, s, '']) : terms
  const fields = items.map(([key, body, icon]) => ({
    key,
    body,
    icon,
    text: [key, msg(key), body, msg(body)].join(' ').toLowerCase(),
  }))
  function render() {
    results.replaceChildren()
    for (const { key, body, icon, text } of fields
      .filter((item) => item.text.includes(search.value.trim().toLowerCase()))
      .slice(0, 60)) {
      const row = node('div')
      const content = node('div')
      content.append(node('strong', msg(key)))
      if (msg(key) !== key) content.append(node('small', key))
      if (messages) {
        const add = action(msg('Add'), () => {
          const title = document.getElementById('summary') as HTMLInputElement
          const details = document.getElementById('details') as HTMLTextAreaElement
          if (!title.value)
            title.value = msg('Report translation problem') + ' · ' + document.documentElement.lang
          details.value += [
            details.value ? '\n' : '',
            document.documentElement.lang,
            key,
            msg(key),
            '',
          ].join('\n')
          d.close()
          details.focus()
        })
        row.append(add)
      } else {
        row.append(node('b', icon))
        content.append(node('p', msg(body)))
      }
      row.append(content)
      results.append(row)
    }
    if (!results.childElementCount) results.append(node('p', msg('No matches')))
  }
  search.oninput = render
  d.replaceChildren(bar, search, results)
  d.showModal()
  d.onclose = () => {
    if (d.open) return
    d.replaceChildren()
    d.onclose = null
  }
  search.focus()
  render()
}
