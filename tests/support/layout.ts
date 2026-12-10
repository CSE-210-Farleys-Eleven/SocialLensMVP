// Layout checks run inside the page: does anything spill, get cut off, or fail to draw?
// Returned as plain data so a failing test lists exactly what is wrong.

export interface LayoutReport {
  viewport: { width: number; height: number };
  /** The page itself scrolls sideways. */
  pageScrollsSideways: boolean;
  /** Elements that stick out past the right edge and are not inside their own scroll area. */
  spilling: string[];
  /** Elements whose text is cut off by their own box (hidden overflow). */
  clipped: string[];
  /** Table cells and buttons too narrow for an ordinary word, so the word is broken across lines. */
  squeezed: string[];
  /** Bars in a chart that have no width or sit outside the chart. */
  brokenBars: number;
  bars: number;
}

/** Runs in the browser (passed to page.evaluate). Looks at everything inside `rootSelector`. */
export function inspectLayout(rootSelector: string): LayoutReport {
  const root = document.querySelector(rootSelector) ?? document.body;
  const width = document.documentElement.clientWidth;
  const describe = (el: Element) => {
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50);
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.split(' ')[0]}` : '';
    return `<${el.tagName.toLowerCase()}${cls}> "${text}"`;
  };
  /** Inside something that scrolls or hides sideways on purpose (a wide table in its own scroll box). */
  const inScrollArea = (el: Element): boolean => {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const overflow = getComputedStyle(p).overflowX;
      if (overflow === 'auto' || overflow === 'scroll' || overflow === 'hidden' || overflow === 'clip') return true;
    }
    return false;
  };

  const spilling: string[] = [];
  const clipped: string[] = [];
  for (const el of Array.from(root.querySelectorAll('*'))) {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const box = el.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    if (box.right > width + 1 && !inScrollArea(el)) spilling.push(describe(el));
    const hides = style.overflowX === 'hidden' || style.overflowX === 'clip';
    const ownText = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
    if (hides && ownText && el.scrollWidth > el.clientWidth + 1) clipped.push(describe(el));
  }

  // An ordinary word (up to 16 letters) should never be split. Long handles and ids may be.
  const squeezed: string[] = [];
  const ruler = document.createElement('canvas').getContext('2d');
  for (const el of Array.from(root.querySelectorAll('th, td, button'))) {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (!ruler || style.display === 'none' || box.width === 0) continue;
    const text = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join(' ');
    // A hyphen or slash is a legitimate place to wrap, so those split words too.
    const words = text.split(/[\s/-]+/).filter((w) => /^[\p{L}’']{2,16}$/u.test(w));
    if (words.length === 0) continue;
    ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const longest = Math.max(...words.map((w) => ruler.measureText(w).width));
    const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (longest > room + 1) squeezed.push(describe(el));
  }

  let bars = 0;
  let brokenBars = 0;
  for (const plot of Array.from(root.querySelectorAll('.plot'))) {
    const frame = plot.getBoundingClientRect();
    for (const slot of Array.from(plot.querySelectorAll('.bar-slot'))) {
      bars += 1;
      const box = slot.getBoundingClientRect();
      if (box.width < 0.5 || box.left < frame.left - 1 || box.right > frame.right + 1) brokenBars += 1;
    }
  }

  return {
    viewport: { width, height: document.documentElement.clientHeight },
    pageScrollsSideways: document.documentElement.scrollWidth > width + 1,
    spilling: spilling.slice(0, 8),
    clipped: clipped.slice(0, 8),
    squeezed: squeezed.slice(0, 8),
    brokenBars,
    bars,
  };
}
