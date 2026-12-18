import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <>
      <App />
      <footer style={{ padding: "16px", textAlign: "center", fontSize: 12, color: "#666" }}>
        Developed by{" "}
        <a href="https://hetor.dev" target="_blank" rel="noopener noreferrer">
          Hetor
        </a>
      </footer>
    </>
  </StrictMode>,
);
