// Versão mínima de styled(Component)`css` — só o que a ficha usa (tooltip largo).
import React from "react";
let n = 0;
export default function styled(Comp) {
  return (strings, ...vals) => {
    const css = strings.reduce((a, s, i) => a + s + (vals[i] ?? ""), "");
    const cls = "sc-" + (++n);
    let injected = false;
    return function Styled(props) {
      if (!injected) {
        injected = true;
        const st = document.createElement("style");
        // aninha as regras sob a classe gerada
        st.textContent = css.replace(/(^|\})\s*([^{}]+)\{/g, (m, a, sel) => `${a} .${cls} ${sel.trim()}{`);
        document.head.appendChild(st);
      }
      return <Comp {...props} className={[props.className, cls].filter(Boolean).join(" ")} />;
    };
  };
}
