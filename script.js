// LIFO Stack Data Structure
class Stack {
  constructor(name, maxSize = 30) {
    this.name = name;
    this.items = [];
    this.maxSize = maxSize;
  }

  push(snapshot) {
    if (this.items.length >= this.maxSize) {
      this.items.shift(); // Evict oldest state if capacity exceeded
    }
    this.items.push(snapshot);
  }

  pop() {
    return this.isEmpty() ? null : this.items.pop();
  }

  peek() {
    return this.isEmpty() ? null : this.items[this.items.length - 1];
  }

  isEmpty() {
    return this.items.length === 0;
  }

  clear() {
    this.items = [];
  }

  size() {
    return this.items.length;
  }
}

// Initialize Stacks
const undoStack = new Stack("UndoStack");
const redoStack = new Stack("RedoStack");

// State Tracking
let committedState = "";
let typingTimer = null;
const DEBOUNCE_MS = 650;

// DOM References
const editor = document.getElementById("editor");
const undoBtn = document.getElementById("undoBtn");
const redoBtn = document.getElementById("redoBtn");
const snapshotBtn = document.getElementById("snapshotBtn");
const clearAllBtn = document.getElementById("clearAllBtn");
const trafficClear = document.getElementById("trafficClear");
const undoStackList = document.getElementById("undoStackList");
const redoStackList = document.getElementById("redoStackList");
const undoCount = document.getElementById("undoCount");
const redoCount = document.getElementById("redoCount");
const saveStatus = document.getElementById("saveStatus");
const wordCount = document.getElementById("wordCount");
const opLog = document.getElementById("opLog");
const clearLogBtn = document.getElementById("clearLogBtn");
const themeToggle = document.getElementById("themeToggle");
const clockEl = document.getElementById("clock");

// Utility: Format Timestamp
function getTime() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// Utility: Log Stack Operations
function logOperation(type, message) {
  const li = document.createElement("li");
  li.className = `log-${type}`;
  li.textContent = `[${getTime()}] ${message}`;
  opLog.prepend(li);
}

// Commit current text as a snapshot onto Undo Stack
function commitSnapshot(reason = "Auto-save") {
  clearTimeout(typingTimer);
  const currentText = editor.value;

  if (currentText === committedState) return;

  undoStack.push({
    text: committedState,
    timestamp: getTime(),
    reason
  });

  committedState = currentText;

  if (!redoStack.isEmpty()) {
    redoStack.clear();
    logOperation("clear", "RedoStack.clear() — branched new edit history");
  }

  logOperation("push", `UndoStack.push() [${reason}] (size: ${undoStack.size()})`);
  saveStatus.textContent = "Saved";
  render();
}

// Undo Operation
function handleUndo() {
  // Flush any uncommitted typing first
  if (editor.value !== committedState) {
    commitSnapshot("Pre-undo flush");
  }

  if (undoStack.isEmpty()) return;

  const previousSnapshot = undoStack.pop();
  redoStack.push({
    text: committedState,
    timestamp: getTime(),
    reason: "Undone state"
  });

  committedState = previousSnapshot.text;
  editor.value = committedState;

  logOperation("pop", `UndoStack.pop() → RedoStack.push()`);
  updateCounts();
  render();
}

// Redo Operation
function handleRedo() {
  if (redoStack.isEmpty()) return;

  const nextSnapshot = redoStack.pop();
  undoStack.push({
    text: committedState,
    timestamp: getTime(),
    reason: "Redone state"
  });

  committedState = nextSnapshot.text;
  editor.value = committedState;

  logOperation("pop", `RedoStack.pop() → UndoStack.push()`);
  updateCounts();
  render();
}

// Reset Everything
function handleReset() {
  clearTimeout(typingTimer);
  undoStack.clear();
  redoStack.clear();
  committedState = "";
  editor.value = "";
  saveStatus.textContent = "Saved";
  logOperation("clear", "Reset workspace: both stacks cleared.");
  updateCounts();
  render();
}

// Render Stack Visualizers
function renderStackDOM(stack, container, isRedo = false) {
  container.innerHTML = "";

  if (stack.isEmpty()) {
    container.innerHTML = `<div class="empty-state">Stack Empty</div>`;
    return;
  }

  // Display LIFO order (Top of stack at index 0 visually)
  for (let i = stack.items.length - 1; i >= 0; i--) {
    const node = stack.items[i];
    const isTop = i === stack.items.length - 1;

    const div = document.createElement("div");
    div.className = `stack-item ${isRedo ? "redo-node" : ""} ${isTop ? "top-node" : ""}`;

    const previewText = node.text === "" ? '"" (Empty Document)' : `"${node.text}"`;
    div.innerHTML = `
      <div class="node-meta">
        <span>${isTop ? "★ TOP" : `Index [${i}]`}</span>
        <span>${node.timestamp}</span>
      </div>
      <div class="node-preview">${escapeHTML(previewText)}</div>
    `;
    container.appendChild(div);
  }
}

function escapeHTML(str) {
  return str.replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

function updateCounts() {
  const text = editor.value.trim();
  const words = text ? text.split(/\s+/).length : 0;
  wordCount.textContent = `${words} word${words === 1 ? "" : "s"} · ${editor.value.length} chars`;
}

function render() {
  undoBtn.disabled = undoStack.isEmpty() && editor.value === committedState;
  redoBtn.disabled = redoStack.isEmpty();

  undoCount.textContent = undoStack.size();
  redoCount.textContent = redoStack.size();

  renderStackDOM(undoStack, undoStackList, false);
  renderStackDOM(redoStack, redoStackList, true);
}

// Input Listener with Smart Word/Pause Batching
editor.addEventListener("input", (e) => {
  updateCounts();
  saveStatus.textContent = "Editing...";

  clearTimeout(typingTimer);

  // Push immediately on word boundary (space or enter)
  if (e.data === " " || e.inputType === "insertLineBreak") {
    commitSnapshot("Word boundary");
  } else {
    // Otherwise push after user pauses typing
    typingTimer = setTimeout(() => {
      commitSnapshot("Pause snapshot");
    }, DEBOUNCE_MS);
  }
});

// Keyboard Shortcuts (Cmd+Z / Ctrl+Z, Cmd+Y / Cmd+Shift+Z)
editor.addEventListener("keydown", (e) => {
  const isMod = e.metaKey || e.ctrlKey;
  if (!isMod) return;

  if (e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) {
      handleRedo();
    } else {
      handleUndo();
    }
  } else if (e.key.toLowerCase() === "y") {
    e.preventDefault();
    handleRedo();
  }
});

// Button Listeners
undoBtn.addEventListener("click", handleUndo);
redoBtn.addEventListener("click", handleRedo);
snapshotBtn.addEventListener("click", () => commitSnapshot("Manual push"));
clearAllBtn.addEventListener("click", handleReset);
trafficClear.addEventListener("click", handleReset);
clearLogBtn.addEventListener("click", () => { opLog.innerHTML = ""; });

// Dark / Light Mode Toggle
themeToggle.addEventListener("click", () => {
  document.body.classList.toggle("dark-mode");
  document.body.classList.toggle("light-mode");
});

// Live macOS Menubar Clock
function updateClock() {
  const now = new Date();
  clockEl.textContent = now.toLocaleDateString([], { weekday: "short" }) + " " +
    now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
setInterval(updateClock, 1000);
updateClock();

// Initial Render
render();