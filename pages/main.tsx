import { createRoot } from "react-dom/client";
import { GameApp } from "../src/game/GameApp";
import "../src/styles.css";

const container = document.getElementById("root");

if (!container) {
  throw new Error("Missing #root element");
}

createRoot(container).render(<GameApp />);
