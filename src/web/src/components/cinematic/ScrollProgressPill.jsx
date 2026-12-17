import { useEffect, useState } from 'react';

/**
 * Fixed bottom-left "Learning" progress pill.
 * Reads every section carrying a non-empty `data-learn` label and an `id`.
 */
function readItems() {
  return Array.from(document.querySelectorAll('[data-learn]'))
    .map((el) => ({
      id: el.id,
      label: (el.getAttribute('data-learn') || '').trim(),
    }))
    .filter((item) => item.id && item.label);
}

export default function ScrollProgressPill() {
  const [items, setItems] = useState([]);
  const [now, setNow] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    let raf = 0;
    let furthestIndex = 0;
    let signature = '';

    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      const list = readItems();
      const nextSignature = list.map((item) => item.id).join('|');
      if (nextSignature !== signature) {
        signature = nextSignature;
        setItems(list);
      }

      let current = 0;
      list.forEach((item, index) => {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= vh * 0.5) {
          current = index;
        }
      });
      furthestIndex = Math.max(furthestIndex, current);
      setNow(current);
      setFurthest(furthestIndex);

      const footer = document.querySelector('footer');
      const footerClear = !footer || footer.getBoundingClientRect().top > vh - 40;
      const inFilm = list[current]?.id === 'film-os';
      setVisible(window.scrollY > 0.7 * vh && footerClear && !inFilm && list.length > 0);
    };

    const schedule = () => {
      if (!raf) {
        raf = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const root = document.getElementById('root');
    const observer = new MutationObserver(schedule);
    if (root) {
      observer.observe(root, { childList: true, subtree: true });
    }
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      if (raf) {
        window.cancelAnimationFrame(raf);
      }
    };
  }, []);

  if (!items.length) {
    return null;
  }

  const last = items.length - 1;
  const verb = now >= last ? 'Learned' : 'Learning';
  const label = items[now]?.label || '';

  return (
    <nav
      className={`hl-learn-pill${visible ? ' on' : ''}`}
      aria-label="Page progress"
      aria-hidden={visible ? undefined : 'true'}
    >
      <div className="dots">
        {items.map((item, index) => {
          const cls = index === now ? 'now' : index <= furthest ? 'l' : '';
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={cls}
              aria-label={item.label}
              aria-current={index === now ? 'location' : undefined}
              tabIndex={visible ? 0 : -1}
            />
          );
        })}
      </div>
      <div className="txt">
        <span>{verb}</span>
        <b>{label}</b>
      </div>
    </nav>
  );
}
