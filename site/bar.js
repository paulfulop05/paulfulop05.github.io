function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createBar(host) {
  const cols = host.querySelector(".bar-cols");
  const values = Object.fromEntries([...host.querySelectorAll("[data-k]")].map((node) => [node.dataset.k, node]));
  const hunt = host.querySelector(".hunt");
  const keys = host.querySelector(".keys");
  let typing = false;
  let repairing = false;

  function setView(list) {
    cols.replaceChildren(
      ...list.map(([name, value]) => {
        const col = make("p", "col");
        col.append(make("span", "label", name), make("span", "value", value));
        return col;
      }),
    );
  }

  function paintGhost() {
    values.ghost.textContent = typing ? "typing" : repairing ? "repairing" : "idle";
    values.ghost.classList.toggle("is-hot", typing || repairing);
  }

  function setState({ worm, eye, ghost }) {
    values.worm.textContent = worm.text;
    values.worm.classList.toggle("is-hot", worm.hot);
    values.eye.textContent = eye.text;
    values.eye.classList.toggle("is-hot", eye.hot);
    hunt.textContent = worm.label || "";
    repairing = ghost === "repairing";
    paintGhost();
  }

  function setTyping(on) {
    typing = on;
    paintGhost();
  }

  function setKeys(text) {
    keys.textContent = text;
  }

  paintGhost();
  return { setView, setState, setTyping, setKeys };
}
