import { msg } from './i18n'
const steps = [
  {
    target: '.typeSize',
    title: 'Make AYAB easier to read',
    tip: 'After the tour, select Aa for larger text and buttons. AYAB remembers your choice on this computer.',
  },
  {
    target: '#open, #browse',
    title: 'Start with a pattern',
    tip: 'Open a stitch-sized image or try a swatch from Library. For a photo, use Trace to choose a chart, adjust the grid, correct stitches and preview the knit.',
  },
  {
    target: '#edit, #save',
    title: 'Fix a stitch and save',
    tip: 'Choose Edit, then Edit pixels. Pick a yarn and click or drag to paint stitches. Export PNG saves the design, including repeats and mirroring.',
  },
  {
    target: 'label:has(#machine), #start',
    title: 'Choose how to knit',
    tip: 'Select your machine and mode. Two-color Fair Isle uses both yarns together. Multicolor slip uses one yarn at a time. Row 1 starts at the bottom.',
  },
  {
    target: '.line:has(#rangeSetup), #bedlabels',
    title: 'Place the pattern',
    prefix: 'Repeat & mirror',
    tip: 'Fit repeats places as many whole copies side by side as will fit. Check the first and last needles above the preview.',
  },
  {
    target: '.line:has(#review)',
    title: 'Plan your yarn changes',
    tip: 'Choose Plan yarns to name each color, assign feeders and add row notes. Apply plan shows those names in the prompts as you knit.',
  },
  {
    target: '.segment, #focus',
    title: 'Check the stitches',
    tip: 'Fabric previews the knit. Chart shows each stitch. Use + to zoom in. The diagonal arrows hide the other panels. Press again to bring them back.',
  },
  {
    target: '#device',
    title: 'Practice without a machine',
    tip: 'Check that this menu says Simulation. To switch, open it, clear any WebSocket address, select Simulation and choose Use connection.',
  },
  {
    target: '#position, #play',
    title: 'Try your first pass',
    tip: 'One pass is one trip across the bed. After the tour, press the right arrow in Simulation. Follow the pass chart and check the yarn and direction below.',
  },
]

export function setupTour(offer: boolean) {
  const get = (id: string) => document.getElementById(id)!
  const tour = get('tour') as HTMLDialogElement
  const spot = get('tourSpot')
  const next = get('tourNext')
  const back = get('tourBack') as HTMLButtonElement
  const aside = document.querySelector('aside')!
  let index = -1
  let enlarged = false
  let scrollTop = 0

  function highlight() {
    if (!tour.open || index < 0) return
    const targets = document.querySelectorAll(steps[index].target)
    const first = targets[0]
    const last = targets[targets.length - 1]
    if (aside.contains(first)) {
      first.scrollIntoView({ block: 'nearest' })
      last.scrollIntoView({ block: 'nearest' })
    }
    const a = first.getBoundingClientRect()
    const b = last.getBoundingClientRect()
    Object.assign(spot.style, {
      left: a.left - 4 + 'px',
      top: a.top - 4 + 'px',
      width: b.right - a.left + 8 + 'px',
      height: b.bottom - a.top + 8 + 'px',
    })
  }

  function show(i: number) {
    index = i
    const step = steps[i]
    spot.hidden = back.hidden = !step
    back.disabled = i === 0
    get('tourCount').textContent = step
      ? msg('Step {0} of {1}', i + 1, steps.length)
      : msg('Quick tour')
    get('tourTitle').textContent = step ? msg(step.title) : msg('Welcome to AYAB')
    get('tourTip').textContent = step
      ? msg(step.tip)
      : msg(
          'Find your way from a pattern to your first practice pass. Use Next and Back or the arrow keys. You can leave at any time and replay the tour from Help.',
        )
    get('tourSkip').textContent = step ? msg('Skip tour') : msg('Maybe later')
    next.textContent = !step
      ? msg('Start tour')
      : i === steps.length - 1
        ? msg('Finish')
        : msg('Next')
    if (!tour.open) {
      enlarged = aside.hidden
      scrollTop = aside.scrollTop
      if (enlarged) get('focus').click()
      tour.showModal()
      localStorage.setItem('ayabTourSeen', 'yes')
    }
    highlight()
    if (back.disabled) next.focus()
  }

  next.onclick = () => (index === steps.length - 1 ? tour.close() : show(index + 1))
  back.onclick = () => show(index - 1)
  get('tourSkip').onclick = () => tour.close()
  tour.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' && index > 0) back.click()
    if (e.key === 'ArrowRight') next.click()
    e.stopPropagation()
  }
  tour.onclose = () => {
    aside.scrollTop = scrollTop
    if (enlarged) get('focus').click()
  }
  window.addEventListener('resize', highlight)
  get('takeTour').onclick = () => {
    const about = get('about') as HTMLDialogElement
    about.close()
    show(0)
  }
  if (offer && !localStorage.getItem('ayabTourSeen') && !document.querySelector('dialog[open]'))
    show(-1)
}
