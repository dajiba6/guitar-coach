import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Room from "./room/Room";
import "./styles.css";
// The root matches :hover anywhere on the page. Reveal its scrollbar near the edge.
const root = document.documentElement;
window.addEventListener("pointermove", (event) => {
  root.classList.toggle("scroll-edge", event.clientX >= root.clientWidth - 24);
});
root.addEventListener("pointerleave", () => root.classList.remove("scroll-edge"));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Room />
  </StrictMode>,
);
