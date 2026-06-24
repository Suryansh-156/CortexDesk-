const loader = document.getElementById("loader");
const navToggle = document.getElementById("navToggle");
const navMenu = document.getElementById("navMenu");
const themeToggle = document.getElementById("themeToggle");
const counters = document.querySelectorAll(".counter");
const revealItems = document.querySelectorAll(".reveal");
const faqItems = document.querySelectorAll(".faq-item");
const authModal = document.getElementById("authModal");
const authClose = document.getElementById("authClose");
const loginForm = document.getElementById("loginForm");
const authMessage = document.getElementById("authMessage");
const appConsole = document.getElementById("appConsole");
const logoutBtn = document.getElementById("logoutBtn");
const refreshDashboardBtn = document.getElementById("refreshDashboardBtn");
const ticketBoard = document.getElementById("ticketBoard");
const assetBoard = document.getElementById("assetBoard");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const chatWindow = document.getElementById("chatWindow");
const API_ORIGIN = window.location.port === "3000" ? "" : "http://localhost:3000";

window.addEventListener("load", () => {
    window.setTimeout(() => loader?.classList.add("hidden"), 450);
});

navToggle?.addEventListener("click", () => {
    if (!navMenu) return;
    const isOpen = navMenu.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", String(isOpen));
});

document.querySelectorAll(".nav-menu a").forEach((link) => {
    link.addEventListener("click", () => {
        navMenu?.classList.remove("open");
        navToggle?.setAttribute("aria-expanded", "false");
    });
});

function openAuthModal() {
    authModal?.classList.add("open");
    authModal?.setAttribute("aria-hidden", "false");
    document.getElementById("loginOrganization")?.focus();
}

function closeAuthModal() {
    authModal?.classList.remove("open");
    authModal?.setAttribute("aria-hidden", "true");
    if (authMessage) authMessage.textContent = "";
}

function setAuthMessage(message, type = "info") {
    if (!authMessage) return;
    authMessage.textContent = message;
    authMessage.dataset.type = type;
}

async function apiRequest(path, options = {}) {
    let response;
    try {
        response = await fetch(`${API_ORIGIN}${path}`, {
            credentials: "include",
            headers: {
                "Content-Type": "application/json",
                ...(options.headers || {}),
            },
            ...options,
        });
    } catch {
        throw new Error("Backend is not running. Start it with npm start, then open http://localhost:3000.");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
}

function escapeHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function renderTickets(tickets) {
    if (!ticketBoard) return;
    ticketBoard.innerHTML = tickets.map((ticket) => `
        <article class="work-item ${ticket.status === "Resolved" ? "is-resolved" : ""}">
            <div>
                <span class="item-meta">${escapeHtml(ticket.id)} / ${escapeHtml(ticket.priority)} / ${escapeHtml(ticket.owner)}</span>
                <h4>${escapeHtml(ticket.title)}</h4>
                <p>Linked asset: ${escapeHtml(ticket.assetId)}</p>
            </div>
            <div class="item-actions">
                <span class="status-pill">${escapeHtml(ticket.status)}</span>
                <button class="btn btn-primary resolve-ticket" type="button" data-ticket-id="${escapeHtml(ticket.id)}" ${ticket.status === "Resolved" ? "disabled" : ""}>
                    ${ticket.status === "Resolved" ? "Fixed" : "Fix Ticket"}
                </button>
            </div>
        </article>
    `).join("");
}

function renderAssets(assets) {
    if (!assetBoard) return;
    assetBoard.innerHTML = assets.map((asset) => `
        <form class="work-item asset-form" data-asset-id="${escapeHtml(asset.id)}">
            <div>
                <span class="item-meta">${escapeHtml(asset.id)} / ${escapeHtml(asset.type)}</span>
                <h4>${escapeHtml(asset.name)}</h4>
                <div class="asset-fields">
                    <label>Status<input name="status" value="${escapeHtml(asset.status)}" required></label>
                    <label>Owner<input name="owner" value="${escapeHtml(asset.owner)}" required></label>
                    <label>Location<input name="location" value="${escapeHtml(asset.location)}" required></label>
                </div>
            </div>
            <div class="item-actions">
                <span class="status-pill">${escapeHtml(asset.status)}</span>
                <button class="btn btn-glass" type="submit">Save Update</button>
            </div>
        </form>
    `).join("");
}
function renderWorkspace(payload) {
    if (!appConsole) return;
    const { user, dashboard, tickets, assets } = payload;
    document.getElementById("companyName").textContent = dashboard.companyName;
    document.getElementById("userName").textContent = user.name;
    document.getElementById("userRole").textContent = `${user.role} - ${user.email}`;
    document.getElementById("openTickets").textContent = dashboard.openTickets.toLocaleString();
    document.getElementById("managedAssets").textContent = dashboard.managedAssets.toLocaleString();
    document.getElementById("slaHealth").textContent = dashboard.slaHealth;
    document.getElementById("aiRecommendations").textContent = dashboard.aiRecommendations.toLocaleString();
    document.getElementById("networkHealth").textContent = `${dashboard.networkHealth}%`;
    document.getElementById("endpointCompliance").textContent = `${dashboard.endpointCompliance}%`;
    document.getElementById("meanResolution").textContent = dashboard.meanResolution;
    document.getElementById("networkBar").style.width = `${dashboard.networkHealth}%`;
    document.getElementById("endpointBar").style.width = `${dashboard.endpointCompliance}%`;
    document.getElementById("resolutionBar").style.width = "72%";
    document.getElementById("lastUpdated").textContent = `Updated ${new Date().toLocaleTimeString()}`;
    renderTickets(tickets);
    renderAssets(assets);
    appConsole.hidden = false;
    appConsole.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function loadWorkspace() {
    renderWorkspace(await apiRequest("/api/dashboard"));
}

function addChatMessage(sender, message) {
    if (!chatWindow) return;
    const entry = document.createElement("div");
    entry.className = `chat-message ${sender === "Cortex AI" ? "bot" : "user"}`;
    entry.innerHTML = `<strong>${escapeHtml(sender)}</strong><p>${escapeHtml(message)}</p>`;
    chatWindow.appendChild(entry);
    chatWindow.scrollTop = chatWindow.scrollHeight;
}

document.querySelectorAll(".login-trigger").forEach((button) => {
    button.addEventListener("click", openAuthModal);
});

authClose?.addEventListener("click", closeAuthModal);

authModal?.addEventListener("click", (event) => {
    if (event.target === authModal) closeAuthModal();
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAuthModal();
});

loginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email =
        document.getElementById("loginEmail").value.trim();

    const password =
        document.getElementById("loginPassword")?.value.trim();

    const organization =
        document.getElementById("loginOrganization").value;

    if (!organization) {
        setAuthMessage(
            "Please select an organization",
            "error"
        );
        return;
    }

    try {
        const payload = await apiRequest("/api/login", {
            method: "POST",
            body: JSON.stringify({ email, password, organization }),
        });

        localStorage.setItem("cortexUser", payload.user.email);
        localStorage.setItem("cortexUserName", payload.user.name);
        localStorage.setItem("cortexOrganization", organization);

        if (organization === "hindalco") {
            window.location.href = `${API_ORIGIN}/hindalco-dashboard.html`;
        } else {
            closeAuthModal();
            await loadWorkspace();
        }
    } catch (error) {
        setAuthMessage(error.message, "error");
    }
});

logoutBtn?.addEventListener("click", async () => {
    await apiRequest("/api/logout", { method: "POST", body: "{}" });
    if (appConsole) appConsole.hidden = true;
    openAuthModal();
    setAuthMessage("You have been logged out.", "success");
});

refreshDashboardBtn?.addEventListener("click", loadWorkspace);

ticketBoard?.addEventListener("click", async (event) => {
    const button = event.target.closest(".resolve-ticket");
    if (!button) return;
    button.disabled = true;
    button.textContent = "Fixing...";
    try {
        await apiRequest("/api/tickets/resolve", {
            method: "POST",
            body: JSON.stringify({ ticketId: button.dataset.ticketId }),
        });
        await loadWorkspace();
    } catch (error) {
        button.disabled = false;
        button.textContent = "Fix Ticket";
        alert(error.message);
    }
});

chatForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = chatInput?.value.trim();
    if (!message) return;
    const button = chatForm.querySelector("button");
    addChatMessage("You", message);
    chatInput.value = "";
    if (button) {
        button.disabled = true;
        button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Thinking';
    }

    try {
        const { reply } = await apiRequest("/api/chat", {
            method: "POST",
            body: JSON.stringify({ message }),
        });
        addChatMessage("Cortex AI", reply);
    } catch (error) {
        addChatMessage("Cortex AI", error.message || "I could not reach Gemini right now. Please try again.");
    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Send';
        }
        chatInput?.focus();
    }
});

assetBoard?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target.closest(".asset-form");
    const formData = new FormData(form);
    const button = form.querySelector("button");
    button.disabled = true;
    button.textContent = "Saving...";

    try {
        await apiRequest("/api/assets/update", {
            method: "POST",
            body: JSON.stringify({
                assetId: form.dataset.assetId,
                status: formData.get("status"),
                owner: formData.get("owner"),
                location: formData.get("location"),
            }),
        });
        await loadWorkspace();
    } catch (error) {
        alert(error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Save Update";
    }
});

const savedTheme = localStorage.getItem("cortexdesk-theme");
if (savedTheme === "light" && themeToggle) {
    document.body.classList.add("light-mode");
    themeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
}

themeToggle?.addEventListener("click", () => {
    document.body.classList.toggle("light-mode");
    const isLight = document.body.classList.contains("light-mode");
    localStorage.setItem("cortexdesk-theme", isLight ? "light" : "dark");
    themeToggle.innerHTML = isLight ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
});

function animateCounter(counter) {
    const target = Number(counter.dataset.target || 0);
    const duration = 1600;
    const startTime = performance.now();

    function tick(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        counter.textContent = Math.floor(target * eased).toLocaleString();

        if (progress < 1) {
            requestAnimationFrame(tick);
        } else {
            counter.textContent = target.toLocaleString();
        }
    }

    requestAnimationFrame(tick);
}

const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("visible");
        revealObserver.unobserve(entry.target);
    });
}, { threshold: 0.14 });

revealItems.forEach((item) => revealObserver.observe(item));

const counterObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
        if (!entry.isIntersecting || entry.target.dataset.counted) return;
        entry.target.dataset.counted = "true";
        animateCounter(entry.target);
    });
}, { threshold: 0.6 });

counters.forEach((counter) => counterObserver.observe(counter));

faqItems.forEach((item) => {
    item.addEventListener("click", () => {
        const wasActive = item.classList.contains("active");
        faqItems.forEach((faq) => faq.classList.remove("active"));
        if (!wasActive) item.classList.add("active");
    });
});

document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener("click", (event) => {
        const target = document.querySelector(anchor.getAttribute("href"));
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: "smooth", block: "start" });
    });
});

apiRequest("/api/me")
    .then(loadWorkspace)
    .catch(() => {});
