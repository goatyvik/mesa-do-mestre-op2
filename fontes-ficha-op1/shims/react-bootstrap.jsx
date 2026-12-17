// Reimplementação enxuta do react-bootstrap (só o que a ficha usa), gerando marcação Bootstrap 5.
import React, {
  createContext, forwardRef, useContext, useEffect, useLayoutEffect, useRef, useState, useCallback,
} from "react";
import { createPortal } from "react-dom";

const cx = (...a) => a.flat(Infinity).filter(Boolean).join(" ");
const BPS = ["xs", "sm", "md", "lg", "xl", "xxl"];

/* ---------- layout ---------- */
export const Container = ({ fluid, className, as: As = "div", ...p }) => (
  <As className={cx(fluid ? (fluid === true ? "container-fluid" : `container-${fluid}`) : "container", className)} {...p} />
);

export const Row = ({ className, as: As = "div", g, ...p }) => {
  const cls = [];
  BPS.forEach(bp => {
    if (p[bp] != null) cls.push(bp === "xs" ? `row-cols-${p[bp]}` : `row-cols-${bp}-${p[bp]}`);
    delete p[bp];
  });
  return <As className={cx("row", ...cls, className)} {...p} />;
};

export const Col = ({ className, as: As = "div", ...p }) => {
  const cls = [];
  BPS.forEach(bp => {
    const v = p[bp];
    if (v != null && v !== false) {
      const pre = bp === "xs" ? "col" : `col-${bp}`;
      cls.push(v === true ? pre : `${pre}-${v}`);
    }
    delete p[bp];
  });
  return <As className={cx(cls.length ? cls : "col", className)} {...p} />;
};

export const Stack = ({ direction, gap, className, as: As = "div", ...p }) => (
  <As className={cx(direction === "horizontal" ? "hstack" : "vstack", gap != null && `gap-${gap}`, className)} {...p} />
);

/* ---------- card ---------- */
const sub = (tag, base) => forwardRef(({ className, as: As = tag, ...p }, ref) => <As ref={ref} className={cx(base, className)} {...p} />);
export const Card = Object.assign(
  forwardRef(({ className, bg, text, border, ...p }, ref) => (
    <div ref={ref} className={cx("card", bg && `bg-${bg}`, text && `text-${text}`, border && `border-${border}`, className)} {...p} />
  )),
  {
    Body: sub("div", "card-body"), Header: sub("div", "card-header"), Footer: sub("div", "card-footer"),
    Title: sub("h5", "card-title"), Text: sub("p", "card-text"), Img: sub("img", "card-img-top"),
  }
);

/* ---------- botões, badges, etc ---------- */
export const Button = forwardRef(({ variant = "primary", size, className, as, href, type, active, ...p }, ref) => {
  const cls = cx("btn", variant && `btn-${variant}`, size && `btn-${size}`, active && "active", className);
  if (as || href) { const A = as || "a"; return <A ref={ref} href={href} className={cls} {...p} />; }
  return <button ref={ref} type={type || "button"} className={cls} {...p} />;
});

export const Badge = ({ bg = "primary", text, pill, className, as: As = "span", ...p }) => (
  <As className={cx("badge", text ? `bg-${bg} text-${text}` : `text-bg-${bg}`, pill && "rounded-pill", className)} {...p} />
);

export const Spinner = ({ animation = "border", size, variant, className, children, ...p }) => (
  <div role="status" className={cx(`spinner-${animation}`, size && `spinner-${animation}-${size}`, variant && `text-${variant}`, className)} {...p}>
    {children}
  </div>
);

export const Alert = ({ variant = "primary", className, children, ...p }) => (
  <div role="alert" className={cx("alert", `alert-${variant}`, className)} {...p}>{children}</div>
);

export const Image = ({ fluid, rounded, roundedCircle, thumbnail, className, alt = "", ...p }) => (
  <img alt={alt} className={cx(fluid && "img-fluid", rounded && "rounded", roundedCircle && "rounded-circle", thumbnail && "img-thumbnail", className)} {...p} />
);

export const ProgressBar = ({ now = 0, min = 0, max = 100, variant, label, striped, animated, className, style, ...p }) => {
  const pct = max === min ? 0 : Math.round(((now - min) / (max - min)) * 1000) / 10;
  return (
    <div className={cx("progress", className)} style={style} {...p}>
      <div role="progressbar" className={cx("progress-bar", variant && `bg-${variant}`, striped && "progress-bar-striped", animated && "progress-bar-animated")}
        style={{ width: pct + "%" }} aria-valuenow={now} aria-valuemin={min} aria-valuemax={max}>{label}</div>
    </div>
  );
};

export const ListGroup = Object.assign(
  ({ variant, className, as: As = "ul", ...p }) => <As className={cx("list-group", variant && `list-group-${variant}`, className)} {...p} />,
  { Item: ({ variant, action, active, className, as: As = "li", ...p }) => <As className={cx("list-group-item", variant && `list-group-item-${variant}`, action && "list-group-item-action", active && "active", className)} {...p} /> }
);

export const Table = ({ striped, bordered, hover, responsive, size, variant, className, ...p }) => {
  const t = <table className={cx("table", striped && "table-striped", bordered && "table-bordered", hover && "table-hover", size && `table-${size}`, variant && `table-${variant}`, className)} {...p} />;
  return responsive ? <div className="table-responsive">{t}</div> : t;
};

/* ---------- forms ---------- */
const Control = forwardRef(({ as, size, className, type, plaintext, htmlSize, isInvalid, ...p }, ref) => {
  const Tag = as || "input";
  const cls = cx(plaintext ? "form-control-plaintext" : "form-control", size && `form-control-${size}`, type === "color" && "form-control-color", isInvalid && "is-invalid", className);
  if (Tag === "input") return <input ref={ref} type={type || "text"} className={cls} {...p} />;
  return <Tag ref={ref} className={cls} {...p} />;
});
const Select = forwardRef(({ size, className, ...p }, ref) => <select ref={ref} className={cx("form-select", size && `form-select-${size}`, className)} {...p} />);
const Check = forwardRef(({ type = "checkbox", label, inline, className, id, isInvalid, style, children, ...p }, ref) => {
  const sw = type === "switch";
  const gid = useRef("ck" + Math.random().toString(36).slice(2, 8)).current;
  const iid = id || gid;
  return (
    <div className={cx("form-check", sw && "form-switch", inline && "form-check-inline", className)} style={style}>
      <input ref={ref} id={iid} type={sw ? "checkbox" : type} className="form-check-input" {...p} />
      {(label != null || children) && <label htmlFor={iid} className="form-check-label">{label ?? children}</label>}
    </div>
  );
});
export const Form = Object.assign(
  forwardRef(({ className, ...p }, ref) => <form ref={ref} className={className} {...p} />),
  {
    Control, Select, Check,
    Label: ({ className, column, ...p }) => <label className={cx(column ? "col-form-label" : "form-label", className)} {...p} />,
    Group: ({ className, controlId, as: As = "div", ...p }) => <As className={className} {...p} />,
    Text: ({ className, muted, ...p }) => <div className={cx("form-text", className)} {...p} />,
    Range: forwardRef(({ className, ...p }, ref) => <input ref={ref} type="range" className={cx("form-range", className)} {...p} />),
  }
);
export const InputGroup = Object.assign(
  ({ size, className, ...p }) => <div className={cx("input-group", size && `input-group-${size}`, className)} {...p} />,
  { Text: ({ className, ...p }) => <span className={cx("input-group-text", className)} {...p} /> }
);

/* ---------- tabs ---------- */
export function Tab() { return null; }
export function Tabs({ defaultActiveKey, activeKey, onSelect, justify, fill, className, children, id, variant = "tabs" }) {
  const items = React.Children.toArray(children).filter(c => c && c.props);
  const [inner, setInner] = useState(defaultActiveKey ?? (items[0] && items[0].props.eventKey));
  const act = activeKey ?? inner;
  const pick = k => { setInner(k); onSelect && onSelect(k); };
  return (
    <>
      <ul id={id} role="tablist" className={cx("nav", `nav-${variant}`, justify && "nav-justified", fill && "nav-fill", className)}>
        {items.map(t => (
          <li className="nav-item" role="presentation" key={t.props.eventKey}>
            <button type="button" role="tab" disabled={t.props.disabled}
              className={cx("nav-link", act === t.props.eventKey && "active")}
              aria-selected={act === t.props.eventKey} onClick={() => pick(t.props.eventKey)}>
              {t.props.title}
            </button>
          </li>
        ))}
      </ul>
      <div className="tab-content">
        {items.map(t => (
          <div role="tabpanel" key={t.props.eventKey}
            className={cx("tab-pane", act === t.props.eventKey && "active show", t.props.className)}>
            {t.props.children}
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- accordion ---------- */
const AccCtx = createContext(null), ItemCtx = createContext(null);
export const Accordion = Object.assign(
  ({ defaultActiveKey, alwaysOpen, flush, className, children, ...p }) => {
    const init = defaultActiveKey == null ? [] : [].concat(defaultActiveKey).map(String);
    const [open, setOpen] = useState(init);
    const toggle = k => setOpen(o => o.includes(k) ? o.filter(x => x !== k) : alwaysOpen ? [...o, k] : [k]);
    return (
      <AccCtx.Provider value={{ open, toggle }}>
        <div className={cx("accordion", flush && "accordion-flush", className)} {...p}>{children}</div>
      </AccCtx.Provider>
    );
  },
  {
    Item: ({ eventKey, className, ...p }) => (
      <ItemCtx.Provider value={String(eventKey)}><div className={cx("accordion-item", className)} {...p} /></ItemCtx.Provider>
    ),
    Header: ({ className, children, ...p }) => {
      const a = useContext(AccCtx), k = useContext(ItemCtx);
      const on = a.open.includes(k);
      return (
        <h2 className={cx("accordion-header", className)} {...p}>
          <button type="button" className={cx("accordion-button", !on && "collapsed")} aria-expanded={on} onClick={() => a.toggle(k)}>{children}</button>
        </h2>
      );
    },
    Body: ({ className, ...p }) => {
      const a = useContext(AccCtx), k = useContext(ItemCtx);
      return <div className={cx("accordion-collapse collapse", a.open.includes(k) && "show")}><div className={cx("accordion-body", className)} {...p} /></div>;
    },
  }
);

/* ---------- navbar ---------- */
const NavCtx = createContext({ open: false, setOpen() {} });
export const Navbar = Object.assign(
  ({ bg, variant, expand, className, children, ...p }) => {
    const [open, setOpen] = useState(false);
    return (
      <NavCtx.Provider value={{ open, setOpen }}>
        <nav data-bs-theme={variant === "dark" ? "dark" : undefined}
          className={cx("navbar", expand && (expand === true ? "navbar-expand" : `navbar-expand-${expand}`), bg && `bg-${bg}`, className)} {...p}>{children}</nav>
      </NavCtx.Provider>
    );
  },
  {
    Brand: ({ className, as: As = "a", ...p }) => <As className={cx("navbar-brand", className)} {...p} />,
    Toggle: ({ className, ...p }) => {
      const c = useContext(NavCtx);
      return <button type="button" className={cx("navbar-toggler", !c.open && "collapsed", className)} aria-label="Menu" onClick={() => c.setOpen(!c.open)} {...p}><span className="navbar-toggler-icon" /></button>;
    },
    Collapse: ({ className, ...p }) => { const c = useContext(NavCtx); return <div className={cx("navbar-collapse collapse", c.open && "show", className)} {...p} />; },
  }
);
export const Nav = Object.assign(
  ({ className, as: As = "div", ...p }) => <As className={cx("nav", className)} {...p} />,
  {
    Link: ({ className, onClick, href = "#", active, ...p }) => (
      <a role="button" href={href} className={cx("nav-link", active && "active", className)}
        onClick={e => { if (href === "#") e.preventDefault(); onClick && onClick(e); }} {...p} />
    ),
  }
);

/* ---------- overlay / tooltip ---------- */
export const Tooltip = forwardRef(({ className, children, style, id, placement, ...p }, ref) => (
  <div ref={ref} role="tooltip" id={id} className={cx("tooltip bs-tooltip-auto show", className)} style={{ position: "static", ...style }} {...p}>
    <div className="tooltip-inner">{children}</div>
  </div>
));

export function OverlayTrigger({ overlay, placement = "top", children, trigger }) {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState(null);
  const host = useRef(null), box = useRef(null), timer = useRef(null);
  const open = () => { clearTimeout(timer.current); setShow(true); };
  const close = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setShow(false), 150); };

  useLayoutEffect(() => {
    if (!show || !host.current || !box.current) return;
    const r = host.current.getBoundingClientRect(), b = box.current.getBoundingClientRect();
    const vw = innerWidth, vh = innerHeight, g = 8;
    let pl = placement, x, y;
    const calc = p => {
      if (p === "right") { x = r.right + g; y = r.top + r.height / 2 - b.height / 2; }
      else if (p === "left") { x = r.left - b.width - g; y = r.top + r.height / 2 - b.height / 2; }
      else if (p === "bottom") { x = r.left + r.width / 2 - b.width / 2; y = r.bottom + g; }
      else { x = r.left + r.width / 2 - b.width / 2; y = r.top - b.height - g; }
    };
    calc(pl);
    if (pl === "right" && x + b.width > vw - 4) { pl = "bottom"; calc(pl); }
    if (pl === "top" && y < 4) { pl = "bottom"; calc(pl); }
    if (pl === "bottom" && y + b.height > vh - 4) { pl = "top"; calc(pl); }
    x = Math.max(4, Math.min(x, vw - b.width - 4));
    y = Math.max(4, Math.min(y, vh - b.height - 4));
    setPos({ x, y });
  }, [show, overlay]);

  // toque fora fecha
  useEffect(() => {
    if (!show) return;
    const away = e => {
      if (host.current && host.current.contains(e.target)) return;
      if (box.current && box.current.contains(e.target)) return;
      setShow(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [show]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const child = React.Children.only(children);
  const trig = React.cloneElement(child, {
    ref: n => { host.current = n; const r = child.ref; if (typeof r === "function") r(n); else if (r) r.current = n; },
    onMouseEnter: e => { open(); child.props.onMouseEnter && child.props.onMouseEnter(e); },
    onMouseLeave: e => { close(); child.props.onMouseLeave && child.props.onMouseLeave(e); },
    onFocus: e => { open(); child.props.onFocus && child.props.onFocus(e); },
    onBlur: e => { close(); child.props.onBlur && child.props.onBlur(e); },
    onClick: e => { open(); child.props.onClick && child.props.onClick(e); },
  });
  const ov = typeof overlay === "function" ? overlay({}) : overlay;
  return (
    <>
      {trig}
      {show && createPortal(
        <div ref={box} onMouseEnter={open} onMouseLeave={close}
          style={{ position: "fixed", left: pos ? pos.x : -9999, top: pos ? pos.y : -9999, zIndex: 2000, maxWidth: "calc(100vw - 8px)" }}>
          {ov}
        </div>, document.body)}
    </>
  );
}

/* ---------- modal ---------- */
const ModalCtx = createContext(() => {});
export const Modal = Object.assign(
  ({ show, onHide, size, centered, contentClassName, className, children, scrollable }) => {
    useEffect(() => {
      if (!show) return;
      const k = e => e.key === "Escape" && onHide && onHide();
      document.addEventListener("keydown", k);
      document.body.classList.add("modal-open");
      return () => { document.removeEventListener("keydown", k); document.body.classList.remove("modal-open"); };
    }, [show]);
    if (!show) return null;
    return createPortal(
      <ModalCtx.Provider value={onHide}>
        <div className="modal-backdrop show" />
        <div className={cx("modal fade show", className)} style={{ display: "block", overflowY: "auto" }} tabIndex={-1} role="dialog"
          onMouseDown={e => { if (e.target === e.currentTarget && onHide) onHide(); }}>
          <div className={cx("modal-dialog", size && `modal-${size}`, centered && "modal-dialog-centered", scrollable && "modal-dialog-scrollable")}>
            <div className={cx("modal-content", contentClassName)}>{children}</div>
          </div>
        </div>
      </ModalCtx.Provider>, document.body);
  },
  {
    Header: ({ closeButton, closeVariant, className, children, ...p }) => {
      const hide = useContext(ModalCtx);
      return (
        <div className={cx("modal-header", className)} {...p}>
          {children}
          {closeButton && <button type="button" className={cx("btn-close", closeVariant === "white" && "btn-close-white")} aria-label="Fechar" onClick={() => hide && hide()} />}
        </div>
      );
    },
    Title: sub("h5", "modal-title"),
    Body: sub("div", "modal-body"),
    Footer: sub("div", "modal-footer"),
  }
);

/* ---------- toggle buttons (radio / checkbox em forma de botão) ---------- */
const TBG = createContext(null);
export function ToggleButtonGroup({ type = "radio", name, defaultValue, value, onChange, size, className, vertical, children }) {
  const [inner, setInner] = useState(defaultValue);
  const val = value !== undefined ? value : inner;
  const set = v => {
    let nv = v;
    if (type === "checkbox") { const arr = [].concat(val || []); nv = arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]; }
    setInner(nv); onChange && onChange(nv);
  };
  return (
    <TBG.Provider value={{ type, name, val, set, size }}>
      <div role="group" className={cx(vertical ? "btn-group-vertical" : "btn-group", size && `btn-group-${size}`, className)}>{children}</div>
    </TBG.Provider>
  );
}
export function ToggleButton({ id, value, variant = "primary", className, children, disabled, ...p }) {
  const g = useContext(TBG);
  const on = g.type === "checkbox" ? [].concat(g.val || []).includes(value) : g.val === value;
  return (
    <>
      <input type={g.type} className="btn-check" id={id} name={g.name} checked={on} disabled={disabled} onChange={() => g.set(value)} autoComplete="off" />
      <label htmlFor={id} className={cx("btn", `btn-${variant}`, on && "active", disabled && "disabled", className)} {...p}>{children}</label>
    </>
  );
}
