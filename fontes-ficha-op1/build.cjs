const esbuild = require("esbuild");

const root = ".";
esbuild.build({
  entryPoints: [root + "/src/index.jsx"],
  bundle: true, minify: true, sourcemap: false, format: "iife", target: ["es2019"],
  outfile: "../ficha-op1/app.js",
  jsx: "automatic", loader: { ".js": "jsx" },
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: ["/opt/npm-tools/node_modules"],
  alias: {
    "react-bootstrap": root + "/shims/react-bootstrap.jsx",
    "lucide-react": root + "/shims/lucide-react.js",
    "react-router-dom": root + "/shims/react-router-dom.jsx",
    "styled-components": root + "/shims/styled-components.jsx",
  },
  logLevel: "info",
}).catch(()=>process.exit(1));
