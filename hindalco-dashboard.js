const email = localStorage.getItem("cortexUser");
const userName = localStorage.getItem("cortexUserName");
const welcomeUser = document.getElementById("welcomeUser");
const API_ORIGIN = window.location.port === "3000" ? "" : "http://localhost:3000";

if (welcomeUser) {
  welcomeUser.textContent = `Welcome ${userName || email || "Suryansh Tripathi"}`;
}

const raiseTicketBtn = document.getElementById("raiseTicketBtn");
const addAssetBtn = document.getElementById("addAssetBtn");
const generateReportBtn = document.getElementById("generateReportBtn");
const aiAnalysisBtn = document.getElementById("aiAnalysisBtn");
const ticketForm = document.getElementById("ticketForm");
const ticketTitle = document.getElementById("ticketTitle");
const ticketPriority = document.getElementById("ticketPriority");
const assetForm = document.getElementById("assetForm");
const assetName = document.getElementById("assetName");
const assetStatus = document.getElementById("assetStatus");
const ticketsTableBody = document.getElementById("ticketsTableBody");
const assetsTableBody = document.getElementById("assetsTableBody");
const dashboardAssetsBody = document.getElementById("dashboardAssetsBody");
const openTicketsList = document.getElementById("openTicketsList");
const reportOutput = document.getElementById("reportOutput");
let dashboardState = { tickets: [], assets: [], dashboard: null };

const chatButton = document.getElementById("chatButton");
const chatPopup = document.getElementById("chatPopup");
const closeChat = document.getElementById("closeChat");
const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const chatBody = document.getElementById("chatBody");

function appendMessage(text, className) {
  if (!chatBody) return;

  const message = document.createElement("div");
  message.className = className;
  message.textContent = text;
  chatBody.appendChild(message);
  chatBody.scrollTop = chatBody.scrollHeight;
}

if (chatButton && chatPopup) {
  chatButton.addEventListener("click", () => {
    chatPopup.style.display = "flex";
    messageInput?.focus();
  });
}

if (closeChat && chatPopup) {
  closeChat.addEventListener("click", () => {
    chatPopup.style.display = "none";
  });
}

if (chatForm && messageInput) {
  chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const text = messageInput.value.trim();
    if (!text) return;
    const sendButton = document.getElementById("sendBtn");

    appendMessage(text, "user");
    messageInput.value = "";

    if (sendButton) {
      sendButton.disabled = true;
      sendButton.textContent = "Thinking...";
    }

    try {
      const data = await apiRequest("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: text }),
      });
      appendMessage(data.reply || "I could not generate a response right now.", "bot");
    } catch (error) {
      appendMessage(error.message || "I could not reach Cortex AI right now.", "bot");
    } finally {
      if (sendButton) {
        sendButton.disabled = false;
        sendButton.textContent = "Send";
      }
      messageInput.focus();
    }
  });
}

document.querySelectorAll(".sidebar li[data-section]").forEach((item) => {
  item.addEventListener("click", () => {
    showSection(item.dataset.section);
  });
});

if (raiseTicketBtn) {
  raiseTicketBtn.addEventListener("click", () => {
    showSection("tickets");
    ticketTitle?.focus();
  });
}

if (addAssetBtn) {
  addAssetBtn.addEventListener("click", () => {
    showSection("assets");
    assetName?.focus();
  });
}

if (generateReportBtn) {
  generateReportBtn.addEventListener("click", () => {
    generateReport();
    showSection("analytics");
  });
}

if (aiAnalysisBtn) {
  aiAnalysisBtn.addEventListener("click", async () => {
    showSection("ai");
    if (chatPopup) chatPopup.style.display = "flex";
    appendMessage("Run a quick IT operations analysis.", "user");
    try {
      const data = await apiRequest("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Run a quick IT operations analysis." }),
      });
      appendMessage(data.reply || "I could not generate a response right now.", "bot");
    } catch (error) {
      appendMessage(error.message || "I could not reach Cortex AI right now.", "bot");
    }
  });
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_ORIGIN}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

if (ticketForm) {
  ticketForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const title = ticketTitle.value.trim();
    const priority = ticketPriority.value;
    if (!title) return;

    try {
      await addTicket(title, priority);
      ticketForm.reset();
      ticketPriority.value = "P2";
      ticketTitle.focus();
    } catch (error) {
      alert(error.message);
    }
  });
}

if (assetForm) {
  assetForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = assetName.value.trim();
    const status = assetStatus.value;
    if (!name) return;

    try {
      await addAsset(name, status);
      assetForm.reset();
      assetStatus.value = "Active";
      assetName.focus();
    } catch (error) {
      alert(error.message);
    }
  });
}

document.addEventListener("click", (event) => {
  const fixButton = event.target.closest(".fix-btn");
  if (fixButton) {
    resolveTicket(fixButton.dataset.ticketId);
    return;
  }

  const deleteButton = event.target.closest(".delete-btn");
  if (!deleteButton) return;

  const row = deleteButton.closest("tr");
  const ticketId = deleteButton.dataset.ticketId || row?.dataset.ticketId;
  if (!ticketId) {
    if (row) row.remove();
    return;
  }

  deleteTicket(ticketId);
});

function showSection(section) {
  const target = document.getElementById(`${section}Section`);
  if (!target) return;

  document.querySelectorAll(".section").forEach((sectionEl) => {
    sectionEl.classList.remove("active-section");
  });

  target.classList.add("active-section");

  document.querySelectorAll(".sidebar li[data-section]").forEach((item) => {
    item.classList.toggle("active", item.dataset.section === section);
  });
}

async function addTicket(title, priority) {
  await apiRequest("/api/tickets", {
    method: "POST",
    body: JSON.stringify({ title, priority }),
  });
  await loadDashboard();
}

function renderTicket(ticket) {
  const row = document.createElement("tr");
  const isResolved = ticket.status === "Resolved";
  row.dataset.ticketId = ticket.id;
  row.innerHTML = `
    <td></td>
    <td></td>
    <td class="${isResolved ? "green" : "orange"}"></td>
    <td><button class="delete-btn" type="button" data-ticket-id="${ticket.id}">Delete</button></td>
  `;
  row.children[0].textContent = ticket.title;
  row.children[1].textContent = ticket.priority;
  row.children[2].textContent = ticket.status;
  ticketsTableBody?.append(row);

  if (isResolved) return;

  const ticketCard = document.createElement("div");
  ticketCard.className = "ticket";

  const content = document.createElement("div");
  const strong = document.createElement("strong");
  const meta = document.createElement("p");
  strong.textContent = ticket.title;
  meta.textContent = `${ticket.priority} priority`;
  content.append(strong, meta);

  const button = document.createElement("button");
  button.className = "fix-btn";
  button.type = "button";
  button.dataset.ticketId = ticket.id;
  button.textContent = "Fix Issue";

  ticketCard.append(content, button);
  openTicketsList?.append(ticketCard);
}

async function addAsset(name, status) {
  await apiRequest("/api/assets", {
    method: "POST",
    body: JSON.stringify({ name, status }),
  });
  await loadDashboard();
}

function addAssetRow(tbody, asset) {
  if (!tbody) return;

  const row = document.createElement("tr");
  const statusClass = ["Maintenance", "Needs review", "Degraded", "Policy drift"].includes(asset.status) ? "orange" : "green";
  row.innerHTML = `
    <td></td>
    <td class="${statusClass}"></td>
    <td><button class="delete-btn" type="button">Delete</button></td>
  `;
  row.children[0].textContent = asset.name;
  row.children[1].textContent = asset.status;
  tbody.append(row);
}

async function resolveTicket(ticketId) {
  if (!ticketId) return;
  try {
    await apiRequest("/api/tickets/resolve", {
      method: "POST",
      body: JSON.stringify({ ticketId }),
    });
    await loadDashboard();
  } catch (error) {
    alert(error.message);
  }
}

async function deleteTicket(ticketId) {
  if (!ticketId) return;
  try {
    await apiRequest("/api/tickets/delete", {
      method: "POST",
      body: JSON.stringify({ ticketId }),
    });
    await loadDashboard();
  } catch (error) {
    alert(error.message);
  }
}

function renderDashboard(payload) {
  dashboardState = payload;
  const { tickets, assets, dashboard } = payload;

  if (welcomeUser) {
    welcomeUser.textContent = `Welcome ${payload.user.name}`;
  }

  if (ticketsTableBody) ticketsTableBody.innerHTML = "";
  if (assetsTableBody) assetsTableBody.innerHTML = "";
  if (dashboardAssetsBody) dashboardAssetsBody.innerHTML = "";
  if (openTicketsList) openTicketsList.innerHTML = "";

  tickets.forEach(renderTicket);
  assets.forEach((asset) => {
    addAssetRow(assetsTableBody, asset);
    addAssetRow(dashboardAssetsBody, asset);
  });

  const cards = document.querySelectorAll(".cards .card h1");
  const cardValues = [
    dashboard.managedAssets,
    dashboard.assetsInUse,
    dashboard.maintenanceAssets,
    dashboard.availableAssets,
    dashboard.totalTickets,
    dashboard.resolvedTickets,
    Math.max(0, 1423 - dashboard.maintenanceAssets),
    dashboard.maintenanceAssets,
  ];
  cards.forEach((card, index) => {
    card.textContent = Number(cardValues[index] || 0).toLocaleString();
  });
}

async function loadDashboard() {
  renderDashboard(await apiRequest("/api/dashboard"));
}

function generateReport() {
  if (!reportOutput) return;

  const ticketRows = dashboardState.dashboard?.totalTickets || 0;
  const assetRows = dashboardState.dashboard?.managedAssets || 0;
  const maintenanceRows = dashboardState.dashboard?.maintenanceAssets || 0;
  const openDashboardTickets = dashboardState.dashboard?.openTickets || 0;

  reportOutput.innerHTML = `
    <div class="report-item"><span>Total Tickets</span><strong>${ticketRows}</strong></div>
    <div class="report-item"><span>Open Dashboard Tickets</span><strong>${openDashboardTickets}</strong></div>
    <div class="report-item"><span>Tracked Assets</span><strong>${assetRows}</strong></div>
    <div class="report-item"><span>Maintenance Assets</span><strong>${maintenanceRows}</strong></div>
  `;
}

function logout() {
  apiRequest("/api/logout", { method: "POST", body: "{}" }).finally(() => {
    localStorage.clear();
    window.location.href = "index.html";
  });
}

loadDashboard().catch((error) => {
  if (error.message.includes("authenticated")) {
    window.location.href = "index.html";
    return;
  }
  alert(error.message);
});
