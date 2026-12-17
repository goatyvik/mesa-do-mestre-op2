// Roteador mínimo baseado em hash (#/rota) para rodar em hospedagem estática.
import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from "react";

const cur = () => (location.hash.replace(/^#/, "") || "/");
const Ctx = createContext({ path: "/", params: {} });
const ParamsCtx = createContext({});

export function BrowserRouter({ children }) {
  const [path, setPath] = useState(cur());
  useEffect(() => {
    const on = () => { setPath(cur()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return <Ctx.Provider value={{ path }}>{children}</Ctx.Provider>;
}
export const HashRouter = BrowserRouter;

export function useNavigate() {
  return useCallback((to, opts = {}) => {
    if (typeof to === "number") { history.go(to); return; }
    const h = "#" + to;
    if (opts.replace) history.replaceState(null, "", h), window.dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = to;
  }, []);
}
export const useLocation = () => ({ pathname: useContext(Ctx).path.split("?")[0] });
export const useParams = () => useContext(ParamsCtx);

function match(pattern, path) {
  if (pattern === "*") return {};
  const a = pattern.split("/").filter(Boolean), b = path.split("?")[0].split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}
export function Routes({ children }) {
  const { path } = useContext(Ctx);
  let found = null;
  React.Children.forEach(children, ch => {
    if (found || !ch) return;
    const p = match(ch.props.path, path);
    if (p) found = <ParamsCtx.Provider value={p}>{ch.props.element}</ParamsCtx.Provider>;
  });
  return found;
}
export const Route = () => null;
export function Navigate({ to, replace }) {
  const nav = useNavigate();
  useEffect(() => { nav(to, { replace: true }); }, [to]);
  return null;
}
