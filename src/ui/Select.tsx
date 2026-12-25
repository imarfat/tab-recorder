import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './common';

interface Option {
  value: string;
  label: string;
  detail?: string;
}
export function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', time: 0 });
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selected);
  const [position, setPosition] = useState<CSSProperties>({});
  function show(index = selected) {
    const rect = button.current!.getBoundingClientRect();
    const height = options.length * 42 + 12;
    const below = window.innerHeight - rect.bottom - 14;
    const above = rect.top - 14;
    const upward = below < height && above > below;
    const available = Math.max(40, upward ? above : below);
    setPosition({
      left: rect.left,
      width: rect.width,
      top: upward
        ? Math.max(8, rect.top - Math.min(height, available) - 6)
        : rect.bottom + 6,
      maxHeight: available,
    });
    setActive(index);
    setOpen(true);
  }
  function choose(index: number) {
    onChange(options[index].value);
    setOpen(false);
    button.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !button.current?.contains(event.target) &&
        !menu.current?.contains(event.target)
      )
        setOpen(false);
    };
    const close = () => setOpen(false);
    const scroll = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target))
        return;
      close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);
  useEffect(() => {
    if (open)
      document
        .getElementById(`${id}-${active}`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [active, open, id]);
  function key(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? options.length - 1
            : Math.max(
                0,
                Math.min(
                  options.length - 1,
                  active + (event.key === 'ArrowDown' ? 1 : -1),
                ),
              );
      if (open) setActive(next);
      else show(event.key === 'Home' || event.key === 'End' ? next : selected);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) choose(active);
      else show();
    } else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      const now = Date.now();
      const text =
        (now - typed.current.time < 600 ? typed.current.text : '') +
        event.key.toLowerCase();
      typed.current = { text, time: now };
      const match = options.findIndex((option) =>
        option.label.toLowerCase().startsWith(text),
      );
      if (match >= 0) {
        if (open) setActive(match);
        else show(match);
      }
    }
  }
  const option = options[selected];
  return (
    <div className="select-control">
      <button
        ref={button}
        type="button"
        className="select-trigger"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={key}
        onBlur={() => setOpen(false)}
      >
        <span>{option.label}</span>
        {option.detail && (
          <span className="select-detail">{option.detail}</span>
        )}
        <span className={`select-chevron ${open ? 'is-open' : ''}`}>
          <Icon name="arrow" size={14} />
        </span>
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="listbox"
            aria-label={label}
            className="select-menu"
            style={position}
          >
            {options.map((item, index) => (
              <div
                id={`${id}-${index}`}
                key={item.value}
                role="option"
                aria-selected={index === selected}
                className={`select-option ${index === active ? 'is-active' : ''}`}
                onPointerMove={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                <span>{item.label}</span>
                {item.detail && (
                  <span className="select-detail">{item.detail}</span>
                )}
                <span className="select-check">
                  {index === selected && <Icon name="check" size={16} />}
                </span>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
