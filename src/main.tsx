import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <footer style={{ textAlign: "center", padding: 16, fontFamily: "system-ui", fontSize: 14 }}>
      Developed by <a href="https://hetor.dev">Hetor</a>
    </footer>
  </StrictMode>,
);
