// Build the contents and search index from the same text that goes to print.
const articles = [...document.querySelectorAll('article')]
const nav = document.querySelector('nav')!
const main = document.querySelector('main')!
const search = document.querySelector<HTMLInputElement>('#search')!
const empty = document.querySelector('#empty') as HTMLElement
const bigger = document.querySelector<HTMLButtonElement>('#bigger')!
const previous = document.querySelector<HTMLAnchorElement>('#previous')!
const next = document.querySelector<HTMLAnchorElement>('#next')!
const title = (article: HTMLElement) => article.querySelector('h2')!.textContent!
function linkTo(
  link: HTMLAnchorElement,
  article: HTMLElement | undefined,
  prefix = '',
  suffix = '',
) {
  link.hidden = !article
  if (article) {
    link.href = '#' + article.id
    link.textContent = prefix + title(article) + suffix
  }
}
const menu = document.querySelector<HTMLButtonElement>('#topics')!
function expand(open: boolean) {
  menu.parentElement!.classList.toggle('expanded', open)
  menu.ariaExpanded = String(open)
}
menu.onclick = () => expand(menu.ariaExpanded !== 'true')
const groups = new Map<string, HTMLElement>()
const topics = articles.map((article) => {
  const group = article.dataset.group!
  if (!groups.has(group)) {
    const label = document.createElement('h3')
    label.textContent = group
    nav.append(label)
    groups.set(group, label)
  }
  const link = document.createElement('a')
  linkTo(link, article)
  nav.append(link)
  return { article, link, text: article.textContent!.toLowerCase() }
})
function filter() {
  const words = search.value.toLowerCase().trim().split(/\s+/)
  for (const label of groups.values()) label.hidden = true
  for (const { article, link, text } of topics) {
    link.hidden = !words.every((word) => text.includes(word))
    if (link.hidden) continue
    groups.get(article.dataset.group!)!.hidden = false
  }
  empty.hidden = !!nav.querySelector('a:not([hidden])')
}
function show() {
  const index = Math.max(
    0,
    articles.findIndex((a) => a.id === location.hash.slice(1)),
  )
  for (const [i, { article, link }] of topics.entries()) {
    article.classList.toggle('current', i === index)
    link.setAttribute('aria-current', i === index ? 'page' : 'false')
  }
  linkTo(previous, articles[index - 1], '← ')
  linkTo(next, articles[index + 1], '', ' →')
  expand(false)
  main.scrollTop = 0
  main.focus({ preventScroll: true })
  topics[index].link.scrollIntoView({ block: 'nearest' })
}
function resize(large: boolean) {
  document.documentElement.classList.toggle('large', large)
  bigger.ariaPressed = String(large)
}
resize(
  localStorage.getItem('guideLarge') === 'true' ||
    (localStorage.getItem('guideLarge') === null &&
      JSON.parse(localStorage.getItem('preferences') || '{}').largeText === true),
)
bigger.onclick = () => {
  resize(bigger.ariaPressed !== 'true')
  localStorage.setItem('guideLarge', bigger.ariaPressed!)
}
document.getElementById('print')!.onclick = () => window.print()
search.oninput = () => {
  expand(true)
  filter()
}
search.onkeydown = (e) => {
  if (e.key === 'Enter') nav.querySelector<HTMLAnchorElement>('a:not([hidden])')?.click()
}
document.onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    search.focus()
    search.select()
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    if (search.value) {
      search.value = ''
      filter()
      search.focus()
    } else if (menu.offsetWidth && menu.ariaExpanded === 'true') expand(false)
    else window.close()
  }
}
document.onclick = (e) => {
  if (!(e.target instanceof HTMLAnchorElement)) return
  search.value = ''
  filter()
  if (e.target.hash === location.hash) show()
}
window.onhashchange = show
filter()
show()
